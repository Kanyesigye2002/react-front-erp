# Design: PDV Checkout UX — bipar, carrinho, desconto linha, pagamento, focus mode

**Date:** 2026-12-01  
**Status:** Approved (awaiting user review of this file)  
**Route:** `/dashboard/pos` (`PosCheckoutView`)  
**Approach:** Surgical UX in existing POS checkout (Approach 1)

## 1. Context

Current PDV (`src/sections/pos/view/pos-checkout-view.tsx`) splits barcode search and cart into two Cards, allows editing unit price per line, opens a modal to pick payment method, and has no POS-only “focus” mode that hides the dashboard nav.

User goals:

| Topic | Choice |
|-------|--------|
| Line discount | **A** — editable R$ per line; catalog unit price fixed |
| Fiado (`credit_tab`) | **A** — selectable only when a customer is already selected |
| Fullscreen PDV | **A** — hide ERP nav/chrome only (no `document.requestFullscreen`) |
| Implementation | **1** — surgical changes in checkout + dialogs + calculator |

## 2. Goals

1. One Card for bipar + cart; barcode adornment `solar:barcode-scan-bold-duotone`.
2. Catalog dialog close uses `IconButton` + Tooltip + `solar:close-bold`.
3. Remove editable unit price; add per-line discount (R$).
4. Replace payment method modal with inline Select (same labels/icons as today).
5. Disable `credit_tab` until a customer is selected.
6. POS-only focus mode: IconButton + Tooltip toggles nav visibility; icons `solar:full-screen-square-bold` / `solar:quit-full-screen-square-bold`.

## 3. Non-goals

- Browser Fullscreen API (`document.requestFullscreen`)
- Redesign of right column (customer / delivery / order discount / finalize) beyond payment picker
- Changing tables/kitchen/online-order screens
- Removing order-level discount field (right panel) — it stays
- Making unit price editable again for admins
- Extracting large new component files (Approach 2) unless a file becomes unmaintainable mid-implement

## 4. Layout & icons

### 4.1 Bipar + cart Card

In `pos-checkout-view.tsx` left column (`md={8}`):

1. Single `<Card>` containing:
   - Top stack: barcode `TextField` + Catálogo button (existing behavior).
   - `InputAdornment` start: `solar:barcode-scan-bold-duotone` (replace `solar:qr-code-bold`).
   - Divider / `CardHeader` cart title + clear-cart action.
   - Cart rows + `renderOrderTotals` as today.
2. Remove the separate outer Card that wrapped only the bipar row.

### 4.2 Catalog dialog

In `product-list-dialog.tsx`:

- Replace outlined “Fechar” `Button` with `IconButton` + `Tooltip` title “Fechar” + `Iconify icon="solar:close-bold"`.
- Keep search and product list behavior unchanged.

### 4.3 Cart row

Per row keep: avatar, name/SKU, `IncrementerButton`, line total, remove.

Remove: editable `unitPrice` `TextField`.

Add: `TextField` type number for **line discount in R$** (label via i18n, e.g. `pos.fields.lineDiscount` / “Desconto”), default `0`, width similar to old unit price (~120). Clamp to `[0, unitPrice * qty]`.

Optional read-only hint: show catalog unit price as secondary text under name or small caption — not required if space is tight; line total is the primary money signal.

Batch `TextField` stays hidden (`display: 'none'`) as today.

## 5. Domain: line discount + totals

### 5.1 Cart model

Extend local `CartRow` with:

```ts
lineDiscount: number; // R$, >= 0
```

`unitPrice` remains set from `getEffectiveProductPrice` on add; no UI mutation path (`handlePriceChange` removed or unused).

### 5.2 Line math

```
lineGross = unitPrice * qty
lineDiscount = min(max(0, lineDiscount), lineGross)
lineTotal = lineGross - lineDiscount
```

### 5.3 `calculatePosTotals`

Update `PosCartItemInput` to include optional `lineDiscount?: number`.

Subtotal becomes sum of **line totals after line discounts** (not raw `qty * unitPrice`).

Order-level `discountAmount` (right panel) continues to apply on that subtotal, same as today.

**Role discount cap:** `discountPercent` for `discountAllowed` is computed against **catalog gross** (sum of `qty * unitPrice` before line discounts):

```
catalogGross = sum(qty * unitPrice)
totalDiscountMoney = sum(lineDiscount) + orderDiscountAmount
discountPercent = totalDiscountMoney / catalogGross * 100  (0 if catalogGross == 0)
```

Operator still limited by `OPERATOR_MAX_DISCOUNT_PERCENT` (5%); admin/gestor 100%.

Extend unit tests in `pos-calculator.test.ts` for line discount + combined cap.

### 5.4 Persistence

Extend `SaleItem` with optional `lineDiscount?: number` (default 0 when missing for old sales).

On `createSale`:

- Persist `lineDiscount` per item.
- `lineTotal` = computed as above.
- Sale-level `discountAmount` / `discountPercent` remain the **order-level** fields (right panel), not the sum of line discounts — line discounts are already reflected in item `lineTotal` / lower subtotal. Document clearly in code comments to avoid double-counting.

Receipt/PDF: if they show unit price × qty, optionally show line discount when `> 0` — minimal change: show line total correctly; line discount display on receipt is nice-to-have, not blocking.

## 6. Payment method Select (no modal)

### 6.1 UI

