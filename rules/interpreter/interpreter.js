// Content interpreter: evaluates every shipped rule against each incoming event. An event reaches the
// interpreter as a fixed-size input record; a rule's criteria name the fields it compares, and all of
// a rule's named fields are loaded before comparing.

import { fieldSlot, fieldsOf } from "../fields.js";

class InputRecord {
  constructor(values, size) {
    this.slots = new Array(size);
    for (let i = 0; i < size; i++) this.slots[i] = values[i];
  }
  get(slot) {
    if (!(slot >= 0 && slot < this.slots.length)) throw new RangeError(`input slot ${slot + 1} requested; the record holds ${this.slots.length}`);
    return this.slots[slot];
  }
}

export function createInterpreter(rules, { inputs_supplied }) {
  let processed = 0;
  let matches = 0;
  return {
    process(values) {
      const record = new InputRecord(values, inputs_supplied);
      for (const rule of rules) {
        const got = {};
        for (const f of fieldsOf(rule)) got[f] = record.get(fieldSlot(f));
        if (fieldsOf(rule).every((f) => got[f] === rule.criteria[f])) matches++;
      }
      processed++;
    },
    stats: () => ({ processed, matches }),
  };
}
