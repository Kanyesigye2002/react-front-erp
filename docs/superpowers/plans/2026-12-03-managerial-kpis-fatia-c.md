# Managerial KPIs Fatia C Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Fatia C managerial KPI pack (cash mismatch, liquidity 7/15/30, break-even, channel margin, labor %, waste %, CMV drift, FEFO) on existing DRE/ledger/sales-finance/production/processing/batches screens, plus payable category `payroll`.

**Architecture:** Pure Vitest-tested helpers under `src/sections/cash` and `src/sections/overview/erp` / `batch`; views compute KPIs client-side from collections already loaded for the PeriodFilterBar. No new routes, no Cloud Functions, no Firestore KPI writes.

**Tech Stack:** React 18, MUI 5, Vitest, existing `buildAccrualDre` / `buildCashLedger` / `ErpTableAnalytic`, i18n pt/en/es.

**Spec:** `docs/superpowers/specs/2026-12-03-managerial-kpis-fatia-c-design.md`

## Global Constraints

- Auth remains Firebase; never invent client `role: 'admin'`.
- Field names English; UI default `pt`.
- No `/dashboard/insights` route; no CF aggregator; no BOM/ficha; no Fatia B seed.
- Do not write KPI results to Firestore.
- Thresholds: waste `0.15`, CMV drift `0.05`, FEFO warning `7` days (exact values from spec).
- ESLint `--fix` + `--max-warnings=0` + `tsc --noEmit` before each task commit.
- Import order: perfectionist line-length asc; `import type` for types.

---

## File map

| File | Responsibility |
|------|----------------|
| `src/sections/cash/kpi-thresholds.ts` | Shared constants |
| `src/sections/cash/managerial-kpis.ts` | gap, liquidity, break-even, labor%, waste% |
| `src/sections/cash/managerial-kpis.test.ts` | Vitest |
| `src/sections/overview/erp/cmv-drift.ts` | theoretical vs real CMV |
| `src/sections/overview/erp/cmv-drift.test.ts` | Vitest |
| `src/sections/batch/fefo.ts` | classifyExpiry |
| `src/sections/batch/fefo.test.ts` | Vitest |
| `src/api/firestore/payables.ts` | `payroll` in `FinancialCategory` |
| `src/sections/cash/payable-form.tsx` (+ receivable if shared lists) | Select option |
| `src/locales/langs/{pt,en,es}/common.json` | KPI + category strings |
| `dre-view.tsx` / `cash-ledger-view.tsx` | Wire finance KPIs |
| `overview-sales-finance-view.tsx` | Channel margin, labor, CMV drift |
| `overview-production-view.tsx` / `processing-list-view.tsx` | Waste |
| `batch-list-view.tsx` | FEFO column |
| `docs/agents/antigravity-erp-handoff.md` | Fatia C note |

---

### Task 1: Thresholds + managerial KPIs + waste (TDD)

**Files:**
- Create: `src/sections/cash/kpi-thresholds.ts`
- Create: `src/sections/cash/managerial-kpis.ts`
- Create: `src/sections/cash/managerial-kpis.test.ts`

**Interfaces:**
- Produces:

```ts
export const KPI_THRESHOLDS = {
  wasteAlertRatio: 0.15,
  cmvDriftAlertAbs: 0.05,
  fefoWarningDays: 7,
} as const;

export function cashMismatch(accrualNetProfit: number, cashLedgerNet: number): number;

export function projectLiquidity(input: {
  closingBalance: number;
  openReceivables: { dueDate: string; amount: number }[];
  openPayables: { dueDate: string; amount: number }[];
  asOf: string; // YYYY-MM-DD
  windowDays: 7 | 15 | 30;
}): number;

export function breakEvenPoint(input: {
  fixedOperatingCost: number;
  netRevenue: number;
  cogs: number;
  paymentFees: number;
}): number | null;

export function laborCostPercent(payrollAmount: number, netRevenue: number): number | null;

export function wasteRatio(rawQtyUsed: number, outputQty: number): number | null;

export function sumPayrollPayables(
  payables: { category: string; amount: number; status: string; active?: boolean; competenceDate?: string; startDate: string }[],
  bounds: { start?: unknown; end?: unknown },
  isInBounds: (dateOnly: string, bounds: unknown) => boolean
): number;
```

- [ ] **Step 1: Write failing tests** in `managerial-kpis.test.ts`

