# Managerial KPIs — Fatia C (Pacote Mínimo Cruzado)

**Date:** 2026-12-03  
**Status:** Approved for planning  
**Approach:** Pure domain helpers + cards/columns on existing dashboard routes (no `/insights` route, no CF aggregator)

## 1. Context

Fatia A (billing UX) shipped. Fatia C delivers a **shippable managerial KPI pack** across finance and operations without a new dashboard shell. Fatia B (seed products/batches) remains deferred.

Prior diagnostic (session): DRE accrual and cash ledger exist separately; yield exists on production/processing; `expiresAt` exists on batches but is weak in list UI; no `payroll` payable category; no recipe/BOM for theoretical CMV.

## 2. Decisions locked

| Topic | Choice |
|-------|--------|
| Scope shape | Pacote mínimo cruzado (finance + ops KPIs), not finance-only / ops-only |
| Labor Cost % | New payable category `payroll` + KPI vs accrual net revenue |
| CMV teórico × real | Theoretical = `Σ(qty × product.costPrice)`; Real = `Σ sale.totalCost`; alert on \|drift\| > 5% |
| Implementation | Approach 1: pure helpers + enrich existing views |
| Out of scope | `/dashboard/insights`, CF daily aggregates, BOM/ficha técnica, Fatia B seed, tax/EBITDA lines |

## 3. KPI matrix

| KPI | Primary route(s) | Formula | UI |
|-----|------------------|---------|-----|
| Cash mismatch (competência vs caixa) | `/dashboard/cash/dre`, chip on `/cash/ledger` | `gap = accrualNetProfit − cashLedgerNet` for same period bounds | Card + dual bar |
| Liquidity 7 / 15 / 30 | `/dashboard/cash/ledger` | `projected = closingBalance + Σ AR open due in window − Σ AP open due in window` | 3 indicators (ErpTableAnalytic / chips) |
| Break-even | `/dashboard/cash/dre` (and/or sales-finance) | Fixed ≈ operating payables in `{rent, utilities_power, utilities_internet, subscription, payroll}`; Contribution = `netRevenue − cogs − paymentFees`; `BE = fixed / (contribution / netRevenue)` when margin > 0 else `null` | Card “Ponto de equilíbrio” |
| Channel profitability | `/dashboard/sales-finance` | Per `sale.channel` (pos / online / table): revenue, COGS (`totalCost`), margin % | Table or channel cards with margin |
| Labor Cost % | DRE + sales-finance | `Σ payroll payables (competence in period, operating) / accrual.netRevenue` | Card + DRE line |
| Waste / loss % | `/dashboard/production`, processing list | `1 − (Σ outputQty / Σ rawQtyUsed)` on completed orders | Card + badge if > 15% |
| CMV drift (teórico × real) | sales-finance (+ production summary optional) | `theo = Σ item.qty × product.costPrice`; `real = Σ sale.totalCost`; `varPct = (real − theo) / theo` | Card + alert if \|var\| > 5% |
| FEFO | `/dashboard/batches/list` | Classify by `expiresAt` vs now (+7d window) | Column + Label (expired / ≤7d / ok) |
| Payable category | AP form | `FinancialCategory` += `'payroll'` | Select + i18n |

### Default thresholds (domain constants)

```ts
export const KPI_THRESHOLDS = {
  wasteAlertRatio: 0.15,      // >15% waste
  cmvDriftAlertAbs: 0.05,     // |drift| >5%
  fefoWarningDays: 7,
} as const;
```

## 4. Architecture

```
Firestore sales, payables, receivables, cashSessions, processingOrders, batches, products
        ↓
pure helpers (Vitest)
  managerial-kpis.ts   → gap, liquidity, breakEven, labor%
  cmv-drift.ts         → theoretical vs real
  waste/fefo helpers   → ratio + classifyExpiry
        ↓
existing views (PeriodFilterBar bounds reused)
```

- Prefer **client-side** compute on already-loaded period collections (same pattern as `buildAccrualDre` / `erp-analytics`).
- Do not write KPI results back to Firestore in this fatia.

## 5. Data model changes

### 5.1 Payables

