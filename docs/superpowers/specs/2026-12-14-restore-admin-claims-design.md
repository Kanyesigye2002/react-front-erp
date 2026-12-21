# Restore admin custom claims (login blocked)

**Date:** 2026-12-14
**Status:** Approved for ops execution
**Symptom:** After Firebase sign-in, `ClaimsGuard` shows “Cuenta sin empresa” / missing claims.

## 1. Diagnosis (locked)

- Auth succeeds for `francisco@ds3i.com.br` and `fresfj@gmail.com` (local + prod).
- ID token lacks valid tenant (`enterpriseId` + `role`) and `platformAdmin`.
- `claimsValid` is false → `ClaimsGuard` blocks dashboard (not App Check blocking sign-in).

## 2. Decisions locked

| Decision | Choice |
|----------|--------|
| Fix approach | Admin SDK scripts (Approach 1) |
| Enterprise | `ent-super-acai` for **both** emails |
| Role | `admin` |
| Platform | `platformAdmin: true` on both |
| App code | No product code change in this slice |

## 3. Ops steps

Prereq: `GOOGLE_APPLICATION_CREDENTIALS` pointing at a local service-account JSON (**never commit**).

For each email (`francisco@ds3i.com.br`, `fresfj@gmail.com`):

```bash
GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/serviceAccount.json \
  yarn claims:bootstrap -- \
    --email EMAIL \
    --enterpriseId ent-super-acai \
    --enterpriseName "Super Açaí" \
    --role admin

GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/serviceAccount.json \
  yarn claims:platform-admin -- --email EMAIL
```

Then **sign out and sign in** (local + `app.ds3i.com.br`) so the ID token refreshes.

## 4. Acceptance

1. Both emails reach `/dashboard` without “Cuenta sin empresa”.
2. Token has `enterpriseId: ent-super-acai`, `role: admin`, `platformAdmin: true`.
3. Platform nav **Empresas** visible when `platformAdmin` is true.

## 5. Out of scope

- Changing App Check / Amplify env
- New invite/self-heal UI
- Restoring unrelated users
