# NetTimeSystems frontend

React, JavaScript and Vite with scoped plain CSS. No new dependencies were added.

## Run

```sh
cd frontend
npm run dev
npm run build
```

The local frontend runs at `http://localhost:3000`; Vite proxies `/api` to `http://127.0.0.1:5000`. Override the proxy with `API_PROXY_TARGET`. The Google OAuth redirect remains `http://localhost:5000/api/v1/auth/customer/google/callback`; the backend callback posts the resulting session to the frontend popup. Production uses `VITE_API_BASE_URL` (default `/api/v1`); hosting must serve `index.html` for frontend routes and forward API traffic to the backend.

## Implemented screens

All routes below start with `/customer/agreements`. `:id` is the backend-issued agreement UUID.

| Figma frame                                                | Node ID    | Route                                        |
| ---------------------------------------------------------- | ---------- | -------------------------------------------- |
| House Rental Agreement Preview & Stamp Paper Selection     | `322:1077` | `/house-rental/:id/preview`                  |
| Lease Agreement Information Collection                     | `322:1573` | `/lease`, `/lease/:id`                       |
| Lease Agreement Preview & Stamp Paper Selection            | `322:1984` | `/lease/:id/preview`                         |
| Shop Rental Agreement Information Collection               | `322:2868` | `/shop-rental`, `/shop-rental/:id`           |
| Shop Rental Agreement Preview & Stamp Paper Selection      | `322:2447` | `/shop-rental/:id/preview`                   |
| Customized Legal Agreement Document Upload                 | `322:4008` | `/customized-legal`, `/customized-legal/:id` |
| Customized Legal Agreement Document Preview & Confirmation | `322:3690` | `/customized-legal/:id/preview`              |

The existing `/`, `/customer/dashboard`, `/customer/agreements/house-rental` and `/customer/agreements/house-rental/:id` pages remain. Dashboard creation/history actions open the appropriate agreement type. Completing the existing house form now opens its preview.

`src/customer/Workflow.jsx` contains the structured forms, upload, and previews. The payment action now opens the dedicated commerce checkout screen. `workflow.css` scopes responsive styles. Existing `Pages.jsx` supplies the customer shell, profile and icons. `api.js` now supports multipart requests and authenticated binary document downloads in addition to JSON. Three original Figma icon-node PNG exports were added under `public/assets/workflow`; existing shared icons are reused.

## API integration and persistence

- Type-specific `POST /agreements/{type}`, `GET /agreements/{type}/:id`, `PATCH /agreements/{type}/:id`, `POST /agreements/{type}/:id/complete`, where type is `house-rental`, `lease`, `shop-rental` or `customized-legal`.
- `GET /agreements/:id` for order/checkout state, `GET /agreements/:id/preview`, `POST /agreements/:id/pdf`.
- `GET /stamp-paper-options?agreementType=...`, `PUT /agreements/:id/stamp-paper` with `{ optionCode }`, `GET /agreements/:id/pricing`.
- `GET /documents/:id/download?inline=true` with Bearer authentication; downloaded blobs remain in memory and object URLs are revoked.
- `POST /orders` with agreement ID and the four backend-defined delivery properties.
- `POST /payments/razorpay/order`, `/payments/razorpay/verify`, `/payments/razorpay/failure`. The actual Razorpay Checkout SDK opens using server-provided key, order, currency and amount. A callback never establishes payment success without backend verification.
- Existing customer profile/history endpoints remain in use.

Draft forms POST once, retain the returned ID in the URL, then PATCH the same record. Partial structured drafts are allowed. Dates use ISO UTC and numeric values use JSON numbers. Field errors retain entered values. Saved numeric/date values cannot be silently erased because the backend does not accept null clearing. Completion invokes the existing immutable lifecycle. No new additionalTerms keys are introduced; omitted existing JSON remains untouched on PATCH.

Customized uploads send multipart `document` and optional `description`. The source document remains authoritative. The UI validates empty files and supported extensions; the backend controls file size, MIME, magic-byte and security validation. Replacing a saved source uses PATCH. Removing an unsaved file selection is supported; deleting a persisted source is not offered because there is no corresponding API.

Preview uses only backend-rendered approved template content or the actual uploaded source. Missing approved templates display an availability notice. Downloads invoke the real PDF/source endpoint. Stamp selection persists on the backend; catalogue and pricing amounts are never hardcoded in application code. Checkout collects and validates delivery details, completes custom drafts, creates/reuses the backend order and initiates the gateway. Backend order state locks further payment/stamp changes after commitment.

## Authentication

The existing `setCustomerSession(accessToken)` adapter accepts backend-issued tokens, stores them in sessionStorage with an in-memory fallback and sends Bearer credentials. A 401 clears the token and shows an actionable session message while preserving mounted form values. No customer, token, login or API response is fabricated. A customer login UI and customer refresh flow remain outside this implementation. Administrator login and token refresh use the separate admin session described below.

