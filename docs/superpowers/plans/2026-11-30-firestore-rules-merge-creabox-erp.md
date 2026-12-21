# Firestore Rules Merge CREABOX + ERP/PDV Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deploy one Firestore ruleset on `checkout-shop-b5bb3` so CREABOX (`ds3i-pay`) and ERP/PDV (Minimals) both work, without losing either project’s permissions.

**Architecture:** Path-union merge in canonical `minimals/firestore.rules`: prefix ERP helpers (`erp*`), keep CREABOX helpers/matches as-is, single catch-all deny at end. Only Minimals deploys rules; `ds3i-pay` stops publishing rules (indexes may still deploy from CREABOX).

**Tech Stack:** Cloud Firestore Security Rules v2, Firebase CLI, two repos sharing project `checkout-shop-b5bb3`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-11-30-firestore-rules-merge-creabox-erp-design.md`
- Firebase project: `checkout-shop-b5bb3`
- Canonical rules: `minimals/firestore.rules` only
- CREABOX source snapshot: `/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/firestore.rules` (copy before stubbing)
- Users are separate (CREABOX staff ≠ ERP tenant); `platformAdmin` already covers multi-enterprise ERP
- No frontend TypeScript changes in this plan
- No intentional CREABOX ACL changes — copy behavior verbatim
- ERP product path: `enterprises/{enterpriseId}/products/{id}` (not top-level `products`)

## File map

| File | Responsibility |
|------|----------------|
| `minimals/firestore.rules` | Canonical merged rules (ERP + CREABOX + catch-all) |
| `minimals/AGENTS.md` | Note: only Minimals deploys Firestore rules |
| `minimals/docs/agents/antigravity-erp-handoff.md` | Short status bullet for this merge |
| `fuse/ds3i-pay/firebase.json` | Keep indexes; remove rules deploy target |
| `fuse/ds3i-pay/firestore.rules` | Stub pointing at Minimals canonical |
| `fuse/ds3i-pay/docs/security/firestore-rules-and-permissions.md` | Update source-of-truth + deploy commands |

---

### Task 1: Prefix ERP helpers in Minimals rules

**Files:**
- Modify: `firestore.rules` (Minimals repo root)

**Interfaces:**
- Produces: renamed helpers `erpSignedIn`, `erpRoleOk`, `erpSameEnterprise`, `erpIsAdminOrGestor`, `erpIsPlatformAdmin`, `erpIsTenantAdmin`, `erpMemberDoc`, `erpHasDefaultOperatorPerm`, `erpMemberHasExplicitPerm`, `erpMemberUsesDefaultPerms`, `erpHasPerm`, `erpIsValidWaiterTableOrder`, `erpIsValidBankReconciliationEntry`
- Consumes: current Minimals `firestore.rules` semantics unchanged except names

- [ ] **Step 1: Confirm starting file is ERP-only (no CREABOX yet)**

Run from Minimals repo root:

```bash
test -f firestore.rules
rg -n "function isStaff|match /products/\{productId\}|match /orders/\{orderId\}" firestore.rules || true
rg -n "function signedIn|function hasPerm|match /enterprises/" firestore.rules | head
```

Expected: no CREABOX matches yet; ERP helpers `signedIn` / `hasPerm` / `enterprises` present.

- [ ] **Step 2: Mechanically rename ERP helpers (longest names first)**

Run from Minimals repo root (order matters — longer identifiers first):

```bash
python3 <<'PY'
from pathlib import Path
path = Path('firestore.rules')
text = path.read_text()
# Longest-first to avoid partial replacements
replacements = [
    ('isValidBankReconciliationEntry', 'erpIsValidBankReconciliationEntry'),
    ('memberHasExplicitPerm', 'erpMemberHasExplicitPerm'),
    ('memberUsesDefaultPerms', 'erpMemberUsesDefaultPerms'),
    ('hasDefaultOperatorPerm', 'erpHasDefaultOperatorPerm'),
    ('isValidWaiterTableOrder', 'erpIsValidWaiterTableOrder'),
    ('isAdminOrGestor', 'erpIsAdminOrGestor'),
    ('isPlatformAdmin', 'erpIsPlatformAdmin'),
    ('isTenantAdmin', 'erpIsTenantAdmin'),
    ('sameEnterprise', 'erpSameEnterprise'),
    ('memberDoc', 'erpMemberDoc'),
    ('hasPerm', 'erpHasPerm'),
    ('roleOk', 'erpRoleOk'),
    ('signedIn', 'erpSignedIn'),
]
for old, new in replacements:
    text = text.replace(old, new)
