# Account Billing UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After Asaas confirms payment, show a success modal on `/dashboard/account/billing`, sync plan chips in realtime via `onSnapshot`, open an invoice detail modal (with plan + period), and add an enterprise billing-address card that can mirror company or store a billing-only address.

**Architecture:** Firestore `enterprises/{id}` remains source of truth. New hook `useEnterpriseSubscription` listens with `onSnapshot` and feeds billing UI, `NavUpgrade`, and the current workspace plan chip. Address writes reuse client `updateEnterpriseSettings` (`updateDoc`). Invoice plan/period enrichment happens only in `asaasWebhook` (clients cannot write `subscriptionInvoices`).

**Tech Stack:** React 18, MUI 5, Vite, Firestore (`onSnapshot` / `updateDoc`), Cloud Functions webhook (`functions/index.js`), Vitest, i18n pt/en/es.

**Spec:** `docs/superpowers/specs/2026-12-03-account-billing-ux-design.md`

## Global Constraints

- Auth remains Firebase (`CONFIG.auth.method = 'firebase'`).
- Never invent client `role: 'admin'` when claims are missing.
- Never write `subscription` from the client (Firestore rules + CF-only).
- Never write `subscriptionInvoices` from the client (`allow write: if false`).
- Field names in English; UI default language `pt`.
- Toast + `getFirebaseErrorMessage` for errors.
- Before finishing any `.ts`/`.tsx` batch: `eslint --fix` + `eslint --max-warnings=0` on touched files + `tsc --noEmit`.
- Import order: `perfectionist/sort-imports` line-length asc.
- Do not implement Fatia B (seed products) or Fatia C (BI KPIs) in this plan.
- Do not add Redux/Zustand for billing.

---

## File map

| File | Responsibility |
|------|----------------|
| `src/sections/billing/billing-address.ts` | Pure `resolveEffectiveBillingAddress` |
| `src/sections/billing/billing-address.test.ts` | Vitest |
| `src/api/firestore/platform.ts` | `Enterprise` fields + `mapEnterprise` + `updateEnterpriseSettings` payload |
| `src/api/firestore/billing.ts` | `SubscriptionInvoice` plan/period fields + `mapInvoice` |
| `src/hooks/use-enterprise-subscription.ts` | `onSnapshot` enterprise doc → subscription + enterprise |
| `src/layouts/components/nav-upgrade.tsx` | Consume hook for plan chip |
| `src/layouts/components/workspaces-popover.tsx` | Overlay live `planCode` for active workspace |
| `src/sections/account/account-billing-success-dialog.tsx` | Success overlay |
| `src/sections/account/account-billing-invoice-dialog.tsx` | Invoice detail modal |
| `src/sections/account/account-billing-address-card.tsx` | Billing address card |
| `src/sections/account/account-billing-address-dialog.tsx` | Edit address dialog |
| `src/sections/account/account-billing-history.tsx` | Row click → open invoice modal |
| `src/sections/account/account-billing-view.tsx` | Wire hook, success, address card, demote poll |
| `src/sections/account/account-company-form.tsx` | Optional chip when billing mirrors company |
| `functions/index.js` | Enrich invoice with plan/period in webhook |
| `src/locales/langs/{pt,en,es}/common.json` | New `billing.*` keys |

---

### Task 1: Pure billing address resolver (TDD)

**Files:**
- Create: `src/sections/billing/billing-address.ts`
- Create: `src/sections/billing/billing-address.test.ts`

**Interfaces:**
- Produces:

```ts
export type BillingAddressFields = {
  name: string;
  phone: string;
  zipCode: string;
  address: string;
  addressNumber: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
};

export type ResolveBillingAddressInput = {
  billingAddressSameAsCompany?: boolean | null;
  billingAddress?: BillingAddressFields | null;
  company: Partial<BillingAddressFields> & { name?: string; phone?: string };
};

/** When flag is not explicitly false, use company fields. */
export function resolveEffectiveBillingAddress(
  input: ResolveBillingAddressInput
): BillingAddressFields;
```

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';

import { resolveEffectiveBillingAddress } from './billing-address';

