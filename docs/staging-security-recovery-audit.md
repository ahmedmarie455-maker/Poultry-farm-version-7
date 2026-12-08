# Staging Security and Recovery Audit

**Audit date:** 8 December 2026  
**Target:** Mar3y Poultry Farm ERP V7 integration candidate `0e967a0db9f39798257c008d43e01a2a34a840a1`  
**Environment:** Staging Supabase project `kdzuqqxrykbugpovvbgj` only  
**Scope:** Read-only repository and Staging metadata/ACL review. No Auth settings, database schema/data, purchase records, Apps Script deployment, URL, token, or Production resources were modified.

## 1. Staging health and migration alignment

- Staging project status: `ACTIVE_HEALTHY`.
- Organization plan: `free`.
- Database engine: PostgreSQL 17.
- Migration ledger: 26 entries, matching the 26 tracked candidate migration files.
- Public schema inventory: 21 tables reported by Supabase; all 21 have RLS enabled.
- Supabase Issues: no critical findings; no performance or health warnings were returned.

## 2. Live SECURITY DEFINER inventory and grants

A read-only query of `pg_proc`, function ACLs, and `has_function_privilege` verified:

| Function | Owner | Search path | anon EXECUTE | authenticated EXECUTE |
|---|---|---|---:|---:|
| `public.create_purchase_invoice(jsonb)` | postgres | `pg_catalog, auth, pg_temp` | No | Yes |
| `public.set_inventory_item_account_mapping(uuid,uuid,text)` | postgres | `pg_catalog, auth, pg_temp` | No | Yes |
| `public.create_organization(text,text)` | postgres | `pg_catalog, auth, pg_temp` | No | No |
| `public.post_journal_entry(uuid)` | postgres | `pg_catalog, auth, pg_temp` | No | No |
| `public.reverse_journal_entry(uuid,date,text)` | postgres | `pg_catalog, auth, pg_temp` | No | No |

The two authenticated public RPCs are intentional browser command boundaries, not unused helper functions. Source review confirms:

- Both require an authenticated identity.
- Both check active organization membership through `private.has_org_role`.
- Both limit execution to `owner`, `admin`, or `accountant`.
- Both pin a restricted search path and schema-qualify application relations/functions.
- `create_purchase_invoice` validates the finance role before writing and performs the purchase posting inside a database transaction.
- `set_inventory_item_account_mapping` allows only the three supported inventory account keys and records an audit event.
- The `inventory_account_key` column is not directly insertable/updatable by `authenticated`; the live Staging privilege query confirmed both column privileges are false.

Supabase Security Advisor still reports two warnings for authenticated execution of SECURITY DEFINER functions. These warnings accurately identify the privileged API surface; they are not evidence that anonymous access is available. Do not silence them by revoking the RPCs unless the application write architecture is redesigned and regression-tested.

The live privilege query also confirmed:
- `anon` cannot execute either RPC.
- `authenticated` can execute both RPCs.
- `anon` cannot read purchase invoices.
- `authenticated` can read purchase invoices subject to the finance-role RLS policy.
- `authenticated` cannot directly write the inventory account mapping column.

## 3. Leaked Password Protection

Supabase reports `auth_leaked_password_protection` as disabled.

The Staging organization is currently on the **Free** plan. Supabase's current password-security documentation says leaked-password protection is available on Pro and above:

https://supabase.com/docs/guides/auth/password-security

This is a plan availability gate, not merely an unconfigured toggle. Do not change the plan or enable a paid feature without an explicit cost/plan decision. Until resolved, record this as an open security exception.

## 4. Password recovery code review

Static inspection of the current integration candidate confirms:

- Supabase client uses `detectSessionInUrl: true`.
- The reset-email redirect is built from `window.location.origin + window.location.pathname + window.location.search`, preserving `?backend=staging`.
- Auth errors in the callback hash are displayed, and URL cleanup preserves the pathname and query string.
- The `PASSWORD_RECOVERY` event opens the new-password modal.
- The modal checks minimum length and confirmation before calling `AuthService.updatePassword`.
- Session clearing occurs only after the password update succeeds.
- Failed updates re-enable the save button.
- Forgot-password success text does not disclose whether the supplied email is registered.

Regression tests were expanded to protect these static integration contracts. This is not a live recovery acceptance test. A Staging recovery email still must be received, opened, and completed in a real browser session, followed by a sign-in using the new password.

## 5. Google Drive Apps Script stale-revision limitation

The existing repository copy of `google-apps-script/Code.gs` contains this logic:

```js
const incomingRevision = Number(req.backup._lastSavedAt || 0);
const currentRevision = Number(props.getProperty(MAR3Y_PROP_REVISION) || 0);
if (currentRevision && incomingRevision && incomingRevision < currentRevision) {
  // reject stale revision
}
```

When a cloud revision exists, a request whose `_lastSavedAt` is missing, zero, or non-numeric can bypass the comparison because the guard requires both values to be truthy. The normal application load/normalization path supplies a positive `_lastSavedAt`, but the server-side endpoint should fail closed for missing or invalid revisions rather than relying solely on the client.

**No Apps Script source or deployment was changed.** The existing URL, token, source and deployment remain untouched. Treat stale-revision conflict acceptance as incomplete until the existing owner-operated script is explicitly authorized for a corrected and tested source version, or a documented compensating control is accepted.

Existing tests cover an older positive revision being rejected; they do not cover missing/zero/invalid revision values.

## 6. Acceptance gates still open

1. Live Google Drive backup upload and restore on a second browser/device.
2. Stale-revision conflict test, including missing/zero revision behavior.
3. Live Staging password recovery email and password replacement.
4. Resolve or formally accept the Free-plan leaked-password-protection limitation.
5. Approved Staging company test data and explicit authorization for any real purchase invoice.
6. Accounting sign-off for shared overhead, feed/chick/WIP valuation, COGS, mortality, depreciation, and loss allocation.
7. Production migration-ledger reconciliation and backup/cutover rehearsal.

## 7. Change record

This audit is documentation and regression-test coverage only. No Production resources, Staging business rows, Auth configuration, migration ledger, Pages settings, deployed Apps Script endpoint, Apps Script token, or Apps Script deployment were changed.