```ts
import { describe, expect, it } from 'vitest';

import {
  cashMismatch,
  breakEvenPoint,
  laborCostPercent,
  wasteRatio,
  projectLiquidity,
} from './managerial-kpis';
import { KPI_THRESHOLDS } from './kpi-thresholds';

describe('KPI_THRESHOLDS', () => {
  it('matches spec defaults', () => {
    expect(KPI_THRESHOLDS.wasteAlertRatio).toBe(0.15);
    expect(KPI_THRESHOLDS.cmvDriftAlertAbs).toBe(0.05);
    expect(KPI_THRESHOLDS.fefoWarningDays).toBe(7);
  });
});

describe('cashMismatch', () => {
  it('is accrual minus cash', () => {
    expect(cashMismatch(1000, 800)).toBe(200);
  });
});

describe('breakEvenPoint', () => {
  it('returns null when contribution margin <= 0', () => {
    expect(breakEvenPoint({ fixedOperatingCost: 100, netRevenue: 100, cogs: 80, paymentFees: 30 })).toBeNull();
  });
  it('computes fixed / contribution ratio', () => {
    // net 1000, cogs 400, fees 100 → contrib 500 → margin 0.5 → BE = 200/0.5 = 400
    expect(breakEvenPoint({ fixedOperatingCost: 200, netRevenue: 1000, cogs: 400, paymentFees: 100 })).toBe(400);
  });
});

describe('laborCostPercent', () => {
  it('returns null when netRevenue is 0', () => {
    expect(laborCostPercent(100, 0)).toBeNull();
  });
  it('returns percent 0-100 scale', () => {
    expect(laborCostPercent(200, 1000)).toBe(20);
  });
});

describe('wasteRatio', () => {
  it('returns null when raw is 0', () => {
    expect(wasteRatio(0, 10)).toBeNull();
  });
  it('is 1 - output/raw', () => {
    expect(wasteRatio(100, 80)).toBeCloseTo(0.2);
  });
});

describe('projectLiquidity', () => {
  it('adds AR and subtracts AP due within window', () => {
    const result = projectLiquidity({
      closingBalance: 1000,
      asOf: '2026-12-03',
      windowDays: 7,
      openReceivables: [{ dueDate: '2026-12-05', amount: 200 }],
      openPayables: [{ dueDate: '2026-12-06', amount: 50 }],
    });
    expect(result).toBe(1150);
  });
  it('ignores items outside window', () => {
    const result = projectLiquidity({
      closingBalance: 1000,
      asOf: '2026-12-03',
      windowDays: 7,
      openReceivables: [{ dueDate: '2026-12-20', amount: 999 }],
      openPayables: [],
    });
    expect(result).toBe(1000);
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
./node_modules/.bin/vitest run src/sections/cash/managerial-kpis.test.ts
```

- [ ] **Step 3: Implement `kpi-thresholds.ts` + `managerial-kpis.ts`**

Use dayjs for date window: dueDate in `[asOf, asOf+windowDays]` inclusive. Round money with same `round2` pattern as accrual-dre. `laborCostPercent` returns percent points (20 for 20%), not 0.2. `wasteRatio` returns 0–1 ratio.

Fixed-cost category set for later UI (export):

```ts
export const BREAK_EVEN_FIXED_CATEGORIES = [
  'rent',
  'utilities_power',
  'utilities_internet',
  'subscription',
  'payroll',
] as const;
```

- [ ] **Step 4: Run tests — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add src/sections/cash/kpi-thresholds.ts src/sections/cash/managerial-kpis.ts src/sections/cash/managerial-kpis.test.ts
git commit -m "$(cat <<'EOF'
feat(kpi): managerial helpers for mismatch, liquidity, BE, labor, waste

EOF
)"
```

---

### Task 2: CMV drift + FEFO helpers (TDD)

**Files:**
- Create: `src/sections/overview/erp/cmv-drift.ts`
- Create: `src/sections/overview/erp/cmv-drift.test.ts`
- Create: `src/sections/batch/fefo.ts`
- Create: `src/sections/batch/fefo.test.ts`

**Interfaces:**

```ts
// cmv-drift.ts
export type CmvDriftLine = { productId: string; qty: number };
export function computeCmvDrift(input: {
  lines: CmvDriftLine[];
  realTotalCost: number;
  costByProductId: Record<string, number>;
}): { theoretical: number; real: number; varPct: number | null; alert: boolean };

// fefo.ts
export type FefoStatus = 'expired' | 'warning' | 'ok' | 'unknown';
export function classifyExpiry(expiresAt: string | null | undefined, now: Date, warningDays?: number): FefoStatus;
```

- [ ] **Step 1: Failing tests**

```ts
// cmv-drift.test.ts
import { describe, expect, it } from 'vitest';
import { computeCmvDrift } from './cmv-drift';
import { KPI_THRESHOLDS } from 'src/sections/cash/kpi-thresholds';

