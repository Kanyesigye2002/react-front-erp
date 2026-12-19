# Product Categories Modal & Complements Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the complete Product Categories modal + Product Complements module end-to-end as designed in `docs/superpowers/specs/2026-12-19-product-categories-and-complements-design.md`: Firestore collections & rules, rules engine with TDD, Admin UI in `/dashboard/products/`, Storefront fullscreen modal selector on `/p/:slug`, Cart/Checkout integration, authoritative backend validation in `functions/online-orders.js`, and Kanban/Receipt display.

**Architecture:** Tenant-scoped Firestore collections `productCategories` and `complementGroups` (linked to products via `productIds[]`) backed by a pure shared rules engine (`complement-rules.ts`). Admin manages categories via modal inside `product-form.tsx` and complements via a dedicated `Complementos` tab + `@dnd-kit` sortable Drawer in `product-list-view.tsx`. Storefront cart uses composite `lineKey` (`productId + complements + notes`) and `placeOnlineOrder` validates group rules and computes authoritative prices on the server.

**Tech Stack:** React 18, TypeScript (strict), MUI 5, `@dnd-kit/core`, `@dnd-kit/sortable`, Zod, Vitest, Firebase Firestore/Storage/Functions v2, i18next (`pt`/`en`/`es`).

## Global Constraints

- Auth is always Firebase (`CONFIG.auth.method = 'firebase'`).
- Firestore collections/fields in English (`productCategories`, `complementGroups`, `pricingMode`, `uniformPrice`, `allowMultiple`, `minSelections`, `maxSelections`, `allowRepeat`, `productIds`, `complements`, `baseUnitPrice`).
- New UI keys added to `src/locales/langs/{pt,en,es}/common.json` (PT-BR default).
- Every `.ts`/`.tsx` edit MUST pass:
  1. `./node_modules/.bin/eslint --fix <files>`
  2. `./node_modules/.bin/eslint --max-warnings=0 <files>`
  3. `./node_modules/.bin/tsc --noEmit`
- Strict import ordering (`perfectionist/sort-imports` + `sort-named-imports` asc by line-length) and `import type`.

---

### Task 1: Shared Complements Rules Engine (TDD), Firestore APIs, and `firestore.rules`

**Files:**
- Create: `src/sections/inventory/product/complement-rules.ts`
- Test: `src/sections/inventory/product/__tests__/complement-rules.test.ts`
- Create: `src/api/firestore/product-categories.ts`
- Create: `src/api/firestore/product-complements.ts`
- Modify: `firestore.rules`

- [ ] **Step 1:** Write failing unit tests in `src/sections/inventory/product/__tests__/complement-rules.test.ts` covering `getEffectiveOptionPrice`, `normalizeComplementGroupRules`, `formatComplementRuleSummary`, `validateGroupSelection`, and `buildCartLineKey`.
- [ ] **Step 2:** Run `npx vitest run src/sections/inventory/product/__tests__/complement-rules.test.ts` and verify failure.
- [ ] **Step 3:** Implement `src/sections/inventory/product/complement-rules.ts` and verify all tests PASS.
- [ ] **Step 4:** Create `src/api/firestore/product-categories.ts` (`listProductCategories`, `createProductCategory`, `updateProductCategory`, `deleteProductCategory`) and `src/api/firestore/product-complements.ts` (`listComplementGroups`, `createComplementGroup`, `updateComplementGroup`, `deleteComplementGroup`, `syncProductComplementLinks`).
- [ ] **Step 5:** Add `productCategories` and `complementGroups` match blocks in `firestore.rules` mirroring `products` RBAC (`read: products|pos|tables`, `write: products`).
- [ ] **Step 6:** Run `eslint --fix`, `eslint --max-warnings=0`, `tsc --noEmit`, `vitest run` and commit.

---

### Task 2: Categories Modal (`+ Nova categoria`) & Complement Links in `product-form.tsx`

**Files:**
- Create: `src/sections/inventory/product/product-category-manager-dialog.tsx`
- Modify: `src/sections/inventory/product/product-form.tsx`

- [ ] **Step 1:** Create `ProductCategoryManagerDialog` allowing create (deduplicated case-insensitive, auto-selects newly created category), inline rename, and delete of custom categories in `productCategories`.
- [ ] **Step 2:** Update `product-form.tsx`:
  - Fetch enterprise `productCategories` + existing product categories + default `PRODUCT_CATEGORIES` and merge deduplicated into the `Categoria` `<Field.Select>`.
  - Add `+ Nova categoria` button next to `Categoria` opening `ProductCategoryManagerDialog` and setting `setValue('category', created.name)` on creation.
  - Add collapsible `Complementos vinculados` section listing enterprise `complementGroups` with search + checkboxes, calling `syncProductComplementLinks(enterpriseId, productId, selectedGroupIds)` on save.
- [ ] **Step 3:** Run `eslint --fix`, `eslint --max-warnings=0`, `tsc --noEmit` and commit.

---

### Task 3: Complements Tab & Sortable Drawer in `/dashboard/products/`

**Files:**
- Create: `src/sections/inventory/product/complement-form-drawer.tsx`
- Create: `src/sections/inventory/product/complement-list-panel.tsx`
- Modify: `src/sections/inventory/product/view/product-list-view.tsx`

