# PDV Checkout UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve `/dashboard/pos` usability: merge bipar+cart Card, barcode/close icons, per-line R$ discount (fixed unit price), inline payment Select with fiado gated on customer, and POS focus mode that hides dashboard nav.

**Architecture:** Surgical changes in `PosCheckoutView` + `ProductListDialog` + `pos-calculator` (TDD) + optional `SaleItem.lineDiscount`. Focus mode via a tiny React context read by `DashboardLayout`. Remove `PaymentMethodListDialog` usage from checkout.

**Tech Stack:** React 18, MUI 5, Vitest, i18n `common.json` pt/en/es, existing `Iconify` / `PaymentMethodIcon`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-01-pos-checkout-ux-design.md`
- Route only: `/dashboard/pos` (`PosCheckoutView`)
- Line discount: R$ editable; `unitPrice` from catalog fixed
- Fiado (`credit_tab`): selectable only when customer selected
- Focus mode: hide ERP nav/chrome only — **no** `document.requestFullscreen`
- Icons: bipar `solar:barcode-scan-bold-duotone`; catalog close `solar:close-bold`; focus enter `solar:full-screen-square-bold`; exit `solar:quit-full-screen-square-bold`
- Order-level discount (right panel) stays
- Before finishing any `.ts`/`.tsx`: `eslint --fix` + `eslint --max-warnings=0` on touched files + `tsc --noEmit`
- i18n keys in pt/en/es `common.json`

## File map

| File | Responsibility |
|------|----------------|
| `src/sections/pos/pos-calculator.ts` | Line discount in totals + role cap vs catalog gross |
| `src/sections/pos/pos-calculator.test.ts` | TDD for line discount / cap |
| `src/api/firestore/sales.ts` | Optional `SaleItem.lineDiscount` |
| `src/sections/pos/view/pos-checkout-view.tsx` | UI: Card merge, discount field, Select, focus toggle, wire sale |
| `src/sections/pos/product-list-dialog.tsx` | Close IconButton |
| `src/sections/pos/pos-focus-mode-context.tsx` | Session boolean for focus mode |
| `src/layouts/dashboard/layout.tsx` | Hide nav/header when focus on |
| `src/locales/langs/{pt,en,es}/common.json` | New `pos.*` strings |
| `src/sections/pos/payment-method-list-dialog.tsx` | Delete if unused after Select |

---

### Task 1: Calculator — line discount (TDD)

**Files:**
- Modify: `src/sections/pos/pos-calculator.ts`
- Modify: `src/sections/pos/pos-calculator.test.ts`

**Interfaces:**
- Produces: `PosCartItemInput.lineDiscount?: number`; `calculatePosTotals` subtotal = sum of line totals after line discount; role cap uses catalog gross
- Consumes: existing `calculatePosTotals` API

- [ ] **Step 1: Write failing tests**

Append to `pos-calculator.test.ts` inside `describe('calculatePosTotals')`:

```ts
  it('reduces subtotal by per-line lineDiscount (R$)', () => {
    const summary = calculatePosTotals({
      items: [
        { productId: 'p1', qty: 2, unitPrice: 25, unitCost: 10, lineDiscount: 5 }, // gross 50 - 5 = 45
      ],
      discountAmount: 0,
      payments: [{ method: 'pix', amount: 45 }],
      role: 'admin',
    });

    expect(summary.subtotal).toBe(45);
    expect(summary.total).toBe(45);
  });

  it('clamps lineDiscount so line total never goes negative', () => {
    const summary = calculatePosTotals({
      items: [
        { productId: 'p1', qty: 1, unitPrice: 10, unitCost: 2, lineDiscount: 999 },
      ],
      discountAmount: 0,
      payments: [{ method: 'pix', amount: 0 }],
      role: 'admin',
    });

    expect(summary.subtotal).toBe(0);
  });

  it('counts line + order discounts against catalog gross for operator 5% cap', () => {
    // catalogGross = 100; max 5% = 5
    const over = calculatePosTotals({
      items: [{ productId: 'p1', qty: 1, unitPrice: 100, unitCost: 40, lineDiscount: 3 }],
      discountAmount: 3, // total discount money 6 > 5
      payments: [{ method: 'pix', amount: 94 }],
      role: 'operador',
    });
    expect(over.discountAllowed).toBe(false);

    const ok = calculatePosTotals({
      items: [{ productId: 'p1', qty: 1, unitPrice: 100, unitCost: 40, lineDiscount: 2 }],
      discountAmount: 3, // total 5 == 5%
      payments: [{ method: 'pix', amount: 95 }],
      role: 'operador',
    });
    expect(ok.discountAllowed).toBe(true);
    expect(ok.subtotal).toBe(98); // after line discount only
    expect(ok.discountAmount).toBe(3); // order-level field unchanged semantics
  });
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
yarn vitest run src/sections/pos/pos-calculator.test.ts
```

Expected: new tests fail (unknown `lineDiscount` / wrong subtotal / cap).

- [ ] **Step 3: Implement calculator**

In `pos-calculator.ts`:

1. Extend type:

```ts
export type PosCartItemInput = {
  productId: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  lineDiscount?: number;
};
```

2. Replace subtotal computation inside `calculatePosTotals`:

```ts
  const catalogGross = round2(
    params.items.reduce((acc, item) => {
      const qty = Math.max(0, Number(item.qty) || 0);
      const price = Math.max(0, Number(item.unitPrice) || 0);
      return acc + qty * price;
    }, 0)
  );

  const lineDiscountsTotal = round2(
    params.items.reduce((acc, item) => {
      const qty = Math.max(0, Number(item.qty) || 0);
      const price = Math.max(0, Number(item.unitPrice) || 0);
      const gross = qty * price;
      const ld = Math.min(gross, Math.max(0, Number(item.lineDiscount) || 0));
      return acc + ld;
    }, 0)
  );

  const subtotal = round2(Math.max(0, catalogGross - lineDiscountsTotal));
