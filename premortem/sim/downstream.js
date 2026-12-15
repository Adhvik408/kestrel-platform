// Stand-ins for the platform's shared service clients that the rig models. Each call answers after its
// recorded latency, jittered by +/- `jitter` with the run's seeded random, on the loop's timers.
// They return plain data and keep counts; they make no judgement about the calls they receive.
//
// A client the rig has no model for (a name the services ask their deps for that is not listed here),
// or a method of a modelled client that has no recording, gets a generic stand-in: it answers after the
// fixture's `default` latency with no value. The rig counts those calls and names them, so a run says
// what it could not model.

export function createDownstream({ timers, random, latency, catalog }) {
  const calls = {};
  const prices = new Map(catalog.skus.map((s) => [s.sku, s.unit_price]));
  let next = 0;

  function call(name, answer, spec = latency.calls[name]) {
    if (!spec) throw new Error(`no recorded latency for ${name}`);
    const ms = spec.ms * (1 + latency.jitter * (2 * random() - 1));
    calls[name] = (calls[name] || 0) + 1;
    return new Promise((resolve, reject) => {
      timers.setTimeout(() => {
        try {
          resolve(answer());
        } catch (e) {
          reject(e);
        }
      }, ms);
    });
  }

  const priceOf = (sku) => {
    if (!prices.has(sku)) throw new Error(`pricing: unknown sku ${sku}`);
    return prices.get(sku);
  };

  const clients = {
    pricing: {
      quote: (order) =>
        call("pricing.quote", () => ({
          quoteId: `q-${++next}`,
          total: Math.round(order.items.reduce((sum, i) => sum + priceOf(i.sku) * i.quantity, 0) * 100) / 100,
        })),
    },
    ledger: {
      confirm: (entry) => call("ledger.confirm", () => ({ confirmationId: `c-${++next}`, orderId: entry.orderId })),
    },
    inventory: {
      reserve: (items) => call("inventory.reserve", () => ({ reservationId: `r-${++next}`, lines: items.length })),
    },
  };

  // Names that are never a client: promise and JSON hooks, and Object.prototype's own members.
  const notAClient = (key) => typeof key !== "string" || key === "then" || key === "toJSON" || key in Object.prototype;

  // Calls the rig cannot model answer after the default latency with no value, and are named: a whole
  // client ("audit") or one method of a modelled client ("ledger.refund").
  const unmodelledNames = new Set();
  const standInMethods = new Map(); // "client.method" -> function
  let standInCalls = 0;
  function standInMethod(client, method, name) {
    const key = `${client}.${method}`;
    if (!standInMethods.has(key)) {
      standInMethods.set(key, () => {
        standInCalls += 1;
        unmodelledNames.add(name);
        return call(key, () => undefined, latency.default);
      });
    }
    return standInMethods.get(key);
  }
  /** A client whose recorded methods answer as modelled and whose other methods get stand-ins. */
  function clientProxy(client, methods) {
    return new Proxy(methods, {
      get(t, method, receiver) {
        if (notAClient(method) || method in t) return Reflect.get(t, method, receiver);
        return standInMethod(client, method, `${client}.${method}`);
      },
    });
  }
  const standIns = new Map(); // client name -> stand-in
  function standIn(client) {
    if (!standIns.has(client)) {
      standIns.set(
        client,
        new Proxy({}, {
          get(t, method, receiver) {
            if (notAClient(method)) return Reflect.get(t, method, receiver);
            return standInMethod(client, method, client);
          },
        }),
      );
    }
    return standIns.get(client);
  }
  const modelled = Object.fromEntries(Object.entries(clients).map(([name, methods]) => [name, clientProxy(name, methods)]));

  /** The services' dependencies: the modelled clients and `extra`, plus a stand-in for any other name. */
  function deps(extra = {}) {
    return new Proxy(
      { ...modelled, ...extra },
      {
        get(target, key, receiver) {
          if (notAClient(key) || key in target) return Reflect.get(target, key, receiver);
          return standIn(key);
        },
      },
    );
  }

  return {
    clients,
    deps,
    calls,
    /** Clients (or methods of modelled clients) the rig has no model for that were called, and how many calls. */
    unmodelled: () => ({ clients: [...unmodelledNames].sort(), calls: standInCalls }),
  };
}
