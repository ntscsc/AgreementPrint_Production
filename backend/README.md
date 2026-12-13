# NetTimeSystems Backend

Backend API for NetTimeSystems, an online rental/lease agreement preparation and
physical delivery platform. It's a modular monolith built with Node.js, TypeScript, Express, PostgreSQL (Supabase),
Prisma 5.22 and Zod.

> The `OBJECTIVE_*` and `*_SUMMARY.md` / `*_REPORT.md` files in this folder are historical
> notes from earlier development and are **not** authoritative. This README describes the
> current implementation.

## Contents

1. [Roles and business rules](#roles-and-business-rules)
2. [Local development](#local-development)
3. [Environment variables](#environment-variables)
4. [Database and migrations](#database-and-migrations)
5. [API overview](#api-overview)
6. [Customer flow](#customer-flow)
7. [Authentication](#authentication)
8. [Payments (Razorpay)](#payments-razorpay)
9. [Documents, uploads and PDFs](#documents-uploads-and-pdfs)
10. [Testing](#testing)
11. [Deployment](#deployment)
12. [Manual setup still required](#manual-setup-still-required)

## Roles and business rules

| Role           | Login                         | Notes                                                                      |
| -------------- | ----------------------------- | -------------------------------------------------------------------------- |
| Customer       | Mobile + OTP, or Google OAuth | The only public role (tenant, owner, family member, broker referral…)      |
| Admin          | Email + password              | Internal staff. No public registration; provisioned with `npm run db:seed` |
| Broker / agent | **No login**                  | Managed by admins; customers enter the broker's agent code                 |
| Property owner | **No login**                  | Appears only as data inside agreements                                     |

The backend doesn't generate, invent or translate legal wording. Structured agreements are
rendered only from admin-approved template content. For customized legal agreements, the
customer's uploaded document is the authoritative agreement.

## Local development

```bash
cd backend
npm install
cp .env.example .env          # fill in DATABASE_URL, JWT secrets, etc.
npx prisma generate
npx prisma migrate deploy     # apply migrations (non-destructive)
npm run db:seed               # agreement types + ₹100/₹200 stamp paper options (+ optional admin)
npm run dev                   # http://localhost:5000/api/v1/health
```

To create the first development admin, set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (at least 12 characters with upper/lowercase letters, a digit, and a symbol), and optionally `SEED_ADMIN_NAME` in the ignored `backend/.env`, then run `npm run db:seed`. The seed is idempotent: it creates the account only if that email does not exist and never overwrites an existing admin. Passwords are hashed with the application's bcrypt password utility; there is no public admin signup route.

Scripts:

| Script                                    | Purpose                                            |
| ----------------------------------------- | -------------------------------------------------- |
| `npm run dev`                             | Development server (nodemon)                       |
| `npm run build` / `npm start`             | Compile to `dist/` and run                         |
| `npm run lint`                            | ESLint (`any` is an error)                         |
| `npm run typecheck`                       | Type-check `src`, `tests` and `prisma/seed.ts`     |
| `npm test`                                | Jest, serially (`--runInBand`)                     |
| `npm run prisma:deploy` / `prisma:status` | Apply migrations / show status                     |
| `npm run db:seed`                         | Idempotent reference data and optional first admin |

## Environment variables

`src/config/env.ts` validates all variables with Zod at startup. See `.env.example` for the full list.

| Variable                                                          | Required   | Description                                                                      |
| ----------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                    | yes        | Supabase PostgreSQL connection string                                            |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`                                | yes        | 32 or more random characters each. They must differ in production                |
| `JWT_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN`                       | no         | Access token lifetime (default `15m`) and refresh token lifetime (default `30d`) |
| `ALLOWED_ORIGINS`                                                 | prod       | Comma-separated CORS allow-list. `*` is rejected in production                   |
| `OTP_PROVIDER`                                                    | prod       | `console` (development and test only, refused in production) or `msg91`          |
| `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID`, `MSG91_OTP_VARIABLE`   | with msg91 | SMS OTP delivery                                                                 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | optional   | Google login. It returns 503 until all three are set                             |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`                          | optional   | Payments. They return 503 until set                                              |
| `RAZORPAY_WEBHOOK_SECRET`                                         | optional   | Webhook signature secret. The webhook returns 503 until set                      |
| `UPLOAD_DIR`, `MAX_FILE_SIZE`                                     | no         | Private document directory, and the upload limit (default 5 MB)                  |
| `RATE_LIMIT_WINDOW_SECONDS`, `RATE_LIMIT_AUTH_MAX`                | no         | Rate limits for the auth endpoints                                               |
| `TRUST_PROXY`                                                     | prod       | Set `true` behind a reverse proxy so client IPs and rate limits are correct      |
| `TEST_DATABASE_URL`                                               | tests      | Dedicated database for integration tests                                         |

## Database and migrations

The schema is in `prisma/schema.prisma`, and migrations are in `prisma/migrations`:

1. `20261204003832_init_schema`: initial schema.
2. `20261206000000_orders_payments_pricing_audit`: an additive migration. It adds:
   - the stamp paper options table and the agreement-type service fee
   - template content
   - agreement template lock and submission timestamp
   - the order pricing snapshot and delivery tracking fields
   - payment verification and failure audit fields
   - commission audit fields
   - the `order_status_history`, `activity_logs` and `notifications` tables

   It also changes foreign keys on historical records (agreements, orders, payments,
   commissions, documents) to `ON DELETE RESTRICT`, so deleting a customer, broker or
   agreement can never silently delete financial or order history.

Customers and brokers are never hard-deleted. They are deactivated with `isActive`.

To apply migrations safely:

```bash
npx prisma migrate status
npx prisma migrate deploy      # never use `migrate reset` against Supabase
```

To create a new migration during development, use a dedicated development database
(`prisma migrate dev`). Alternatively, generate SQL with
`prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script`,
review it, and add it as a new migration folder.

### Backups

Supabase takes automated daily backups on paid plans. Point-in-time recovery is available as an add-on.
Additionally:

- Before every production migration, take a logical backup:
  `pg_dump "$DATABASE_URL" --format=custom --no-owner --file=backup-$(date +%F).dump`
- To restore into an empty database:
  `pg_restore --no-owner --dbname="$TARGET_URL" backup-YYYY-MM-DD.dump`
- Back up the document storage (`UPLOAD_DIR`, or your object storage bucket) on the same
  schedule. Database rows reference files by storage key.
- Test a restore periodically.

## API overview

All endpoints are under `/api/v1`. Responses have this shape:

```json
{ "success": true, "message": "...", "data": {} }
{ "success": false, "message": "...", "error": { "code": "ERROR_CODE", "details": [] } }
```

Validation errors return `VALIDATION_ERROR` with `details: [{ field, message }]`.
Agreement completion errors return `INCOMPLETE_AGREEMENT` with `details.errors: [{ field, message }]`.
List endpoints accept `page` and `limit` (maximum 100) and return a `pagination` object.

### Public

| Method | Path                                       | Description                                                 |
| ------ | ------------------------------------------ | ----------------------------------------------------------- |
| GET    | `/health`                                  | Liveness check                                              |
| GET    | `/health/ready`                            | Readiness check. Returns 503 if the database is unreachable |
| GET    | `/agreement-types`                         | Active agreement types                                      |
| GET    | `/stamp-paper-options?agreementType=LEASE` | Stamp paper options applicable to a type                    |

### Customer authentication

| Method | Path                                   | Description                                                                         |
| ------ | -------------------------------------- | ----------------------------------------------------------------------------------- |
| POST   | `/auth/customer/request-otp`           | Send an OTP to `{ mobileNumber, name? }` (rate limited, with resend cooldown)       |
| POST   | `/auth/customer/verify-otp`            | Verify `{ mobileNumber, otp }` and receive tokens                                   |
| POST   | `/auth/customer/refresh`               | Rotate the refresh token                                                            |
| POST   | `/auth/customer/logout` / `logout-all` | Revoke one or all sessions                                                          |
| GET    | `/auth/customer/me`                    | Current customer                                                                    |
| GET    | `/auth/customer/google`                | Start Google OAuth. Returns `authorizationUrl` (`?redirect=true` redirects instead) |
| GET    | `/auth/customer/google/callback`       | Complete Google OAuth and receive tokens                                            |

### Admin authentication

| Method | Path                                | Description                                      |
| ------ | ----------------------------------- | ------------------------------------------------ |
| POST   | `/auth/admin/login`                 | Log in with `{ email, password }` (rate limited) |
| POST   | `/auth/admin/refresh`               | Rotate the refresh token                         |
| POST   | `/auth/admin/logout` / `logout-all` | Revoke one or all sessions                       |
| GET    | `/auth/admin/me`                    | Current admin                                    |

### Customer endpoints (Bearer customer token)

| Method         | Path                                             | Description                                                                                                                          |
| -------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| GET/PATCH      | `/customer/profile`                              | View or update the profile (name and email only; mobile is immutable)                                                                |
| POST           | `/customer/account/deactivate`                   | Deactivate the account (no data is deleted)                                                                                          |
| GET            | `/customer/notifications`                        | In-app notifications                                                                                                                 |
| PATCH          | `/customer/notifications/:id/read`               | Mark a notification as read                                                                                                          |
| POST/GET/PATCH | `/agreements/house-rental[/:id]`                 | House rental draft: create, read, update                                                                                             |
| POST           | `/agreements/house-rental/:id/complete`          | Validate and submit                                                                                                                  |
| …              | `/agreements/lease…`, `/agreements/shop-rental…` | Same pattern as house rental                                                                                                         |
| POST           | `/agreements/customized-legal`                   | Multipart upload: field `document` (PDF, JPG or PNG, 5 MB maximum), plus optional `description`                                      |
| GET/PATCH      | `/agreements/customized-legal/:id`               | Read, or replace the document / description (drafts only)                                                                            |
| POST           | `/agreements/customized-legal/:id/complete`      | Submit                                                                                                                               |
| GET            | `/agreements`                                    | Agreement history (`status`, `type` filters)                                                                                         |
| GET            | `/agreements/:id`                                | Any of the customer's agreements                                                                                                     |
| POST           | `/agreements/:id/validate`                       | Dry-run validation with structured errors                                                                                            |
| GET            | `/agreements/:id/preview`                        | Template-rendered preview, or the source document for customized agreements                                                          |
| POST           | `/agreements/:id/pdf`                            | Generate and store the agreement PDF (completed agreements only)                                                                     |
| GET            | `/agreements/:id/documents`                      | Documents of the agreement                                                                                                           |
| PUT            | `/agreements/:id/stamp-paper`                    | Select stamp paper with `{ optionCode }`                                                                                             |
| GET            | `/agreements/:id/pricing`                        | Server-side price quote                                                                                                              |
| PUT/DELETE     | `/agreements/:id/referral`                       | Apply or remove `{ agentCode }` (locked after payment)                                                                               |
| POST           | `/orders`                                        | Create the order, or refresh the unpaid order, with `{ agreementId, deliveryAddress, deliveryCity, deliveryState, deliveryPincode }` |
| GET            | `/orders`, `/orders/:id`, `/orders/:id/tracking` | Order history, details and status timeline                                                                                           |
| POST           | `/payments/razorpay/order`                       | Create or reuse a Razorpay order for `{ orderId }`                                                                                   |
| POST           | `/payments/razorpay/verify`                      | Verify the Checkout callback `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }`                                             |
| POST           | `/payments/razorpay/failure`                     | Report a checkout failure (informational)                                                                                            |
| GET            | `/payments`                                      | The customer's payments                                                                                                              |
| GET            | `/documents/:id/download`                        | Download a document the customer owns                                                                                                |

### Razorpay webhook

`POST /payments/razorpay/webhook` is authenticated only by the `X-Razorpay-Signature`
HMAC over the raw body.

### Admin endpoints (Bearer admin token)

| Method                | Path                                                           | Description                                                                 |
| --------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------- |
| GET                   | `/admin/dashboard/metrics`                                     | Customers, orders by status, brokers, referrals, commissions, payments      |
| GET                   | `/admin/orders`                                                | Order list (`status`, `search`, `brokerId`, `customerId`, `from`, `to`)     |
| GET                   | `/admin/orders/:id`                                            | Full details: customer, agreement, payments, commission, history, documents |
| PATCH                 | `/admin/orders/:id/status`                                     | Move the order with `{ status, note?, courierName?, trackingNumber? }`      |
| GET                   | `/admin/orders/:id/agreement-preview`                          | Agreement preview                                                           |
| POST                  | `/admin/orders/:id/agreement-pdf`                              | Generate or retrieve the agreement PDF                                      |
| GET                   | `/admin/documents/:id/download`                                | Any document (the download is audited)                                      |
| GET                   | `/admin/customers`, `/admin/customers/:id`                     | Customer list (search, `isActive`) and details                              |
| PATCH                 | `/admin/customers/:id/status`                                  | Activate or deactivate with `{ isActive }` (deactivation revokes sessions)  |
| POST/GET              | `/admin/brokers`                                               | Create or list brokers                                                      |
| GET/PATCH             | `/admin/brokers/:id`                                           | Broker details and update                                                   |
| PATCH                 | `/admin/brokers/:id/status`                                    | Activate or deactivate                                                      |
| GET                   | `/admin/brokers/:id/referrals`                                 | Orders referred by the broker                                               |
| GET                   | `/admin/commissions`, `/admin/commissions/:id`                 | Commissions ("To Commission" = `PENDING`)                                   |
| PATCH                 | `/admin/commissions/:id/status`                                | `{ status: APPROVED or PAID or CANCELLED, paymentReference?, notes? }`      |
| GET                   | `/admin/payments`, `/admin/payments/:id`                       | Payment records                                                             |
| GET/POST/PATCH        | `/admin/stamp-paper-options[/:id]`                             | Stamp paper pricing and applicability                                       |
| GET/POST/PATCH/DELETE | `/admin/agreement-types…`                                      | Agreement types, including `serviceFee`                                     |
| GET/POST/PATCH/DELETE | `/admin/agreement-types/:id/templates`, `/admin/templates/:id` | Template versions and `content`                                             |
| GET                   | `/admin/activity-logs`                                         | Operational audit trail                                                     |

## Customer flow

1. The customer logs in (OTP or Google) and creates an agreement draft. It can be saved partially and continued later.
2. `complete` validates all required fields, contact formats, amounts and date consistency, then
   moves `DRAFT → SUBMITTED`. The agreement becomes immutable, and the current default template
   version is locked to it.
3. The customer previews the agreement, selects stamp paper (₹100 or ₹200, applicability per type) and
   optionally applies an agent code.
4. `POST /orders` creates the order with a server-side pricing snapshot:
   service fee + stamp paper price. Prices are never accepted from the client.
5. The customer pays with Razorpay. On a verified capture, the following happen in one transaction:
   - the order moves `PENDING_PAYMENT → PAYMENT_CONFIRMED`
   - the referral is committed
   - a commission is created (once) if a broker was referred
6. The admin moves the order `PROCESSING → PRINTED → DISPATCHED → DELIVERED`.
   Cancellation is possible before printing. Every change is recorded in
   `order_status_history` and `activity_logs`, and the customer is notified. Fulfillment
   transitions require both a confirmed order payment timestamp and a completed payment record;
   an order status alone is not proof of payment.

Pricing configuration:

- Each agreement type has a `serviceFee`, which defaults to 0 until an admin sets it.
- Customized Legal Agreement uses only its `AgreementType.serviceFee`, with no stamp paper or
  stamp charge. A zero fee therefore leaves its payable total unconfigured. Before accepting
  Customized orders, an authenticated Admin must set the approved rupee amount using
  `PATCH /api/v1/admin/agreement-types/:id` with `serviceFee` in the request body. Look up the
  canonical `CUSTOMIZED_LEGAL` record via `GET /api/v1/admin/agreement-types`. The seed preserves
  existing prices and intentionally does not guess a business price. Reopen checkout after
  configuring the fee; the quote and pending order snapshot will use that persisted value.
- Stamp paper options are seeded at their face value (₹100 and ₹200). Admins can change prices and
  applicability.
- Each broker has a commission rate (default 0%). The rate is applied to the order total.
  No rate is assumed: admins must set it.

## Authentication

- **Customer OTP:**
  - OTPs are hashed (salted SHA-256), expire, and allow a limited number of attempts.
  - There is a resend cooldown, and the auth endpoints are rate limited.
  - A challenge is consumed atomically, so a retried or concurrent verification can't create two sessions.
- **Tokens:**
  - Access tokens are short-lived JWTs.
  - Refresh tokens are random, stored only as SHA-256 hashes, rotated on every use (atomic revoke-and-reissue) and revocable.
  - Customer tokens and admin tokens are not interchangeable.
- **Disabled accounts:** disabled customers and admins are rejected on every request, including with
  still-valid access tokens. Disabling a customer revokes all their sessions.
- **Admin login:**
  - Bcrypt (cost 12) with a normalized email.
  - The password is checked before account state is revealed, and timing is equalized for unknown emails.
- **Google OAuth (customers only):**
  - Authorization-code flow.
  - The state is signed and short-lived, and bound to the browser by an HttpOnly cookie (CSRF protection).
  - The OpenID nonce is checked, and the ID token is validated (audience, issuer, expiry) through Google.
  - Accounts are linked by verified email. Otherwise a new customer is registered.

### Google OAuth manual setup

1. In Google Cloud Console, create or select a project.
2. Go to **APIs & Services → OAuth consent screen**. Choose External, set the app name, support email and
   authorized domain, and add the scopes `openid`, `email` and `profile`. Publish the app.
3. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**. Choose
   **Web application** and add these:
   - **Authorized redirect URI:** `https://<api-domain>/api/v1/auth/customer/google/callback`
     (for local development: `http://localhost:5000/api/v1/auth/customer/google/callback`)
   - **Authorized JavaScript origins:** your frontend origin(s)
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI` (exactly the URI from step 3).
5. Frontend: request `GET /api/v1/auth/customer/google` with credentials included, then open the returned
   `authorizationUrl`. The HttpOnly state cookie is scoped to `/api/v1/auth/customer/google`. Google
   returns to the backend callback; browser navigations receive a narrowly scoped HTML `postMessage`
   bridge to `FRONTEND_URL`, while API requests continue to receive the JSON token response. For local
   development, use `FRONTEND_URL=http://localhost:3000` and the redirect URI shown above.

### OTP / SMS provider manual setup (MSG91)

1. Create an MSG91 account and complete DLT registration (sender ID and entity).
2. Create a DLT-approved OTP SMS template containing a variable for the OTP, for example `##otp##`.
3. Set `OTP_PROVIDER=msg91`, `MSG91_AUTH_KEY` (from the MSG91 dashboard), `MSG91_OTP_TEMPLATE_ID`, and
   `MSG91_OTP_VARIABLE` (the template variable name, default `otp`).

The application refuses to start in production with `OTP_PROVIDER=console`. To use another SMS vendor,
implement `IOtpProvider` (`src/services/providers/otp-provider.interface.ts`) and register it in
`src/services/providers/index.ts`.

## Payments (Razorpay)

- **Order creation:** a Razorpay order is created through the REST API with the amount from the
  order's pricing snapshot (in paise). Retries reuse the open Razorpay order.
- **Checkout callback:** the HMAC-SHA256 signature (`order_id|payment_id`) is verified. The payment is then
  re-fetched from Razorpay, and its status, Razorpay order and amount are checked before anything is marked paid.
- **Webhook:** the `X-Razorpay-Signature` is verified over the raw body. The webhook handles
  `payment.captured`, `order.paid`, `payment.authorized` and `payment.failed`.
- **Idempotency:** a capture is applied once, whether it arrives through the callback, the webhook, or
  both. Amount mismatches are rejected and recorded.
- **Payment records:** each record stores the Razorpay order ID, payment ID, amount, currency and status,
  signature verification (time and source), failure code and reason, and timestamps. Customers can't
  edit payment records, and the signature is never returned.

### Razorpay manual setup

1. In the Razorpay Dashboard, go to **Settings → API Keys** and generate keys (Test mode first). Set
   `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. Go to **Settings → Webhooks**, add `https://<api-domain>/api/v1/payments/razorpay/webhook`, set a
   secret, and select the events `payment.captured`, `payment.failed`, `payment.authorized` and
   `order.paid`. Put the same secret in `RAZORPAY_WEBHOOK_SECRET`.
3. Enable automatic capture (**Settings → Payment capture**) so payments reach `captured`.
4. Frontend: call `POST /payments/razorpay/order`, open Razorpay Checkout with the returned `keyId`,
   `razorpayOrderId` and `amount`, then post the handler's three values to `/payments/razorpay/verify`.
5. Switch to Live keys after KYC activation.

## Documents, uploads and PDFs

- **One `Document` model** covers customer-uploaded customized agreements (`CUSTOMIZED_SOURCE`), generated
  agreement PDFs (`GENERATED_AGREEMENT`) and supporting documents.
- **Upload validation:** uploads are held in memory and validated before anything is written. Each file is checked for:
  - MIME type and extension (they must agree)
  - file signature (magic bytes), so a renamed executable is rejected
  - empty files and the size limit (5 MB)
  - filename sanitization (display only)
- **Storage:** files are stored under random UUID keys with owner-only permissions, in a private directory that is never served
  statically. Storage keys are validated against a strict pattern, which prevents path traversal. Paths are never returned to clients.
- **Access control:** every download is authorized. Customers can download only active documents of their own
  agreements and orders. Admins can download any document, and each download is audited.
- **Replacing a document:** the new file is stored first. The database switches over in one transaction, the old
  record is marked `DELETED`, and its file is removed after commit. If the database write fails, the new file
  is deleted, so no orphaned files are left behind.
- **Storage backends:** storage is abstracted behind `StorageProvider` (`src/storage`). Local disk is the default.
  An S3, Supabase Storage or GCS provider can be added and registered with `setStorage()`.
- **Antivirus:** no antivirus engine is integrated. `MalwareScanner` (`src/services/providers/malware-scanner.ts`) is a
  pluggable hook. The default performs no scanning and says so (`scanned: false`).
- **PDFs:**
  - Structured agreements are rendered from the admin-approved template `content` with
    `{{placeholder}}` substitution. Placeholders are detail field names, for example
    `{{tenantName}}`, `{{monthlyRent}}` and `{{startDate}}`, plus `{{referenceNumber}}` and
    `{{additionalTerms.key}}`.
  - Without approved content, generation is refused with `TEMPLATE_NOT_CONFIGURED`. Customized agreements use the uploaded source document.
  - Template content is immutable once any agreement uses that version (create a new version instead).
  - The PDF writer uses the standard Helvetica font, so non-Latin characters (for example Tamil script) are replaced by `?`.
    Supporting them requires embedding a Unicode font.

## Testing

```bash
npm run lint
npm run typecheck
npm test                                   # all suites, serially
npx jest tests/unit.test.ts                # unit tests only (no database)
```

**Integration tests delete all rows from the database they use.** Set `TEST_DATABASE_URL` to
a dedicated test database (a separate Supabase project or a local PostgreSQL with migrations applied).
The new suites refuse to wipe data unless `TEST_DATABASE_URL` is set or
`ALLOW_TEST_DB_RESET=true` is given explicitly. Do not run the test suite against production.

External services are faked in tests:

| Service      | Fake                                                   |
| ------------ | ------------------------------------------------------ |
| Razorpay     | `FakeRazorpayGateway`, which uses real HMAC signatures |
| Google       | `FakeGoogleProvider`                                   |
| OTP delivery | `CapturingOtpProvider`                                 |

The fakes are in `tests/helpers/fakes.ts`.

Suites:

| Suite                                                      | Covers                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `unit`                                                     | Rate limiter, upload validation, storage traversal, PDF validity, template rendering, signatures, validation rules |
| `auth`, `admin-auth`, `customer-profile`                   | Authentication and profile                                                                                         |
| `google-oauth`                                             | Google OAuth flow, OTP provider flow, atomic OTP, refresh rotation and replay                                      |
| `agreement-type`, `agreement-template`                     | Type and template management                                                                                       |
| `house-rental`, `lease`, `shop-rental`, `customized-legal` | Agreement information collection                                                                                   |
| `agreement-lifecycle`                                      | Drafts, structured validation, immutability, history, preview, PDF generation and download                         |
| `customized-legal-security`                                | Malicious uploads, upload rejection without ECONNRESET, replacement cleanup, document access control               |
| `commerce`                                                 | Pricing, referrals, orders, payments, webhooks, commissions, status lifecycle, tracking, notifications             |
| `admin-operations`                                         | Dashboard, customers, brokers, pricing admin, template immutability, audit log, role separation                    |

## Deployment

Prerequisites:

- Node.js 20 or later
- A Supabase PostgreSQL connection string (use the session pooler or a direct connection for migrations)
- Production secrets:
  - `JWT_SECRET` and `JWT_REFRESH_SECRET`
  - Razorpay keys and webhook secret
  - MSG91 credentials
  - Google OAuth credentials
- `ALLOWED_ORIGINS` set to the production frontend origin(s)
- `NODE_ENV=production`
- `TRUST_PROXY=true` behind a proxy
- HTTPS termination (reverse proxy or platform)
- A persistent volume for `UPLOAD_DIR`, or an object-storage `StorageProvider`

Steps:

```bash
npm ci
npm run build
npx prisma migrate deploy       # after taking a pg_dump backup
npm run db:seed                 # first deployment only (with SEED_ADMIN_* for the first admin)
node dist/server.js             # or run under a process manager / container
```

- **Health checks:** `/api/v1/health` (liveness) and `/api/v1/health/ready` (database readiness).
- **Shutdown:** the server shuts down gracefully on SIGTERM and SIGINT. It closes HTTP, then the database, and forces exit after 10 seconds.
- **Startup checks:** in production, the server refuses to start on an unsafe configuration:
  - wildcard CORS
  - console OTP
  - identical JWT secrets
  - an unreachable database
- **Rate limiting:** limits are kept in process memory. If you run more than one instance, move them to a shared store.

## Manual setup still required

Everything in this list is configuration, not code:

- Google Cloud OAuth client and the `GOOGLE_*` variables
- Razorpay API keys, webhook and capture settings, and the `RAZORPAY_*` variables
- MSG91 account, DLT template and the `MSG91_*` variables (or another SMS vendor)
- Business configuration in the admin APIs:
  - service fees per agreement type
  - stamp paper prices and applicability
  - broker commission rates
  - approved template content for each structured agreement type
- Production hosting, domain, HTTPS, secrets and a persistent upload volume (or object storage)
- A dedicated test database (`TEST_DATABASE_URL`)
- Email delivery: no email provider is integrated. Notifications are stored in-app, and outbound
  email/SMS copies are skipped until a `NotificationSender` is configured.

### Schema readiness and delivery migrations

The server refuses to listen in every environment when the database is unavailable, migration history is incomplete or modified, or generated model columns cannot be selected. The readiness endpoint performs the same read-only checks and returns 503 on failure. No migrations run automatically.

Delivery contacts require 20261208000000_delivery_contacts (ten nullable snapshot columns); tracking links require 20261209000000_order_tracking_url (nullable trackingUrl). Historical fields remain null.

Before starting or deploying: verify the running backend uses the intended DATABASE_URL (inherited environment variables override .env), take a pg_dump backup, review npm run prisma:status and pending SQL, run npm run prisma:deploy, npm run prisma:generate, npm run build, then restart the backend. Check /api/v1/health/ready and authenticated order endpoints on the actual application. Never reset the application database. Store backups privately; backups/ is ignored.

### Structured agreement document runtime

House Rental, Lease and Shop Rental use the twelve private DOCX sources, native
LibreOffice Writer PDF export and PDF.js raster pages. Install the converter and
required fonts, then run `npm run renderer:check` before starting/deploying. See
`renderer/README.txt` for Windows/Linux setup and font requirements. The customer
view receives DRAFT/specimen overlays on the same clean PDF used by admin output.
Renderer/source/font revisions invalidate cached derivatives. Keep the original
source backups and review template-map hashes whenever the source DOCX changes.
For a shared Supabase session pool, explicitly cap `connection_limit` in DATABASE_URL
below the provider pool size; the development environment uses five connections
and a 30-second pool timeout. This does not change the database target or schema.
