# Dedicated runtime database security verification

Decision: **Local implementation PASS; production activation HOLD pending manual client deployment and external acceptance.** The updated implementation.txt approves authorizing PERMISSIVE policies exclusively TO agreementprint_runtime. Runtime has no migration-history table/column access. No client database was contacted or modified; no credentials/dashboard settings were changed.

Verification date: 2026-12-13. Windows, Node 22, PostgreSQL 17, Prisma 5.22. New synthetic loopback cluster at 127.0.0.1:55451; four separately named test databases and private uploads. Local trust was used only for this synthetic cluster. Production password/TLS/pool routing remains a manual gate. The new isolated cluster was stopped after verification; its data directory is preserved, and the prior audit cluster was left untouched.

| Check | Actual result | Evidence |
|---|---|---|
| Fresh migration without Supabase roles | PASS; roles absent before deploy | plain-roles-before.json, plain-deploy.log |
| Upgrade from original nine migrations and broad grants | PASS | upgrade-baseline.log, upgrade-hardened.log |
| RLS/ACL/data/managed-schema preservation | 24 RLS enabled; FORCE off; API access closed; 23 backend-authorized model tables | upgrade-after-catalog.json, verification-results.json |
| Original migration integrity | Nine original hashes unchanged; all eleven final hashes retained | verification-results.json, migration-sha256.json |
| Exact manual provisioning SQL | Local creation PASS; repeated provisioning refuses to reset login | runtime-provision.log, provision-existing-role-rejected.log |
| Full owner compatibility | 513 passed; 18 runtime-only cases intentionally skipped; 40 suites passed | owner-tests.json/log, owner-exit.json |
| Complete actual dedicated-runtime regression | **531/531, 41/41 suites; zero skipped** | runtime-tests.json/log, runtime-exit.json |
| Final runtime-only guards after the last identity/group checks | 18/18 PASS | guards-tests.json/log |
| Final focused runtime/auth/payment/fulfillment verification | 81/81 after strengthened checker | focused-tests.json/log |
| Frontend | 68/68, production build PASS | frontend-tests.log, frontend-build.log |
| Backend typecheck/lint/build | PASS, exit 0 | typecheck-final.log, lint-final.log, build.log |
| Read-only SQL | PASS as both owner and actual runtime | verification-postgres.log, verification-agreementprint_app.log |
| Privileged migration status/redeploy/checksums | PASS with DATABASE_URL restricted and DIRECT_URL privileged | migration-status.log, migration-redeploy.log, migration-check.log |
| Reference seed | PASS on isolated owner fixture; admin bootstrap disabled | seed.log |
| Actual candidate check | PASS with fallback URLs unavailable | candidate-pass.log, verification-results.json |
| Missing target/elevated owner/wrong history credentials | Correctly rejected | candidate-missing-target.log, candidate-rejects-owner.log, history-missing-direct.log, history-runtime-denied.log |
| Six additional permission/identity probes | Correctly rejected; candidate PASS after cleanup | checker-negative-results.json |
| Final compiled production startup | Owner and actual runtime readiness HTTP 200; DIRECT_URL deliberately unavailable | startup-final-results.json and compiled startup logs |
| Configured-secret comparison | No matches in the recorded scan; limitations apply | credential-scan.json |

Application requests/repositories/services use the actual agreementprint_app connection throughout the dedicated-runtime run. Only explicit test setup/cleanup/assertions use the separate loopback fixture administrator via tests/helpers/fixture-database.ts. Runtime identity checks compare current_user to session_user and reject elevated attributes. SQL security cases that emulate anon/authenticated use SET ROLE because those API roles are intentionally NOLOGIN; this is separate from the actual runtime login verification.

The complete suite includes ownership/role denial, customer/admin auth and refresh, mocked Google OAuth, all agreement types, customized uploads/quotation revision, PDFs/previews/receipts, dynamic pricing, payment/webhook idempotency, concurrent checkout, order/courier/tracking, broker commissions, activity logs and notifications. The 18 runtime-specific cases exercise actual metadata/DDL/policy/role/financial/admin denials and ineffective grant delegation. Unit tests/provider substitutes are not counted as real external provider operations. Owner/runtime/focused runs overlap and must not be summed as distinct product acceptance cases.

The first lint attempt failed on CRLF formatting introduced while changing fixture imports; all files were normalized, and final typecheck/lint/build passed. That superseded output is retained in lint-initial-formatting.log. No test failure was hidden or weakened; no runtime business authorization or financial logic was changed.

After the complete suite, the checker additionally rejects independent admin INSERT/UPDATE column drift, unknown public relation/sequence access, and verifies the actual session identity. The focused 81-case pass, final 18-case runtime guard pass, six actual privilege/identity probes and repeated compiled startup validate those final guard refinements. Probe objects/grants were cleaned up only in the isolated fixture; restored candidate checks pass.

No new browser acceptance, real Google consent, Razorpay capture/webhook delivery, SMS delivery, client Supabase/platform execution, external credential rotation, target-host load test or production backup/restore is claimed. These remain manual/external release gates. Previous application/browser and deny-stage evidence is preserved in sibling directories as historical evidence, superseded where this report gives current results.

Whitelisted test/catalog artifacts only: private environment files, uploads, dumps, cluster data and source backups are excluded. Configured secret replacement groups: 0. Exact scans cannot find unknown/historical leaks or certify secret rotation. See ../../DATABASE_SECURITY_HARDENING_REPORT.md and ../../SUPABASE_SECURITY_DEPLOYMENT_GUIDE.md for the final architecture, manual commands, rotation and recovery.

## Reproduce against the existing isolated fixture only

These are **test-cluster** endpoints, never client connection strings. The cluster must be running, migrations applied and the local login provisioned first. Application dotenv secrets are replaced by test setup; fixture and runtime targets must be the same named loopback database.

    & 'C:/Program Files/PostgreSQL/17/bin/pg_ctl.exe' -D 'D:/Madhesh/Freelancing/Project AgreementPrint/Codebase/.verify/database-security-runtime/pg-data' -l 'D:/Madhesh/Freelancing/Project AgreementPrint/Codebase/.verify/database-security-runtime/postgres-reproduction.log' -o '-h 127.0.0.1 -p 55451' -w start
    Set-Location 'D:/Madhesh/Freelancing/Project AgreementPrint/Codebase/backend'
    $env:TEST_DATABASE_URL = 'postgresql://agreementprint_app@127.0.0.1:55451/agreement_runtime_app_test?connection_limit=3'
    $env:TEST_FIXTURE_DATABASE_URL = 'postgresql://postgres@127.0.0.1:55451/agreement_runtime_app_test?connection_limit=3'
    $env:DATABASE_URL = $env:TEST_DATABASE_URL
    $env:DIRECT_URL = $env:TEST_FIXTURE_DATABASE_URL
    npm test

Never substitute client endpoints. Fixture cleanup is destructive only within the verified isolated database. Clear the temporary test variables afterwards; do not save them to the application's private production environment.
