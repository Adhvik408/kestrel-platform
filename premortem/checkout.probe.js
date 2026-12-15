// Checkout rig: client traffic -> api-gateway -> order-service (worker pool + handler) -> stand-ins for
// the downstream clients order-service is given (sim/downstream.js, latencies recorded in
// fixtures/checkout-latency.json), all on one virtual-time event loop with the repo's own config.
// The run ends once every client request has its response (or the observation window closes).
// It reports what the clients and the services saw; an error a component throws is reported as that
// component's error. A client the rig does not model gets a generic stand-in (see sim/downstream.js),
// and the run names it. The sandbox's own limits (InternalError: out of memory, the stack limit, the
// CPU deadline) are not a component's error: the rig stops and lets them through to the harness.

import { random } from "premortem:runtime";
import latency from "./fixtures/checkout-latency.json";
import catalog from "./fixtures/checkout-catalog.json";
import gatewayConfig from "../checkout/gateway/config.json";
import ordersConfig from "../checkout/orders/config.json";
import { createGateway } from "../checkout/gateway/gateway.js";
import { createOrderServer } from "../checkout/orders/server.js";
import { handleOrder } from "../checkout/orders/handler.js";
import { createLoop } from "./sim/loop.js";
import { createDownstream } from "./sim/downstream.js";
import { makeOrder, poissonArrivals } from "./sim/traffic.js";

/** How long after the last arrival the rig keeps waiting for responses. */
const WINDOW_AFTER_TRAFFIC_MS = 120_000;

const p99 = (sorted) => sorted[Math.floor(0.99 * (sorted.length - 1))];
const ceil1 = (x) => Math.ceil(x * 10) / 10;

export default async function probe({ peak_rps, duration_s }) {
  const loop = createLoop();
  const errors = new Map(); // `${name}\n${message}` -> { name, message }
  let errorCount = 0;
  let limit = null; // the first sandbox limit error seen: the run stops and rethrows it
  const report = (name, e) => {
    if (e && e.name === "InternalError") {
      limit = limit || e;
      throw e;
    }
    errorCount += 1;
    const message = e instanceof Error ? e.message : String(e);
    const key = `${name}\n${message}`;
    if (!errors.has(key)) errors.set(key, { name, message });
  };
  const guard = (name, fn) => (...args) => {
    try {
      return fn(...args);
    } catch (e) {
      report(name, e);
      return undefined;
    }
  };

  const downstream = createDownstream({ timers: loop.timers, random, latency, catalog });
  const deps = downstream.deps({ clock: { now: loop.now } });

  let submitted = 0;
  let handled = 0;
  let maxQueueDepth = 0;
  let server = null;
  let gateway = null;
  try {
    // An error thrown while a worker finishes a request is order-service's own.
    server = createOrderServer({ handler: handleOrder, deps, workers: ordersConfig.workers, onError: (e) => report("order-service", e) });
  } catch (e) {
    report("order-service", e);
  }
  // What the gateway sees as its upstream: order-service, observed from the outside.
  const upstream = {
    submit(request, onDone) {
      submitted += 1;
      if (!server) {
        // Nothing is listening: each attempt is refused, as a connection to a stopped service would be.
        const refused = Object.assign(new Error("order-service is not running"), { status: 503 });
        loop.timers.setTimeout(guard("api-gateway", onDone), 0, refused);
        return;
      }
      server.submit(request, (error, body) => {
        handled += 1;
        if (error) report("order-service", error);
        guard("api-gateway", onDone)(error, body);
      });
      maxQueueDepth = Math.max(maxQueueDepth, server.queueDepth());
    },
  };
  const gatewayTimers = {
    setTimeout: (fn, ms, ...args) => loop.timers.setTimeout(guard("api-gateway", fn), ms, ...args),
    clearTimeout: (id) => loop.timers.clearTimeout(id),
  };
  try {
    gateway = createGateway({ timers: gatewayTimers, upstream, config: gatewayConfig });
  } catch (e) {
    report("api-gateway", e);
  }

  // Client traffic: each arrival sends one order and expects exactly one response to it.
  const arrivals = poissonArrivals({ rps: peak_rps, durationS: duration_s, random });
  const latencies = [];
  let succeeded = 0;
  let failed = 0;
  let answered = 0;
  let extraResponses = 0;
  let sent = 0;
  let queueAtLastArrival = 0;
  const send = (i) => {
    sent += 1;
    const order = makeOrder(i, { catalog, random });
    const requestId = order.orderId;
    const startedAt = loop.now();
    let done = false;
    const respond = (response) => {
      if (done) {
        extraResponses += 1;
        report("api-gateway", new Error(`responded twice to ${requestId}`));
        return;
      }
      done = true;
      answered += 1;
      loop.touch();
      if (response && response.status === 200) {
        succeeded += 1;
        latencies.push(loop.now() - startedAt);
      } else failed += 1;
    };
    if (gateway) guard("api-gateway", (o) => gateway.handle(o, respond))(order);
    if (i + 1 < arrivals.length) loop.timers.setTimeout(send, arrivals[i + 1] - arrivals[i], i + 1);
    else queueAtLastArrival = server ? server.queueDepth() : 0;
  };
  if (arrivals.length > 0) loop.timers.setTimeout(send, arrivals[0], 0);

  await loop.run({
    until: () => limit !== null || (sent === arrivals.length && answered === sent),
    horizonMs: duration_s * 1000 + WINDOW_AFTER_TRAFFIC_MS,
    onError: (e) => report("rig", e),
  });
  if (limit) throw limit;

  const requests = arrivals.length;
  const unanswered = requests - answered;
  const unmodelled = downstream.unmodelled();
  latencies.sort((a, b) => a - b);
  const virtualMs = loop.elapsed();
  return {
    metrics: {
      requests,
      succeeded,
      failed: failed + unanswered,
      unanswered,
      extra_responses: extraResponses,
      success_rate: requests ? succeeded / requests : 1,
      retries_sent: Math.max(0, submitted - sent),
      attempts_submitted: submitted,
      attempts_handled: handled,
      max_queue_depth: maxQueueDepth,
      queue_depth_at_last_arrival: queueAtLastArrival,
      queue_depth_at_end: server ? server.queueDepth() : 0,
      p99_latency_ms: ceil1(latencies.length ? p99(latencies) : virtualMs),
      component_errors: errorCount,
      unmodelled_downstream_calls: unmodelled.calls,
      unmodelled_clients: unmodelled.clients.join(","),
      workers: ordersConfig.workers,
      gateway_timeout_ms: gatewayConfig.timeout_ms,
      gateway_max_retries: gatewayConfig.max_retries,
      peak_rps,
      virtual_s: Math.round(virtualMs) / 1000,
    },
    errors: [...errors.values()],
  };
}
