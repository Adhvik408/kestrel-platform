// order-service's handler for POST /orders: validates the order, prices it, and records it in the
// ledger. Downstream clients and the clock are passed in by the server, so the handler holds no
// connections or global state of its own.

import { validateOrder } from "./validate.js";

export async function handleOrder(request, { pricing, ledger, inventory, clock }) {
  const order = validateOrder(request);
  const quote = await pricing.quote(order);
  // Hold the stock before confirming, so we never confirm an order we cannot ship.
  await inventory.reserve(order.items);
  const entry = await ledger.confirm({ ...order, quoteId: quote.quoteId, total: quote.total });
  return {
    orderId: order.orderId,
    confirmationId: entry.confirmationId,
    total: quote.total,
    currency: order.currency,
    confirmedAt: clock.now(),
  };
}
