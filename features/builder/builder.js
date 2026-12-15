// Feature builder: reads the column metadata of one table from the catalog, as its service principal,
// and turns it into the feature file the edge loads.

/**
 * Returns { version: 1, table, entries: [{ name, type }] }, one entry per catalog row.
 * With collapseSameName, rows that share a column name become one entry.
 */
export function buildFeatureFile({ catalog, principal, table, collapseSameName = false }) {
  const rows = catalog.columnsVisibleTo(principal, table);
  let entries = rows.map(({ name, type }) => ({ name, type }));
  if (collapseSameName) entries = [...new Map(entries.map((e) => [e.name, e])).values()];
  return { version: 1, table, entries };
}