```ts
// FinancialCategory
| 'payroll'  // NEW — Folha / salários
```

- Forms: `payable-form.tsx` (+ receivable category lists if shared).
- i18n: `payables.category.payroll` (pt/en/es).
- Seed demo may optionally add one payroll payable later (not required for Fatia C).

### 5.2 No new collections

All other KPIs use existing fields: `sale.channel`, `sale.totalCost`, `sale.items`, `product.costPrice`, `processingOrders.rawQtyUsed` / `outputs`, `batches.expiresAt`, AR/AP `dueDate` + `status`, ledger summary.

## 6. UI placement (detail)

| View file | Change |
|-----------|--------|
| `src/sections/cash/view/dre-view.tsx` | Cards: mismatch, break-even; DRE table row Labor |
| `src/sections/cash/view/cash-ledger-view.tsx` | Liquidity 7/15/30 strip; optional mismatch chip |
| `src/sections/overview/erp/view/overview-sales-finance-view.tsx` | Channel margin; Labor %; CMV drift card |
| `src/sections/overview/erp/view/overview-production-view.tsx` | Waste % card (complement to existing yield) |
| `src/sections/processing/view/processing-list-view.tsx` | Waste badge on analytic strip when over threshold |
| `src/sections/batch/view/batch-list-view.tsx` | `expiresAt` column + FEFO Label |
| `src/sections/cash/payable-form.tsx` (+ category labels) | `payroll` option |

Visual language: existing `ErpTableAnalytic`, `Label`, `Card`, PeriodFilterBar — no new design system.

## 7. Error / edge cases

- **Division by zero:** contribution margin ≤ 0 → break-even `null`, show “—” + hint.
- **Empty period:** cards show 0 / —; no toast spam.
- **Missing `expiresAt`:** FEFO = `unknown` (neutral Label), not expired.
- **Legacy payables:** no `payroll` → labor % = 0 until categorized.
- **CMV drift without product map:** skip lines without `productId` / missing product; document in helper.
- **Liquidity:** only `open` AR/AP; cancelled excluded; paid excluded.
- **Offline:** same as other analytics — IndexedDB cache of collections; no special path.

## 8. Files

### Create

- `src/sections/cash/kpi-thresholds.ts`
- `src/sections/cash/managerial-kpis.ts`
- `src/sections/cash/managerial-kpis.test.ts`
- `src/sections/overview/erp/cmv-drift.ts`
- `src/sections/overview/erp/cmv-drift.test.ts`
- FEFO classify helper (either under `src/sections/batch/fefo.ts` + test, or inside managerial-kpis if tiny)

### Modify

- `src/api/firestore/payables.ts` — category union
- Payable (and shared category) forms + i18n pt/en/es
- Views listed in §6
- Optionally `accrual-dre.ts` to expose labor / fixed cost breakdown without breaking existing DRE shape

## 9. Testing

- Unit (TDD): mismatch, liquidity windows, break-even null path, labor %, waste %, CMV drift, FEFO classify.
- Manual smoke: 30d filter; create payroll AP → labor % moves; batch with near `expiresAt` → warning Label; compare DRE net vs ledger net on card.

## 10. Acceptance

1. DRE shows mismatch + break-even for selected period.
2. Ledger shows 7/15/30 liquidity projections from open AR/AP + closing balance.
3. Sales-finance shows channel margin and labor %.
4. CMV drift card uses costPrice×qty vs sale.totalCost.
5. Production/processing surface waste %; batches list FEFO column.
6. `payroll` selectable on AP; appears in labor KPI when competence in range.
7. ESLint zero warnings + `tsc --noEmit` on touched TS/TSX; Vitest green for new helpers.

## 11. Implementation order (for writing-plans)

1. Thresholds + managerial-kpis (TDD) + payroll category/i18n.
2. Wire DRE + ledger.
3. Wire sales-finance (channel margin, labor, CMV drift).
4. Wire production/processing waste + batches FEFO.
5. Verification + handoff note.

## 12. Roadmap after C

1. writing-plans → implement Fatia C.
2. Fatia B — seed processing products / entry batches.
3. Later: BOM/targetYield, dual-column DRE N vs N-1, bank feed auto.