describe('resolveEffectiveBillingAddress', () => {
  const company = {
    name: 'Empresa X',
    phone: '11999990000',
    zipCode: '01310100',
    address: 'Av Paulista',
    addressNumber: '1000',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
  };

  const billingOnly = {
    name: 'Financeiro',
    phone: '11988887777',
    zipCode: '20040020',
    address: 'Rua da Assembleia',
    addressNumber: '10',
    neighborhood: 'Centro',
    city: 'Rio de Janeiro',
    state: 'RJ',
  };

  it('uses company when flag is true', () => {
    expect(
      resolveEffectiveBillingAddress({
        billingAddressSameAsCompany: true,
        billingAddress: billingOnly,
        company,
      })
    ).toMatchObject({ address: 'Av Paulista', city: 'São Paulo' });
  });

  it('uses company when flag is undefined', () => {
    expect(
      resolveEffectiveBillingAddress({
        billingAddressSameAsCompany: undefined,
        billingAddress: billingOnly,
        company,
      }).city
    ).toBe('São Paulo');
  });

  it('uses billingAddress when flag is false', () => {
    expect(
      resolveEffectiveBillingAddress({
        billingAddressSameAsCompany: false,
        billingAddress: billingOnly,
        company,
      })
    ).toMatchObject({ address: 'Rua da Assembleia', city: 'Rio de Janeiro' });
  });

  it('returns empty strings when flag false and billing missing', () => {
    const result = resolveEffectiveBillingAddress({
      billingAddressSameAsCompany: false,
      billingAddress: null,
      company,
    });
    expect(result.address).toBe('');
    expect(result.city).toBe('');
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

Run: `./node_modules/.bin/vitest run src/sections/billing/billing-address.test.ts`

Expected: FAIL (module not found)

- [ ] **Step 3: Implement helper**

```ts
export type BillingAddressFields = {
  name: string;
  phone: string;
  zipCode: string;
  address: string;
  addressNumber: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
};

export type ResolveBillingAddressInput = {
  billingAddressSameAsCompany?: boolean | null;
  billingAddress?: BillingAddressFields | null;
  company: Partial<BillingAddressFields> & { name?: string; phone?: string };
};

function emptyAddress(): BillingAddressFields {
  return {
    name: '',
    phone: '',
    zipCode: '',
    address: '',
    addressNumber: '',
    neighborhood: '',
    city: '',
    state: '',
  };
}

function fromPartial(src: Partial<BillingAddressFields> | null | undefined): BillingAddressFields {
  const base = emptyAddress();
  if (!src) return base;
  return {
    name: String(src.name ?? ''),
    phone: String(src.phone ?? ''),
    zipCode: String(src.zipCode ?? ''),
    address: String(src.address ?? ''),
    addressNumber: String(src.addressNumber ?? ''),
    complement: src.complement ? String(src.complement) : undefined,
    neighborhood: String(src.neighborhood ?? ''),
    city: String(src.city ?? ''),
    state: String(src.state ?? ''),
  };
}

export function resolveEffectiveBillingAddress(
  input: ResolveBillingAddressInput
): BillingAddressFields {
  if (input.billingAddressSameAsCompany === false) {
    return fromPartial(input.billingAddress);
  }
  return fromPartial(input.company);
}
```

- [ ] **Step 4: Run test — expect PASS**

Run: `./node_modules/.bin/vitest run src/sections/billing/billing-address.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/sections/billing/billing-address.ts src/sections/billing/billing-address.test.ts
git commit -m "$(cat <<'EOF'
feat(billing): add resolveEffectiveBillingAddress helper

EOF
)"
```

---

### Task 2: Enterprise + invoice types and mappers

**Files:**
- Modify: `src/api/firestore/platform.ts` (`Enterprise`, `mapEnterprise`, `updateEnterpriseSettings`, `EnterpriseAddressInput` area)
- Modify: `src/api/firestore/billing.ts` (`SubscriptionInvoice`, `mapInvoice`)

**Interfaces:**
- Consumes: `BillingAddressFields` shape (inline duplicate or import from billing-address — prefer import type from `src/sections/billing/billing-address` only if no circular import; otherwise duplicate the object type next to `Enterprise`)
- Produces: `Enterprise.billingAddressSameAsCompany?: boolean`, `Enterprise.billingAddress?: BillingAddressFields | null`, invoice optional `planCode`, `planId`, `periodStart`, `periodEnd`

- [ ] **Step 1: Extend `Enterprise` and `mapEnterprise`**

Add to `Enterprise`:

```ts
billingAddressSameAsCompany?: boolean;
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

In `mapEnterprise`, after `billingCards`:

```ts
billingAddressSameAsCompany: data.billingAddressSameAsCompany !== false,
billingAddress: mapBillingAddressObject(data.billingAddress),
```

Add helper `mapBillingAddressObject` in the same file (mirror card address mapping pattern in `billing.ts`).

- [ ] **Step 2: Extend `updateEnterpriseSettings`**

```ts
export async function updateEnterpriseSettings(
  enterpriseId: string,
  data: Partial<EnterpriseAddressInput> & {
    name?: string;
    uiSettings?: EnterpriseUiSettings;
    billingAddressSameAsCompany?: boolean;
    billingAddress?: Enterprise['billingAddress'];
  }
): Promise<void> {
  const ref = doc(FIRESTORE, 'enterprises', enterpriseId);
  const now = new Date().toISOString();
  await updateDoc(
    ref,
    omitUndefined({
      ...data,
      updatedAt: now,
    })
  );
}
```

- [ ] **Step 3: Extend `SubscriptionInvoice` + `mapInvoice`**

```ts
export type SubscriptionInvoice = {
  id: string;
  asaasPaymentId: string;
  status: string;
  value: number;
  dueDate: string;
  paidAt: string | null;
  invoiceUrl: string | null;
  billingType: string;
  planCode?: PlanCode;
  planId?: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  createdAt: string;
  updatedAt: string;
};
```

Map optional fields with the same PlanCode guard used in `mapSubscription`.

- [ ] **Step 4: Lint + tsc on touched files**

```bash
./node_modules/.bin/eslint --fix src/api/firestore/platform.ts src/api/firestore/billing.ts
./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/platform.ts src/api/firestore/billing.ts
./node_modules/.bin/tsc --noEmit
```

Expected: 0 errors / 0 warnings

- [ ] **Step 5: Commit**

```bash
git add src/api/firestore/platform.ts src/api/firestore/billing.ts
git commit -m "$(cat <<'EOF'
feat(billing): enterprise billingAddress + invoice plan/period types

EOF
)"
```

---

### Task 3: `useEnterpriseSubscription` hook

**Files:**
- Create: `src/hooks/use-enterprise-subscription.ts`

**Interfaces:**
- Consumes: `doc`, `onSnapshot` from `firebase/firestore`; `FIRESTORE`; `mapEnterprise` — **if `mapEnterprise` is not exported**, export it from `platform.ts` OR duplicate a thin `mapEnterpriseSubscription` + needed fields. Prefer exporting `mapEnterprise` (or a new `subscribeEnterprise` in `platform.ts`).
- Produces:

```ts
export type UseEnterpriseSubscriptionResult = {
  enterprise: Enterprise | null;
  subscription: EnterpriseSubscription | null;
  loading: boolean;
  error: Error | null;
};

export function useEnterpriseSubscription(
  enterpriseId?: string | null
): UseEnterpriseSubscriptionResult;
```

- [ ] **Step 1: Prefer API helper in platform**

Add to `src/api/firestore/platform.ts`:

```ts
import { doc, onSnapshot } from 'firebase/firestore';
// (merge with existing firestore imports)

export function subscribeEnterprise(
  enterpriseId: string,
  onData: (enterprise: Enterprise | null) => void,
  onError?: (error: Error) => void
): () => void {
  const ref = doc(FIRESTORE, 'enterprises', enterpriseId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapEnterprise(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => onError?.(err)
  );
}
```

- [ ] **Step 2: Implement hook**

```ts
import type { Enterprise } from 'src/api/firestore/platform';
import type { EnterpriseSubscription } from 'src/api/firestore/billing';

import { useState, useEffect } from 'react';

import { subscribeEnterprise } from 'src/api/firestore/platform';

export type UseEnterpriseSubscriptionResult = {
  enterprise: Enterprise | null;
  subscription: EnterpriseSubscription | null;
  loading: boolean;
  error: Error | null;
};

export function useEnterpriseSubscription(
  enterpriseId?: string | null
): UseEnterpriseSubscriptionResult {
  const [enterprise, setEnterprise] = useState<Enterprise | null>(null);
  const [loading, setLoading] = useState(Boolean(enterpriseId));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!enterpriseId) {
      setEnterprise(null);
      setLoading(false);
      setError(null);
      return undefined;
    }

    setLoading(true);
    const unsub = subscribeEnterprise(
      enterpriseId,
      (ent) => {
        setEnterprise(ent);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err);
        setLoading(false);
      }
    );
    return unsub;
  }, [enterpriseId]);

  return {
    enterprise,
    subscription: enterprise?.subscription ?? null,
    loading,
    error,
  };
}
```

- [ ] **Step 3: Lint + tsc**

```bash
./node_modules/.bin/eslint --fix src/hooks/use-enterprise-subscription.ts src/api/firestore/platform.ts
./node_modules/.bin/eslint --max-warnings=0 src/hooks/use-enterprise-subscription.ts src/api/firestore/platform.ts
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/hooks/use-enterprise-subscription.ts src/api/firestore/platform.ts
git commit -m "$(cat <<'EOF'
feat(billing): add useEnterpriseSubscription onSnapshot hook

