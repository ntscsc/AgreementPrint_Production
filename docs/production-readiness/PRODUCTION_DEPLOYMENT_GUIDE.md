# Agreement Print production deployment

> Current Cloudflare Pages / Render native Node / Supabase rollout: see the [cloud implementation report](CLOUD_IMPLEMENTATION_REPORT.md). Production remains on hold pending renderer, storage and target-host acceptance.

> **Database-security update:** Backend-only runtime authorizers and metadata-free runtime startup are implemented and locally verified (531/531 tests with the dedicated login). Production activation still requires manual client deployment, private provisioning/rotation and target-host/provider acceptance. See [current implementation report](DATABASE_SECURITY_HARDENING_REPORT.md) and [manual deployment guide](SUPABASE_SECURITY_DEPLOYMENT_GUIDE.md). Earlier application results below remain historical evidence.

This guide matches the current Express/TypeScript backend, React/Vite frontend and Prisma **5.22** scripts. Infrastructure preparation may proceed subject to the release gates in FINAL_RELEASE_CHECKLIST.md. Client services have not been connected. Local verification used Windows, Node 22, PostgreSQL 17, Chromium and LibreOffice; Linux execution remains a target-host check.

## Server and release layout

Use a persistent Windows or Linux host with an unprivileged service account. Allow capacity for native conversion/browser processes as well as Node. A starting estimate is 2 CPU cores and 4 GB RAM, with monitored persistent disk; this is a planning estimate, not a verified production load limit. Run capacity tests on the selected server. Rendering is queued and bounded, but more Node workers multiply renderer memory and database connections.

Install Node.js >=20, PostgreSQL-compatible backup clients, LibreOffice Writer, Chromium and English/Tamil fonts. Retain package lockfiles. Never run Chromium as root by disabling its sandbox.

```text
release/
  backend/
    dist/ config/ renderer/ prisma/ scripts/
    package.json package-lock.json node_modules/
  frontend/dist/
  Agreements_for_website/  (private, 12 approved DOCX files)
persistent-private-data/uploads/
restricted-backups/
```

Only frontend/dist is a public document root. Do not expose backend files, .env, uploads, .verify, .runtime, output, original templates or source snapshots. The audit source backup preserves the old example configuration and must remain private. Uploaded files must survive release replacement and server restarts.

## Installation and builds

From the project root:

```sh
cd backend
npm ci
npm run prisma:generate
npm run typecheck
npm run lint
npm run build
npm run renderer:install
npm run renderer:check
cd ../frontend
npm ci
npm test
npm run build
```

Prisma CLI, TypeScript compilation and admin provisioning use development dependencies. Do not omit them until these steps are finished. A separately prepared runtime image can install runtime dependencies only, but still needs the generated Prisma client, renderer, configuration, migration files, templates, converter, browser and fonts. Starting with dist alone is insufficient.

Create a protected backend/.env from backend/.env.example. Supply actual values from ENVIRONMENT_VARIABLES_REFERENCE.md. Existing .env was not rewritten by this audit. Generate **two different** signing secrets; run this command twice and store each output privately:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use owner-only filesystem permissions or equivalent Windows ACLs. Never place backend secrets in VITE_ variables. Complete the dependency advisory gate before accepting production traffic: the audit service was inaccessible in this environment, so no clean vulnerability scan is claimed.

## Supabase connection and migration sequence

Obtain connection strings from the client's Supabase Connect panel. DATABASE_URL is the backend runtime connection. DIRECT_URL is the direct PostgreSQL or **session-pool** connection used by the project's production Prisma wrappers. Runtime transaction pooling must use settings appropriate to installed Prisma 5, including pgbouncer=true where required, conservative connection limits and correct TLS configuration. Choose direct/session/transaction mode and IPv4/IPv6 reachability for the actual host; do not disable TLS certificate checks to resolve connectivity errors.

The schema continues to use DATABASE_URL at runtime. `prisma:deploy` and `prisma:status` select DIRECT_URL when present and reject the usual transaction-pool port 6543 and pgbouncer=true. They do not run migrate dev, reset or db push. Do not substitute Prisma 7 configuration examples in this Prisma 5 application.

Before migrating a database containing genuine records, take and verify a coordinated database/files backup. Inspect existing migration history and checksums. Investigate drift or failed migrations before proceeding. From backend:

```sh
npm run prisma:status
npm run prisma:deploy
npm run prisma:generate
npm run db:seed
npm run prisma:status
```

