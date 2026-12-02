# Feature Specification: US-02 Catalog (product list and product detail)

**Feature Branch**: `feature/US-02-catalog`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "US-02 Catalog (product list and product detail). A visitor browses
the products from the Inventory service: a searchable, sortable list with clear stock states, and a
product detail page. Adding to the cart starts here with a small cart store; the cart screen and
checkout come in US-03." (full request in the `/speckit-specify` invocation: list, URL state,
detail, cart foundation, view model, four states, accessibility, performance, tests, docs,
non-goals, constraints and acceptance).

## Contract facts (verified 2026-12-01)

Read from `ecommerce-inventory/README.md`, `ecommerce-inventory/specs/004-products-api/contracts/products-api.md`
and `ecommerce-infra/gateway/dynamic/routes.yml`. These bound what the feature can show; they are
recorded in `docs/api-assumptions.md` by this story.

- Two read-only endpoints reach the browser through the gateway: the product list and one product
  by id. Both are **public**: no sign-in is needed to browse.
- A product has exactly three documented fields: an **id** (which is the SKU, for example
  `SKU-001`), a **name** and an **available quantity** (a snapshot; ordering is the authoritative
  check). There is **no price, no currency, no image, no category and no description**.
- The list is paged by the server (up to 200 products per request, default 50), always in product
  id order, with the catalog `total`. The server offers **no search, filter or sort**.
- An unknown product id answers "not found"; products with 0 available are listed.
- No request id header is documented for Inventory (existing assumption A-02).

## Clarifications

### Session 2026-12-01

- Q: Inventory documents no price or currency, but the request asks for a price on every product
  and "Price low to high" / "Price high to low" sorts. How should US-02 handle price? → A: No price
  in US-02. Cards and the detail page show no price; the sort offers Featured, Name A–Z and Name
  Z–A. Price display and price sorts arrive once a source documents a price (A-04 stays open; US-03
  checkout depends on it).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Browse the shop and see what is in stock (Priority: P1)

A visitor (signed in or not) opens the app at its home address and sees the Shop: a heading, the
products in a responsive grid, and for each product its placeholder plate, SKU, name and a stock
label that says in words whether it is in stock, nearly gone ("Only 3 left") or sold out. Sold-out
products are visibly dimmed and cannot be added.

**Why this priority**: Browsing the catalog is the entry point to every purchase; without it there
is nothing to add to a cart or order.

**Independent Test**: With the five seeded products available, open the Shop and verify all five
appear with the correct stock labels, and that SKU-005 shows "Sold out" with a disabled Add to cart
button.

**Acceptance Scenarios**:

1. **Given** the catalog has the five seeded products, **When** a visitor opens the Shop, **Then**
   all five appear in catalog order, each with its SKU, name and stock label, and a count "5
   products" is shown.
2. **Given** a product with 10 available, **When** it is shown, **Then** its label reads "In stock".
3. **Given** a product with 5 available (or any number from 1 to 5), **When** it is shown, **Then**
   its label reads "Only 5 left".
4. **Given** a product with 0 available, **When** it is shown, **Then** its label reads "Sold out",
   its plate is dimmed and its Add to cart button is disabled.
5. **Given** the catalog has no products at all, **When** a visitor opens the Shop, **Then** an
   empty state says the shop has no products yet, with no search controls implying results could
   be found.
6. **Given** the catalog takes longer than 300 ms to load, **When** the visitor waits, **Then** a
   skeleton shaped like the product grid is shown, and the page does not jump when products
   replace it.
7. **Given** the catalog cannot be loaded (server error, timeout or an unreadable answer), **When**
   the visitor opens the Shop, **Then** an error state says in plain words that products could not
   be loaded, offers Retry, and shows a request reference when one is available.

---

### User Story 2 - Find a product with search, filter and sort, and share the view (Priority: P1)

A visitor narrows the Shop with a search field (by name or SKU), an "In stock only" checkbox and a
sort select. The view is reflected in the page address, so reloading the page or sharing the link
shows the same results.

**Why this priority**: Search and stock filtering are part of the acceptance for this story and
make the list usable as the catalog grows.