EOF
)"
```

---

### Task 4: Wire live plan into NavUpgrade + WorkspacesPopover

**Files:**
- Modify: `src/layouts/components/nav-upgrade.tsx`
- Modify: `src/layouts/components/workspaces-popover.tsx`

**Interfaces:**
- Consumes: `useEnterpriseSubscription(enterpriseId)`

- [ ] **Step 1: Replace one-shot `getEnterprise` in `NavUpgrade`**

Remove `useState`/`useEffect`/`getEnterprise`. Use:

```ts
const { subscription } = useEnterpriseSubscription(enterpriseId);
const planCode = subscription?.planCode || 'free';
```

Keep existing label/color helpers.

- [ ] **Step 2: Overlay live plan on active workspace chip**

In `workspaces-popover.tsx`, after `currentWorkspace` is known:

```ts
const { subscription: liveSub } = useEnterpriseSubscription(activeEnterpriseId);
const livePlanCode = liveSub?.planCode || currentWorkspace.planCode;
const planColor = getPlanLabelColor(livePlanCode, currentWorkspace.plan);
```

Use `livePlanCode` for the visible Label of the **current** workspace only (list options can stay from `listAccessibleWorkspaces` until next fetch).

- [ ] **Step 3: Lint + tsc on those files**

```bash
./node_modules/.bin/eslint --fix src/layouts/components/nav-upgrade.tsx src/layouts/components/workspaces-popover.tsx
./node_modules/.bin/eslint --max-warnings=0 src/layouts/components/nav-upgrade.tsx src/layouts/components/workspaces-popover.tsx
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add src/layouts/components/nav-upgrade.tsx src/layouts/components/workspaces-popover.tsx
git commit -m "$(cat <<'EOF'
feat(billing): live plan chip via useEnterpriseSubscription