An existing schema without compatible Prisma migration history requires a reviewed baseline plan. Never mark migrations applied blindly or reset the client's database. Fresh initialization and a representative upgrade from the pre-quotation schema were verified locally; the client's actual historical schema was not copied or tested. Migrate deploy alone is not a comprehensive drift detector. Startup additionally validates recorded checksums and model columns; keep this check enabled.

Provision the first administrator with protected one-time SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD and SEED_ADMIN_NAME values, then run `npm run db:seed`. Password requirements are >=12 characters with uppercase, lowercase, digit and symbol. Remove bootstrap variables afterwards. Seed never overwrites existing admin passwords or edited reference data. The additive pricing migration creates the initial missing revision: standard agreement totals 300/400 INR for 100/200 stamp paper and courier 50/100 INR. Verify them in Admin Pricing; do not replace legitimate existing settings. Customized preparation prices come from individual published quotations.

Use separate migration and runtime database privileges where practical. Restrict Supabase Data API exposure of application tables: a non-exposed schema or reviewed grants/RLS configuration is required. If public application tables are exposed, revoke unintended anon/authenticated access and inspect all policies, inherited roles and future-table default privileges. Privileged Prisma connections can bypass RLS; application ownership checks remain essential. Never expose service-role or database credentials to browsers.