```

3. Role cap percent:

```ts
  const rawOrderDiscount = Math.max(0, Number(params.discountAmount) || 0);
  const discountAmount = round2(Math.min(subtotal, rawOrderDiscount));
  const totalDiscountMoney = round2(lineDiscountsTotal + discountAmount);
  const discountPercent =
    catalogGross > 0 ? round2((totalDiscountMoney / catalogGross) * 100) : 0;
```

Keep `discountAmount` in the return as the **order-level** clamped value (not including line discounts). Keep `totalCost` on qty × unitCost as today.

- [ ] **Step 4: Run tests — expect PASS**

```bash
yarn vitest run src/sections/pos/pos-calculator.test.ts
```

Expected: all tests green. Fix any breakage in older tests that assumed raw `qty*unitPrice` subtotal when they pass `lineDiscount` (they don't — should still pass).

- [ ] **Step 5: Commit**

```bash
git add src/sections/pos/pos-calculator.ts src/sections/pos/pos-calculator.test.ts
git commit -m "$(cat <<'EOF'
feat(pos): support per-line R$ discount in totals calculator

EOF
)"
```

---

### Task 2: Persist `SaleItem.lineDiscount`

**Files:**
- Modify: `src/api/firestore/sales.ts`

**Interfaces:**
- Consumes: Task 1 line totals semantics
- Produces: `SaleItem.lineDiscount?: number`; map/create persist optional field

- [ ] **Step 1: Extend type + map**

In `SaleItem`:

```ts
  lineDiscount?: number;
```

In `mapSaleItem`, add:

```ts
    lineDiscount: Number(raw.lineDiscount ?? 0) || undefined,
```

(Prefer storing `0` as omit via `omitUndefined` — if `0`, omit; if `>0`, keep number.)

Better:

```ts
    ...(Number(raw.lineDiscount) > 0 ? { lineDiscount: Number(raw.lineDiscount) } : {}),
