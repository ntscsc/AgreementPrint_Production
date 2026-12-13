# Security audit and release conditions

> **Database-security update:** Backend-only runtime authorizers and metadata-free runtime startup are implemented and locally verified (531/531 tests with the dedicated login). Production activation still requires manual client deployment, private provisioning/rotation and target-host/provider acceptance. See [current implementation report](DATABASE_SECURITY_HARDENING_REPORT.md) and [manual deployment guide](SUPABASE_SECURITY_DEPLOYMENT_GUIDE.md). Earlier application results below remain historical evidence.

## Decision boundary

No unresolved **confirmed critical/high application defect** remains in the tested local scope. This is permission to prepare production infrastructure, not a claim of verified client infrastructure or a clean dependency scan. Credential rotation, dependency advisory assessment, target-host isolation/storage and actual external payment/OAuth verification are pre-live gates. There was no connection to client production services or live transaction.

## Authentication and authorization

Passwords use bcrypt with work factor 12. Customer signup works with username/password and no email/Gmail account. Backend tests verify invalid credentials, duplicates, expiry/token rejection, role separation, refresh/logout behavior and account isolation. Browser registration/login and admin login passed. Admin endpoints authorize on the backend; manipulating a frontend role value does not grant access. Existing valid accounts were not changed.

Access JWTs are short lived; logout revokes refresh tokens and clears the client session but does not retrospectively invalidate an already issued access JWT before its expiry. Browser tokens use session storage, so preventing XSS remains essential. These are documented session properties, not newly implemented immediate-revocation guarantees. Admin/customer responses now prohibit caching. Production rejects shared JWT secrets, console OTP and incomplete/localhost Google callback configuration. Real Google consent/account association and MSG91 delivery still require client configuration.

## Documents and storage

Uploads are memory-limited, allowlisted PDF/JPEG/PNG, checked for extension/MIME consistency, signatures, empty/oversized content and sanitized display filenames. Storage paths use random server-generated keys, exclusive file creation and a private provider. Original names never determine arbitrary paths. These checks **do not fully parse uploaded files and are not antivirus**. A PDF header or image signature alone cannot establish structural validity or safety.

Original customized source files are not executed by the backend. Admin originals are attachment downloads with safe Content-Disposition, nosniff and private/no-store headers. Customer raw source/clean agreement downloads are blocked by the existing view-only policy. Two separate customers uploaded distinct synthetic originals through the browser; correct admin filenames and exact SHA-256 matches were verified. Anonymous/customer-to-admin/cross-customer preview/order/document access tests passed. No synthetic fallback source is used.

Concurrent source replacement previously read the superseded document before obtaining the transaction lock. Two overlapping updates could leave an extra ACTIVE source/file. It now reads the current association **after** locking and retires/deletes exactly that superseded file after commit. The controlled concurrent regression uses real HTTP, PostgreSQL and file storage; its scheduling barrier does not substitute database results. Exactly one active source survives.

Persist uploaded/generated files outside public assets and immutable releases. Windows ACLs/POSIX permissions, service identity, encrypted backups, disk alerts and host access remain deployment responsibilities. Do not invent automatic retention cleanup. DB/file backup consistency was verified with an isolated synthetic restore; genuine customer files were not moved or deleted.

## Rendering

Approved DOCX sources remain hash-pinned and unchanged. Dynamic XML values are escaped. The native pipeline removes external relationships from working documents, rejects active embedded content, disables macros, uses isolated temporary work areas, bounded converter execution/queue/page limits and network-blocked browser contexts. Renderer cache keys incorporate agreement identity, values and source/runtime fingerprints. Customer watermark/specimen rendering remains separate from clean admin output.

All twelve clean PDFs and customer preview samples were inspected; admin text is black, PDFs have three nonblank pages for these fixtures, names/dates/financial values and witness address separation are present, and intentional stamp/signature space remains. This does not certify arbitrary future input/OS/fonts. Keep the converter/browser unprivileged and apply target-host network/resource containment. Linux rendering and production fonts must be verified on the actual host.

## Payments and commissions

Server pricing uses Decimal/paise with versioned pricing and request-specific quotation snapshots. Customer-supplied amounts/statuses are not authoritative. Orders require reviewed pricing and a selected courier region. Paid/active gateway snapshots lock quote, delivery and referral details. Updated prices do not rewrite settled history.

