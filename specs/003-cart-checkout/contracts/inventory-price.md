# Contract: product price in Inventory (milestone B)

**Status**: **documented** (2026-12-01), by `ecommerce-inventory` US-05 Product price
(`ecommerce-inventory/README.md` "HTTP API", ADR 0008, and
`ecommerce-inventory/specs/005-product-price/contracts/products-api.md`). Milestone B is unblocked.
A-04 is resolved in [docs/api-assumptions.md](../../../docs/api-assumptions.md).

## What Inventory documents

README excerpt (2026-12-01):

> **`price` is a list price, and Orders does not check it.** Each product carries
> `"price": {"amount": 19.99, "currency": "EUR"}` (two decimals, always `EUR` today), or
> `"price": null` when it has no price yet; the field is always present. A client shows it and sends
> it as Orders' `items[].unitPrice`, but Orders records whatever `unitPrice` it receives
> (ADR 0008). Never invent a price for a product whose `price` is `null`.

On every product of `GET /products` `items[]` and `GET /products/{id}`:

| Field            | Type             | Notes                                                                    |
| ---------------- | ---------------- | ------------------------------------------------------------------------ |
| `price`          | object or `null` | always present; `null` when the product has no price yet                 |
| `price.amount`   | number           | `> 0`, at most `99999999.99`, two decimals as stored (`19.99`, `229.00`) |
| `price.currency` | string           | ISO 4217; always `EUR` today, but clients must read it, not assume it    |

Documented example: `{"id":"SKU-003","name":"USB-C Hub","availableQuantity":100,
"price":{"amount":19.99,"currency":"EUR"}}`; without a price:
`{"id":"SKU-LEGACY","name":"SKU-LEGACY","availableQuantity":3,"price":null}`.

The seeded products: `SKU-001` 24.99, `SKU-002` 89.90, `SKU-003` 19.99, `SKU-004` 229.00,
`SKU-005` 49.50, all `EUR`.

## How the web consumes it

- `productSchema` gains `price` as **optional and lenient** (a malformed `price` parses as
  `null`). A product with a missing or unusable price still parses, so one bad price never breaks
  the Shop.
- `priceOf(product): Money | null` in `shared/api/services/inventory.ts` is the only code that
  knows the field names. It returns `null` when the price is missing, not finite, not above 0, or
  in a currency `Intl.NumberFormat` does not support.
- A `null` price shows "Price unavailable" on the cart line and blocks Place order
  ("Some items have no price right now. Remove them to place your order.").
- The inventory contract test holds the README's priced example and an unusable price; the MSW
  and e2e fixtures carry the seeded prices.
- Showing the price in the Shop and on the product page is a follow-up to US-02, not part of US-03.
- A-13 stays open as a platform risk: Orders records the client's `unitPrice` without checking it.
