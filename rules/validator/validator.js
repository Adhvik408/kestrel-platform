// Rule validator: checks every rule file before it ships. Each rule may only name fields its template
// declares. With check_interpreter_inputs on, it also checks against the inputs the interpreter supplies.

import { fieldSlot, fieldsOf } from "../fields.js";

export function validateRules(rules, templates, { checkInterpreterInputs = false, interpreterInputs } = {}) {
  const rejected = [];
  const notes = [];
  for (const rule of rules) {
    const template = templates[rule.template];
    if (!template) {
      rejected.push(rule.rule_id);
      notes.push(`${rule.rule_id}: unknown template ${rule.template}`);
      continue;
    }
    const limit = checkInterpreterInputs && interpreterInputs != null ? Math.min(template.field_count, interpreterInputs) : template.field_count;
    const tooFar = fieldsOf(rule).filter((f) => fieldSlot(f) >= limit);
    if (tooFar.length) {
      rejected.push(rule.rule_id);
      notes.push(`${rule.rule_id}: fields ${tooFar.join(", ")} are beyond the ${limit} fields allowed`);
    }
  }
  return { checked: rules.length, rejected, notes };
}