EOF
)"
```

---

### Task 5: Success dialog + session flag + billing view wiring

**Files:**
- Create: `src/sections/account/account-billing-success-dialog.tsx`
- Modify: `src/sections/account/account-billing-view.tsx`

**Interfaces:**
- Consumes: `useEnterpriseSubscription`, plans list for name lookup
- Session key: `erp_billing_awaiting_activation` (value = planCode string)

- [ ] **Step 1: Create success dialog component**

```tsx
import Dialog from '@mui/material/Dialog';
import Button from '@mui/material/Button';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';

import { Iconify } from 'src/components/iconify';

type Props = {
  open: boolean;
  planName: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  onContinue: () => void;
  title: string;
  continueLabel: string;
  periodLabel: string;
};

export function AccountBillingSuccessDialog({
  open,
  planName,
  periodStart,
  periodEnd,
  onContinue,
  title,
  continueLabel,
  periodLabel,
}: Props) {
  return (
    <Dialog open={open} maxWidth="xs" fullWidth onClose={onContinue}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack alignItems="center" spacing={2} sx={{ py: 2 }}>
          <Iconify icon="solar:check-circle-bold" width={64} sx={{ color: 'success.main' }} />
          <Typography variant="h6">{planName}</Typography>
          {(periodStart || periodEnd) && (
            <Typography variant="body2" color="text.secondary">
              {periodLabel}: {periodStart || '—'} → {periodEnd || '—'}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={onContinue}>
          {continueLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
```

(Adjust Iconify icon to one already used in the repo if `solar:check-circle-bold` missing.)

- [ ] **Step 2: Wire activation detection in `account-billing-view.tsx`**

1. Import `useEnterpriseSubscription` and success dialog.
2. Keep existing load for plans/invoices/config; sync local `enterprise` state from snapshot when present (`setEnterprise(liveEnterprise)`).
3. On `startSubscription` start (PIX or card):  
   `sessionStorage.setItem('erp_billing_awaiting_activation', plan.code)`.
4. `useEffect` watching `subscription`:
   - If `subscription?.status === 'active'` AND `sessionStorage.getItem('erp_billing_awaiting_activation')` is set → open success dialog, set confirmed plan from storage/subscription, `sessionStorage.removeItem(...)`, `invalidateBillingCache`, close PIX/validating, refresh invoices once.
5. On card immediate confirm path: same success dialog (replace toast-only or keep toast + dialog — prefer dialog as primary).

- [ ] **Step 3: Demote PIX poll**

Keep `startPixPoll` as fallback only: if snapshot already drove success, `stopPixPoll` immediately. Poll interval may stay 3.5s but success gate is snapshot-first.

- [ ] **Step 4: Lint + tsc**

```bash
./node_modules/.bin/eslint --fix src/sections/account/account-billing-success-dialog.tsx src/sections/account/account-billing-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/account/account-billing-success-dialog.tsx src/sections/account/account-billing-view.tsx
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add src/sections/account/account-billing-success-dialog.tsx src/sections/account/account-billing-view.tsx
git commit -m "$(cat <<'EOF'
feat(billing): success modal on subscription activation

EOF
)"
```

---

### Task 6: Invoice modal + history click + webhook enrich

**Files:**
- Create: `src/sections/account/account-billing-invoice-dialog.tsx`
- Modify: `src/sections/account/account-billing-history.tsx`
- Modify: `src/sections/account/account-billing-view.tsx` (pass selected invoice + fallback plan/period)
- Modify: `functions/index.js` (webhook `invPayload`)

**Interfaces:**
- History: `onSelectInvoice?: (invoice: SubscriptionInvoice) => void`
- Dialog props: invoice + fallback `{ planCode, periodStart, periodEnd }` + `legacyPlanNote` when invoice lacks plan fields

- [ ] **Step 1: Webhook enrich**

In `functions/index.js` where `invPayload` is built (~1416), after reading `entSub`:

```js
const enrichPlanCode = entSub.pendingPlanCode || entSub.planCode || null;
const enrichPlanId = entSub.pendingPlanId || entSub.planId || null;
const enrichPeriodStart = entSub.currentPeriodStart || null;
const enrichPeriodEnd = entSub.currentPeriodEnd || null;

const invPayload = {
  asaasPaymentId,
  status: String(payment.status || ''),
  value: Number(payment.value || 0),
  dueDate: String(payment.dueDate || ''),
  paidAt: payment.paymentDate ? String(payment.paymentDate) : null,
  invoiceUrl: payment.invoiceUrl || payment.bankSlipUrl || null,
  billingType: String(payment.billingType || ''),
  planCode: enrichPlanCode,
  planId: enrichPlanId,
  periodStart: enrichPeriodStart,
  periodEnd: enrichPeriodEnd,
  updatedAt: now,
  ...(existingInv.exists ? {} : { createdAt: now }),
};
```

Apply the same enrich fields in the other `invRef.set` sites in `startSubscription` paths (~1132 and ~1250) so first invoice write also has plan/period when available.

**Note:** For PIX, period may be set on enterprise *after* invoice write in the same webhook. Order matters: if period is patched after invoice, either (a) write invoice **after** period patch when status becomes active, or (b) second merge on invoice when applying active patch. Prefer (b): after `entRef.update(patch)` when `status === 'active'`, also `invRef.set({ periodStart, periodEnd, planCode, planId }, { merge: true })` using the patched values.

- [ ] **Step 2: Invoice dialog UI**

Show: value (`fCurrency`), status, billingType, dueDate, paidAt, asaasPaymentId + copy button, plan label, period, PDF link if `invoiceUrl`. If using fallback plan fields, show translated note key `billing.invoiceLegacyPlanNote`.

- [ ] **Step 3: History row click**

Make the row `ButtonBase`/`Box` clickable calling `onSelectInvoice(invoice)`. Keep PDF as secondary action that `stopPropagation`.

- [ ] **Step 4: Wire in billing view**

State `selectedInvoice`; open dialog; pass `subscription` period/plan as fallback.

- [ ] **Step 5: Lint + tsc (frontend)**

```bash
./node_modules/.bin/eslint --fix \
  src/sections/account/account-billing-invoice-dialog.tsx \
  src/sections/account/account-billing-history.tsx \
  src/sections/account/account-billing-view.tsx
./node_modules/.bin/eslint --max-warnings=0 \
  src/sections/account/account-billing-invoice-dialog.tsx \
  src/sections/account/account-billing-history.tsx \
  src/sections/account/account-billing-view.tsx
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add \
  src/sections/account/account-billing-invoice-dialog.tsx \
  src/sections/account/account-billing-history.tsx \
  src/sections/account/account-billing-view.tsx \
  functions/index.js
git commit -m "$(cat <<'EOF'
feat(billing): invoice detail modal + webhook plan/period enrich

EOF
)"
```

---

### Task 7: Billing address card + edit dialog

**Files:**
- Create: `src/sections/account/account-billing-address-card.tsx`
- Create: `src/sections/account/account-billing-address-dialog.tsx`
- Modify: `src/sections/account/account-billing-view.tsx`
- Modify: `src/sections/account/account-company-form.tsx` (optional chip)

**Interfaces:**
- Consumes: `resolveEffectiveBillingAddress`, `updateEnterpriseSettings`, `formatBillingAddressLine` / ViaCEP patterns from company form
- Edit allowed when `user.role === 'admin'` (tenant admin). If only gestor, read-only (match product decision: prefer `admin` per prior billing plan).

- [ ] **Step 1: Address card**

Props: `addressLine`, `sameAsCompany`, `canEdit`, `onEdit`, labels via `t(...)`.

Chip: `billing.addressSameAsCompany` | `billing.addressBillingOnly`.

- [ ] **Step 2: Address dialog**

- Switch `sameAsCompany`.
- When true: form fields bound to company values; on save call:

```ts
await updateEnterpriseSettings(enterpriseId, {
  billingAddressSameAsCompany: true,
  zipCode, address, addressNumber, complement, neighborhood, city, state,
  // name/phone as company form does
});
```

- When false: save:

```ts
await updateEnterpriseSettings(enterpriseId, {
  billingAddressSameAsCompany: false,
  billingAddress: { name, phone, zipCode, address, addressNumber, complement, neighborhood, city, state },
});
```

Reuse Zod + ViaCEP approach from `account-company-form.tsx` (copy minimal field set; do not invent new CEP client).

- [ ] **Step 3: Place card in billing grid**

In `account-billing-view.tsx` Grid, add card below payment method / beside invoices (match existing Grid breakpoints). Effective address:

```ts
const effective = resolveEffectiveBillingAddress({
  billingAddressSameAsCompany: enterprise?.billingAddressSameAsCompany,
  billingAddress: enterprise?.billingAddress,
  company: {
    name: enterprise?.name || enterprise?.tradeName,
    phone: enterprise?.phone,
    zipCode: enterprise?.zipCode,
    address: enterprise?.address,
    addressNumber: enterprise?.addressNumber,
    complement: enterprise?.complement,
    neighborhood: enterprise?.neighborhood,
    city: enterprise?.city,
    state: enterprise?.state,
  },
});
```

Prefer this over card-only address for the dedicated card (plan/payment method card may still use selected card override).

- [ ] **Step 4: Company form chip**

If `enterprise.billingAddressSameAsCompany !== false`, show small info Alert/chip: `t('billing.companyAddressMirroredHint')`.

- [ ] **Step 5: Lint + tsc**

```bash
./node_modules/.bin/eslint --fix \
  src/sections/account/account-billing-address-card.tsx \
  src/sections/account/account-billing-address-dialog.tsx \
  src/sections/account/account-billing-view.tsx \
  src/sections/account/account-company-form.tsx
./node_modules/.bin/eslint --max-warnings=0 \
  src/sections/account/account-billing-address-card.tsx \
  src/sections/account/account-billing-address-dialog.tsx \
  src/sections/account/account-billing-view.tsx \
  src/sections/account/account-company-form.tsx
./node_modules/.bin/tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add \
  src/sections/account/account-billing-address-card.tsx \
  src/sections/account/account-billing-address-dialog.tsx \
  src/sections/account/account-billing-view.tsx \
  src/sections/account/account-company-form.tsx
git commit -m "$(cat <<'EOF'
feat(billing): billing address card with company vs billing-only

EOF
)"
```

---

### Task 8: i18n keys (pt/en/es)

**Files:**
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`

- [ ] **Step 1: Add keys under `billing`**

```json
"successTitle": "Assinatura ativada",
"successContinue": "Continuar",
"successPeriod": "Período",
"invoiceDetails": "Detalhes da fatura",
"invoicePaidAt": "Pago em",
"invoiceCopyId": "Copiar ID",
"invoiceOpenPdf": "Abrir PDF",
"invoicePlan": "Plano",
"invoicePeriod": "Período cobrado",
"invoiceLegacyPlanNote": "Plano atual (histórico não gravado nesta fatura)",
"billingAddressCard": "Endereço de cobrança",
"addressSameAsCompany": "Mesmo da empresa",
"addressBillingOnly": "Só cobrança",
"addressEdit": "Editar",
"addressUseCompany": "Usar endereço da empresa",
"addressSaveSuccess": "Endereço de cobrança atualizado",
"addressSaveError": "Não foi possível salvar o endereço",
"companyAddressMirroredHint": "Este endereço também é usado na cobrança da assinatura"
```

Mirror EN/ES with equivalent copy.

- [ ] **Step 2: Commit**

```bash
git add src/locales/langs/pt/common.json src/locales/langs/en/common.json src/locales/langs/es/common.json
git commit -m "$(cat <<'EOF'
feat(i18n): billing success, invoice modal, address card strings

EOF
)"
```

---

### Task 9: Final verification + handoff note

**Files:**
- Modify: `docs/agents/antigravity-erp-handoff.md` (short Fatia A done note)

- [ ] **Step 1: Full quality gate on all touched TS/TSX from this plan**

```bash
./node_modules/.bin/eslint --max-warnings=0 \
  src/sections/billing/billing-address.ts \
  src/sections/billing/billing-address.test.ts \
  src/hooks/use-enterprise-subscription.ts \
  src/api/firestore/platform.ts \
  src/api/firestore/billing.ts \
  src/layouts/components/nav-upgrade.tsx \
  src/layouts/components/workspaces-popover.tsx \
  src/sections/account/account-billing-view.tsx \
  src/sections/account/account-billing-history.tsx \
  src/sections/account/account-billing-success-dialog.tsx \
  src/sections/account/account-billing-invoice-dialog.tsx \
  src/sections/account/account-billing-address-card.tsx \
  src/sections/account/account-billing-address-dialog.tsx \
  src/sections/account/account-company-form.tsx
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/vitest run src/sections/billing/billing-address.test.ts
```

Expected: all green.

- [ ] **Step 2: Manual smoke checklist (human / sandbox Asaas)**

1. PIX → confirm → success modal; nav/workspace plan updates without F5.
2. Card confirmed → success modal.
3. Click invoice → modal with plan/period/PDF.
4. sameAsCompany edit → company page shows new address.
5. Billing-only address → company unchanged.

- [ ] **Step 3: Handoff note + commit**

Add under Feito in handoff: Billing UX Fatia A (success modal, `useEnterpriseSubscription`, invoice modal, billing address). Deploy note: redeploy `functions` for webhook enrich.

```bash
git add docs/agents/antigravity-erp-handoff.md
git commit -m "$(cat <<'EOF'
docs: note billing UX Fatia A in handoff

EOF
)"
```

---

## Spec coverage self-check

| Spec requirement | Task |
|------------------|------|
| Success modal overlay | Task 5 |
| `useEnterpriseSubscription` + billing/nav/workspace | Tasks 3–5 |
| Invoice modal + plan/period | Task 6 |
| Billing address card same vs only | Task 7 |
| `updateEnterpriseSettings` client write | Tasks 2, 7 |
| Webhook invoice enrich | Task 6 |
| sessionStorage remount success | Task 5 |
| i18n pt/en/es | Task 8 |
| Unit test resolver | Task 1 |
| ESLint/tsc zero warnings | Tasks 2–7, 9 |
| Out of scope B/C | Not scheduled |

## Placeholder / consistency scan

- Session key fixed: `erp_billing_awaiting_activation`.
- Address write path: client `updateEnterpriseSettings` (not CF) — matches live code.
- Invoice writes: webhook only.
- Plan chip live overlay does not require rewriting `listAccessibleWorkspaces`.
