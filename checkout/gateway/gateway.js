// api-gateway route for POST /orders. Each attempt upstream gets `timeout_ms`; when it runs out the
// gateway stops waiting for that attempt and sends the request again, up to `max_retries` more times.
// The upstream protocol has no cancel message, so an attempt the gateway stopped waiting for keeps
// its place upstream; its late reply is ignored. Every client request gets exactly one response.

export function createGateway({ timers, upstream, config }) {
  const timeoutMs = config.timeout_ms;
  const maxRetries = config.max_retries;
  if (!(timeoutMs > 0)) throw new RangeError(`timeout_ms must be positive, got ${timeoutMs}`);
  if (!Number.isInteger(maxRetries) || maxRetries < 0) throw new RangeError(`max_retries must be a whole number, got ${maxRetries}`);

  function handle(request, respond) {
    let answered = false;

    function attempt(n) {
      let waiting = true;
      const timer = timers.setTimeout(() => {
        if (!waiting || answered) return;
        waiting = false;
        if (n < maxRetries) {
          attempt(n + 1);
        } else {
          answered = true;
          respond({ status: 504, error: `order-service did not answer within ${timeoutMs} ms (${n + 1} attempts)` });
        }
      }, timeoutMs);

      upstream.submit(request, (error, body) => {
        if (!waiting || answered) return; // a reply to an attempt the gateway already gave up on
        waiting = false;
        answered = true;
        timers.clearTimeout(timer);
        if (error) respond({ status: error.status || 502, error: error.message || String(error) });
        else respond({ status: 200, body });
      });
    }

    attempt(0);
  }

  return { handle };
}
