// Local checks on an incoming order, done before order-service spends any downstream calls on it.
// A rejected order throws OrderRejected; the gateway turns its status into the client response.

const CURRENCIES = new Set(["USD", "EUR", "GBP", "AUD"]);
const SKU = /^[A-Z]{3}-\d{4}$/;
const MAX_LINES = 20;
const MAX_QUANTITY = 20;

export class OrderRejected extends Error {
  constructor(message) {
    super(message);
    this.name = "OrderRejected";
    this.status = 422;
  }
}

function requireString(value, field) {
  if (typeof value !== "string" || value.length === 0) throw new OrderRejected(`${field} is required`);
  return value;
}

/** Returns a normalised copy of the order: only the fields order-service uses. */
export function validateOrder(request) {
  if (!request || typeof request !== "object") throw new OrderRejected("order must be a JSON object");
  const orderId = requireString(request.orderId, "orderId");
  const customerId = requireString(request.customerId, "customerId");
  const currency = requireString(request.currency, "currency");
  if (!CURRENCIES.has(currency)) throw new OrderRejected(`unsupported currency ${currency}`);

  const { items } = request;
  if (!Array.isArray(items) || items.length === 0) throw new OrderRejected("order has no items");
  if (items.length > MAX_LINES) throw new OrderRejected(`order has ${items.length} lines; the limit is ${MAX_LINES}`);
  const lines = items.map((item) => {
    if (!item || typeof item.sku !== "string" || !SKU.test(item.sku)) throw new OrderRejected(`bad sku ${item && item.sku}`);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY) {
      throw new OrderRejected(`quantity for ${item.sku} must be a whole number from 1 to ${MAX_QUANTITY}`);
    }
    return { sku: item.sku, quantity: item.quantity };
  });
  return { orderId, customerId, currency, items: lines };
}