References: [Supabase Prisma connections](https://supabase.com/docs/guides/database/prisma), [Prisma versioned connection guidance](https://www.prisma.io/docs/orm/v6/overview/databases/supabase). The local wrapper behavior, rather than a newer ORM example, defines the commands above.

## Private documents, migration and rendering

Set UPLOAD_DIR to an absolute, persistent private directory with restricted permissions and disk alerts. It must not be an Express/static route, frontend public asset directory, CDN origin or disposable container filesystem. The current provider stores local files; Supabase PostgreSQL does **not** automatically move them to Supabase Storage.

For an existing document migration: pause writes, back up DB and files together, copy files without changing storage keys, compare sizes/SHA-256 hashes, restore restrictive permissions, configure UPLOAD_DIR, then test multiple authorized original downloads and anonymous/cross-customer rejections before resuming writes. Never replace missing files with samples. An ephemeral-only host requires persistent storage or a separately approved storage migration before launch.

Set CLIENT_TEMPLATE_DIR if templates are outside the release layout. Set LIBREOFFICE_PATH to soffice.com on Windows or soffice on Linux. Set CHROMIUM_EXECUTABLE_PATH only for a managed installed browser; otherwise install the backend's Playwright Chromium revision. Ship renderer/specimens and config/client-template-map.json. Preserve the twelve original hashes and legal clauses.

Local Tamil rendering used the renderer's explicit Nirmala UI substitution for Latha. Linux needs fontconfig and supported Noto Sans Tamil; install legally licensed matching English fonts such as Times New Roman where required. Run renderer:check as the production service account and generate/inspect all twelve PDFs on the selected OS before traffic. Preserve intentional first-page stamp-paper printing and signature space. Validate private temporary storage permissions and capacity.

The default malware scanner is **a no-op** and reports scanned=false. Existing controls validate size, extension/MIME consistency and magic bytes and deliver private attachments; these do not establish that a file is safe or structurally valid. Before staff process untrusted uploads, configure an approved scanner/quarantine workflow through the MalwareScanner interface and verify infected-file rejection and fail-closed scanner failure behavior. This interface requires an actual adapter/integration; merely installing ClamAV or setting an undocumented environment variable does not activate scanning. Until approved, treat downloaded originals as untrusted, open them only in protected viewers, disable active content and restrict staff handling. No new retention/deletion policy was invented.

## Payments, Google and OTP

First configure authorized working Razorpay **test** credentials on staging and complete real capture/failure/cancellation, duplicate callback/webhook and recovery scenarios. Fake-gateway integration tests verify local logic but do not verify the external service. Client account activation and live configuration are separate release actions.

Production payments use NODE_ENV=production, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Set **RAZORPAY_ALLOW_LIVE=true only at approved live activation**. The adapter refuses live keys without both production mode and explicit opt-in. No live payment was enabled or charged during this audit. Test/live account IDs and records are not interchangeable.

Configure `https://API_HOST/api/v1/payments/razorpay/webhook` with an independent dashboard webhook secret. Subscribe to payment.captured, payment.authorized and payment.failed; order.paid is also understood when a payment entity is present. An order.paid payload without a payment entity is intentionally not marked handled; keep payment.captured subscribed. Preserve raw request bytes through the proxy. Verify account capture settings, real event payloads, signed retries and reconciliation before accepting money. Do not unlock paid quotations by editing database rows.

For Google, rotate/revoke the client secret formerly embedded in backend/.env.example. Removing the example does not revoke copies or the corresponding provider credential. Configure the client's consent screen and authorized origins. Set all three GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI. The backend callback is exactly `https://API_HOST/api/v1/auth/customer/google/callback`; the frontend completion route is `/auth/customer/google/callback`. FRONTEND_URL must be the deployed frontend origin. Production rejects incomplete/localhost callback configuration. Leave **all three** Google variables empty if intentionally disabling Google login. Verify real consent, state/nonce, callback/session and account association with user interaction. Username/password registration works without email or Gmail.

Legacy OTP APIs remain present. Production requires OTP_PROVIDER=msg91 and working MSG91 credentials/template settings. Local production smoke tests used clearly synthetic non-delivering placeholders only; never deploy those values. In-app notifications are implemented. The default outbound notification sender sends no email/SMS copies; real outbound delivery needs an agreed provider adapter and separate verification.

## Service startup, proxy, domain and HTTPS

Run from backend with its protected production environment loaded:

```sh
npm start
```

This runs `node dist/server.js`. Use systemd, a Windows service or the selected host's process manager with an explicit backend working directory, unprivileged account, private configuration, restart policy and persistent uploads. Development nodemon and Vite dev/preview are not production hosts.

Serve frontend/dist with SPA fallback to index.html. Proxy `/api/` to the backend while preserving the prefix. Prefer same-origin VITE_API_BASE_URL=/api/v1. An absolute API origin is public build-time configuration: changing an environment variable after the Vite build does not rewrite existing assets.

Configure DNS, HTTPS certificates, renewal monitoring and HTTP-to-HTTPS redirection. Restrict the backend port to the trusted proxy. Set TRUST_PROXY=true only when exactly one restricted proxy rewrites forwarded headers; otherwise keep false and review topology. Use explicit FRONTEND_URL/APP_URL/ALLOWED_ORIGINS, never wildcard CORS. Configure body/upload limits consistent with the 5 MiB default plus multipart overhead, header/body timeouts and edge rate limits. Do not cache `/api/` or ignore private/no-store headers. Do not log Authorization/Cookie headers, OAuth query credentials or document bodies.

If deploying frontend CSP, allow only the Razorpay script/frame/connect resources actually required and test hosted checkout. An untested CSP can block payments. App rate limiting is per-process memory; horizontal scaling requires shared/upstream controls. The renderer needs OS isolation, limited service privileges and appropriate network egress restrictions; document-input cleanup does not replace host containment.

Probe `/api/v1/health` for liveness and `/api/v1/health/ready` for DB/schema readiness. Monitor availability, 5xx errors, render failures/queue capacity, database pools, payment verification/webhooks, disk/temp capacity, backup age and certificate renewal. Graceful shutdown drains HTTP and disconnects Prisma with a ten-second bound; remove traffic before replacing workers.

## Smoke test and rollback

Complete the final checklist on the actual production-like host: both logins, ownership denials, original download hashes, twelve PDFs, quotation publication, both courier regions, authorized real test checkout, capture/webhook recovery, broker commissions, courier labels, fulfillment/tracking and single/multi-month receipts. Recheck small mobile and desktop layouts, deep links, refresh and expiry. Any real financial smoke test requires separate authorization.

Keep the previous compiled release and matching DB/files recovery point. Roll back binaries only when compatible with the current additive schema. There is no general automatic migration downgrade here. A DB restore needs a coordinated write pause and matching file restore; never silently discard genuine post-backup payments. Reconcile gateway state before resuming transactions.

Troubleshooting: readiness 503 -> inspect reachability/migration status without exposing URLs; migration pool/lock error -> use direct/session DIRECT_URL; CLIENT_TEMPLATE_CHANGED -> restore reviewed source hashes; CHROMIUM_UNAVAILABLE -> install browser/runtime libraries for the service account; converter/font errors -> verify paths/fonts with renderer:check; missing source 404 -> restore the matching private file; PAYMENT_GATEWAY_NOT_CONFIGURED -> verify mode/account/opt-in; PRICING_CHANGED -> refresh the authoritative quote; quotation payment lock -> reconcile actual gateway state rather than editing financial history.