**Independent Test**: Search "key", tick "In stock only", choose a sort, reload the page, and
verify the same controls and results are restored; copy the address into a new tab and see the
same view.

**Acceptance Scenarios**:

1. **Given** the Shop is showing all products, **When** the visitor types "mouse" in the search
   field, **Then** only products whose name or SKU contains "mouse" (ignoring case and surrounding
   spaces) are shown, and the result count announces the new number ("1 product").
2. **Given** a search is active, **When** the visitor reloads the page, **Then** the search field
   keeps the text and the same results are shown.
3. **Given** "In stock only" is ticked, **When** the list updates, **Then** sold-out products are
   hidden and products with an unknown availability are hidden too.
4. **Given** the visitor chooses a sort option, **When** the list updates, **Then** products are
   ordered accordingly, and "Featured" restores the catalog's own order.
5. **Given** no product matches the search and filter, **When** the list updates, **Then** an empty
   state reads "No products match your search" with a Clear filters action that resets search,
   filter, sort and page and returns focus to the search field.
6. **Given** an address with unknown or malformed filter values, **When** it is opened, **Then**
   those values fall back to their defaults without an error.
7. **Given** more matching products than fit on one page of results, **When** the list is shown,
   **Then** page controls appear, and the current page is part of the address.

---

### User Story 3 - See one product and choose a quantity (Priority: P2)

A visitor opens a product from the Shop and sees its detail page: name, SKU, stock state, a
quantity stepper limited to what is available, an Add to cart button and a link back to the Shop
that keeps the previous search and filters.

**Why this priority**: Needed for choosing more than one unit and for deep links to a product, but
the Shop alone already lets a visitor add products.

**Independent Test**: Open `/products/SKU-004`, verify name and "Only 5 left", that the stepper
cannot go above 5 or below 1, add 3 to the cart, follow the back link and see the Shop with the
previous filters.

**Acceptance Scenarios**:

1. **Given** a product with 5 available and none in the cart, **When** its detail page opens,
   **Then** the stepper starts at 1 and cannot exceed 5 or go below 1.
2. **Given** a product that is sold out, **When** its detail page opens, **Then** it reads "Sold
   out", the stepper and Add to cart are disabled.
3. **Given** an id that does not exist (for example `SKU-999`), **When** the detail page opens,
   **Then** a generic "Product not found" state is shown with a link back to the Shop, without
   repeating the id or any server detail.
4. **Given** the visitor came from a filtered Shop view, **When** they follow the back link, **Then**
   the Shop opens with the same search, filter, sort and page.
5. **Given** the product cannot be loaded for a reason other than not found, **When** the page
   opens, **Then** an error state with Retry is shown (not the not-found state).

---

### User Story 4 - Add to the cart and see the header count (Priority: P1)

From the Shop or the detail page, a visitor adds a product to their cart. A toast confirms "Added
to cart" with an Undo action, and the cart count in the header updates and is announced politely.
The cart keeps quantities within the known stock. The cart link leads to the existing cart
placeholder until US-03.

**Why this priority**: Adding to the cart is part of the acceptance and the bridge to checkout
(US-03).

**Independent Test**: Add SKU-001 from the Shop, verify the toast and that the header shows 1; press
Undo and verify it returns to 0; add SKU-004 five times and verify the count stops at 5 with a
message that all available units are in the cart.

**Acceptance Scenarios**:

1. **Given** an empty cart, **When** the visitor presses Add to cart on a product in stock, **Then**
   one unit is added, the header count shows 1, a polite announcement reports the new count, and a
   toast "Added to cart" with Undo appears for at least 5 seconds and can be dismissed.
2. **Given** the toast is showing, **When** the visitor presses Undo, **Then** the cart returns to
   exactly its state before that add, and the header count updates again.
3. **Given** the cart already holds all available units of a product, **When** the visitor tries to
   add more, **Then** nothing is added and the visitor is told that all available units are already
   in the cart (no "Added to cart" toast).
4. **Given** a quantity is set that exceeds the known stock, **When** it is applied, **Then** it is
   capped at the known stock; a quantity of 0 or less removes the line.
