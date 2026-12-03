# Fatia B — Seed cadeia Peixe (demo beneficiamento)

**Date:** 2026-12-03
**Status:** Approved
**Entry:** `seedDemoErpCatalog` (`src/api/firestore/seed-demo.ts`) via botão **Produtos de Teste** / PDV vazio
**Depends on:** Fatia A (billing UX) + Fatia C (managerial KPIs) shipped on `main`

## 1. Context

Fatia B was deferred from the 2026-12-03 billing/BI brainstorm as **seed products/batches for processing demo**. Catalog already seeds açaí (raw → fino/médio/grosso + one completed order). Ops still lack a second parallel beneficiamento chain for FEFO/CMV/waste demos.

## 2. Decisions locked

| Decision | Choice |
|----------|--------|
| Surface | Extend `seedDemoErpCatalog` only (same UI entry points) |
| Shape | One parallel raw → finished chain + one completed processing order |
| Product line | Peixe in natura (kg) → Peixe Frito (un) |
| Implementation | Inline in `seed-demo.ts` (Approach 1; no new module) |
| Writes | Fixed doc IDs + `merge: true` (idempotent) |

## 3. Data model (IDs)

| Kind | Doc ID | Notes |
|------|--------|--------|
| Product raw | `prod-peixe-bruto` | unit `kg`, type `raw`, costPrice ~18 |
| Product finished | `prod-peixe-frito` | unit `un`, type `finished`, salePrice demo |
| Batch raw | `batch-peixe-raw-01` | entry qty; expiry ~7–14d for FEFO |
| Batch finished | `batch-peixe-frito-01` | allocated unit cost from order |
| Processing order | `order-demo-peixe-001` | `status: completed`, single output |
| Stock movement | `mov-demo-peixe-proc-out` | `PROCESSING_OUT` on raw batch |

Supplier: reuse existing demo supplier (`sup1` / Cooperativa…) unless a dedicated peixe supplier already exists in the same seed batch — prefer reuse to avoid extra AP noise.

Quantities (indicative; plan may tune): e.g. 40 kg raw used → N units fried with small `extraCost`, mirroring açaí allocation shape (`outputs[]`, `allocatedUnitCost`).

## 4. Scope

### In

- Inline products, batches, order, movement inside `seedDemoErpCatalog` before `wb.commit()`
- Optional toast/copy tweak if the products-list button enumerates what was seeded
- Handoff update: Fatia B done; note Fatia C already merged

### Out

- Farinha caramelizada / full `provision-super-acai` 28-SKU dump
- New seed button on Processing or Batches lists
- Cloud Function or Admin SDK script for this chain
- Changes to real CMV allocation algorithms or processing forms
- Committing unrelated WIP (billing UX, layout, App Check, POS)

## 5. Acceptance / smoke

1. Admin/gestor → Products → **Produtos de Teste** → success toast; second click idempotent.
2. `/dashboard/products` lists Peixe bruto + Peixe Frito.
3. `/dashboard/batches` lists peixe raw + frito lots; FEFO labels coherent with expiry.
4. Processing list/detail shows `order-demo-peixe-001` completed with cost allocation.
5. Production overview / waste KPIs still load (açaí + peixe).
6. Operador without product write: PDV empty auto-seed fails soft (existing behavior).

## 6. Risks

| Risk | Mitigation |
|------|------------|
| Firestore batch size limits | Keep peixe docs small; same commit as açaí already does |
| Stock qty drift vs order | Seed remainingQty consistent with order consumption (like açaí raw batch) |
| Duplicate SKUs vs live tenant data | Fixed IDs + merge; do not randomize |

## 7. Next

1. User reviews this spec.
2. `writing-plans` → `docs/superpowers/plans/2026-12-03-seed-peixe-fatia-b.md`.
3. Implement + verify (eslint/tsc); smoke PENDING_USER.
