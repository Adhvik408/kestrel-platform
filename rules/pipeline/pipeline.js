// Content pipeline: validates a rule set and ships it to the interpreter. A rule set ships only when
// every rule is valid; otherwise the previously shipped set stays in place.

import { validateRules } from "../validator/validator.js";

export function publish({ candidate, current, templates, validatorConfig, interpreterInputs }) {
  const report = validateRules(candidate, templates, {
    checkInterpreterInputs: validatorConfig.check_interpreter_inputs === true,
    interpreterInputs,
  });
  const ok = report.rejected.length === 0;
  return { shipped: ok ? candidate : current, heldBack: !ok, report };
}
