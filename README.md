# AgreementPrint — Net Time Systems

Agreement preparation, payments and physical delivery for English and Tamil house rental, lease and shop rental agreements. Customers also submit customized requests, generate rent receipts and track orders. Administrators manage quotations, prices, agents, commissions and fulfillment.

This is the primary maintenance guide. Local tests do not establish production readiness. Never commit credentials or customer documents.

## Architecture and repository

| Location | Responsibility |
| --- | --- |
| frontend/src | React 19, JavaScript, Vite, CSS; customer, admin, auth, commerce and policy screens |
| backend/src | Express 4, TypeScript, Zod; routes, controllers, services, repositories and middleware |
| backend/prisma | PostgreSQL schema, reviewed migrations, reference-data seed |
| backend/src/storage | Private local development storage or Supabase Storage REST |
| backend/renderer | OOXML population, LibreOffice, Chromium/PDF.js, specimens and font checks |
| backend/config/client-template-map.json | Approved template hashes and exact replacement spans |
| Agreements_for_website | Existing authoritative DOCX sources and the unpublished Tamil and English Shop Lease drafts |
| backend/tests, frontend/tests, scripts/dev.test.cjs | API, database, renderer, security, frontend contract and launcher tests |
| backend/scripts, render.yaml | Native Render provisioning, restricted database checks and migration wrappers |
| .verify, .runtime | Ignored local evidence and rendering downloads; not release dependencies |

Cloudflare Pages hosts the frontend; Render native Node hosts the backend; Supabase supplies PostgreSQL and private objects. Cloudflare manages DNS/SSL with a GoDaddy-registered domain. No Docker is required. Prisma is the data layer. JWT access and rotating opaque refresh tokens separate customer/admin sessions. Razorpay checkout is verified by the backend.

## Workflows

Customer login uses username and password or Google OAuth. Legacy OTP returns 410 OTP_DISABLED by default and in production. Self-service password recovery is not implemented; use support. Sessions use role-specific tab-scoped sessionStorage. Server ownership and role checks remain authoritative.

Customers save partial drafts, resume, review and submit particulars, preview the retained template, select an applicable INR 100/200 denomination, apply an optional agent code, confirm sender/recipient delivery details and authoritative pricing, and pay. Submitted particulars and outstanding gateway snapshots are locked. History shows payment and fulfillment tracking. Rent receipts are a separate owner-scoped immutable snapshot/PDF workflow.

Customized requests require a phone number; email is optional. Validated PDF/JPEG/PNG uploads remain private. Administrators publish versioned quotations before payment is eligible. Revisions require renewed review; outstanding gateway attempts require reconciliation. Respect customer document restrictions; do not promise clean agreement downloads where authorization denies them.

Administrators manage customer activation, agreement types/templates, requests/quotations, pricing, agents/brokers, orders, payments/reconciliation, monthly commissions, visitor metrics and audit history. Brokers have no login. Fulfillment requires a completed payment and timestamp, then processing, printing, dispatch and delivery. FROM/TO labels and validated tracking URLs support dispatch. Refunds and bank settlement are manual authorized business procedures; the application does not initiate Razorpay refunds.

### Shop Lease publication

Set `SHOP_LEASE_LOCAL_PREVIEW=true` in a development or test environment to exercise both draft languages. Use isolated data and the fake Razorpay gateway or authorized test credentials. Live access requires Tamil wording approval, an explicit `SHOP_LEASE_APPROVED_LANGUAGES` setting, and both Shop Lease prices approved in Admin Pricing. Add English to the language setting only after the English wording is approved.

The source needs a decision on the inconsistent advance amount, the reference to payment on the stated day, the reference to a house in condition 2, the party making the introductory request, and the duplicated first-party reference in the closing. The drafts retain the payment obligation and use the entered advance for both figures and words. The workflow collects no Aadhaar number or identity reference.

## API reference

Prefix: /api/v1. Current contracts are defined in backend/src/routes and validators; inspect them before constructing requests.

