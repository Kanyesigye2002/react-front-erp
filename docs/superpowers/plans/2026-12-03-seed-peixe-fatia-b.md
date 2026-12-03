# Fatia B — Seed cadeia Peixe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend `seedDemoErpCatalog` with an idempotent Peixe raw → Peixe Frito processing chain (products, batches, one completed order, one `PROCESSING_OUT` movement).

**Architecture:** Inline additions inside the existing Firestore `writeBatch` in `src/api/firestore/seed-demo.ts`, same fixed-ID + `merge: true` pattern as açaí. No new modules, CF, or UI routes. Optional toast copy tweak on products list.

**Tech Stack:** Vite/React ERP, Firestore client `writeBatch`, existing `seedDemoErpCatalog` entry points.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-03-seed-peixe-fatia-b-design.md` (Approved).
- Fixed IDs only; never randomize.
- Reuse demo supplier `sup1Ref` (Cooperativa Agroextrativista do Pará Ltda).
- Do not commit unrelated WIP (billing UX, layout, App Check, POS).
- Before finishing any `.ts`/`.tsx` edit: `eslint --fix` + `eslint --max-warnings=0` on touched files + `tsc --noEmit`.
- Commits only when the user asks (plan steps may stage messages; skip commit if not requested).

## File map

| File | Role |
|------|------|
| `src/api/firestore/seed-demo.ts` | Add peixe products, batches, order, movement before `wb.commit()` |
| `src/sections/inventory/product/view/product-list-view.tsx` | Toast copy mentions peixe/beneficiamento |
| `docs/agents/antigravity-erp-handoff.md` | Fatia B done; Fatia C merged note |
| Spec/plan already under `docs/superpowers/{specs,plans}/` | Reference only |

### Pinned quantities (authoritative)

| Field | Value |
|-------|--------|
| Raw product | `prod-peixe-bruto` — Peixe In Natura (kg), sku `INS-PEIXE-BRUTO`, ean `7891000000103`, costPrice `18`, salePrice `0`, minStock `20`, type `raw` |
| Finished | `prod-peixe-frito` — Peixe Frito, sku `PRT-PEIXE-FRITO`, ean `7891000000110`, unit `un`, costPrice `10`, salePrice `28`, minStock `15`, type `finished`, category `Proteínas` |
| Raw batch | `batch-peixe-raw-01` — lot `LOTE-PEIXE-20261203-01`, initialQty `50`, remainingQty `10` (40 consumed), unitCost `18`, expiresAt `2026-12-10` |
| Finished batch | `batch-peixe-frito-01` — lot `LOTE-PEIXE-FRITO-20261203-A1`, initialQty `80`, remainingQty `80`, unitCost `10`, expiresAt `2026-12-12` |
| Order | `order-demo-peixe-001` — code `OB-20261203-PEIXE`, rawQtyUsed `40`, rawUnitCost `18`, rawTotalCost `720`, extraCost `80`, totalCost `800`, totalOutputQty `80`, one output → `prod-peixe-frito` qty `80`, weightFactor `1`, allocatedTotalCost `800`, allocatedUnitCost `10` |
| Movement | `mov-demo-peixe-proc-out` — `PROCESSING_OUT`, qty `40`, unitCost `18`, refId `order-demo-peixe-001` |

---

### Task 1: Peixe products + batches in seed

**Files:**
- Modify: `src/api/firestore/seed-demo.ts` (`demoProducts` array ~L44–152, `demoBatches` array ~L168–265)

**Interfaces:**
- Consumes: existing `wb`, `productsCol`, `batchesCol`, `sup1Ref`, `now`
- Produces: docs `prod-peixe-bruto`, `prod-peixe-frito`, `batch-peixe-raw-01`, `batch-peixe-frito-01` in the same batch write

- [ ] **Step 1: Append peixe products to `demoProducts`**

After `prod-farinha-tapioca` object, before the closing `];` of `demoProducts`, add:

```ts
    {
      id: 'prod-peixe-bruto',
      name: 'Peixe In Natura',
      sku: 'INS-PEIXE-BRUTO',
      ean: '7891000000103',
      type: 'raw',
      category: 'Matéria-Prima (Insumo)',
      unit: 'kg',
      costPrice: 18,
      salePrice: 0,
      minStock: 20,
      expirationDate: '2026-12-10',
      supplierId: sup1Ref.id,
      supplierName: 'Cooperativa Agroextrativista do Pará Ltda',
      tags: ['Peixe', 'In Natura'],
      active: true,
    },
    {
      id: 'prod-peixe-frito',
      name: 'Peixe Frito',
      sku: 'PRT-PEIXE-FRITO',
      ean: '7891000000110',
      type: 'finished',
      category: 'Proteínas',
      unit: 'un',
      costPrice: 10,
      salePrice: 28,
      minStock: 15,
      expirationDate: '2026-12-12',
      supplierId: sup1Ref.id,
      supplierName: 'Cooperativa Agroextrativista do Pará Ltda',
      variant: 'Porção frita',
      tags: ['Peixe', 'Frito', 'Pronto'],
      active: true,
    },