5. **Given** the visitor has items in the cart, **When** they reload the page or sign out, **Then**
   the cart is empty (kept in memory for the session only).
6. **Given** a visitor who is not signed in, **When** they follow the cart link, **Then** they are
   asked to sign in and come back to the cart afterwards, with their cart contents kept.

---

### Edge Cases

- **Unknown availability**: a product whose available quantity is not a whole number of zero or more
  shows a neutral "Availability unknown" label, cannot be added, and is excluded by "In stock only".
  A product missing its id, name or quantity makes the whole answer unreadable: error state, nothing
  partially shown.
- **Stale stock**: availability is a snapshot. A product shown as available may be rejected at
  ordering time; the catalog never promises stock. If a refreshed catalog shows less stock than the
  cart holds, the cart's cap uses the latest known stock the next time the line changes (cart
  reconciliation and messaging belong to US-03).
- **Large catalog**: the Shop loads at most the first 200 products (the server's maximum page). If
  the catalog total is larger, the Shop says it is showing the first 200 of N products, and search,
  filter and sort apply only to those (limit recorded in `docs/api-assumptions.md`).
- **Special characters in ids**: product ids are encoded in the address; an id the server refuses
  as malformed shows the same generic not-found state.
- **Search text**: very long input is accepted but capped at a sensible length (100 characters);
  only whitespace counts as no search.
- **Slow network and navigation**: leaving a page while its request is in flight cancels the
  request; a timed-out request shows the error state with Retry.
- **Rapid adds**: pressing Add to cart repeatedly never exceeds the stock cap; each add has its own
  undo, and the toast always undoes the most recent add.
- **Narrow screens**: from 360 px wide the grid falls to one column with no horizontal page scroll;
  controls stack and stay at least 44×44 px.
- **Name with no letters**: the placeholder plate still renders and the name is always shown as text.

## Requirements _(mandatory)_

### Functional Requirements

**Shop (product list)**

- **FR-001**: The Shop MUST be the app's home page, available without signing in, with a page
  heading, a labelled search field, an "In stock only" checkbox, a labelled sort select and the
  product grid.
- **FR-002**: Products MUST be shown as a list (list semantics) in a responsive grid whose columns
  fill the available width with a minimum card width of 210 px, down to one column at 360 px.
- **FR-003**: Each product MUST show its placeholder plate (decorative), SKU, name, stock label and
  an Add to cart button whose accessible name includes the product name. The product name links to
  its detail page.
- **FR-004**: Stock labels MUST be derived from the available quantity: more than 5 → "In stock";
  1 to 5 → "Only N left"; 0 → "Sold out" (plate dimmed, Add to cart disabled); anything else →
  "Availability unknown" (neutral, Add to cart disabled). Each state MUST use text plus colour plus
  icon, never colour alone.
- **FR-005**: The sort select MUST offer "Featured" (the catalog's own order, the default), "Name
  A–Z" and "Name Z–A" (case-insensitive, natural order for numbers in names). Ties keep catalog
  order.
- **FR-006**: Products MUST NOT show a price, and the sort MUST NOT offer price options, because no
  source documents a price or currency (A-04). No price, currency or placeholder price text is
  shown; adding price display and price sorts is deferred until a price is documented.
  _Superseded for display by US-03 T075 (2026-12-02): Inventory documents a price since US-05
  (A-04 resolved), so cards and the product page show it; price sorts are still not offered._
- **FR-007**: Search MUST match the product name or SKU, case-insensitive, ignoring surrounding
  spaces; "In stock only" MUST keep only products with a known quantity above 0. Search, filter and
  sort MUST be applied to the loaded products in the browser (the server offers none).
- **FR-008**: The result count MUST be shown and announced politely when it changes ("12
  products", "1 product"), without announcing on every keystroke more than once the input settles.
- **FR-009**: Search, "In stock only", sort and page MUST live in the page address so a view can be
  reloaded, shared and restored with the back button. Default values MUST NOT appear in the address;
  unknown values MUST fall back to defaults. Typing in search MUST NOT add a history entry per
  keystroke.
- **FR-010**: Results MUST be shown in pages of at most 24 products, with page controls only when
  there is more than one page; changing search, filter or sort MUST return to page 1.
- **FR-011**: The Shop MUST load the catalog with one request of up to 200 products and MUST tell
  the visitor when the catalog total exceeds what was loaded.

**Four states**

- **FR-012**: While loading, after 300 ms, the Shop MUST show a skeleton shaped like the grid that
  occupies the same space as the loaded content (no layout shift); before 300 ms nothing flashes.
- **FR-013**: The Shop MUST distinguish two empty states: an empty catalog ("No products yet", no
  filter action) and no matches ("No products match your search" with a Clear filters action).
- **FR-014**: The error state MUST say in plain words what went wrong, offer Retry, and show the
  request reference when the response carried one. Server errors, timeouts and unreadable answers
  MUST each lead to this state; the raw server message MUST NOT be shown.
- **FR-015**: An answer that does not match the documented product shape MUST be treated as an
  error as a whole (never partially shown) and reported through the app's logger without personal
  data.

**Product detail**

- **FR-016**: The detail page at `/products/{id}` MUST show the product name as the page heading,
  its SKU, its stock state (as FR-004), a labelled quantity stepper, an Add to cart button and a
  link back to the Shop that restores the Shop view the visitor came from (or the default Shop).
- **FR-017**: The stepper MUST range from 1 to the units still addable (available quantity minus
  units of that product already in the cart). When nothing more can be added, the stepper and Add
  to cart MUST be disabled with a visible reason ("Sold out", or "All available units are in your
  cart").
- **FR-018**: An unknown or refused product id MUST show a generic "Product not found" state with a
  link back to the Shop; it MUST NOT echo the id or server details. Other failures MUST use the
  error state with Retry.
- **FR-019**: The detail page MUST work as a deep link, for visitors who are not signed in too.

**Cart foundation**

- **FR-020**: A cart MUST hold lines (product id, name, quantity, last known available quantity)
  and support add, remove, set quantity and clear. It MUST be shared by the Shop, the detail page,
  the header and (in US-03) the cart and checkout screens.
- **FR-021**: Quantities MUST be capped by the last known available quantity; a set quantity of 0
  or less MUST remove the line; adding an item that cannot be added MUST leave the cart unchanged.
- **FR-022**: The cart MUST be kept in memory only: a reload, closing the tab or signing out empties
  it; navigating within the app, including signing in, keeps it. It MUST NOT be written to browser
  storage.
- **FR-023**: The header MUST show a cart link with the total number of units, visible on every
  page; changes MUST be announced politely ("Cart, 3 items").
- **FR-024**: A successful add MUST show a toast "Added to cart" that lasts at least 5 seconds, can
  be dismissed and offers Undo; Undo MUST restore the cart exactly as it was before that add.
- **FR-025**: The cart link MUST lead to the existing cart placeholder (sign-in required, with
  return to the cart) until US-03 replaces it.

**Reliability and data**

- **FR-026**: Catalog requests MUST have a timeout, be cancelled when the visitor leaves the page or
  the request is superseded, and only these safe reads may be retried automatically, a limited
  number of times; a not-found answer MUST NOT be retried.
- **FR-027**: Loaded catalog data MUST be reused for a short time (about a minute) when returning to
  the Shop or opening a detail page, without blocking on a new request, while showing fresh data
  once it arrives.
- **FR-028**: Catalog requests MUST NOT require or send a session, and MUST NOT trigger the
  signed-out flow if they fail.

**Accessibility and layout**

- **FR-029**: Every control MUST have a visible label; focus order MUST follow the visual order
  (heading, search, filter, sort, results, page controls); all actions MUST work by keyboard with
  visible focus; targets MUST be at least 44×44 px.
- **FR-030**: The Shop and detail page MUST pass automated accessibility checks with no serious or
  critical violations, have one page heading each, and work from 360 px wide without horizontal
  scroll.

**Performance**

- **FR-031**: The Shop and the detail page MUST each load as separately loaded parts of the app,
  within the existing size budgets; no product images are loaded (placeholder plates only).

**Documentation**

- **FR-032**: `docs/api-assumptions.md` MUST record the catalog facts and limits: public access,
  the three product fields, the id serving as SKU, the absence of price, currency and images (A-04
  updated: the Shop shows no price and no price sort until it is resolved), the
  200-product loading limit with client-side search/filter/sort, and that Inventory documents no
  request id. The README feature list MUST mention the catalog and cart foundation;
  `docs/design-system.md` and the styleguide change only if a primitive is added or changed.

### Key Entities

- **Product**: an item in the catalog. Id (also its SKU, case-sensitive), name, available
  quantity (a snapshot that can change). No price, currency, image or category is documented.
- **Stock state**: derived from the available quantity: in stock (> 5), low stock (1–5, "Only N
  left"), sold out (0), unknown (anything else).
- **Shop view**: the visitor's search text, "In stock only" flag, sort option and page, all held in
  the page address.
- **Cart line**: product id, name, quantity, last known available quantity. The cart is the set of
  lines; its count is the sum of quantities.
- **Last add**: the cart state just before the most recent add, kept for Undo while its toast is
  shown.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: With the stack running, the Shop shows all 5 seeded products, and SKU-005 appears as
  "Sold out" with a disabled Add to cart button.
- **SC-002**: A search, filter and sort chosen by a visitor survive a page reload and a shared link
  in 100% of tested combinations.
- **SC-003**: Adding a product updates the header count and its announcement within 100 ms of the
  press, and Undo restores the previous count.
- **SC-004**: The cart never holds more units of a product than its last known available quantity,
  in every tested sequence of add, set quantity and undo.
- **SC-005**: An unknown product id shows the not-found state, with no id or server detail on
  screen.
- **SC-006**: Each of the four states (loading, empty — both kinds —, error, success) is reachable
  and verified for the Shop, and loading, not-found, error and success for the detail page.
- **SC-007**: Accessibility checks report zero serious or critical issues on the Shop, detail and
  not-found states; layout shift on the Shop stays at or below 0.1, and the Shop is usable at 360 px
  wide.
- **SC-008**: A keyboard-only visitor can search, filter, add a product to the cart and reach the
  cart link without a pointer.
- **SC-009**: The project's full quality gate passes, including the size budgets and the end-to-end
  flow "search, filter, add to cart, see the count in the header".

## Assumptions

- **Public catalog**: browsing (Shop and detail) needs no sign-in, because Inventory's catalog is
  documented as public and unauthenticated. The cart page itself stays behind sign-in as built in
  US-01.
- **SKU is the id**: the "SKU" shown on each product is its id; there is no separate SKU field.
- **No price** (clarified): price display and price sorts are deferred until a price source is
  documented; the name sorts replace them.
- **Featured** means the catalog's own order (product id ascending), since no ranking is documented.
- **Low-stock threshold** is 5 (inclusive), as requested; above 5 is "In stock".
- **Page size** for the Shop results is 24 (constitution: lists beyond 100 items must be paginated).
- **Loading limit** is one request of 200 products (the server's maximum); 5 products exist today,
  so loading more pages is deferred until the catalog grows.
- **Reuse window** for loaded catalog data is about one minute; availability is a snapshot anyway.
- **Cart scope**: one cart per browser tab, in memory, emptied on reload and on sign-out (a shared
  device should not leak one person's cart to the next). Signing in keeps the cart.
- **Cart ownership**: because the header (app shell), the catalog and the future cart and checkout
  features all use the cart, it lives in the shared layer, as the constitution requires for state
  used by more than one feature. It holds only what the visitor chose, not copies of server data
  beyond the name and last known stock needed to label and cap lines.
- **Undo** applies to the most recent add only, while its toast is visible.
- **Request reference**: Inventory documents no request id (A-02); the error state shows one only
  if a response carries it.
- **No categories, tags, images, descriptions or admin editing** (non-goals; not in the API).
- **Dependencies**: the gateway route for the catalog (already present), the existing cart
  placeholder page, header, toast, quantity stepper, product plate and state primitives from US-01.
