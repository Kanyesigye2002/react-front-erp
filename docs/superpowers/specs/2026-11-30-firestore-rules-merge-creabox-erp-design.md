# Design: Merge Firestore Rules — CREABOX + ERP/PDV

**Date:** 2026-11-30  
**Status:** Approved (awaiting user review of this file)  
**Firebase project:** `checkout-shop-b5bb3` (single `(default)` database)  
**Approach:** Path-union merge (Approach 1)

## 1. Context

Two frontends share the same Cloud Firestore project:

| App | Repo | Data root | Auth model |
|-----|------|-----------|------------|
| CREABOX (e-commerce / checkout) | `fuse/ds3i-pay` | Top-level collections (`products`, `orders`, `customers`, `staff`, …) | Staff claims + `staff/{uid}`; customer ownership |
| ERP / PDV Minimals | `reactjs/minimals` | `enterprises/{enterpriseId}/…` + platform docs | Claims `enterpriseId` + `role` (`admin`\|`gestor`\|`operador`) + `platformAdmin`; member `permissions` |

Deploying either app’s `firestore.rules` alone overwrites the other. CREABOX ends with a catch-all deny; Minimals alone leaves CREABOX paths unmatched (default deny). Both apps break unless rules are merged.

### Decisions (brainstorming)

| Topic | Choice |
|-------|--------|
| Shared Auth users | **A** — separate users (CREABOX staff ≠ ERP tenant members) |
| Multi-enterprise ERP | Already covered by `platformAdmin` in Minimals |
| Canonical rules file | **A** — `minimals/firestore.rules` |
| CREABOX after merge | **A** — stop deploying Firestore rules from `ds3i-pay` |
| Merge strategy | **1** — union by path; prefix ERP helpers; keep CREABOX helpers as-is |

## 2. Goals

1. One deployed ruleset where CREABOX and ERP/PDV both work.
2. Preserve every CREABOX permission behavior (no intentional CREABOX ACL change).
3. Preserve Minimals ERP/PDV permission behavior (`erpHasPerm` / Slice F + PDV ORs §8.1).
4. Single owner of deploy: Minimals → `firebase deploy --only firestore:rules --project checkout-shop-b5bb3`.
5. Prevent accidental overwrite from CREABOX deploys.

## 3. Non-goals

- Migrating CREABOX data under `enterprises/`
- Separate Firestore databases
- Storage rules / Realtime Database rules
- Changing frontend TypeScript or Cloud Functions auth
- Automated rules unit tests in the emulator (optional later; smoke is the gate)
- Synchronizing a live copy of rules into `ds3i-pay` on every change

## 4. Architecture

```
minimals/firestore.rules   ← canonical source of truth
        │
        ▼
firebase deploy --only firestore:rules --project checkout-shop-b5bb3
        │
        ▼
checkout-shop-b5bb3 / (default)
  ├── enterprises/{id}/…     ERP/PDV
  ├── plans, platform*, users, publicStoreIndex
  └── products, orders, customers, staff, …   CREABOX
```

`ds3i-pay` keeps a stub or README pointer; its `firebase.json` must not deploy Firestore rules (remove or comment the `firestore.rules` target so `firebase deploy` from that repo cannot overwrite).

## 5. File layout (canonical)

Order inside `minimals/firestore.rules`:

1. `rules_version = '2';` + `service cloud.firestore`
2. Section comment `// === ERP / PDV (Minimals) helpers ===`
3. ERP helpers (prefixed)
4. Section comment `// === CREABOX (ds3i-pay) helpers ===`
5. CREABOX helpers (current names unchanged)
6. Section comment `// === ERP / PDV matches ===`
7. All Minimals `match` blocks (helpers renamed to `erp*`)
8. Section comment `// === CREABOX matches ===`
9. All CREABOX `match` blocks (behavior unchanged)
10. Catch-all **once**, at the end:

```
match /{document=**} {
  allow read, write: if false;
}
```

Do not keep two catch-alls. Do not place the catch-all before CREABOX matches.

## 6. Helper renaming (ERP only)

| Current (Minimals) | Merged name |
|--------------------|-------------|
| `signedIn` | `erpSignedIn` |
| `roleOk` | `erpRoleOk` |
| `sameEnterprise` | `erpSameEnterprise` |
| `isAdminOrGestor` | `erpIsAdminOrGestor` |
| `isPlatformAdmin` | `erpIsPlatformAdmin` |
| `isTenantAdmin` | `erpIsTenantAdmin` |
| `memberDoc` | `erpMemberDoc` |
| `hasDefaultOperatorPerm` | `erpHasDefaultOperatorPerm` |
| `memberHasExplicitPerm` | `erpMemberHasExplicitPerm` |
| `memberUsesDefaultPerms` | `erpMemberUsesDefaultPerms` |
| `hasPerm` | `erpHasPerm` |
| `isValidWaiterTableOrder` | `erpIsValidWaiterTableOrder` |
| `isValidBankReconciliationEntry` | `erpIsValidBankReconciliationEntry` |

CREABOX helpers stay: `isSignedIn`, `isStaff`, `isAdmin`, `hasPermission`, `ownsOrder`, etc.

### Claim isolation (users are separate)