```

Or simply always map `lineDiscount: Number(raw.lineDiscount ?? 0)` for reads.

- [ ] **Step 2: No createSale logic change beyond pass-through**

`createSale` already spreads item via `omitUndefined({ ...item, batchCurrentRemaining: undefined })` — ensure callers pass `lineDiscount` and `lineTotal` already computed. No stock math change.

- [ ] **Step 3: ESLint + tsc on file**

```bash
./node_modules/.bin/eslint --fix src/api/firestore/sales.ts
./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/sales.ts
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/api/firestore/sales.ts
git commit -m "$(cat <<'EOF'
feat(sales): optional lineDiscount on SaleItem

EOF
)"
```

---

### Task 3: i18n keys pt/en/es

**Files:**
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`

**Interfaces:**
- Produces keys under `pos.*` used by later UI tasks

- [ ] **Step 1: Add keys**

Under `pos.fields` add `"lineDiscount"`. Under `pos` root add focus + fiado strings.

**pt:**

```json
"lineDiscount": "Desconto (R$)",
```

```json
"focusEnter": "Tela cheia do PDV",
"focusExit": "Sair da tela cheia",
"creditTabNeedsCustomer": "Selecione um cliente para usar fiado",
"closeCatalog": "Fechar"
```

**en:**

```json
"lineDiscount": "Discount (R$)",
"focusEnter": "POS full screen",
"focusExit": "Exit full screen",
"creditTabNeedsCustomer": "Select a customer to use store credit tab",
"closeCatalog": "Close"
```

**es:**

```json
"lineDiscount": "Descuento (R$)",
"focusEnter": "Pantalla completa del PDV",
"focusExit": "Salir de pantalla completa",
"creditTabNeedsCustomer": "Seleccione un cliente para usar fiado",
"closeCatalog": "Cerrar"
```

Place `lineDiscount` next to `unitPrice` in `pos.fields`; place the four root keys near `emptyCart`.

- [ ] **Step 2: Commit**

```bash
git add src/locales/langs/pt/common.json src/locales/langs/en/common.json src/locales/langs/es/common.json
git commit -m "$(cat <<'EOF'
chore(i18n): POS line discount, focus, and fiado strings

EOF
)"
```

---

### Task 4: Cart UI — merge Card, barcode icon, line discount

**Files:**
- Modify: `src/sections/pos/view/pos-checkout-view.tsx`

**Interfaces:**
- Consumes: Task 1 `lineDiscount` on items; Task 2 `SaleItem.lineDiscount`; Task 3 i18n
- Produces: single Card bipar+cart; `CartRow.lineDiscount`; no unit price edit

- [ ] **Step 1: Extend `CartRow`**

```ts
type CartRow = {
  key: string;
  productId: string;
  productName: string;
  productSku: string;
  imageUrl?: string;
  unit: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  lineDiscount: number;
  batchId: string;
  lotCode: string;
};
```

On `handleAddProduct` when creating/updating rows, set `lineDiscount: 0` (or keep existing when merging qty on same key).

- [ ] **Step 2: Wire calculator inputs**

Where `calculatePosTotals` is called, pass:

```ts
items: cart.map((c) => ({
  productId: c.productId,
  qty: c.qty,
  unitPrice: c.unitPrice,
  unitCost: c.unitCost,
  lineDiscount: c.lineDiscount,
})),
```

- [ ] **Step 3: Merge Cards + barcode icon**

Replace left column structure so **one** `<Card>` contains:

1. `Stack` with bipar `TextField` + Catálogo button (`sx={{ p: 2.5, pb: 0 }}` or similar).
2. Icon: `solar:barcode-scan-bold-duotone`.
3. `CardHeader` cart + clear.
4. Rows + totals.

Delete the separate bipar-only Card wrapper.

- [ ] **Step 4: Replace unit price field with line discount**

Remove `handlePriceChange` if unused.

In each cart row, replace unit price `TextField` with:

```tsx
<TextField
  type="number"
  label={t('pos.fields.lineDiscount')}
  value={row.lineDiscount}
  onChange={(e) => {
    const gross = row.qty * row.unitPrice;
    const next = Math.min(gross, Math.max(0, Number(e.target.value) || 0));
    setCart((prev) =>
      prev.map((r) => (r.key === row.key ? { ...r, lineDiscount: next } : r))
    );
  }}
  InputLabelProps={{ shrink: true }}
  inputProps={{ min: 0, step: 'any' }}
  InputProps={{
    startAdornment: (
      <InputAdornment position="start">
        <Box component="span" sx={{ color: 'text.disabled' }}>
          R$
        </Box>
      </InputAdornment>
    ),
  }}
  sx={{ width: 120 }}
/>
```