describe('computeCmvDrift', () => {
  it('skips missing products', () => {
    const r = computeCmvDrift({
      lines: [{ productId: 'a', qty: 2 }, { productId: 'missing', qty: 5 }],
      realTotalCost: 20,
      costByProductId: { a: 10 },
    });
    expect(r.theoretical).toBe(20);
    expect(r.real).toBe(20);
    expect(r.varPct).toBe(0);
  });
  it('alerts when abs drift > threshold', () => {
    const r = computeCmvDrift({
      lines: [{ productId: 'a', qty: 1 }],
      realTotalCost: 12,
      costByProductId: { a: 10 },
    });
    expect(r.varPct).toBeCloseTo(0.2);
    expect(r.alert).toBe(true);
    expect(Math.abs(r.varPct!) > KPI_THRESHOLDS.cmvDriftAlertAbs).toBe(true);
  });
  it('null varPct when theoretical is 0', () => {
    const r = computeCmvDrift({ lines: [], realTotalCost: 0, costByProductId: {} });
    expect(r.varPct).toBeNull();
    expect(r.alert).toBe(false);
  });
});
```

```ts
// fefo.test.ts
import { describe, expect, it } from 'vitest';
import { classifyExpiry } from './fefo';

describe('classifyExpiry', () => {
  const now = new Date('2026-12-03T12:00:00.000Z');
  it('unknown when missing', () => {
    expect(classifyExpiry(null, now)).toBe('unknown');
  });
  it('expired when before today', () => {
    expect(classifyExpiry('2026-12-01', now)).toBe('expired');
  });
  it('warning within 7 days', () => {
    expect(classifyExpiry('2026-12-08', now)).toBe('warning');
  });
  it('ok beyond window', () => {
    expect(classifyExpiry('2026-12-20', now)).toBe('ok');
  });
});
```

- [ ] **Step 2: Implement + pass + commit**

```bash
git add src/sections/overview/erp/cmv-drift.ts src/sections/overview/erp/cmv-drift.test.ts \
  src/sections/batch/fefo.ts src/sections/batch/fefo.test.ts
git commit -m "$(cat <<'EOF'
feat(kpi): CMV drift and FEFO expiry classifiers

EOF
)"
```

---

### Task 3: Payable category `payroll` + i18n

**Files:**
- Modify: `src/api/firestore/payables.ts`
- Modify: `src/sections/cash/payable-form.tsx` (and `receivable-form.tsx` if it shares category enum arrays)
- Modify: `src/locales/langs/{pt,en,es}/common.json`
- Grep for `'subscription'` / category arrays elsewhere (overview labels) and add `payroll`

- [ ] **Step 1: Extend type**

```ts
export type FinancialCategory =
  | 'utilities_power'
  | 'utilities_internet'
  | 'rent'
  | 'supplier'
  | 'tax'
  | 'subscription'
  | 'payroll'
  | 'other';
```

- [ ] **Step 2: Add to form option arrays + labels**

PT: `"payroll": "Folha / Salários"`  
EN: `"Payroll / Wages"`  
ES: `"Nómina / Salarios"`

Also add KPI label keys under `kpi.*` (can complete in Task 4–5 if preferred, but add stubs now):

```json
"kpi": {
  "cashMismatch": "Descasamento (competência − caixa)",
  "liquidity7": "Liquidez 7 dias",
  "liquidity15": "Liquidez 15 dias",
  "liquidity30": "Liquidez 30 dias",
  "breakEven": "Ponto de equilíbrio",
  "laborCostPercent": "Peso da folha",
  "wastePercent": "Quebra / perda",
  "cmvDrift": "CMV teórico × real",
  "fefoExpired": "Vencido",
  "fefoWarning": "Vence em breve",
  "fefoOk": "OK",
  "fefoUnknown": "Sem validade"
}
```

Mirror EN/ES.

- [ ] **Step 3: eslint + tsc + commit**

```bash
git commit -m "$(cat <<'EOF'
feat(finance): add payroll payable category and KPI i18n keys