| Group | Routes |
| --- | --- |
| Health | GET /health liveness; GET /health/ready read-only database readiness |
| Authentication | /auth/customer and /auth/admin: login, me, refresh, logout, logout-all; customer registration and Google start/callback |
| Customer | /customer/profile, account deactivation, notifications |
| Agreements | /agreements/house-rental, /lease, /shop-rental, /shop-lease, /customized-legal: create/read/update/complete; shared history, validation, preview, documents, stamp, referral and pricing |
| Commerce | /orders; /payments/razorpay/order, /verify, /failure, /webhook; protected documents |
| Receipts | /rent-receipts: eligibility, snapshots, history and PDF |
| Admin | /admin: dashboard/visitors, customers, agreements, requests, orders, payments, pricing, brokers, commissions, templates and activity logs |
| Analytics | POST /analytics/visit writes records; block it in production browser smoke checks |

JSON responses contain success, message and data, or error with code/details. Validation identifies fields. Lists use bounded pagination where supported. GET preview/document routes can generate/cache artifacts: do not assume arbitrary GET requests are production-safe.

## Local installation

Prerequisites: Node.js 22 (minimum 20), npm, PostgreSQL, LibreOffice Writer, Chromium/Chrome and approved fonts. Keep development, test and production resources separate.

```powershell
npm --prefix backend ci
npm --prefix frontend ci
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
# Fill in ignored environment files privately.
npm --prefix backend run prisma:generate
npm run dev
```

Prepare a new development database with reviewed migrations first. Seed only the intended development database: db:seed inserts missing reference data and optionally an administrator, without overwriting existing accounts/settings. Set SEED_ADMIN_EMAIL, a strong SEED_ADMIN_PASSWORD and optional SEED_ADMIN_NAME only for authorized provisioning. Never seed production during testing.

The combined launcher refuses occupied ports, starts the configured backend, waits for database/schema readiness, then starts Vite at http://localhost:3000. Backend defaults to port 5000. Ctrl+C stops owned processes. Independent commands: npm --prefix backend run dev and npm --prefix frontend run dev. Vite proxies /api to http://127.0.0.1:5000; API_PROXY_TARGET overrides it. Never silently replace a configured hosted database to work around connectivity errors.

## Environment reference

Authoritative examples: backend/.env.example and frontend/.env.example; backend validation: src/config/env.ts. All connection values below are placeholders.

| Variables | Purpose |
| --- | --- |
| NODE_ENV, PORT, API_VERSION | development locally, production hosted; defaults 5000 and v1 |
| DATABASE_URL | Restricted runtime PostgreSQL connection: postgresql://USER:PASSWORD@HOST:PORT/DATABASE |
| DIRECT_URL | Separate privileged direct/session migration connection; never transaction pooler port 6543 |
| RUNTIME_DATABASE_URL | Explicit candidate for read-only runtime-role verification |
| TEST_DATABASE_URL, TEST_FIXTURE_DATABASE_URL | Explicit isolated loopback database and optional same-database privileged fixture connection |
| JWT_SECRET, JWT_REFRESH_SECRET | Different random values, each at least 32 characters |
| JWT_EXPIRES_IN, JWT_REFRESH_EXPIRES_IN | Defaults 15m and 30d |
| APP_URL, FRONTEND_URL, ALLOWED_ORIGINS | Exact backend/frontend origins; comma-separated explicit CORS list, no production wildcard |
| TRUST_PROXY | true behind the configured single proxy hop; review actual topology |
| OTP_PROVIDER | disabled; console is isolated legacy testing only |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI | Configure all three or leave all empty; callback /api/v1/auth/customer/google/callback |
| RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET | Separate Test/Live credentials; server only |
| RAZORPAY_ALLOW_LIVE | false by default; Live requires true plus production mode |
| STORAGE_PROVIDER | local for isolated development; supabase required in production |
| SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_STORAGE_BUCKET | HTTPS project URL, server key, fixed private agreementprint-files bucket |
| UPLOAD_DIR, MAX_FILE_SIZE | Private local directory; default 5 MiB upload; Supabase configuration capped at 10 MiB |
| RATE_LIMIT_WINDOW_SECONDS, RATE_LIMIT_AUTH_MAX | Auth rate limits; defaults 900 seconds and 20 |
| CLIENT_TEMPLATE_DIR, LIBREOFFICE_PATH, CHROMIUM_EXECUTABLE_PATH | Optional explicit renderer locations |
| VITE_API_BASE_URL | Public frontend build setting, e.g. https://agreementprint-backend.onrender.com/api/v1; default /api/v1 needs a same-origin API proxy |