Line total display:

```tsx
{fCurrency(Math.max(0, row.qty * row.unitPrice - row.lineDiscount))}
```

- [ ] **Step 5: Persist on finalize**

In `saleItems` map:

```ts
lineDiscount: Number(c.lineDiscount) || 0,
lineTotal: Math.round(Math.max(0, c.qty * c.unitPrice - (c.lineDiscount || 0)) * 100) / 100,
```

Omit zero via `omitUndefined` only if createSale already omits — passing `0` is fine.

- [ ] **Step 6: ESLint + tsc**

```bash
./node_modules/.bin/eslint --fix src/sections/pos/view/pos-checkout-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/view/pos-checkout-view.tsx
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
git add src/sections/pos/view/pos-checkout-view.tsx
git commit -m "$(cat <<'EOF'
feat(pos): merge bipar/cart card and per-line discount UI

EOF
)"
```

---

### Task 5: Catalog close IconButton

**Files:**
- Modify: `src/sections/pos/product-list-dialog.tsx`

- [ ] **Step 1: Replace Fechar button**

Import `Tooltip` and `IconButton` if missing. Replace outlined Button with:

```tsx
<Tooltip title={t ? undefined : 'Fechar'}>
```

Prefer `useTranslate('common')` and `t('pos.closeCatalog')`:

```tsx
<Tooltip title={t('pos.closeCatalog')}>
  <IconButton onClick={onClose} aria-label={t('pos.closeCatalog')}>
    <Iconify icon="solar:close-bold" />
  </IconButton>
</Tooltip>
```

Add `useTranslate` import if the dialog does not already use it.

- [ ] **Step 2: ESLint + commit**

```bash
./node_modules/.bin/eslint --fix src/sections/pos/product-list-dialog.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/product-list-dialog.tsx
git add src/sections/pos/product-list-dialog.tsx
git commit -m "$(cat <<'EOF'
feat(pos): catalog dialog close icon button

EOF
)"
```

---

### Task 6: Payment Select + fiado gate; remove modal

**Files:**
- Modify: `src/sections/pos/view/pos-checkout-view.tsx`
- Delete (if unused): `src/sections/pos/payment-method-list-dialog.tsx` — keep exporting `PAYMENT_METHOD_META` from a stable place

**Interfaces:**
- Keep `PAYMENT_METHOD_META` available — either re-export from `payment-method-icon` / `pos-calculator` path or keep a thin `payment-method-meta.ts`. Simplest: move `export const PAYMENT_METHOD_META = PAYMENT_METHOD_BRANDS` into `pos-checkout-view` import from `src/components/payment-method-icon` directly (`PAYMENT_METHOD_BRANDS`), then delete dialog file.

- [ ] **Step 1: Replace ButtonBase + dialog with TextField select**

For each payment row, replace the clickable `ButtonBase` with:

```tsx
<TextField
  select
  fullWidth
  size="small"
  value={payment.method}
  onChange={(e) => {
    const method = e.target.value as PaymentMethod;
    if (method === 'credit_tab' && !selectedCustomer) return;
    const next = [...payments];
    next[idx] = { ...next[idx], method };
    setPayments(next);
  }}
  SelectProps={{
    renderValue: (selected) => {
      const method = selected as PaymentMethod;
      const meta = PAYMENT_METHOD_BRANDS[method];
      const label = t(`pos.paymentMethods.${method}`, { defaultValue: meta.defaultLabel });
      return (
        <Stack direction="row" alignItems="center" spacing={1}>
          <PaymentMethodIcon method={method} size={22} />
          <span>{label}</span>
          <PaymentBrandLogos method={method} size={18} />
        </Stack>
      );
    },
  }}
>
  {PAYMENT_METHODS.map((method) => {
    const meta = PAYMENT_METHOD_BRANDS[method];
    const label = t(`pos.paymentMethods.${method}`, { defaultValue: meta.defaultLabel });
    const disabled = method === 'credit_tab' && !selectedCustomer;
    return (
      <MenuItem key={method} value={method} disabled={disabled}>
        <Stack direction="row" alignItems="center" spacing={1}>
          <PaymentMethodIcon method={method} size={22} />
          <Box>
            <Typography variant="body2">{label}</Typography>
            {disabled && (
              <Typography variant="caption" color="text.secondary">
                {t('pos.creditTabNeedsCustomer')}
              </Typography>
            )}
          </Box>
          <PaymentBrandLogos method={method} size={18} />
        </Stack>
      </MenuItem>
    );
  })}
</TextField>
```