EOF
)"
```

---

### Task 4: Wire DRE + cash ledger

**Files:**
- Modify: `src/sections/cash/view/dre-view.tsx`
- Modify: `src/sections/cash/view/cash-ledger-view.tsx`
- Possibly load receivables/payables in ledger if not already present

**Logic:**

1. **DRE:** existing `buildAccrualDre`. Also `buildCashLedger` for same bounds (may need sessions already loaded — if ledger data not on DRE page, either soft-import sessions or show mismatch only when sessions prop available; prefer fetch `listCashSessions` + `listReceivables`/`listPayables` already used nearby).
2. Cards: mismatch = `cashMismatch(dre.netProfit, ledger.summary.net)`; break-even using sum of operating payables in `BREAK_EVEN_FIXED_CATEGORIES` for period + dre fields; labor line = `laborCostPercent(sumPayroll..., dre.netRevenue)`.
3. **Ledger:** extend analytic strip — keep net/inflow/outflow pattern but add liquidity 7/15/30 (may replace one slot or add second row of chips). Spec allows 3 liquidity indicators; if strip is fixed at 4, use: Net | Liq7 | Liq15 | Liq30 (move inflow/outflow to chips below if needed — preserve usability).

- [ ] **Step 1: Implement UI wiring with existing `ErpTableAnalytic` / Card patterns**
- [ ] **Step 2: eslint + tsc**
- [ ] **Step 3: Commit**

```bash
git commit -m "$(cat <<'EOF'
feat(kpi): wire cash mismatch, break-even, labor on DRE and liquidity on ledger

EOF
)"
```

---

### Task 5: Wire sales-finance (channel margin, labor, CMV drift)

**Files:**
- Modify: `src/sections/overview/erp/view/overview-sales-finance-view.tsx`
- Use `computeCmvDrift` with sale items + products map already loaded
- Channel margin: group completed sales in bounds by `sale.channel ?? 'pos'`

```ts
// per channel
revenue = Σ subtotal or total
cogs = Σ totalCost
marginPct = revenue > 0 ? ((revenue - cogs) / revenue) * 100 : null
```

Labor %: reuse `sumPayrollPayables` + `buildAccrualDre().netRevenue`.

CMV drift: flatten sale items → lines; `realTotalCost = Σ sale.totalCost`; `costByProductId` from products.

- [ ] **Step 1: UI cards/table**
- [ ] **Step 2: eslint + tsc + commit**

```bash
git commit -m "$(cat <<'EOF'
feat(kpi): channel margin, labor percent, and CMV drift on sales-finance

EOF
)"
```

---

### Task 6: Wire production waste + processing badge + batches FEFO

**Files:**
- Modify: `src/sections/overview/erp/view/overview-production-view.tsx`
- Modify: `src/sections/processing/view/processing-list-view.tsx`
- Modify: `src/sections/batch/view/batch-list-view.tsx`

**Production / processing:** compute waste from completed orders via `wasteRatio(totalRaw, totalOut)`; show card; badge when `waste > KPI_THRESHOLDS.wasteAlertRatio`.

**Batches:** add TABLE_HEAD column `expiresAt`; cell renders `fDate` + `Label` from `classifyExpiry`. Default sort can stay; ensure column visible in column toggle defaults.

- [ ] **Step 1: Implement**
- [ ] **Step 2: eslint + tsc + commit**

```bash
git commit -m "$(cat <<'EOF'
feat(kpi): waste percent on production/processing and FEFO on batches

EOF
)"
```

---

### Task 7: Final verification + handoff

- [ ] **Step 1: Run**

```bash
./node_modules/.bin/vitest run \
  src/sections/cash/managerial-kpis.test.ts \
  src/sections/overview/erp/cmv-drift.test.ts \
  src/sections/batch/fefo.test.ts
./node_modules/.bin/eslint --max-warnings=0 <all_touched_ts_tsx>
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 2: Handoff note** in `docs/agents/antigravity-erp-handoff.md` — Fatia C done; smoke PENDING_USER; Fatia B next.

- [ ] **Step 3: Commit**

```bash
git commit -m "$(cat <<'EOF'
docs: note managerial KPIs Fatia C in handoff

EOF
)"
```

---

## Spec coverage self-check

| Spec item | Task |
|-----------|------|
| Thresholds | 1 |
| Mismatch / liquidity / BE / labor / waste helpers | 1 |
| CMV drift | 2 |
| FEFO | 2, 6 |
| payroll category | 3 |
| DRE + ledger UI | 4 |
| sales-finance UI | 5 |
| production/processing/batches UI | 6 |
| Verification | 7 |

## Placeholder scan

- No TBD. Liquidity strip layout notes if 4-slot conflict: prefer Net + 7/15/30.
- Break-even fixed categories exported for UI sum.
