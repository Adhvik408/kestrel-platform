// order-service's request server: a fixed pool of workers in front of the handler. Requests wait in a
// first-in, first-out queue until a worker is free.
//
// An error the handler throws goes to that request's onDone. An error thrown while a worker finishes a
// request (by onDone, or by the server's own code) goes to `onError`; without one it is rethrown, so it
// surfaces as an unhandled rejection instead of being lost.

const rethrow = (error) => {
  throw error;
};

export function createOrderServer({ handler, deps, workers, onError = rethrow }) {
  if (!Number.isInteger(workers) || workers < 1) throw new RangeError(`workers must be a positive integer, got ${workers}`);
  const queue = [];
  let busy = 0;

  async function work({ request, onDone }) {
    let error = null;
    let result;
    try {
      result = await handler(request, deps);
    } catch (e) {
      error = e;
    }
    busy -= 1;
    dispatch();
    onDone(error, result);
  }

  function dispatch() {
    while (busy < workers && queue.length > 0) {
      busy += 1;
      work(queue.shift()).catch(onError);
    }
  }

  return {
    /** Queue a request; onDone(error, result) is called once the handler has finished with it. */
    submit(request, onDone) {
      queue.push({ request, onDone });
      dispatch();
    },
    queueDepth: () => queue.length,
    busyWorkers: () => busy,
  };
}