```

- [ ] **Step 2: Append peixe batches to `demoBatches`**

After `batch-tapioca-01`, before `];` of `demoBatches`, add:

```ts
    {
      id: 'batch-peixe-raw-01',
      lotCode: 'LOTE-PEIXE-20261203-01',
      productId: 'prod-peixe-bruto',
      productName: 'Peixe In Natura',
      productSku: 'INS-PEIXE-BRUTO',
      productType: 'raw',
      unit: 'kg',
      supplierId: sup1Ref.id,
      supplierName: 'Cooperativa Agroextrativista do Pará Ltda',
      initialQty: 50,
      remainingQty: 10,
      unitCost: 18,
      expiresAt: '2026-12-10',
      active: true,
    },
    {
      id: 'batch-peixe-frito-01',
      lotCode: 'LOTE-PEIXE-FRITO-20261203-A1',
      productId: 'prod-peixe-frito',
      productName: 'Peixe Frito',
      productSku: 'PRT-PEIXE-FRITO',
      productType: 'finished',
      unit: 'un',
      supplierId: sup1Ref.id,
      supplierName: 'Cooperativa Agroextrativista do Pará Ltda',
      initialQty: 80,
      remainingQty: 80,
      unitCost: 10,
      expiresAt: '2026-12-12',
      active: true,
    },
```

- [ ] **Step 3: Quality gate on this file**

Run:

```bash
./node_modules/.bin/eslint --fix src/api/firestore/seed-demo.ts
./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/seed-demo.ts
```

Expected: exit 0.

- [ ] **Step 4: Commit only if user asked**

```bash
git add src/api/firestore/seed-demo.ts
git commit -m "$(cat <<'EOF'
feat(seed): add peixe raw/finished products and FIFO batches

EOF
)"
```

Skip if user did not request a commit.

---

### Task 2: Peixe processing order + movement

**Files:**
- Modify: `src/api/firestore/seed-demo.ts` (after açaí `order-demo-001` / `mov-demo-proc-out`, before `await wb.commit()` ~L368–388)

**Interfaces:**
- Consumes: `ordersCol`, `movementsCol`, `wb`, `sup1Ref`, `now`, peixe IDs from Task 1
- Produces: `order-demo-peixe-001`, `mov-demo-peixe-proc-out`

- [ ] **Step 1: Write peixe order + movement**

Insert before `await wb.commit()`:

```ts
  // 5b. Demo Processing Order — Peixe In Natura → Peixe Frito
  wb.set(
    doc(ordersCol, 'order-demo-peixe-001'),
    {
      code: 'OB-20261203-PEIXE',
      rawProductId: 'prod-peixe-bruto',
      rawProductName: 'Peixe In Natura',
      rawProductSku: 'INS-PEIXE-BRUTO',
      rawUnit: 'kg',
      rawBatchId: 'batch-peixe-raw-01',
      rawLotCode: 'LOTE-PEIXE-20261203-01',
      supplierId: sup1Ref.id,
      supplierName: 'Cooperativa Agroextrativista do Pará Ltda',
      rawQtyUsed: 40,
      rawUnitCost: 18,
      rawTotalCost: 720,
      extraCost: 80,
      totalCost: 800,
      totalOutputQty: 80,
      outputs: [
        {
          productId: 'prod-peixe-frito',
          productName: 'Peixe Frito',
          productSku: 'PRT-PEIXE-FRITO',
          variant: 'Porção frita',
          unit: 'un',
          qty: 80,
          weightFactor: 1.0,
          allocatedTotalCost: 800,
          allocatedUnitCost: 10,
          batchId: 'batch-peixe-frito-01',
          lotCode: 'LOTE-PEIXE-FRITO-20261203-A1',
        },
      ],
      notes: 'Ordem demo Fatia B — peixe frito',
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    },
    { merge: true }
  );

  wb.set(
    doc(movementsCol, 'mov-demo-peixe-proc-out'),
    {
      productId: 'prod-peixe-bruto',
      productName: 'Peixe In Natura',
      productSku: 'INS-PEIXE-BRUTO',
      unit: 'kg',
      batchId: 'batch-peixe-raw-01',
      lotCode: 'LOTE-PEIXE-20261203-01',
      type: 'PROCESSING_OUT',
      qty: 40,
      unitCost: 18,
      reason: 'Processing Order OB-20261203-PEIXE',
      refId: 'order-demo-peixe-001',
      createdAt: now,
    },
    { merge: true }
  );