- [ ] **Step 1:** Create `ComplementFormDrawer` (`anchor="right"`, responsive width) with:
  - Name + Delivery status (`Ativo` / `Pausado`).
  - Pricing mode (`Preço por opção` vs `Mesmo preço` with uniform price field).
  - `@dnd-kit/core` + `@dnd-kit/sortable` drag-and-drop & keyboard reorderable options list (name, price, status, delete, expandable `Mais detalhes` with short description + Storage image upload/URL) + `+ Nova opção`.
  - Rules switches (`Obrigatório`, `Mais de uma opção` + `Mínimo`/`Máximo`, `Repetir a mesma opção`) + live `formatComplementRuleSummary` preview text.
  - `Produtos onde aparece`: search products by name to associate + linked products list with `Remover`.
- [ ] **Step 2:** Create `ComplementListPanel` with search (`Buscar complemento ou opção`), inline active/paused `Switch`, options preview, rule badge, linked products count, duplicate/delete actions, and `+ Novo complemento`.
- [ ] **Step 3:** Add top tabs `Produtos` | `Complementos` to `ProductListView`.
- [ ] **Step 4:** Run `eslint --fix`, `eslint --max-warnings=0`, `tsc --noEmit` and commit.

---

### Task 4: Backend Cloud Functions (`getPublicStorefront` & `placeOnlineOrder`) and `online-orders.ts`

**Files:**
- Modify: `functions/online-orders.js`
- Modify: `src/api/firestore/online-orders.ts`

- [ ] **Step 1:** Update `functions/online-orders.js`:
  - In `getPublicStorefront`, query active `complementGroups`, keep only active `options`, sort by `sortOrder`, and return `complementGroups` in response.
  - In `placeOnlineOrder`, accept `complements?: Array<{ groupId, optionId, qty }>` per item; load linked active `complementGroups` for each product; validate required/min/max/allowRepeat on server; compute authoritative option prices (`uniformPrice` vs `option.price`); add complement total to item `unitPrice` and persist `baseUnitPrice` and `complements` on `onlineOrders/{orderId}` items (and return them in `mapPublicOrderSummary`).
- [ ] **Step 2:** Update `src/api/firestore/online-orders.ts` types and `mapOnlineOrderItem` with `SelectedProductComplement`, `PublicStorefrontComplementGroup`, `PublicStorefront.complementGroups`, `OnlineOrderItem.complements`, `OnlineOrderItem.baseUnitPrice`, and `PlaceOnlineOrderInput.items[].complements`.
- [ ] **Step 3:** Run `node --check functions/online-orders.js`, `eslint --fix`, `eslint --max-warnings=0`, `tsc --noEmit` and commit.

---

### Task 5: Storefront Modal Complements Selector, Cart `lineKey`, and Checkout Integration

**Files:**
- Modify: `src/sections/public-store/public-cart-context.tsx`
- Create: `src/sections/public-store/product-complements-selector.tsx`
- Modify: `src/sections/public-store/view/public-storefront-view.tsx`
- Modify: `src/sections/public-store/checkout/checkout-step-bag.tsx`
- Modify: `src/sections/public-store/checkout/checkout-step-summary.tsx`
- Modify: `src/sections/public-store/view/public-checkout-view.tsx`

- [ ] **Step 1:** Update `PublicCartLine` with `lineKey`, `baseUnitPrice`, `complements?: SelectedProductComplement[]` using `buildCartLineKey`. Keep `updateQty`, `removeLine`, `updateLine` working by `lineKey` (with fallback by `productId`).
- [ ] **Step 2:** Create `ProductComplementsSelector`: internal search input (`Pesquisar`), group headers with rule chip + live `selected / max` counter, option rows with optional 56x56 thumbnail, description, `+R$ X,XX` (or `Grátis`), and `+` / `[- qty +]` / radio controls respecting `allowMultiple`, `allowRepeat`, and `maxSelections`.
- [ ] **Step 3:** Integrate `ProductComplementsSelector` into `public-storefront-view.tsx` fullscreen modal: show `"A partir de {price}"` when product has complement groups, compute dynamic total `(basePrice + complementsSum) * qty`, disable CTA when required groups are incomplete (with clear missing indicator), and sum total qty per `productId` on storefront card badges.
- [ ] **Step 4:** Display selected complements per item in `checkout-step-bag.tsx` and `checkout-step-summary.tsx`, operate bag controls by `lineKey`, and pass `complements` to `placeOnlineOrderCf` in `public-checkout-view.tsx`.
- [ ] **Step 5:** Run `eslint --fix`, `eslint --max-warnings=0`, `tsc --noEmit` and commit.

---

### Task 6: Kanban / Drawer / Receipt Complements Display, i18n (`pt|en|es`), Final Review & Firebase Deploy

**Files:**
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-card.tsx`
- Modify: `src/sections/pos/online-order-kanban/online-order-details-drawer.tsx`
- Modify: `src/sections/pos/receipt-dialog.tsx`
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`

- [ ] **Step 1:** Render selected `item.complements` cleanly below each product item in Kanban card, Order Details Drawer, and Receipt print dialog.
- [ ] **Step 2:** Add i18n keys for Categories & Complements in `pt`, `en`, and `es` `common.json`.
- [ ] **Step 3:** Run full verification gate (`eslint --max-warnings=0`, `tsc --noEmit`, `vitest run`, `node --check functions/online-orders.js`) and commit.
- [ ] **Step 4:** Deploy `firestore.rules` and Cloud Functions (`getPublicStorefront`, `placeOnlineOrder`) to `checkout-shop-b5bb3`.