Never put server credentials in Vite variables. Frontend environment changes require rebuilding; backend environment changes require the appropriate restart. Use hosting secret storage.

## Database, storage and backups

Review SQL and take a verified encrypted backup before production migrations. From backend with privately configured intended connections:

```powershell
npm run prisma:status
npm run db:check-migrations
# Only after review, backup and explicit release authorization:
npm run prisma:deploy
npm run prisma:generate
```

Never reset, db push, run migration development or delete test fixtures against production. Historical records use restrictive foreign keys; financial uniqueness and one-order/one-commission constraints prevent duplicates. Review SQL-only constraints, indexes and RLS alongside Prisma.

Restricted runtime cutover is staged: apply reviewed security migrations with privileged credentials; review scripts/provision-runtime-role.sql; create the dedicated login and set its password privately/interactively. Run npm run db:check-runtime with RUNTIME_DATABASE_URL before switching DATABASE_URL. Candidate must be a non-owner, non-admin, non-BYPASSRLS login. Deny migration metadata and DDL. Startup checks models without requiring metadata privileges. Never grant browser database roles table access to solve backend errors. Tune connection limits to the actual Supabase connection mode and plan.

Create a private agreementprint-files bucket with no anonymous/browser object policies. Keep the server key backend-only. The provider validates UUID-based keys, bounds requests and rejects redirects. Ownership checks precede downloads. Uploads validate MIME, extension, magic bytes and size; filenames are display-only. Mocked storage tests do not verify deployed ACLs. Privately inspect bucket configuration before release.

Use pg_dump with a privately supplied privileged connection, custom format and no ownership before migrations. Verify exit code, size and restore readability. Encrypt and access-control backups; also back up private objects and metadata. Rehearse pg_restore into a new isolated database and bucket, check counts/constraints/document retrieval, then dispose of rehearsal resources securely. Never restore over production during automated testing. Define frequency, retention, RPO/RTO and operator; do not assume free-plan backups meet business requirements.

## Google OAuth and Razorpay

Register the exact public HTTPS backend callback in Google Console and configure the correct frontend origin. Signed state and nonce are bound to an HttpOnly browser cookie. Identity validation checks audience, issuer, expiry and nonce. Automatic linking also requires a previously verified local email; unverified collisions require support-assisted proof of account ownership. Changing a profile email clears its verification. Popup communication validates origin/source/payload. Preserve compatible COOP behavior. Test actual separate-origin login, cancellation and blocked cookies; mocks do not verify the real provider. Token and tokeninfo requests have 10-second deadlines and reject redirects.

Razorpay amounts come from server snapshots in paise. Review tokens and quotation versions reject stale checkout. Callback HMAC plus gateway lookup verifies ownership, amount, currency and capture; authorization alone stays processing. Raw signed webhooks support payment.authorized, payment.captured, payment.failed and order.paid. Conditional updates and durable receipts handle retries. Configure https://agreementprint-backend.onrender.com/api/v1/payments/razorpay/webhook with the correct mode-specific secret. Never reuse Test Mode orders with a new Live merchant; reconcile privately. Do not automate live payments/refunds/webhook probes.

Pricing includes service/stamp charges, explicit Chennai/other-district courier region, customized quotation and optional agent discount. Backend calculations are authoritative. Commissions exclude courier and use saved original amounts where present. Preserve outstanding payment snapshots. Assign a business owner to manual refunds and bank settlement reconciliation.

