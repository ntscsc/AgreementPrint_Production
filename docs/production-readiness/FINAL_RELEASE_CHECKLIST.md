# Final release checklist

> **Database-security update:** Backend-only runtime authorizers and metadata-free runtime startup are implemented and locally verified (531/531 tests with the dedicated login). Production activation still requires manual client deployment, private provisioning/rotation and target-host/provider acceptance. See [current implementation report](DATABASE_SECURITY_HARDENING_REPORT.md) and [manual deployment guide](SUPABASE_SECURITY_DEPLOYMENT_GUIDE.md). Earlier application results below remain historical evidence.

The decision permits **production infrastructure configuration**, not immediate acceptance of real documents/payments. Exact measured results and limitations are in the audit report and functional matrix.

## Completed locally

- [x] Recoverable private source snapshot and twelve original-template hashes retained.
- [x] Isolated PostgreSQL and private test storage used; configured application/client database not mutated.
- [x] Baseline 61 failing backend tests investigated; current complete backend suite passes 503/503.
- [x] Frontend suite passes 68/68; backend type checking/lint and both production builds pass.
- [x] Concurrent source replacement, financial validation, test safety, logging/cache protection and live-mode preparation fixes verified.
- [x] All twelve standard templates generated; clean PDFs and protected previews inspected; hashes unchanged.
- [x] Browser collection/draft/resume/review for all three standard agreement types verified.
- [x] Two-customer customized upload/submission/quotation/checkout and original download hashes verified.
- [x] Single- and three-month rent receipt browser downloads and PDF page counts verified.
- [x] Fresh migrations, representative historical upgrade, latest compiled production startup and isolated DB/files recovery verified.
- [x] Eight viewport widths checked on important routes; exact passed/failed/superseded checks retained in evidence.
- [x] Payment, commission and fulfillment API regressions pass with the external gateway substituted; no actual external capture claimed.

## Supabase configuration

- [ ] Select client project/region/plan and store secrets privately.
- [ ] Set runtime DATABASE_URL and migration DIRECT_URL using appropriate pool/TLS/network settings.
- [ ] Inspect existing history/grants/RLS/Data API exposure and back up existing DB/files before migrations.
- [ ] Run reviewed migrate deploy, generate client, seed missing reference data and provision a strong unique administrator.
- [ ] Verify actual-host pool capacity, readiness and provider backup/PITR entitlement.

## Server, private storage and security gates

- [ ] Select persistent host/OS and unprivileged service account.
- [ ] Install Node, LibreOffice, Chromium dependencies and licensed matching English/Tamil fonts; run renderer:check.
- [ ] Generate/inspect all twelve variants on the target OS, especially if Linux.
- [ ] Configure absolute durable private UPLOAD_DIR, restricted permissions, off-host backup and restore drill.
- [ ] Complete dependency advisory scanning when the registry/advisory service is reachable; investigate/fix applicable high/critical advisories before production traffic. Current local npm audit requests failed.
- [ ] Rotate/revoke Google credentials formerly embedded in .env.example and review any reused credentials/exposed copies. Existing .env was not silently replaced.
- [ ] Configure and verify an approved malware scanner/quarantine adapter before staff process untrusted uploads, or obtain a documented operational decision about handling unscanned files. The current default is not antivirus.
- [ ] Exclude dotenv, .verify, .runtime, output, test data/scripts and templates from public hosting. Audit source snapshots are private.
- [ ] Configure process restart/drain, disk/temp/pool/availability alerts and edge/shared rate limits where needed.
- [ ] Supply working MSG91 configuration for existing OTP routes; never deploy synthetic smoke-test settings.

## Razorpay and Google external verification

- [ ] Use authorized working Razorpay Test Mode keys to execute actual capture/failure/cancellation/retry and webhook recovery on staging.
- [ ] Verify real payment-to-delivery browser scenarios for each standard type and multiple customized customers.
- [ ] Activate the client's live account, configure capture behavior and independent live webhook secret/events.
- [ ] Preserve raw webhook bodies and validate real signed deliveries and reconciliation against the configured account.
- [ ] Set RAZORPAY_ALLOW_LIVE=true only at approved go-live with NODE_ENV=production. No live charge was performed in this audit.
- [ ] Configure Google consent/origins/public HTTPS callback and all three OAuth variables; verify real user consent/state/nonce/callback/account association, or explicitly leave all three empty to disable Google login.

## DNS, HTTPS and post-deployment acceptance

- [ ] Set public domain, certificate/renewal, HTTPS redirects and explicit frontend/API/CORS origins.
- [ ] Serve only frontend/dist with SPA fallback; proxy /api without caching; restrict backend network access and review TRUST_PROXY.
- [ ] Verify frontend checkout script/frame/network policy on the actual public domain.
- [ ] Perform production-like authentication/isolation/upload/hash/render/pricing/quotation/payment/commission/fulfillment/courier/tracking/receipt smoke tests.
- [ ] Confirm dependency, credential, file-handling and backup gates; review rollback compatibility before taking real customer data or money.

## Database hardening release gates

- [x] Additive transactional migrations and restrictive guards preserve all original migration files.
- [x] Backend-only operation authorizers approved in implementation.txt and implemented on 23 models.
- [x] Runtime denied ALL table/column migration-metadata access; privileged checksum preflight separated.
- [x] Plain PostgreSQL and simulated broad Supabase ACL upgrade verified locally.
- [x] API denial, owner compatibility, managed-schema sentinel preservation and future defaults verified.
- [x] Dedicated login: complete 531/531 tests, actual negative privilege probes and customer ownership checks passed.
- [x] Owner compatibility: 513 passed; 18 runtime-only tests intentionally skipped.
- [x] Frontend 68/68, typecheck, lint, builds, migration status/redeploy/history and isolated seed passed.
- [x] Compiled owner/runtime startup and readiness passed with privileged fallback unavailable.
- [ ] Review actual client catalog, other-owner/extension RPCs, PUBLIC TEMP/default changes and platform dependencies.
- [ ] Complete approved backup/restore rehearsal and manual client maintenance deployment of BOTH migrations.
- [ ] Rotate all previously exposed secret categories; verify provider/session transitions.
- [ ] Provision private runtime credentials, verify history/candidate/TLS/pool routing and target-host workflows, then switch DATABASE_URL.
- [ ] Complete all remaining host, dependency, provider, capacity and operational acceptance gates before real customer activation.

Local implementation is verified. Production activation remains HOLD pending the unchecked manual/external gates. See TEST_EVIDENCE/database-runtime-security/README.md for exact results; the earlier deny-stage blocked decision is superseded.
