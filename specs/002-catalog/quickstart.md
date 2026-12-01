# Quickstart: validating US-02 Catalog

How to prove the feature works. Behaviour details live in [contracts/ui.md](contracts/ui.md) and
[data-model.md](data-model.md); this guide only lists what to run and what to expect.

## Prerequisites

- Node from `.nvmrc`, `npm ci` done.
- For the manual run: the `ecommerce-infra` stack up (gateway on `http://localhost:8090`) with
  Inventory seeded with the five sample products (local profile: SKU-001 … SKU-005).

## 1. Automated gate (no backend needed)

```bash
npm run check   # lint → format:check → typecheck → test:coverage → build (budgets)
npm run e2e     # Playwright against the production build, Inventory mocked with page.route
```

Expected:

- All five gate steps pass with zero warnings; coverage ≥ 80% on `src/features` and `src/shared`.
- The build report lists the catalog pages as a lazy chunk ≤ 100 kB gzipped and the initial
  bundle ≤ 200 kB gzipped.
- `e2e/catalog.spec.ts` passes: search "mouse" → 1 product; tick "In stock only" → SKU-005 hidden;
  add SKU-001 → toast "Added to cart" and header "Cart, 1 item"; Undo → count gone; reload keeps
  `?q=…&stock=in`; `/products/SKU-999` → "Product not found"; axe reports no serious or critical
  issues on Shop, detail and not found; at 360 px `scrollWidth ≤ clientWidth`.
- `e2e/auth.spec.ts` still passes (the header cart link is now visible when signed out).

Focused runs while developing:

```bash
npx vitest run src/shared/lib/cart.test.ts src/shared/lib/stock.test.ts
npx vitest run src/features/catalog
npx vitest run src/shared/api/services/inventory.contract.test.ts
```

## 2. Manual check against the real stack (SC-001 … SC-008)

```bash
npm run dev     # http://localhost:5173, /api proxied to the gateway
```

| #   | Do                                                                               | Expect                                                                                                                      |
| --- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | Open `/` signed out                                                              | "Shop", "5 products", five cards in id order; SKU-004 "Only 5 left"; SKU-005 "Sold out", dimmed, button disabled            |
| 2   | Type `key`                                                                       | After the input settles: "1 product" (Mechanical Keyboard); address `/?q=key`; back button does not step through keystrokes |
| 3   | Tick "In stock only", choose "Name Z–A", reload                                  | Same controls and results after reload; open the address in a new tab → same view                                           |
| 4   | Type `zzz`                                                                       | "No products match your search"; "Clear filters" resets everything, address `/`, focus in search                            |
| 5   | Open `/?sort=price&page=abc&stock=yes`                                           | Default Shop, address rewritten to `/`, no error                                                                            |
| 6   | Add Wireless Mouse                                                               | Toast "Added to cart · 1 × Wireless Mouse" with Undo (≥ 5 s); header cart shows 1; screen reader hears the count            |
| 7   | Press Undo                                                                       | Header count disappears                                                                                                     |
| 8   | Open 27-inch Monitor from a filtered Shop, set quantity 5 (cannot go above), add | Count 5; stepper and button disabled, "All available units are in your cart."; "Back to shop" restores the filters          |
| 9   | Press Add to cart on the Monitor card in the Shop                                | Neutral toast "All available units of 27-inch Monitor are in your cart"; count unchanged                                    |
| 10  | Open `/products/SKU-999` and `/products/a%2Fb`                                   | "Product not found" with a link back; no id or server text on screen                                                        |
| 11  | Click the cart icon signed out, sign in                                          | Sign-in, then `/cart`; header count unchanged                                                                               |
| 12  | Sign out; then add an item and reload                                            | Count gone after sign-out; gone after reload                                                                                |
| 13  | Stop Inventory (`docker compose stop inventory`) and reload `/`                  | After retries: "Products couldn't be loaded" with "Try again"; start it again and press Try again → products                |
| 14  | DevTools: throttle to Slow 3G, reload                                            | Nothing for 300 ms, then a card skeleton; products replace it without the page jumping                                      |
| 15  | Keyboard only from the address bar                                               | Tab reaches search, checkbox, sort, cards' links and buttons, pagination, cart link, all with visible focus                 |
| 16  | Width 360 px                                                                     | One column, toolbar stacked, no horizontal scroll                                                                           |

Network tab during 1–10: only `GET /api/inventory/products?limit=200&offset=0` and
`GET /api/inventory/products/{id}`, never an `Authorization` header on them, and no second list
request when returning to the Shop within a minute.

## 3. Paging and truncation (component tests cover these; optional manual check)

With a mocked catalog of 30 products (`catalogFixture` in `src/shared/test/handlers/inventory.ts`):
page 2 shows 6 products and `?page=2`; changing the sort returns to page 1. With `total: 250`
the note "Showing the first 200 of 250 products" appears.

## 4. Documentation check

- `docs/api-assumptions.md`: A-04 updated (no price shown, no price sort), A-12 (catalog loading
  limit and client-side search) added, sources dated 2026-12-01.
- `docs/design-system.md` and `/styleguide`: `StockBadge`, `Pagination`, toast action,
  `ProductPlate` dimmed, header cart, `grid-products`.
- `README.md` feature list mentions the catalog and the cart foundation; `src/features/README.md`
  lists `catalog`.
