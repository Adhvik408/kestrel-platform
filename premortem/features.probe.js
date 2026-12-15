// Feature pipeline rig: builds a catalog environment from the fixture, applies the repo's grants, and
// wires catalog -> feature builder -> edge loader with the repo's own config. Reports what each stage
// produced, plus the edge's configured max_features; any error a component throws is reported as that
// component's error.

import fixture from "./fixtures/features.json";
import grantsSql from "../features/catalog/grants.sql";
import builderConfig from "../features/builder/config.json";
import edgeConfig from "../features/edge/config.json";
import { createCatalog } from "../features/catalog/catalog.js";
import { buildFeatureFile } from "../features/builder/builder.js";
import { loadFeatureFile } from "../features/edge/loader.js";

const pad = (i) => String(i).padStart(3, "0");

/** { [db]: { [table]: [{ name, type }] } }: every database holds `fixture.table` with `columns` columns. */
function environment(columns) {
  const databases = {};
  for (const db of fixture.databases) {
    const tables = { [fixture.table]: [] };
    for (let i = 0; i < columns; i++) {
      tables[fixture.table].push({ name: `${fixture.column_prefix}${pad(i)}`, type: fixture.types[i % fixture.types.length] });
    }
    for (const [table, n] of Object.entries(fixture.other_tables[db] ?? {})) {
      tables[table] = Array.from({ length: n }, (_, i) => ({ name: `c_${pad(i)}`, type: fixture.types[i % fixture.types.length] }));
    }
    databases[db] = tables;
  }
  return databases;
}

export default function probe({ feature_columns }) {
  const metrics = { rows_visible: 0, entries: 0, file_bytes: 0, loaded_entries: 0, max_features: edgeConfig.max_features };
  const errors = [];
  const stage = (name, fn) => {
    try {
      return fn();
    } catch (e) {
      // The sandbox's own limits (out of memory, call stack too deep) surface as InternalError: they are
      // not a component's error, so let them through to the harness.
      if (e && e.name === "InternalError") throw e;
      errors.push({ name, message: e instanceof Error ? e.message : String(e) });
      return null;
    }
  };

  const catalog = stage("catalog", () => {
    const c = createCatalog({ databases: environment(feature_columns) });
    c.applyGrants(grantsSql);
    return c;
  });
  const { principal, table, collapse_same_name } = builderConfig;
  const file =
    catalog &&
    stage("feature-builder", () => {
      metrics.rows_visible = catalog.columnsVisibleTo(principal, table).length;
      return buildFeatureFile({ catalog, principal, table, collapseSameName: collapse_same_name });
    });
  if (file) {
    metrics.entries = file.entries.length;
    metrics.file_bytes = JSON.stringify(file).length;
    const edge = stage("edge-loader", () => loadFeatureFile(file, edgeConfig));
    if (edge) metrics.loaded_entries = edge.loaded;
  }
  return { metrics, errors };
}