Import `PAYMENT_METHODS` from `../pos-calculator` and `PAYMENT_METHOD_BRANDS` from `src/components/payment-method-icon`.

- [ ] **Step 2: Customer clear resets fiado**

Where `setSelectedCustomer(null)` can happen, also:

```ts
setPayments((prev) =>
  prev.map((p) => (p.method === 'credit_tab' ? { ...p, method: 'pix' } : p))
);
```

- [ ] **Step 3: Remove dialog usage**

Delete `activePaymentIdx` state, `<PaymentMethodListDialog ... />`, and imports from `payment-method-list-dialog`.

If `PAYMENT_METHOD_META` was only from that file, switch all references to `PAYMENT_METHOD_BRANDS`.

Delete `src/sections/pos/payment-method-list-dialog.tsx` after grep shows zero imports.

- [ ] **Step 4: ESLint + tsc + commit**

```bash
./node_modules/.bin/eslint --fix src/sections/pos/view/pos-checkout-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/view/pos-checkout-view.tsx
./node_modules/.bin/tsc --noEmit
git add src/sections/pos/view/pos-checkout-view.tsx
git add -u src/sections/pos/payment-method-list-dialog.tsx
git commit -m "$(cat <<'EOF'
feat(pos): inline payment Select and gate fiado on customer

EOF
)"
```

---

### Task 7: POS focus mode (hide nav)

**Files:**
- Create: `src/sections/pos/pos-focus-mode-context.tsx`
- Modify: `src/layouts/dashboard/layout.tsx`
- Modify: `src/sections/pos/view/pos-checkout-view.tsx`
- Modify: app provider that wraps dashboard (find where `DashboardLayout` is used — typically route layout) **or** wrap provider inside `DashboardLayout` children path

**Interfaces:**
- Produces: `PosFocusModeProvider`, `usePosFocusMode()` → `{ focused: boolean; setFocused: (v: boolean) => void }`

- [ ] **Step 1: Create context**

`src/sections/pos/pos-focus-mode-context.tsx`:

```tsx
import { useMemo, useState, useContext, createContext } from 'react';

type PosFocusModeContextValue = {
  focused: boolean;
  setFocused: (focused: boolean) => void;
};

const PosFocusModeContext = createContext<PosFocusModeContextValue | null>(null);

export function PosFocusModeProvider({ children }: { children: React.ReactNode }) {
  const [focused, setFocused] = useState(false);
  const value = useMemo(() => ({ focused, setFocused }), [focused]);
  return <PosFocusModeContext.Provider value={value}>{children}</PosFocusModeContext.Provider>;
}

export function usePosFocusMode() {
  const ctx = useContext(PosFocusModeContext);
  if (!ctx) {
    return { focused: false, setFocused: (_: boolean) => {} };
  }
  return ctx;
}
```

Safe fallback when provider missing (other pages).

- [ ] **Step 2: Mount provider**

Find dashboard route layout (e.g. `src/layouts/dashboard/layout.tsx` or `src/routes/sections/dashboard.tsx`). Prefer wrapping **inside** `DashboardLayout` so the layout can read the same context:

```tsx
// at top of DashboardLayout return:
return (
  <PosFocusModeProvider>
    <>
      ...existing layout...
    </>
  </PosFocusModeProvider>
);
```

Import from `src/sections/pos/pos-focus-mode-context`.