- ERP matches require `enterprises/{enterpriseId}/…` (or platform paths) and ERP helpers (`erpSameEnterprise` / `erpIsPlatformAdmin`). A CREABOX staff user without `enterpriseId` claim cannot satisfy tenant ERP rules.
- CREABOX matches use `isStaff()` / customer ownership. An ERP tenant user without `staff/{uid}` and without CREABOX staff claims cannot write staff-only paths. Public CREABOX reads (`products` `allow read: if true`, etc.) remain as today.
- Shared claim name `token.role` exists in both worlds; path + helper pairing prevents cross-app elevation for the decided user model (separate users).

## 7. Collection map

### 7.1 ERP / PDV (behavior unchanged; helpers renamed)

| Path | read | write |
|------|------|--------|
| `enterprises/{enterpriseId}` | platformAdmin \| sameEnterprise + roleOk | create/delete: platformAdmin; update: platformAdmin \| admin/gestor without touching `subscription` |
| `…/subscriptionInvoices/{id}` | platformAdmin \| tenant admin | write: false |
| `plans/{planId}` | signed in | write: false |
| `platformSettings/{docId}` | platformAdmin | write: false |
| `platformSecrets/{docId}` | false | false |
| `…/secrets/{docId}` | false | false |
| `…/products/{id}` | `products` \| `pos` \| `tables` | `products` |
| `…/suppliers/{id}` | `suppliers` | `suppliers` |
| `…/customers/{id}` | `customers` | `customers` \| `pos` \| `dre` |
| `…/sales/{id}` | `pos` | create: `pos`\|`tables`; update/delete: `pos` |
| `…/onlineOrders/{id}` | pos \| tables | create: tables\|pos + waiter validation; update: pos\|tables; delete: pos |
| `…/tables/{id}`, `…/tableSessions/{id}` | tables \| pos | tables \| pos |
| `publicStoreIndex/{slug}` | false | false |
| `…/cashSessions/{id}` | cash_close \| dre \| tables | cash_close \| dre |
| `…/payables/{id}`, `…/receivables/{id}` | dre | dre |
| `…/bankReconciliations/{entryId}` | cash_close \| dre | create/update/delete per current validation rules |
| `…/processingOrders/{id}` | processing | processing |
| `…/batches/{id}` | batches_read | batches_write \| pos |
| `…/stockMovements/{id}` | batches_read | batches_write \| pos |
| `…/members/{uid}` | platformAdmin \| sameEnterprise + roleOk | platformAdmin \| admin/gestor \| self |
| `users/{userId}` | own uid | own uid |

**Product list + create (ERP):** documents live at `enterprises/{enterpriseId}/products/{id}` only. List/read for PDV needs `pos` (or `products` / `tables`). Create/update/delete requires `products` (or admin/gestor/platformAdmin via `erpHasPerm`). This path is **not** CREABOX top-level `products/{productId}`.

### 7.2 CREABOX

Copy the current `ds3i-pay/firestore.rules` match blocks and helpers verbatim in behavior (staff, filial scoping, ownership, carts, abandoned, settings, catch paths). No intentional ACL change in this merge.

Important: CREABOX top-level `products/{productId}` remains public read / staff write. It must not be confused with ERP nested products.

## 8. CREABOX repo changes (`ds3i-pay`)

1. Remove Firestore rules from deploy path so `firebase deploy` cannot publish rules from that repo (e.g. remove `firestore.rules` from `firebase.json`, or replace with a documented non-deploy stub). Indexes may remain if still needed from that repo — call out in the plan if indexes stay.
2. Replace `firestore.rules` content with a short stub that states: canonical file is `minimals/firestore.rules`; do not deploy from here.
3. Point `docs/security/firestore-rules-and-permissions.md` (or equivalent) at the Minimals canonical path.

Exact `firebase.json` edit is an implementation detail; acceptance is: deploying from `ds3i-pay` must not overwrite project rules.

## 9. Delivery order

1. Write merged `minimals/firestore.rules`.
2. Apply CREABOX stub / disable rules deploy in `ds3i-pay`.
3. Note in Minimals docs (`AGENTS.md` or handoff): only Minimals deploys Firestore rules for `checkout-shop-b5bb3`.
4. Deploy once from Minimals: `firebase deploy --only firestore:rules --project checkout-shop-b5bb3`.
5. Run smoke acceptance (section 10).

## 10. Testing / acceptance

Smoke (manual or scripted client):

1. ERP admin: list and create product under `enterprises/{id}/products` succeeds.
2. ERP operador with only `pos`: product read OK; product write → `permission-denied`.
3. ERP `platformAdmin`: cross-tenant enterprise read where rules allow.
4. CREABOX: public product catalog read OK; staff product write OK.
5. CREABOX: customer reads own orders OK.
6. Cross-isolation: ERP uid cannot read CREABOX `orders`; CREABOX staff uid cannot read `enterprises/.../products`.

## 11. Risks

| Risk | Mitigation |
|------|------------|
| Accidental CREABOX rules deploy | Disable rules target + stub file |
| Huge single rules file | Section comments; future CREABOX ACL edits land in Minimals canonical file |
| Helper name collision | ERP prefix only; CREABOX names unchanged |
| Confusing two `products` collections | Document paths; smoke both apps |
| Indexes only in one repo | Keep deploying indexes from the repo that owns them; rules ownership ≠ indexes ownership |

## 12. Future CREABOX rule changes

Any CREABOX ACL change after this merge is edited in `minimals/firestore.rules` (CREABOX section) and deployed from Minimals. Optionally mirror a read-only export into `ds3i-pay` for local reading — not required for correctness.
`}