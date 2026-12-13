# Database security hardening implementation

Decision: **Local implementation verified; production activation remains HOLD until the manual client and external gates below are complete.** The authorizing-policy requirement is resolved by the updated `implementation.txt`. Backend-only PERMISSIVE policies are implemented; PUBLIC, anon and authenticated have no application table access. No client database was contacted, migrated, seeded, reset or used for tests. Credentials/dashboard settings were not changed. Existing private environment files, documents and data were preserved. Windows execution works under `LENOVO-THINKPAD\CodexSandboxOffline`; error 1909 is not present.

## Architecture and threat review

The React frontend calls Express, which uses Prisma and custom customer/admin JWT authentication. Google OAuth establishes identity through the backend. Source inspection found no Supabase Data API/SDK, realtime or Supabase storage dependency. Raw SQL is used for parameterized row/advisory locks and catalog/readiness validation. The original nine migrations define 23 application tables, `_prisma_migrations` and one app-owned serial sequence; no application SQL views or functions were defined. Administrator provisioning is privileged; there is no public admin-registration route.

Client-reported baseline: nine migrations deployed, postgres owns all 24 public tables, RLS disabled, excessive anon/authenticated ACLs, Data API already disabled, reference seed/auth working. This remote state was **not independently queried**. Disabling the Data API does not revoke SQL rights or close owner-backed view/SECURITY DEFINER paths. Identity/password/token/OTP data, legal-document metadata, payment and commission history, and audit/notification records need database ACL protection as well as application authorization.