path.write_text(text)
print('renamed OK', path.stat().st_size)
PY
```

- [ ] **Step 3: Verify rename completeness**

```bash
rg -n "function (signedIn|roleOk|hasPerm|sameEnterprise|isPlatformAdmin)\(" firestore.rules || true
rg -n "function erp(SignedIn|RoleOk|HasPerm|SameEnterprise|IsPlatformAdmin)\(" firestore.rules
rg -n "erpHasPerm\(|erpSignedIn\(|erpIsPlatformAdmin\(" firestore.rules | wc -l
```

Expected: zero matches for old unprefixed function definitions; prefixed definitions and call sites present. Count of `erpHasPerm|erpSignedIn|erpIsPlatformAdmin` usages > 20.

- [ ] **Step 4: Add ERP section header at top of match body**

After `match /databases/{database}/documents {`, ensure these comment lines exist before the first `function erpSignedIn`:

```
    // === ERP / PDV (Minimals) helpers ===
```

If missing, insert that exact line.

- [ ] **Step 5: Commit (Minimals)**

```bash
git add firestore.rules
git commit -m "$(cat <<'EOF'
refactor(firestore): prefix ERP rule helpers for CREABOX merge

EOF
)"
```

---

### Task 2: Append CREABOX helpers + matches into canonical file

**Files:**
- Modify: `firestore.rules` (Minimals)
- Read-only source: `/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/firestore.rules`

**Interfaces:**
- Consumes: Task 1 prefixed ERP rules (still ending with `users/{userId}` match; **no** catch-all yet, or remove ERP-side catch-all if any)
- Produces: single file with ERP + CREABOX + one terminal catch-all

- [ ] **Step 1: Snapshot CREABOX rules before any stub**

```bash
cp /Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/firestore.rules \
  /tmp/creabox-firestore.rules.snapshot-$(date +%Y%m%d)
wc -l /tmp/creabox-firestore.rules.snapshot-* | tail -1
```

Expected: ~680+ lines copied.

- [ ] **Step 2: Extract CREABOX inner body (helpers + matches, no outer wrappers, no final catch-all)**

Run from Minimals repo:

```bash
python3 <<'PY'
from pathlib import Path
import re
src = Path('/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/firestore.rules').read_text()
# Inner content between first match /databases and closing braces of service
m = re.search(
    r"match /databases/\{database\}/documents \{([\s\S]*)\}\s*\}\s*\}\s*$",
    src,
)
if not m:
    raise SystemExit('parse failed: cannot find databases match body')
body = m.group(1)
# Strip trailing catch-all match /{document=**}
body = re.sub(
    r"\n\s*match /\{document=\*\*\} \{\s*allow read, write: if false;\s*\}\s*",
    "\n",
    body,
    count=1,
)
Path('/tmp/creabox-rules-body.txt').write_text(body)
print('body lines', body.count('\n') + 1)
# Sanity
assert 'function isStaff()' in body
assert 'match /products/{productId}' in body
assert 'match /{document=**}' not in body
print('extract OK')
PY
```

Expected: `extract OK`; body contains `isStaff` and `products/{productId}`; no catch-all.

- [ ] **Step 3: Merge into Minimals `firestore.rules`**

```bash
python3 <<'PY'
from pathlib import Path
import re
erp_path = Path('firestore.rules')
erp = erp_path.read_text()
creabox_body = Path('/tmp/creabox-rules-body.txt').read_text().rstrip() + '\n'
# Remove any existing catch-all from ERP file
erp = re.sub(
    r"\n\s*match /\{document=\*\*\} \{\s*allow read, write: if false;\s*\}\s*",
    "\n",
    erp,
)
# Insert CREABOX before the final closing braces of databases + service
# File ends with: users match, then } } 
marker = '    match /users/{userId} {\n      allow read, write: if erpSignedIn() && request.auth.uid == userId;\n    }\n'
if marker not in erp:
    raise SystemExit('ERP users match marker not found — adjust marker to match current file')
insert = (
    marker
    + '\n    // === CREABOX (ds3i-pay) helpers + matches ===\n'
    + creabox_body
    + '\n    // === Deny everything else ===\n'
    + '    match /{document=**} {\n'
    + '      allow read, write: if false;\n'
    + '    }\n'
)
erp2 = erp.replace(marker, insert, 1)
# Ensure still valid wrapper closings
if erp2.count('{') != erp2.count('}'):
    raise SystemExit(f"brace mismatch {{ {erp2.count('{')} }} {erp2.count('}')}")