```

- [ ] **Step 2: Quality gate**

```bash
./node_modules/.bin/eslint --fix src/api/firestore/seed-demo.ts
./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/seed-demo.ts
./node_modules/.bin/tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 3: Commit only if user asked**

```bash
git add src/api/firestore/seed-demo.ts
git commit -m "$(cat <<'EOF'
feat(seed): peixe processing order and PROCESSING_OUT movement

EOF
)"
```

---

### Task 3: Toast copy + handoff

**Files:**
- Modify: `src/sections/inventory/product/view/product-list-view.tsx` (~L322–324)
- Modify: `docs/agents/antigravity-erp-handoff.md` (Fatia B / Fatia C bullets ~L92–154)

**Interfaces:**
- Consumes: `seedDemoErpCatalog` (unchanged signature)
- Produces: clearer success toast; handoff marks Fatia B done

- [x] **Step 1: Update toast**

Replace success string with:

```ts
toast.success(
  'Catálogo demo carregado: açaí, peixe (beneficiamento), combos, fornecedor e lotes.'
);
```

- [x] **Step 2: Update handoff**

- Mark Fatia B as done (seed peixe in `seed-demo.ts`); smoke PENDING_USER.
- Fix Fatia C line: merged to `main` (not pending merge).
- Pendente list: remove or strike “0. Fatia B”.

- [x] **Step 3: Quality gate on TSX**

```bash
./node_modules/.bin/eslint --fix src/sections/inventory/product/view/product-list-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/inventory/product/view/product-list-view.tsx
./node_modules/.bin/tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 4: Commit only if user asked**

```bash
git add src/sections/inventory/product/view/product-list-view.tsx docs/agents/antigravity-erp-handoff.md docs/superpowers/specs/2026-12-03-seed-peixe-fatia-b-design.md docs/superpowers/plans/2026-12-03-seed-peixe-fatia-b.md
git commit -m "$(cat <<'EOF'
docs(seed): Fatia B peixe handoff and toast copy

EOF
)"
```

---

### Task 4: Verification handoff

**Files:** none (commands + checklist)

- [ ] **Step 1: Confirm IDs present in seed file**

```bash
rg -n "prod-peixe-bruto|prod-peixe-frito|order-demo-peixe-001|mov-demo-peixe-proc-out" src/api/firestore/seed-demo.ts
```

Expected: matches for products, batches, order, movement.

- [ ] **Step 2: Smoke checklist (PENDING_USER)**

1. Produtos → Produtos de Teste → toast OK; second click OK.
2. Products list: Peixe In Natura + Peixe Frito.
3. Batches: both peixe lots; FEFO near `2026-12-10` / `2026-12-12`.
4. Processing: `OB-20261203-PEIXE` completed.
5. `/dashboard/production` loads without error.

---

## Spec coverage (self-review)

| Spec item | Task |
|-----------|------|
| Extend `seedDemoErpCatalog` inline | 1–2 |
| Peixe raw + finished + batches | 1 |
| Order + PROCESSING_OUT | 2 |
| Toast copy optional | 3 |
| Handoff | 3 |
| Acceptance smoke | 4 |
| Out of scope (farinha, CF, new buttons, WIP commit) | honored in Global Constraints |
