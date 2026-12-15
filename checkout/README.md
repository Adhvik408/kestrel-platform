# Checkout

Checkout takes a storefront order from the client and turns it into a confirmed order.

- `gateway/`: the api-gateway route for `POST /orders`. It forwards each order to order-service and
  waits `timeout_ms` for an answer; if none comes it sends the order again, up to `max_retries` more
  times, and then answers the client with a 504 (`gateway/config.json`).
- `orders/`: order-service. `server.js` runs a fixed pool of `workers` (`orders/config.json`) with a
  first-in, first-out queue in front of it. `handler.js` validates the order locally (`validate.js`),
  gets a quote from pricing-service and records the order with ledger-service.

Services take their clock, timers and downstream clients as arguments and keep no global state.
