// Rules rig: publishes the repo's rule set through the content pipeline (validator included), then
// feeds a stream of events to the interpreter with the shipped rules. Reports what each stage did;
// any error a component throws is reported as that component's error.

import fixture from "./fixtures/rules.json";
import templates from "../rules/templates.json";
import rules from "../rules/content/rules.json";
import validatorConfig from "../rules/validator/config.json";
import interpreterConfig from "../rules/interpreter/config.json";
import { publish } from "../rules/pipeline/pipeline.js";
import { createInterpreter } from "../rules/interpreter/interpreter.js";
import { random } from "premortem:runtime";

// The sandbox's own limits (out of memory, call stack too deep) surface as InternalError: they are not
// a component's error, so let them through to the harness.
const own = (e) => {
  if (e && e.name === "InternalError") throw e;
  return { message: e instanceof Error ? e.message : String(e) };
};

/** Field slot -> the values rules look for in that field. */
function valuesByField(ruleList) {
  const out = [];
  for (const rule of ruleList) {
    for (const [field, value] of Object.entries(rule.criteria ?? {})) {
      const m = /^f(\d+)$/.exec(field);
      if (!m) continue;
      const slot = Number(m[1]) - 1;
      (out[slot] ??= []).includes(value) || out[slot].push(value);
    }
  }
  return out;
}

export default function probe({ events }) {
  const metrics = { rules_checked: 0, rules_rejected: 0, rules_shipped: 0, events_processed: 0, matches: 0 };
  const errors = [];
  let shipped = [];
  try {
    const out = publish({ candidate: rules, current: fixture.previously_shipped, templates, validatorConfig, interpreterInputs: interpreterConfig.inputs_supplied });
    metrics.rules_checked = out.report.checked;
    metrics.rules_rejected = out.report.rejected.length;
    shipped = out.shipped;
    metrics.rules_shipped = shipped.length;
  } catch (e) {
    errors.push({ name: "content-pipeline", ...own(e) });
  }
  const interpreter = createInterpreter(shipped, interpreterConfig);
  // Event traffic: each field sometimes carries a value some rule looks for in that field (so rules do
  // match), otherwise a value no rule names.
  const targeted = valuesByField([...fixture.previously_shipped, ...rules]);
  const pick = (list) => list[Math.floor(random() * list.length)];
  try {
    for (let e = 0; e < events; e++) {
      const values = Array.from({ length: fixture.event_fields }, (_, i) => {
        const known = targeted[i];
        return known && random() < fixture.targeted_value_rate ? pick(known) : `v${e}-${i}-${Math.floor(random() * 1000)}`;
      });
      interpreter.process(values);
    }
  } catch (e) {
    errors.push({ name: "content-interpreter", ...own(e) });
  }
  const s = interpreter.stats();
  metrics.events_processed = s.processed;
  metrics.matches = s.matches;
  return { metrics, errors };
}