The shared backend role can access rows across customers as required by backend/admin workflows. This is **not per-customer database isolation**. Express customer ownership checks, admin authorization and document access controls remain essential and are exercised through HTTP with the dedicated login. RLS never replaces these checks. Existing owner/postgres compatibility remains because FORCE RLS is off. Owners/superusers/BYPASSRLS roles bypass ordinary RLS, and TRUNCATE requires ACL denial independently of RLS. See [PostgreSQL row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

## Migrations and effective permissions

Two additive files follow the nine original migrations:

1. `20261214000000_database_security_hardening`: unchanged deny-stage hardening, enabling RLS on 24 tables, removing broad ACLs/defaults and adding restrictive guards. Its temporary four-column metadata grant is removed by the next migration before runtime provisioning.
2. `20261215000000_runtime_role_authorization`: operation-specific PERMISSIVE policies explicitly **TO agreementprint_runtime** on the 23 model tables; zero runtime table/column access to migration metadata; admin UPDATE restricted to lastLoginAt/updatedAt.

All historical migrations remain unchanged. Both new migrations use transactions and bounded lock/statement timeouts. Unexpected existing policies, unsafe role attributes/inheritance, missing tables and unsafe effective API privileges fail deployment rather than silently broadening access. Absent Supabase-specific roles are supported and tested. This workspace has no Git metadata: files are version-control-ready, not claimed committed.

`agreementprint_runtime` is a NOLOGIN privilege group without SUPERUSER, BYPASSRLS, CREATEDB, CREATEROLE, REPLICATION, inherited parent roles or application ownership. Manual provisioning creates `agreementprint_app` as an inheriting LOGIN with only that group, no admin option and no password literal. RLS authorizers check membership and are scoped solely to the group; the restrictive PUBLIC guard continues to deny nonmembers if an accidental table grant is restored. `_prisma_migrations` has RLS and a restrictive guard but **no runtime authorizer or ACL**, including the previously granted individual columns.

| Object/operation | Dedicated runtime | PUBLIC / anon / authenticated / service_role |
|---|---|---|
| All 23 model tables | SELECT for backend authorization/workflows | No application table or column privileges |
| INSERT | All models except admins | Denied |
| UPDATE | Normal mutable models; admins only lastLoginAt/updatedAt | Denied |
| Append-only models | activity_logs, order_status_history, pricing_revisions, rent_receipt_batches: SELECT/INSERT only | Denied |
| DELETE | Only agreement_types, agreement_templates, refresh_tokens, admin_refresh_tokens, otp_challenges | Denied |
| Prisma history | No table/column read or write | Denied |
| App-owned pricing sequence | USAGE only; no SELECT/UPDATE/delegation | Denied |
| TRUNCATE / REFERENCES / TRIGGER / grant options | Denied | Denied on app tables |
| Schema/database DDL, roles/policies/grants | No CREATE/TEMP, ownership or administration | API public-schema/database CREATE/TEMP removed; service_role platform attributes preserved |
| Reviewed app-owned public views / non-extension routines | No dependency or access | Access removed for objects owned by migration executor |

The original postgres/owner path remains compatible for staged rollout, operator migrations, seeding and secure provisioning. No runtime admin creation, password reset, schema change or migration deployment is allowed. Source repository delete/create methods without exposed runtime routes do not justify additional privileges.

Non-extension public routines/views owned by the migration executor are restricted; SECURITY DEFINER bodies and extension members are untouched. Existing auth/storage/vault/internal schemas are not rewritten. Other-owner and extension entry points must be reviewed on the actual project. service_role retains its flags and managed-schema privileges; app ACL removal is supported by the source's lack of service-role dependencies and local representative tests, not by remote platform verification.

PUBLIC database CREATE/TEMP and public-schema CREATE are revoked. PUBLIC TEMP removal can affect other database users relying on inherited rights. Creator-specific global and public-schema table/sequence/function defaults are revoked for PUBLIC/API/runtime. A schema-only revoke cannot cancel a global default, including built-in PUBLIC function EXECUTE. Global defaults affect future objects created by this owner outside public too; existing managed objects are unchanged. Review this platform impact before deployment. See [PostgreSQL default privileges](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html).

Future migrations must explicitly enable RLS, add reviewed backend-only operation policies and grant only needed operations/sequences. Defaults deny access but do **not** automatically enable RLS. Different object creators need separately reviewed defaults. Update the runtime permission map for new models/operations; do not use wildcard ALL grants or PUBLIC authorizers to make startup pass.

## Runtime, migration and test separation

`DATABASE_URL` is the application connection. Privileged CLI deploy/status uses `DIRECT_URL`. New `npm run db:check-migrations` requires explicit DIRECT_URL and verifies source hashes, pending/failed/unknown history in a read-only transaction. It never falls back to runtime credentials. Do this after deploy and before each release/cutover.

Restricted runtime startup uses the shared checker in `scripts/lib/runtime-database.cjs` to validate safe login attributes, exact membership, no object ownership/DDL, zero metadata access, expected table/column operations, scoped RLS authorizers, every model column and absence of unreviewed public table/sequence/routine/view privileges. It neither queries migration history nor connects with DIRECT_URL. Owner-mode startup retains history/checksum validation for compatibility. `npm run db:check-runtime` uses only explicit RUNTIME_DATABASE_URL; it never falls back to DATABASE_URL or DIRECT_URL. A passing read-only candidate check is necessary but does not replace write/workflow regressions or deployment preflight.

Changed production files: the additive runtime migration, `src/config/schema-readiness.ts`, `scripts/check-runtime-database.cjs`, `scripts/check-migrations.cjs`, shared `scripts/lib` modules/declarations, `scripts/provision-runtime-role.sql`, package scripts and `.env.example`. Runtime business routes, customer/admin authorization, frontend behavior, templates and external integration logic were preserved.

Tests use an explicit privileged fixture client only for setup/cleanup/assertions, while **all source repositories/services and HTTP requests keep their separate actual runtime connection**. TEST_FIXTURE_DATABASE_URL is accepted only when it points to the same verified loopback test database/port/query configuration as TEST_DATABASE_URL. Both must pass the destructive-test guard; there is no client DIRECT_URL fallback. Existing database-mocking unit tests retain their original application client. Runtime-only security tests inspect the actual login (not SET ROLE), probe denied operations, verify grant attempts have no effect and pass runtime readiness without metadata access. Older tests use the existing guarded foreign-key-safe cleanup helper. This separation allows the complete suite to run under least privilege without granting fixture cleanup or admin creation to production runtime.

## Verified results and evidence

Current evidence: [database-runtime-security README](TEST_EVIDENCE/database-runtime-security/README.md). Earlier deny-stage evidence is retained under `TEST_EVIDENCE/database-security/` as historical results, including its former blocked decision; it is superseded by this report.

Verification used a new synthetic PostgreSQL 17 cluster bound to **127.0.0.1:55451**, separate named test databases/private uploads, and explicit local connection variables. Fresh deployment passed with no Supabase roles present. Upgrade from the original nine migrations passed with broad table/column/sequence/default ACLs, an owner view and SECURITY DEFINER RPC. All 24 RLS flags are on, FORCE off, API access closed, original migration hashes unchanged, and existing synthetic rows and auth/storage/vault sentinel data/ACLs preserved. Manual provisioning SQL was executed only on this local fixture. Local trust authentication does not prove production password/TLS/pool routing.

- Focused actual-runtime security/auth/payment/fulfillment run: **81/81 passed**, repeated successfully after strengthening the final catalog checks. Six additional isolated permission/identity probes rejected metadata column access, admin password UPDATE, unreviewed public table SELECT unrelated sequence USAGE and privilege-group elevation and an owner connection assuming the runtime role; privileges/probe objects were restored/removed, and the candidate passed again. Repeated provisioning refused to reset the existing login. All 18 runtime-only cases passed again after the final identity/group guard refinements.
- Full owner compatibility run: **513 passed**, 18 runtime-only cases intentionally skipped (40 suites passed).
- Full actual-runtime regression: **531/531 passed across 41/41 suites**, including all 18 runtime-only cases; no owner connection is used by application request handlers.
- Frontend **68/68 passed**, production build passed. Backend typecheck, lint and production build passed after LF formatting correction; the initial formatting-only lint failure is retained as superseded evidence.
- Read-only verification SQL passed as both owner and actual runtime. Privileged status, repeat deploy, checksum/history preflight and isolated reference seed passed.
- Candidate role check passed with DATABASE_URL and DIRECT_URL deliberately pointed at unavailable loopback endpoints, proving no fallback. Missing candidate, elevated owner, missing DIRECT_URL and runtime credentials attempting privileged history verification were correctly rejected.
- Compiled production startup/readiness returned **HTTP 200** as both owner and actual runtime, with DIRECT_URL unavailable. Synthetic provider settings exercised startup only; no provider requests were made.

The regression scope covers customer/admin authentication, mocked Google OAuth, access/refresh/logout, cross-customer denial, all agreement types, customized upload/source replacement/quotation revision, dynamic pricing/stamps, genuine PDF/preview and rent receipts, payment verification/webhook idempotency, concurrent checkout, orders/courier/tracking, brokers/commissions, notifications and activity logs. Unit/provider substitutes remain identified by the test names; no real Google consent, Razorpay capture/webhook delivery or SMS delivery is claimed. No new browser acceptance run is claimed; prior browser evidence remains historical because frontend flows were not changed.

## Credential review and remaining release gates

Configured secrets were compared privately against shipping source/documentation/evidence; values were not printed. The result and scan limits are retained in evidence. `.gitignore` excludes private environment files (except templates), uploads, runtime/verification data, dependencies and builds. No remote Git history was available, and a clean exact-match scan cannot rule out unknown historical leaks. Treat previously exposed credentials as compromised and perform the [manual rotation checklist](SUPABASE_SECURITY_DEPLOYMENT_GUIDE.md#credential-rotation-checklist).

Local security implementation and its verification are complete. Production is **not declared ready** until the operator reviews the actual Supabase catalog/platform/extension dependencies and global-default/TEMP effects; takes and rehearses consistent DB/private-file backups; deploys and verifies both migrations manually; provisions private runtime credentials and validates supported TLS/pool/network routing; rotates exposed secrets; switches only after candidate/history checks; and completes approved target-host/provider/operational acceptance. Capacity/native-renderer reliability, real integrations, current dependency advisory assessment and existing host/security gates remain external checks. None was silently marked passed, and no client deployment or credential rotation was performed.
