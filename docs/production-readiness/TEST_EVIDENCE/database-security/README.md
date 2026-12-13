# Database security evidence

> Historical deny-stage evidence. The policy requirement was subsequently clarified and implementation completed. See [current runtime verification](../database-runtime-security/README.md); the blocked decision below is retained as history.

Decision: **HOLD for client deployment and dedicated-runtime cutover.** The current restriction against PERMISSIVE policies conflicts with the required non-owner/non-BYPASSRLS runtime. Restrictive-only guards deny row access. Positive runtime verification is blocked, and the provisioning script/candidate checker intentionally refuse cutover. No client database was contacted or mutated.

Local verification date: 2026-12-13 (Windows, Node 22, PostgreSQL 17, Prisma 5.22). Synthetic loopback fixtures used port 55450, explicitly isolated DATABASE_URL/DIRECT_URL/TEST_DATABASE_URL and private test uploads. The cluster is not the configured Supabase database.

| Check | Actual result | Evidence |
|---|---|---|
| New migration, Supabase roles absent | PASS | plain-roles-before.json, plain-deploy.log |
| Historical nine-migration broad-ACL upgrade | PASS | roles-baseline-deploy.log, roles-hardened-deploy.log |
| 24 RLS flags, API table/column denial, view/RPC closure, preserved rows/managed-schema sentinels | PASS | catalog-results.json, before-catalog.json, after-catalog.json |
| Historical migration hashes | Unchanged | previous-migration-hashes.json, catalog-results.json |
| Security regression | 9/9 | security-tests.json; also included in final full suite |
| Initial full backend attempt | 458/512; four suites failed | backend-tests.json/log |
| Affected-suite focused rerun | 57/57 | backend-focused.json/log |
| Next full attempt | 491/512; one legacy cleanup suite failed | backend-tests-final.json/log |
| Complete backend after all legacy cleanup corrections | 512/512; 40/40 suites | backend-tests-complete.json/log |
| Frontend | 68/68 and build PASS | frontend-tests.log, frontend-build.log |
| Backend typecheck/lint/build | PASS (exit 0) | typecheck-complete.log, lint-complete.log, build.log |
| Read-only catalog SQL | PASS | verification-sql.log |
| Migration status/redeploy and reference seed | PASS | operational-results.json and corresponding logs |
| Compiled production readiness | HTTP 200 | operational-results.json, compiled-startup.log |
| Candidate missing target / elevated owner | Correctly rejected | candidate-missing-target.log, candidate-rejects-owner.log |
| Dedicated safe login | BLOCKED: metadata invisible without authorizing policy | candidate-staged-role.log |
| Manual login provisioning | Correctly blocked before creating login | provisioning-gate.log |
| Configured-secret exact match scan | No matches; limited to scanned files | credential-scan.json |

Initial courier PDF HTTP 500 did not recur on focused/final tests. The fixture failures were foreign-key ordering/isolation defects in six older test suites; they now reuse guarded resetDatabase, and no runtime business logic changed. Keep the failed runs as evidence; do not count retries as initial passes. These results do not measure production rendering capacity or prove absence of intermittent renderer failures.

The compiled production probe uses synthetic provider configuration solely to exercise startup/readiness and makes no provider requests. Seeding was isolated, with admin bootstrap disabled. No real OAuth consent, Razorpay capture/webhook delivery, external credential rotation, Supabase execution, target-host load test or new browser acceptance run is claimed. Prior browser evidence remains in the existing audit evidence, not rerun here.

Only whitelisted catalog/test artifacts are copied. Private environment files, dumps, cluster data, uploads and source snapshot are excluded. Configured secret replacement groups during packaging: 0. Secret scans cannot find unknown historical leaks; exposed credentials still require manual rotation. See ../../DATABASE_SECURITY_HARDENING_REPORT.md and ../../SUPABASE_SECURITY_DEPLOYMENT_GUIDE.md.