## Rendering and fonts

Retain backend/renderer/README.txt and backend/tests/fixtures/README.txt. Never change legal sources/hashes to make tests pass. Pipeline: retained DOCX, escaped formatting-preserving OOXML population, LibreOffice Writer PDF, Chromium/PDF.js preview. Customer pages receive watermark/specimens; administrator documents remain clean. INR 200 previews show identical INR 100 specimens on pages 1 and 2, a wholly blank page 3 and complete content from page 4. INR 100 and final clean behavior stay unchanged.

Install Chromium with npm --prefix backend run renderer:install or configure installed Chrome. Windows LIBREOFFICE_PATH points to soffice.com; Linux uses soffice. Windows uses Latha or explicit Nirmala UI substitution. Linux requires fontconfig/Noto Sans Tamil; Times New Roman is preferred with approved Liberation Serif fallback and four regular/bold/italic/bold-italic faces. Missing fonts must fail rather than silently substitute.

Native Linux provisioning uses scripts/provision-renderer.sh, initialize-rootless-office.sh and diagnose-rootless-office.sh. Extracted Debian packages need shipped registry defaults, relocated /etc and /var URLs/symlinks, intact UNO RDB bindings and nonconflicting libraries. Do not invent empty registries. Require version check, real synthetic Writer PDF export, font validation and renderer:check. Windows success does not establish Render/Linux pagination fidelity. Ship renderer/config/templates with compiled code; ignored local runtimes are not deployment dependencies.

Conversions use private temporary directories, disabled macros, removed external relationships, bounded timeouts, serialized work, queue limit eight and short bounded caches. Retain actual export/font gates at startup/build.

## Testing

Use Node 20.19+, 22.13+, or a supported newer LTS version for the backend toolchain
(the release checks used Node 22.14). Backend lint uses ESLint 10 flat configuration
in `backend/eslint.config.cjs`; formatting uses the retained Prettier configuration.
Bcrypt 6 retains existing password-hash verification, and validation uses Zod 4.
Do not restore the old bcrypt installation/archive dependency chain or force transitive
major-version overrides to silence development-tool advisories.

```powershell
npm test
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix backend run typecheck
npm --prefix backend run lint
npm --prefix backend run build
npm --prefix backend run renderer:check
npm --prefix backend run test:renderer-process
npm --prefix backend run test:compatibility
# ONLY after creating and verifying a dedicated local test database and applying migrations:
$env:TEST_DATABASE_URL='postgresql://TEST_USER:TEST_PASSWORD@127.0.0.1:5432/agreement_local_test'
npm --prefix backend test
```

Database fixtures delete records. Safety guards require an explicit loopback target and a test prefix/suffix. Deploy reviewed migrations to it first. Tests force local storage, isolated JWT secrets, clear Google credentials and disable live Razorpay. A distinct same-database TEST_FIXTURE_DATABASE_URL enables actual restricted-login tests; owner-only passes skip them. Do not count skipped/mocked checks as production verification.

Frontend browser command: node tests/legal-pages.browser.cjs from frontend, with local Vite on port 3011. LEGAL_TEST_ORIGIN and CHROMIUM_EXECUTABLE override local settings; API traffic is intercepted. Frontend Node tests are contracts/utilities, not complete end-to-end browser coverage. Check Chromium/Firefox/WebKit and physical devices separately where available. npm advisory results need production/build-tool exposure analysis; never use audit fix --force blindly.

## Deployment and troubleshooting

Render native build/start definitions are in render.yaml. Build installs dependencies, generates Prisma, compiles, installs Chromium and provisions renderer. scripts/start-render.sh verifies runtime before starting. Migrations and storage provisioning are separate privileged operations. Require renderer acceptance on Render. Liveness: /api/v1/health; readiness also checks PostgreSQL. HTTP 502 requires process/build logs and infrastructure inspection; never remove validation to hide failures.