erp_path.write_text(erp2)
print('merged size', erp_path.stat().st_size, 'lines', erp2.count('\n')+1)
PY
```

If the `users` match marker fails (whitespace drift), open `firestore.rules`, find the `match /users/{userId}` block, and manually insert after it: CREABOX section comment + `/tmp/creabox-rules-body.txt` + deny catch-all, then close `databases` and `service` braces exactly once each.

- [ ] **Step 4: Structural verification**

```bash
rg -n "=== ERP|=== CREABOX|=== Deny" firestore.rules
rg -n "match /enterprises/\{enterpriseId\}/products|match /products/\{productId\}" firestore.rules
rg -n "match /\{document=\*\*\}" firestore.rules
rg -n "function erpHasPerm|function isStaff|function hasPermission" firestore.rules
# catch-all must appear exactly once and be the last match
python3 <<'PY'
from pathlib import Path
t = Path('firestore.rules').read_text()
assert t.count('match /{document=**}') == 1
assert t.rfind('match /{document=**}') > t.rfind('match /products/{productId}')
assert 'erpHasPerm' in t and 'isStaff' in t
print('structure OK')
PY
```

Expected: both product paths; one catch-all after CREABOX products; `structure OK`.

- [ ] **Step 5: Syntax check with Firebase CLI (if available)**

```bash
npx --yes firebase-tools@13 firestore:rules --help >/dev/null 2>&1 || true
firebase deploy --only firestore:rules --project checkout-shop-b5bb3 --dry-run
```

Expected: dry-run succeeds or CLI reports rules compiled. If `--dry-run` unsupported on installed CLI, skip to emulator compile:

```bash
firebase emulators:exec --only firestore --project checkout-shop-b5bb3 'echo rules_loaded'
```

If CLI auth/network blocks in this step, note it and proceed — Task 6 deploy is the hard gate.

- [ ] **Step 6: Commit (Minimals)**

```bash
git add firestore.rules
git commit -m "$(cat <<'EOF'
feat(firestore): merge CREABOX rules into canonical Minimals ruleset

EOF
)"
```

---

### Task 3: Stop CREABOX from deploying rules

**Files:**
- Modify: `/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/firebase.json`
- Modify: `/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/firestore.rules`
- Modify: `/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/docs/security/firestore-rules-and-permissions.md`

**Interfaces:**
- Consumes: Task 2 merged canonical rules already in Minimals
- Produces: CREABOX can still deploy indexes; cannot overwrite rules

- [ ] **Step 1: Confirm snapshot still exists before overwriting CREABOX rules file**

```bash
ls -la /tmp/creabox-firestore.rules.snapshot-* | tail -1
```

Expected: snapshot file present.

- [ ] **Step 2: Replace `ds3i-pay/firestore.rules` with stub**

Write exactly:

```
rules_version = '2';
// STUB — DO NOT DEPLOY.
// Canonical Firestore rules for checkout-shop-b5bb3 live in:
//   ../../minimals/firestore.rules
// (repo: reactjs/minimals). Deploy only from Minimals:
//   firebase deploy --only firestore:rules --project checkout-shop-b5bb3
// This file is kept so local docs/links do not 404. firebase.json no longer
// points at this file for deploy.
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

Path to write: `/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/firestore.rules`

- [ ] **Step 3: Update `ds3i-pay/firebase.json` — indexes only**

Change the `firestore` key from:

```json
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
```

to:

```json
  "firestore": {
    "indexes": "firestore.indexes.json"
  },
```

Leave `functions`, `storage`, `hosting` unchanged.

- [ ] **Step 4: Update CREABOX security doc header**

In `/Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay/docs/security/firestore-rules-and-permissions.md`, replace the top “Source of truth / Deploy” block with:

```markdown
**Source of truth (canonical):** `reactjs/minimals/firestore.rules` (merged CREABOX + ERP/PDV)  
**Local stub (do not deploy):** [`firestore.rules`](../../firestore.rules)  
**Indexes (this repo):** [`firestore.indexes.json`](../../firestore.indexes.json)  
**Default Firebase project:** `checkout-shop-b5bb3`  

**Deploy rules (Minimals repo only):**

```bash
cd /path/to/reactjs/minimals
firebase deploy --only firestore:rules --project checkout-shop-b5bb3
```

**Deploy indexes (this repo):**

```bash
firebase deploy --only firestore:indexes --project checkout-shop-b5bb3
```
```

Keep the rest of the collection documentation; it still describes CREABOX ACL behavior inside the merged file.

- [ ] **Step 5: Commit (ds3i-pay repo)**