## Temporary backend-contract adaptations

Unsupported Figma legal particulars are omitted from the new functional forms: party residential addresses, parentage, notice periods, electricity/water/maintenance/tax responsibility, painting deductions, business/proprietor particulars, permitted-use/subletting clauses, witness/identity/signature assertions, rent due day, separate possession date, registration particulars and language/translation choices. No claims of KYC verification, certificate issuance or signatures are fabricated.

Lease duration uses the actual positive integer `leasePeriodYears` contract rather than Figma's 11-month example. Upload page counts, print/binding/notary/copy options, separate surcharges and static example delivery promises are omitted. Instructions use the existing description field only. Stamp certificate images/numbers and example legal clauses are not manufactured: previews display backend template text or uploaded content. Fonts retain existing Inter/Hanken Grotesk declarations with system fallbacks. Layout follows the Figma card/ledger hierarchy, adapted for the supported fields; this is not a pixel-perfect claim.

## Verification

Scripts and responsive captures are in `../.verify/`:

- `verify-workflow.cjs`: all seven screens at 1280, 768, 390 and 320px; draft create/update/reload, duplicate-submit guard, complete-to-preview navigation, multipart upload, authenticated source retrieval, stamp selection, backend-priced totals, downloads, checkout navigation, forbidden/retry states, dashboard entry and page-error checks. API and gateway responses in this script are explicitly mocked.
- `verify-workflow-contract.cjs`: captured structured save payloads checked against the actual backend Zod create/update validators; order, stamp and custom description schemas also checked.
- `verify-workflow-live.cjs`: requests through Vite to the actual running backend. Protected endpoints returned 401 as expected. The stamp catalogue returned 500 because the configured Supabase database is unreachable (Prisma P1001).
- Existing `verify-customer.cjs` and `verify-landing.cjs`: landing/dashboard/house form responsive and interaction regressions, including actual unauthenticated saving and value retention.

Production build passes. There are no frontend TypeScript/typecheck, lint or package test scripts configured. The browser/contract scripts above provide explicit verification rather than claiming an unavailable npm test/typecheck passed.

Authenticated live database persistence and real Razorpay charging/verification could not be tested with the unreachable configured database and no live authenticated session. Mocked success-path checks do not establish those live integrations. Backend test suites were not run or modified for this frontend-only task.

## Five remaining payment/order and admin screens

| Figma screen                                             | Node ID    | Route                                       | Role / functionality                                                                                                                                                                                |
| -------------------------------------------------------- | ---------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AgreementPrint — Payment & Agent Code                    | `322:4347` | `/customer/agreements/:agreementId/payment` | Customer: saved agreement summary, backend pricing, referral apply/remove, delivery validation, agreement completion, order creation and Razorpay checkout                                          |
| AgreementPrint — Complete Your Order (Payment)           | `322:3368` | `/customer/orders/:orderId/payment`         | Customer: authoritative payment result, pending/failed/cancelled handling, refresh and tracking navigation                                                                                          |
| AgreementPrint — Order Tracking & Details                | `322:4619` | `/customer/orders/:orderId`                 | Customer: actual timeline, agreement particulars, payment ledger, delivery/tracking details and authorized document downloads                                                                       |
| AgreementPrint — Admin Dashboard                         | `322:5135` | `/admin/dashboard` (also `/admin`)          | Admin: metrics, paginated/searchable orders, broker search/filter, allowed status updates, broker creation/details/activation, commission payout records, customer/payment panels and activity logs |
| AgreementPrint — Admin Order Details & Agreement Preview | `322:5689` | `/admin/orders/:orderId`                    | Admin: order/customer/referral/payment details, approved-template or source-document preview, PDF/document downloads, fulfillment transitions and history                                           |

`/customer/orders` provides the existing header's Track Order action with a real paginated order selector. Admin header navigation opens the relevant dashboard section or API-backed dialog using `?panel=orders`, `customers`, `brokers`, `payments`, or `documents`. Documents are accessed from their order because there is no global admin document-list endpoint. Administrator authentication is embedded as a gate for these two screens; no additional Figma login/signup page was implemented.

Files added: `src/commerce/Pages.jsx`, `src/commerce/payment.js`, `src/admin/Pages.jsx`, `src/admin/api.js`, `src/shared/Operations.jsx`, and `src/shared/operations.css`. Existing router and customer header now connect to these screens. The shared DocumentView accepts an explicit downloader so admin documents always use admin credentials. The obsolete payment dialog was replaced by the dedicated checkout page, preserving agreement contracts and draft behavior. Seven original Figma small-icon PNG exports were added under `public/assets/operations` (success, admin brand and five metric icons). No dependencies or backend source files were changed.

### Endpoints by screen

All paths below are relative to `/api/v1`.