Cloudflare Pages builds frontend using npm ci and npm run build and publishes dist. Configure the build-time public API URL, verify SPA index fallback and static assets, attach agreementprint.in and validate DNS/TLS/HTTP redirects. Backend CORS must allow authorized custom/Pages origins. Compare deployed assets separately; local hashes do not prove deployed commit identity.

`frontend/public/_headers` supplies HSTS (without forcing subdomains), nosniff,
strict-origin referrer policy, and a limited CSP restricting base URLs, plugins and
embedding. It does not constrain payment scripts, gateway frames or OAuth popups.
Vite does not apply Cloudflare's header file; verify the headers on Pages after an
approved deployment. A complete script/connect CSP still requires real-provider tests.

For a persistent Render 502, open the backend service's Events, Logs and Metrics for
the exact probe time. Record deployed commit, build/start commands, failed-exit/signal
and memory/CPU around startup. Check the first failed stage in order: dependency/build,
Debian renderer provisioning, runtime/font preflight, environment validation, database
connection/schema readiness, then HTTP listen on Render's `PORT`. Capture sanitized
error codes and stage labels; never share environment values, tokens or customer data.
The startup script runs renderer checks before Node opens the port, and Node verifies
database/schema before listening. An upstream 502 cannot distinguish these causes.
Do not remove those gates or change infrastructure from a health-probe result alone.

Before release, verify healthy liveness/readiness over multiple cold/warm starts,
actual frontend API/CORS connectivity, production private storage and restricted DB
role, all twelve Linux native exports, real authorized Google sign-in/cancel/expiry,
Razorpay Test Mode capture/webhook redelivery, domain/TLS and a backup restore into
isolated resources. Live payments/refunds, production writes and hosting changes
require explicit authorization. Monitor converter failure codes and owned-process
cleanup; the historical intermittent conversion failure requires target-host evidence
even when local matrices pass. No timeout was increased for this remediation.

Deploy only a reviewed release after approval: save the current release identity and
configuration, keep privileged migration credentials separate, use the committed
lockfiles with `npm ci`, build and verify runtime/fonts, and run read-only health checks.
This remediation adds no schema migration or pricing/template change. Roll back to the
previous reviewed application artifact if health, auth, payments or rendering regress;
restore its compatible dependencies/configuration. Do not reverse database migrations
or overwrite production data as an application rollback. Check gateway reconciliation
and archived document access after either rollout or rollback.

Render cold starts, CPU/memory limits and ephemeral disk, Supabase connection/storage quotas and render cost require target-host acceptance. Keep storage persistent, pools small and queues bounded. Consult actual provider plan limits; do not infer capacity from a few local requests. No production stress testing.

P1001: investigate configured database/network. Missing/modified migrations: review, back up and apply with privileged connection. Port conflicts: stop only the owning process. Font/converter errors: use retained diagnostics and real export checks. Gateway account/mode mismatches: private reconciliation, never fabricate paid state. Changed template hash: review approved source/mapping, never bypass checks.

## Business approval and maintenance

Public routes: /privacy-policy, /terms-and-conditions, /refund-policy, /delivery-policy, /about-us and /contact-us. Keep draft notices until approved. Confirm registered entity/name/address, care phone/monitored email, grievance/privacy owner, escalation and retention/deletion processes, cancellation/refund eligibility/timelines, serviceability/delivery estimates, stamp procurement authority and jurisdiction. Do not invent business facts or equate gateway approval with legal compliance. Obtain current professional legal review before publication.

Regularly review dependency advisories, role grants/RLS, bucket ACLs, payment reconciliation, orphan objects, session/audit/visitor retention, storage growth, backups and renderer checks. Never print secret-bearing provider errors. Keep .env, dumps, temporary evidence and customer files out of releases.

The final local audit report is Git-ignored pending review. Preserve existing user-modified implementation.txt and docs/AGENT_CODE_DISCOUNT_HANDOFF.md. Renderer/fixture documentation, licences, policy content, migrations, fixtures and automated tests are required assets.