```bash
cd /Users/franciscofreitasjr/Project/Development/reactjs/fuse/ds3i-pay
git add firebase.json firestore.rules docs/security/firestore-rules-and-permissions.md
git commit -m "$(cat <<'EOF'
chore(firestore): stop deploying rules; point to Minimals canonical merge

EOF
)"
```

---

### Task 4: Document deploy ownership in Minimals

**Files:**
- Modify: `AGENTS.md`
- Modify: `docs/agents/antigravity-erp-handoff.md`

**Interfaces:**
- Consumes: merged rules + CREABOX stub policy
- Produces: operators know where to deploy rules

- [ ] **Step 1: Add Firebase rules ownership note to `AGENTS.md`**

In section **1. Visão e Arquitetura Oficial** (after the Firestore bullet), add:

```markdown
 - **Firestore rules (shared project `checkout-shop-b5bb3`):** canonical file is root `firestore.rules` (ERP/PDV + CREABOX path-union). Deploy **only** from this repo: `firebase deploy --only firestore:rules --project checkout-shop-b5bb3`. Do **not** deploy rules from `fuse/ds3i-pay` (indexes only there). Spec: `docs/superpowers/specs/2026-11-30-firestore-rules-merge-creabox-erp-design.md`.
```

- [ ] **Step 2: Add handoff bullet**

In `docs/agents/antigravity-erp-handoff.md`, under a visible “Feito / status” area, add:

```markdown
- **Firestore rules merge (2026-11-30):** CREABOX + ERP/PDV united in `firestore.rules`; CREABOX repo no longer deploys rules. Smoke both apps after deploy.
```

- [ ] **Step 3: Commit (Minimals)**

```bash
git add AGENTS.md docs/agents/antigravity-erp-handoff.md
git commit -m "$(cat <<'EOF'
docs: note canonical Firestore rules deploy ownership

EOF
)"
```

---

### Task 5: Deploy rules + smoke acceptance

**Files:**
- None (ops). Uses deployed `firestore.rules` from Minimals.

**Interfaces:**
- Consumes: Tasks 1–4 complete; Firebase CLI auth to `checkout-shop-b5bb3`

- [ ] **Step 1: Deploy rules from Minimals only**

```bash
cd /Users/franciscofreitasjr/Project/Development/reactjs/minimals
firebase deploy --only firestore:rules --project checkout-shop-b5bb3
```

Expected: `✔  Deploy complete!` for Firestore rules.

- [ ] **Step 2: Smoke ERP product list/create**

With an ERP tenant **admin** (or user with `products` perm) in Minimals:

1. Open `/dashboard/products` — list loads (no `permission-denied`).
2. Create or edit a product — save succeeds.

With an ERP **operador** that has default/`pos` only (no `products`):

1. PDV can still read catalog if using `pos`.
2. Attempt write to `enterprises/{id}/products/{id}` → `permission-denied`.

With **platformAdmin**:

1. Can read enterprises cross-tenant where UI allows.

- [ ] **Step 3: Smoke CREABOX**

In `ds3i-pay` against same project:

1. Public/vitrine product list (top-level `products`) still readable.
2. Staff can write a product (or known staff write path).
3. Authenticated customer can read own `orders`.

- [ ] **Step 4: Cross-isolation checks**

1. ERP uid: read `orders/{someCreaboxOrder}` → denied.
2. CREABOX staff uid (no `enterpriseId`): read `enterprises/{erpId}/products/{id}` → denied.

- [ ] **Step 5: Record smoke result in handoff**

Append one line to `docs/agents/antigravity-erp-handoff.md`:

```markdown
- **Rules merge smoke:** ERP products list/create OK; CREABOX catalog/staff/orders OK; cross-isolation OK (date: YYYY-MM-DD).
```

Commit if smoke passed:

```bash
git add docs/agents/antigravity-erp-handoff.md
git commit -m "$(cat <<'EOF'
docs: record Firestore rules merge smoke results

EOF
)"
```

---

## Self-review (plan vs spec)

| Spec requirement | Task |
|------------------|------|
| Canonical `minimals/firestore.rules` | 1–2 |
| Prefix ERP helpers | 1 |
| CREABOX helpers/matches verbatim | 2 |
| Single catch-all at end | 2 |
| CREABOX stop deploying rules | 3 |
| Indexes can remain in CREABOX | 3 (`firebase.json` indexes only) |
| Docs / AGENTS ownership | 3–4 |
| Deploy from Minimals | 5 |
| Smoke ERP products + CREABOX + isolation | 5 |
| No front TS / no data migration | (none) |

No TBD placeholders. Helper rename list matches design §6. Two product paths explicitly verified in Task 2 Step 4.
`}