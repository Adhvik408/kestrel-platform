// Event loop over virtual time. Services get `timers` (setTimeout / clearTimeout) from here; `run()`
// pops timers in time order and moves the sandbox clock forward to each one (never backwards).
//
// Service code is ordinary async code: a downstream call returns a promise that a timer resolves, and
// the awaiting code resumes in microtasks. So after every timer the loop lets the microtask queue run
// before it moves the clock again. It counts "activity" (any timer set or cleared, or a touch() from
// the rig) and waits until `idleTurns` consecutive microtask turns pass with no activity. So code that
// reaches its next timer call within about `idleTurns - 2` turns (a plain `await` is one turn; each
// nested async function that returns a promise adds about two) runs at the right virtual time.

import { clock } from "premortem:runtime";

const DEFAULT_IDLE_TURNS = 32;

export function createLoop({ idleTurns = DEFAULT_IDLE_TURNS } = {}) {
  const start = clock.now();
  const heap = []; // binary min-heap of { at, seq, id, fn, args }, ordered by (at, seq)
  const live = new Set(); // ids of timers that are set and not yet fired or cleared
  let seq = 0;
  let activity = 0;
  let fired = 0;

  const before = (a, b) => a.at < b.at || (a.at === b.at && a.seq < b.seq);
  function push(item) {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(heap[i], heap[parent])) break;
      [heap[i], heap[parent]] = [heap[parent], heap[i]];
      i = parent;
    }
  }
  function pop() {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && before(heap[l], heap[m])) m = l;
        if (r < heap.length && before(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  }

  function setTimeout(fn, ms, ...args) {
    if (typeof fn !== "function") throw new TypeError("setTimeout needs a function");
    const delay = Number(ms) > 0 ? Number(ms) : 0;
    const id = ++seq;
    push({ at: clock.now() + delay, seq: id, id, fn, args });
    live.add(id);
    activity += 1;
    return id;
  }

  function clearTimeout(id) {
    live.delete(id);
    activity += 1;
  }

  /** Let pending microtasks run until `idleTurns` turns in a row pass with no activity. */
  async function settle() {
    let idle = 0;
    while (idle < idleTurns) {
      const seen = activity;
      await null;
      idle = activity === seen ? idle + 1 : 0;
    }
  }

  /**
   * Fire timers in time order until none are left, `until()` returns true, or the next timer is due
   * after `horizonMs` of virtual time. An exception thrown by a timer callback goes to `onError`.
   */
  async function run({ until = () => false, horizonMs = Infinity, onError = (e) => { throw e; } } = {}) {
    await settle();
    while (heap.length > 0 && !until()) {
      if (heap[0].at - start > horizonMs) break;
      const timer = pop();
      if (!live.delete(timer.id)) continue; // cleared before it was due
      clock.set(Math.max(timer.at, clock.now()));
      fired += 1;
      try {
        timer.fn(...timer.args);
      } catch (e) {
        onError(e);
      }
      await settle();
    }
    return { fired, pending: live.size };
  }

  return {
    timers: { setTimeout, clearTimeout },
    /** Mark rig-side progress that is not a timer call (keeps settle() draining). */
    touch() {
      activity += 1;
    },
    now: () => clock.now(),
    elapsed: () => clock.now() - start,
    pending: () => live.size,
    run,
  };
}