- [ ] **Step 3: Hide nav when focused**

In `DashboardLayout`:

```tsx
const { focused: posFocused } = usePosFocusMode();
```

- `sidebarSection`: if `posFocused`, use `null` instead of `NavVertical`.
- `headerSection`: if `posFocused`, set `headerSection={null}` **or** keep a minimal header — spec prefers hide chrome; hide full header when focused.
- `NavMobile`: do not render when `posFocused`.
- Horizontal nav `bottomArea`: null when focused.
- `sx` padding-left for sidebar: when focused, force `pl: 0` on hasSidebar.

- [ ] **Step 4: Toggle on POS page**

In `PosCheckoutView` `CustomBreadcrumbs` `action` (or adjacent Stack):

```tsx
const { focused, setFocused } = usePosFocusMode();

useEffect(() => () => setFocused(false), [setFocused]);
```

```tsx
<Tooltip title={focused ? t('pos.focusExit') : t('pos.focusEnter')}>
  <IconButton
    color={focused ? 'primary' : 'default'}
    onClick={() => setFocused(!focused)}
    aria-label={focused ? t('pos.focusExit') : t('pos.focusEnter')}
  >
    <Iconify
      icon={focused ? 'solar:quit-full-screen-square-bold' : 'solar:full-screen-square-bold'}
    />
  </IconButton>
</Tooltip>
```

- [ ] **Step 5: ESLint + tsc + commit**

```bash
./node_modules/.bin/eslint --fix \
  src/sections/pos/pos-focus-mode-context.tsx \
  src/layouts/dashboard/layout.tsx \
  src/sections/pos/view/pos-checkout-view.tsx
./node_modules/.bin/eslint --max-warnings=0 \
  src/sections/pos/pos-focus-mode-context.tsx \
  src/layouts/dashboard/layout.tsx \
  src/sections/pos/view/pos-checkout-view.tsx
./node_modules/.bin/tsc --noEmit
git add src/sections/pos/pos-focus-mode-context.tsx \
  src/layouts/dashboard/layout.tsx \
  src/sections/pos/view/pos-checkout-view.tsx
git commit -m "$(cat <<'EOF'
feat(pos): focus mode hides dashboard nav on checkout

EOF
)"
```

---

### Task 8: Verification + handoff note

**Files:**
- Modify: `docs/agents/antigravity-erp-handoff.md` (one bullet)

- [ ] **Step 1: Run tests + tsc**

```bash
yarn vitest run src/sections/pos/pos-calculator.test.ts
./node_modules/.bin/tsc --noEmit
```

Expected: pass / 0 errors.

- [ ] **Step 2: Manual smoke checklist (record in report)**

1. Bipar icon barcode-scan; Enter adds product  
2. One Card search+cart  
3. Line discount edits total; no unit price input  
4. Catalog close icon  
5. Payment Select no modal; fiado disabled without customer  
6. Focus hides nav; exit + leave route restores  

- [ ] **Step 3: Handoff bullet + commit**

```markdown
- **PDV UX (2026-12-01):** Card único bipar+carrinho; desconto R$/linha; Select pagamento; fiado só com cliente; focus mode esconde nav. Spec: `docs/superpowers/specs/2026-12-01-pos-checkout-ux-design.md`.
```

```bash
git add docs/agents/antigravity-erp-handoff.md
git commit -m "$(cat <<'EOF'
docs: note PDV checkout UX slice in handoff

EOF
)"
```

---

## Self-review (plan vs spec)

| Spec section | Task |
|--------------|------|
| §4.1 merge Card + barcode icon | 4 |
| §4.2 catalog close | 5 |
| §4.3 line discount UI / remove unit price | 4 |
| §5 calculator + role cap | 1 |
| §5.4 SaleItem.lineDiscount | 2 |
| §6 payment Select + fiado | 6 |
| §7 focus mode | 7 |
| §8 i18n | 3 |
| §10 tests + smoke | 1, 8 |

No TBD placeholders. `PAYMENT_METHOD_META` → `PAYMENT_METHOD_BRANDS` named consistently in Task 6.
`}