Callback verification checks HMAC and fetched gateway payment ID/order/amount/currency/capture state. Webhooks verify the exact raw-body HMAC. Database locking, conditional updates and uniqueness prevent duplicate captures/commissions in tested concurrent callback/webhook cases. Client cancellation/failure cannot mark a payment captured. Broker commission excludes courier charges and follows the saved broker/rate rules; monthly settlement uses reviewed atomic state and Asia/Kolkata boundaries.

The adapter and webhook handler formerly blocked live credentials unconditionally. They now permit them only with NODE_ENV=production and explicit RAZORPAY_ALLOW_LIVE=true. Tests verify the guard without contacting live Razorpay. Real Test Mode capture, actual webhook payloads and payment-to-delivery browser workflows remain blocked until authorized working credentials are available. No real external payment or broker payout was performed. Recording a settlement is not independent proof that a bank payout occurred.

## Logs, API inputs and database

Error logging now sanitizes nested credential/identity fields and omits raw Error messages/stacks. Raw Prisma query/error console logging is disabled because it may include arguments and customer data; application errors record sanitized context instead. OAuth query strings are excluded from request URL logs. Pattern scanning of shipping source/config/prisma and built frontend found no matching embedded Google secret/private-key/assigned Razorpay-secret patterns; this is not an exhaustive proof that no secret exists anywhere.

Financial input now matches PostgreSQL DECIMAL(10,2) bounds/precision instead of raising a database overflow or silently rounding. Pagination arithmetic rejects unsafe integer overflow. SQL uses Prisma/tagged parameters; schema introspection identifiers are generated from Prisma metadata, not user-supplied SQL. Startup checks migration history/checksums and model columns without resetting data. Production CLI migrations use a separately configurable direct/session URL. Runtime privileges and Supabase Data API grants/RLS require actual deployment verification.

The destructive test bypass was removed. Reset helpers require matching runtime/test URLs targeting named loopback test databases. Tests replace application JWT/OAuth/gateway credentials and use isolated storage. There are no new production test endpoints. Existing in-memory auth rate limits need upstream/shared controls before horizontal scaling. Configure proxy body/time limits and trusted forwarded headers on the selected host.

## Dependency assessment

Both lockfiles and installed high-impact versions were inventoried. `npm audit --json` was attempted for backend and frontend; requests to registry.npmjs.org's advisory endpoint failed in this environment. A resumed backend request also failed. The browser tool could not retrieve the alternative GitHub advisory API. No full advisory database result was obtained: **do not describe dependencies as vulnerability-free**. Complete a lockfile-wide audit in connected CI/staging and remediate applicable critical/high advisories before exposing production traffic. Exact blocked commands and package inventory are retained in TEST_EVIDENCE.

## Remaining risks and classifications

| Classification | Item | Required action |
|---|---|---|
| External security configuration; high impact if omitted | Google credential formerly embedded in .env.example may remain valid elsewhere | Revoke/rotate at Google and review reused/exposed copies before OAuth activation |
| Medium operational risk / pre-live gate | No active malware scanner; structural upload safety not fully established | Configure and verify scanner/quarantine adapter or obtain a documented file-handling decision before processing untrusted originals |
| External verification gate | Dependency advisory service unavailable | Run full lockfile advisory audit in connected CI; fix applicable high/critical findings |
| External infrastructure gate | Persistent storage, TLS, grants/RLS, backups, service account/network controls | Configure and smoke-test on client infrastructure |
| External integration gate | Real Razorpay capture/webhooks, Google consent and MSG91 delivery | Verify authorized staging account flows; no fabricated success |
| Medium scaling constraint | Per-process rate limits and renderer memory/queue capacity | Keep single-instance limits or configure shared/edge controls and load-test before scaling |
| Low, corrected | 320px rental navigation overflow | Narrow-screen gap corrected and rechecked; approved desktop/landing design preserved |

Historical local backups/reports can retain old credentials or synthetic records. Keep them private and out of deployment. No uncertain cleanup of genuine records was attempted. See FINAL_RELEASE_CHECKLIST.md for concrete launch gates.
