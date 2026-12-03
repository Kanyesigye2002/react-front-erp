# Account Billing UX — Success, Realtime Plan, Invoice Modal, Billing Address

**Date:** 2026-12-03
**Status:** Approved for planning (Fatia A)
**Route:** `/dashboard/account/billing`
**Depends on:** `docs/superpowers/specs/2026-11-17-saas-billing-asaas-design.md` (Asaas SaaS already in repo)

## 1. Context and scope

### Problem

After Asaas confirms subscription payment, the billing UI still relies on 3.5s polling, has no dedicated success overlay, invoice rows only deep-link to PDF, and billing address is either the company address or a per-card override — there is no enterprise-level “billing address” card that can diverge from the company registration address without replacing it.

### In scope (Fatia A)

1. Success modal overlay on `/dashboard/account/billing` when subscription becomes `active`.
2. Shared Firestore realtime hook `useEnterpriseSubscription` (`onSnapshot` on `enterprises/{enterpriseId}`) wired into billing, workspace plan chip, and nav upgrade.
3. Invoice click opens a read-only modal (amount, status, method, dates, Asaas id, **plan + billed period**, PDF / copy id).
4. Dedicated **Billing address** card with edit dialog:
   - Default: same as company (`billingAddressSameAsCompany: true`) — edits update company address via existing `updateEnterpriseSettings`.
   - Alternate: billing-only address stored on `enterprise.billingAddress` without overwriting company fields.

### Out of scope (deferred)

| Fatia | Topic | When |
|-------|--------|------|
| **B** | Seed products/batches (peixe frito, farinha de tapioca caramelizada, etc.) | After C or when ops asks |
| **C** | BI audit + KPI matrix for production / sales-finance / DRE / ledger / processing / batches | Spec after A plan/impl cycle |
| — | Entitlements Free limits, JWT `planCode` claim, boleto, Asaas event timeline | Prior billing spec deferred items |

## 2. Decisions locked

| Decision | Choice |
|----------|--------|
| Success UX | Modal overlay on billing page (stay on route) |
| Realtime model | Hook `useEnterpriseSubscription` + `onSnapshot` (no Redux/Zustand) |
| Billing address storage | `billingAddressSameAsCompany` + optional `billingAddress` on enterprise doc |
| Invoice modal | Summary + plan + period + PDF/copy (no Asaas event timeline) |
| Implementation style | Surgical patches + new small components (Approach 1) |

## 3. Architecture

```
Asaas webhook → enterprises/{id}.subscription (+ subscriptionInvoices/{paymentId})
                        ↓ onSnapshot
              useEnterpriseSubscription(enterpriseId)
                ├─ account-billing-view (success gate, plan cards)
                ├─ workspaces-popover (plan Label)
                └─ nav-upgrade (upgrade CTA / plan label)
```

- **Source of truth:** Firestore enterprise document + `subscriptionInvoices` subcollection.
- **Webhook:** unchanged event mapping; extended to stamp `planCode` / `planId` / `periodStart` / `periodEnd` on invoice docs when payment confirms.
- **Polling:** demote PIX 3.5s poll to short fallback only while status is `incomplete` / PIX dialog open; primary path is snapshot.
- **Cache:** call `invalidateBillingCache` on first transition to `active` after a pending payment.

## 4. Data model

### 4.1 Enterprise fields (new)

```ts
billingAddressSameAsCompany: boolean; // default true when absent
billingAddress?: {
  name: string;
  phone: string;
  zipCode: string;
  address: string;
  addressNumber: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
} | null;
```

**Resolve effective billing address (pure helper):**

- If `billingAddressSameAsCompany !== false` → company address fields on enterprise (`zipCode`, `address`, …).
- Else → `billingAddress` (required non-empty for card payments that need address).

### 4.2 SubscriptionInvoice (enrich)

Existing fields remain. Add optional:

```ts
planCode?: 'free' | 'pro' | 'ultra';
planId?: string;
periodStart?: string | null;
periodEnd?: string | null;
```

**Client fallback for legacy invoices:** if plan/period missing, modal shows current `enterprise.subscription.planCode` and period with an explicit “plano atual (histórico não gravado)” style note — do not invent historical values.

### 4.3 Writes

| Action | API |
|--------|-----|
| Edit company address while same-as-company | Existing `updateEnterpriseSettings` (company form path) |
| Toggle / save billing-only address | Extend client `updateEnterpriseSettings` (`updateDoc` on `enterprises/{id}`) with `billingAddressSameAsCompany` + `billingAddress` (rules: tenant admin/gestor may update any keys except `subscription`) |
| Invoice enrich | `asaasWebhook` on `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED` (client cannot write invoices) |

