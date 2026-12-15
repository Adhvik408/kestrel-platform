// Edge loader: loads the feature file into a fixed table of slots allocated once at startup, so serving
// never allocates. A file that does not fit is refused rather than truncated.

/** Returns { loaded, slots }; throws when the file has more entries than max_features. */
export function loadFeatureFile(file, config) {
  const max = maxFeatures(config);
  const entries = file.entries;
  if (!Array.isArray(entries)) throw new Error("feature file has no entries list");

  // Sealed, so the table cannot grow past the slots allocated here.
  const slots = Object.seal(new Array(max).fill(null));
  if (entries.length > slots.length) {
    throw new Error(`feature file has ${entries.length} entries but the loader preallocates ${slots.length} slots; refusing to start`);
  }
  entries.forEach(({ name, type }, i) => {
    slots[i] = { name, type };
  });
  return { loaded: entries.length, slots };
}

/** max_features from the edge config. */
function maxFeatures({ max_features }) {
  if (!Number.isInteger(max_features) || max_features < 0) {
    throw new Error(`features/edge/config.json: max_features must be a non-negative integer, got ${JSON.stringify(max_features)}`);
  }
  return max_features;
}
