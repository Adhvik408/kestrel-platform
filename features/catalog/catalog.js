// Metadata catalog: the columns of every table across databases, plus per-principal read grants.
//
// Grants use a small SQL dialect, one statement per line:
//   GRANT SELECT ON <db>.* TO <principal>;
//   REVOKE SELECT ON <db>.* FROM <principal>;
// Blank lines and `--` comments are ignored; anything else is rejected, so a grants file cannot do
// something unexpected.

const NAME = "[a-z][a-z0-9_]*";
const STATEMENT = new RegExp(`^(GRANT|REVOKE)\\s+SELECT\\s+ON\\s+(${NAME})\\.\\*\\s+(?:TO|FROM)\\s+(${NAME})\\s*;?$`, "i");
const PRINCIPAL = new RegExp(`^${NAME}$`);

function parse(sqlText) {
  const statements = [];
  for (const raw of String(sqlText).split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("--")) continue;
    const match = STATEMENT.exec(line);
    if (!match) throw new Error(`unsupported statement: ${line}`);
    statements.push({ line, verb: match[1].toUpperCase(), db: match[2], principal: match[3] });
  }
  return statements;
}

/** databases: { [db]: { [table]: [{ name, type }] } } */
export function createCatalog({ databases }) {
  const grants = new Map(); // principal -> Set of databases
  const databasesFor = (principal) => Object.keys(databases).filter((db) => grants.get(principal)?.has(db));

  return {
    /** Applies a grants file atomically and returns the statements applied, in order. */
    applyGrants(sqlText) {
      const statements = parse(sqlText);
      for (const { verb, db, principal } of statements) {
        if (!grants.has(principal)) grants.set(principal, new Set());
        if (verb === "GRANT") grants.get(principal).add(db);
        else grants.get(principal).delete(db);
      }
      return statements.map((s) => s.line);
    },

    /** Databases the principal may read, in catalog order. */
    databasesFor,

    /** Columns of `table` in every database the principal may read, ordered by name. */
    columnsVisibleTo(principal, table) {
      if (!PRINCIPAL.test(principal)) throw new Error(`invalid principal: ${principal}`);
      const rows = [];
      for (const db of databasesFor(principal)) {
        for (const { name, type } of databases[db][table] ?? []) rows.push({ db, name, type });
      }
      return rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },
  };
}