Platform-admin-only `updateEnterprise` callable is **not** the tenant path for this feature.

## 5. UI behavior

### 5.1 Success modal

- Opens when subscription transitions to `active` after an in-session payment attempt (PIX or card), or when `sessionStorage` key `erp_billing_awaiting_activation` is set and snapshot already shows `active` on remount (clear key after show).
- Content: check icon, title, plan name, period range, primary CTA “Continuar” (closes modal only).
- Closes PIX / validating dialogs when success opens.

### 5.2 Billing address card

- Shows formatted address line + chip “Mesmo da empresa” | “Só cobrança”.
- **Editar** (admin only; others read-only): dialog with switch “Usar endereço da empresa”.
  - On (`sameAsCompany`): fields are editable; **Salvar** writes company address fields via `updateEnterpriseSettings` (same payload as Account → Company). Billing card keeps mirroring company via snapshot.
  - Off: editable CEP form (same Zod/ViaCEP patterns as company); **Salvar** writes only `billingAddress` + `billingAddressSameAsCompany: false`.
- Changing company address on `/dashboard/account/company` while `sameAsCompany` updates what billing displays via the same enterprise snapshot.

### 5.3 Invoice modal

- Trigger: click invoice row in Faturas card.
- Fields: value, status Label, billingType, dueDate, paidAt, asaasPaymentId (+ copy), plan + period, open PDF if `invoiceUrl`.

### 5.4 i18n

New keys under `billing.*` in `src/locales/langs/{pt,en,es}/common.json`. Default copy PT-BR.

## 6. Error handling and edges

- Snapshot error → toast via `getFirebaseErrorMessage`; keep poll fallback while payment pending.
- No `invoiceUrl` → hide PDF button.
- Non-admin → address card without Edit.
- Invalid CEP → same validation as company form.
- Payment confirms with tab closed → one-shot success on next billing visit via `sessionStorage` key `erp_billing_awaiting_activation`.

## 7. Files to create / change

### Create

- `src/hooks/use-enterprise-subscription.ts`
- `src/sections/account/account-billing-address-card.tsx`
- `src/sections/account/account-billing-address-dialog.tsx`
- `src/sections/account/account-billing-success-dialog.tsx`
- `src/sections/account/account-billing-invoice-dialog.tsx`
- `src/sections/billing/billing-address.ts` + `billing-address.test.ts` (`resolveEffectiveBillingAddress`)

### Change

- `src/sections/account/account-billing-view.tsx` — hook, success gate, grid slot for address card
- `src/sections/account/account-billing-history.tsx` — row click → invoice modal
- `src/sections/account/account-company-form.tsx` — optional chip that billing may mirror this address
- `src/layouts/components/workspaces-popover.tsx` — consume subscription hook
- `src/layouts/components/nav-upgrade.tsx` — consume subscription hook
- `src/api/firestore/platform.ts` — types + `updateEnterpriseSettings` payload
- `src/api/firestore/billing.ts` — invoice map + types
- `functions/index.js` `asaasWebhook` — stamp plan/period on invoice payload
- No new CF for address — reuse client `updateEnterpriseSettings`
- i18n `common.json` (pt/en/es)

## 8. Acceptance criteria

1. PIX payment → webhook → success modal; workspace/nav plan chip updates without full page reload.
2. Card payment confirmed immediately → same success modal.
3. Invoice row click → modal with plan + period + PDF/copy when available.
4. Edit with same-as-company → `/dashboard/account/company` reflects new address.
5. Billing-only address → company form unchanged; billing card shows the new address.
6. ESLint zero warnings + `tsc --noEmit` clean on touched TS/TSX.

## 9. Testing

- Unit: `resolveEffectiveBillingAddress` (same vs billing-only; missing billing when flag false).
- Manual smoke: criteria in §8 against sandbox Asaas + local Vite.

## 10. Implementation order (for writing-plans)

1. Types + `resolveEffectiveBillingAddress` + CF/settings write for billing address fields.
2. `useEnterpriseSubscription` + wire popover/nav-upgrade.
3. Success modal + demote poll.
4. Invoice modal + webhook enrich.
5. Billing address card/dialog + company sync behavior.
6. i18n + verification (eslint/tsc/smoke).

## 11. Roadmap after this spec

1. **writing-plans** for Fatia A → implement.
2. **Fatia C** brainstorm: BI/KPI audit across the six managerial routes (diagnostic already explored in session).
3. **Fatia B** seed products/batches for processing demo data.
