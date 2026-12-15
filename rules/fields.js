// Field names in rule criteria are 1-based: "f03" is the 3rd field, slot 2.

export function fieldSlot(name) {
  const m = /^f(\d+)$/.exec(name);
  if (!m) throw new Error(`invalid field name ${name}`);
  return Number(m[1]) - 1;
}

/** Every field a rule matches on. Fields a rule does not list are wildcards and are never read. */
export function fieldsOf(rule) {
  return Object.keys(rule.criteria ?? {});
}