- Payment & Agent Code: `GET /agreements/:id`, `GET /agreements/:id/pricing`, `PUT /agreements/:id/referral` (`agentCode`), `DELETE /agreements/:id/referral`, `POST /agreements/{type}/:id/complete`, `POST /orders`, `GET /orders/:id` for saved delivery details, and `POST /payments/razorpay/order`, `/payments/razorpay/verify`, `/payments/razorpay/failure`. Existing preview screens continue to own catalogue/stamp selection. Committed-order amounts come from the saved order snapshot.
- Payment result: `GET /orders/:id`. No URL parameter or local gateway callback can manufacture a paid state. The screen reloads authoritative order/payment state on refresh.
- Tracking: `GET /orders`, `GET /orders/:id`, `GET /orders/:id/tracking`, `GET /agreements/:id`, `GET /documents/:id/download`.
- Admin dashboard: `GET /admin/dashboard/metrics`; `GET /admin/orders`; `PATCH /admin/orders/:id/status`; `GET`, `POST /admin/brokers`; `GET /admin/brokers/:id`; `PATCH /admin/brokers/:id/status`; `GET /admin/brokers/:id/referrals`; `GET /admin/commissions`; `PATCH /admin/commissions/:id/status`; `GET /admin/activity-logs`; `GET /admin/customers`, `/admin/customers/:id`; `PATCH /admin/customers/:id/status`; `GET /admin/payments`, `/admin/payments/:id`.
- Admin order: `GET /admin/orders/:id`, `GET /admin/orders/:id/agreement-preview`, `POST /admin/orders/:id/agreement-pdf`, `GET /admin/documents/:id/download?inline=true`, `PATCH /admin/orders/:id/status`.
- Admin auth: `POST /auth/admin/login`, `GET /auth/admin/me`, `POST /auth/admin/refresh`, `POST /auth/admin/logout`.

### Authorization, state and contract adaptations

Admin access/refresh tokens use a distinct tab-scoped sessionStorage key, with an in-memory fallback. Admin requests never use the customer token. The gate verifies `/auth/admin/me` before rendering operations. Expired admin access tokens use a deduplicated refresh request; a failed refresh clears the admin session. Signing out leaves the customer session untouched. Authorization remains enforced by the backend.

Status selectors reproduce `ORDER_TRANSITIONS` from the backend and only offer its permitted next states. Saving calls the API and reloads the canonical order; a client selection never changes fulfillment by itself. Payout actions update an individual commission record with optional payment reference/notes and explicitly state that no funds are transferred. Server-calculated prices and gateway amounts remain authoritative. There is no simulated-failure/success control in the production application.

Current API limitations are reflected honestly: no agreement-type/payment-status order filters, no fabricated GST/courier line items, no promised delivery estimates, no stamp certificate numbers or signature/KYC assertions, no inferred legal fields, no automatic email-delivery claim, and no bulk broker-payout endpoint. Commission paid totals are labeled all-time because the dashboard API does not provide a yearly total. Brokers' distinct referred-customer counts are not invented; available order counts are used. Commission rows represent the backend's per-order records. Existing unsupported legal particulars remain omitted.

### Verification for the five screens

- `.verify/verify-operations.cjs`: five routes at 1280/1024/768/390/320px, screenshots, no page-width overflow or broken images; referral apply/remove; delivery validation; failed/dismissed/successful gateway outcomes; pending/cancelled result handling; refresh/deep links; tracking/download/retry; separate admin login/refresh/logout; admin search/status changes; broker creation and activation; individual commission payout; customer status, payment and audit dialogs; approved-template and uploaded-source admin previews/downloads. API/gateway success responses are controlled test fixtures, not live transactions.
- `.verify/verify-operations-contract.cjs`: recorded mutations and collection queries parsed through actual backend Zod validators; transition table checked against backend source.
- `.verify/verify-operations-live.cjs`: actual running backend through Vite. Missing credentials returned 401 for customer orders/payment and admin metrics/orders/commissions; an invalid admin token returned 401; a deliberately signed customer-role test JWT was rejected with 403 `ADMIN_FORBIDDEN` before database access. This verifies authorization rejection, not authenticated persistence.
- Regression scripts: `verify-workflow.cjs`, `verify-workflow-contract.cjs`, `verify-customer.cjs`, `verify-customer-api.cjs`, `verify-landing.cjs`. Existing seven-screen payment-action assertions were updated to expect the new checkout route. Browser tests use `--disable-gpu` to avoid an environment-specific headless renderer stall.
- Production Vite build and Prettier checks pass. There are no configured frontend TypeScript/typecheck, ESLint, or npm test scripts; these are JavaScript screens. Browser and contract checks are run explicitly.

The backend starts but reports Prisma P1001: its configured Supabase database is unreachable. Real authenticated admin/customer persistence, live metrics, operational writes and Razorpay transactions could not be verified. No real payment was charged. Successful mocked tests are not evidence of live database or payment-provider availability. Restore database connectivity and provide real sessions/configured gateway credentials for final live end-to-end acceptance.