Replace `ButtonBase` that opens `PaymentMethodListDialog` with a `TextField select` (or MUI `Select`) that keeps the visual language:

- Each `MenuItem`: `PaymentMethodIcon` + translated label + optional `PaymentBrandLogos`.
- Selected value displays icon + label (use `renderValue` if needed).
- Same `PAYMENT_METHOD_META` / i18n keys.

Remove usage of `PaymentMethodListDialog` from checkout. File may remain if unused elsewhere; if only used here, delete or leave dead until cleanup — prefer delete if grep shows no other imports.

Remove `activePaymentIdx` modal state if obsolete.

### 6.2 Fiado / credit_tab

- If `selectedCustomer == null`: `MenuItem` for `credit_tab` is **disabled** (still visible with hint, or disabled + tooltip “Selecione um cliente”).
- If a payment row already has `credit_tab` and user clears customer: reset that row’s method to `pix` (or previous non-fiado default) and toast once.
- Finalize sale already requires customer for credit debt paths — keep/strengthen that guard.

## 7. POS focus mode (hide nav)

### 7.1 Behavior

Only on `/dashboard/pos` checkout page:

- Toggle button in page actions (near breadcrumbs / CustomBreadcrumbs `action`):
  - Off → icon `solar:full-screen-square-bold`, Tooltip “Tela cheia do PDV” (i18n).
  - On → icon `solar:quit-full-screen-square-bold`, Tooltip “Sair da tela cheia”.
- When **on**: hide dashboard vertical/horizontal/mini nav and preferably the main dashboard header chrome so the POS content uses full viewport width/height inside the app shell.
- When **off**: restore previous layout.
- **Do not** call `document.requestFullscreen`.
- State: React local state in `PosCheckoutView` lifted via a small context **or** a settings field that is session-only and not persisted — prefer **React context** `PosFocusModeProvider` wrapping dashboard when route is POS, or a boolean passed through existing layout slots.

**Recommended wiring (minimal):**

1. Add optional boolean to settings context **or** a dedicated tiny context `posFocusMode` boolean + setter.
2. In `DashboardLayout` / `layout.tsx`: when `posFocusMode === true`, skip rendering `NavVertical` / `NavHorizontal` / `NavMobile` trigger areas and collapse header to a thin bar **or** hide header entirely leaving only POS content + exit control on the page.
3. `PosCheckoutView` owns the toggle and sets the flag; `useEffect` cleanup sets flag false on unmount so leaving the route restores nav.

Exact layout props follow existing Minimals patterns (`useSettingsContext`); if adding a non-persisted key is awkward, use `React.createContext` in `src/sections/pos/pos-focus-mode-context.tsx` and read it from `DashboardLayout`.

### 7.2 Scope

Focus mode applies only to checkout POS. Tables / kitchen / online orders unchanged unless they share the same layout flag by accident — cleanup on unmount prevents that.

## 8. i18n

Add keys in `src/locales/langs/{pt,en,es}/common.json` under `pos.*`:

- `pos.fields.lineDiscount`
- `pos.focusEnter` / `pos.focusExit` (tooltip)
- `pos.creditTabNeedsCustomer` (disabled fiado hint)
- Catalog close can reuse common “close” if present; else tooltip “Fechar”

Default language: Portuguese (pt).

## 9. Error handling & guards

- Line discount > line gross → clamp; no toast spam.
- Combined discount over role cap → keep existing `discountAllowed` / finalize disabled + warning copy; update copy if needed to mention line discounts.
- Fiado without customer → cannot select; finalize still blocked if somehow present.
- Focus mode: unmount always restores nav (no stuck hidden menu).

## 10. Testing / acceptance

**Unit (`pos-calculator.test.ts`):**

1. Line discount reduces subtotal.
2. Line discount cannot exceed line gross (via calculator clamp or caller clamp — document one place).
3. Order discount + line discounts honor operator 5% against catalog gross.
4. Existing payment/change tests still pass.

**Manual smoke `/dashboard/pos`:**

1. Bipar shows barcode-scan icon; Enter adds product.
2. Single Card: search above cart list.
3. Cannot edit unit price; can set line discount R$; line total updates.
4. Catalog modal closes via close icon.
5. Payment method changes via Select without modal; icons/labels intact.
6. Without customer, fiado disabled; with customer, enabled.
7. Focus toggle hides nav; exit restores; navigate away restores.

## 11. Risks

| Risk | Mitigation |
|------|------------|
| Double-counting discounts in sale payload | Persist lineDiscount on items; order discountAmount only order-level |
| Hidden nav stuck | Cleanup on unmount + exit button always visible on POS |
| Large `pos-checkout-view.tsx` | Stay surgical; no drive-by refactor |
| Old sales without `lineDiscount` | Optional field; treat missing as 0 |

## 12. Files likely touched

- `src/sections/pos/view/pos-checkout-view.tsx`
- `src/sections/pos/product-list-dialog.tsx`
- `src/sections/pos/pos-calculator.ts` + `pos-calculator.test.ts`
- `src/api/firestore/sales.ts` (`SaleItem.lineDiscount?`)
- `src/layouts/dashboard/layout.tsx` (and/or small `pos-focus-mode-context.tsx`)
- `src/locales/langs/{pt,en,es}/common.json`
- Possibly remove `payment-method-list-dialog.tsx` if unused
`}