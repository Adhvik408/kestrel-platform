// Client traffic for a load run: Poisson arrivals at `rps` for `durationS` seconds, and an order body
// for each arrival drawn from the catalog fixture. Uses only the run's seeded random.

/** Arrival times in ms from the start of the run, exponential gaps with mean 1000 / rps. */
export function poissonArrivals({ rps, durationS, random }) {
  if (!(rps > 0) || !(durationS > 0)) return [];
  const out = [];
  const end = durationS * 1000;
  let t = 0;
  for (;;) {
    t += (-Math.log(1 - random()) * 1000) / rps;
    if (t >= end) return out;
    out.push(t);
  }
}

/** One client order: 1 to `max_lines` lines of catalog SKUs. */
export function makeOrder(i, { catalog, random }) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const lines = 1 + Math.floor(random() * catalog.max_lines);
  const items = [];
  for (let k = 0; k < lines; k++) items.push({ sku: pick(catalog.skus).sku, quantity: 1 + Math.floor(random() * catalog.max_quantity) });
  return {
    orderId: `o-${String(i + 1).padStart(5, "0")}`,
    customerId: `cu-${1000 + Math.floor(random() * catalog.customers)}`,
    currency: pick(catalog.currencies),
    items,
  };
}
