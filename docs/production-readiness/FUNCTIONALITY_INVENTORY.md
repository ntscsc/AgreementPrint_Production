# Complete functionality inventory

115 API operations and 35 frontend URL entries (including real aliases), plus two dashboard scroll links and the unmatched-route fallback. The previous 33-entry list was corrected against Router.jsx; invented `section=` dashboard views were removed. Counting URL aliases is not a claim of that many distinct screens.

| Module | Feature | Implemented functionality | Verification method |
|---|---|---|---|
| 1 | Public navigation | Landing/branding, links, fallback/history and responsive routes | Browser |
| 2 | Customer authentication | Username/password signup/login, duplicate/invalid credentials, sessions/expiry; Google/OTP provider contracts | API/DB, browser; real Google/OTP external |
| 3 | Administrator access | Login/logout/refresh, protected API role separation and customer denial | API/DB and browser |
| 4 | Customer dashboard/profile | Profile/branding, recent agreements, draft/history pagination and support | API/DB and browser |
| 5 | Standard collection | House/lease/shop seven-step collection, draft/resume/review and validation | API/DB and actual browser |
| 6 | Preview and PDFs | Twelve type/language/stamp variants, protected raster preview and clean admin PDFs | Native renderer, real API and visual review |
| 7 | Customized agreements | Two-customer uploads, submission, correct originals, quotation/revision and checkout | Real browser/API/DB; actual capture external |
| 8 | Admin pricing | Versioned configuration, invalid input, concurrent revision and historical snapshots | Unit, API/DB and browser |
| 9 | Courier pricing | Mandatory region, both courier amounts and all standard combinations | API/DB and browser |
| 10 | Razorpay lifecycle | Authoritative amount, HMAC, fetched state, callbacks/webhooks, failure/retry/deduplication | Real HTTP/DB with external gateway substituted |
| 11 | Payment ledgers | Customer/admin payment visibility, immutable snapshots and reconciliation | API/DB, gateway substituted |
| 12 | Fulfillment | Paid queue, state/timestamp/history rules and unpaid refusal | API/DB, gateway substituted for paid setup |
| 13 | Courier label | FROM customer, TO recipient, protected PDF and legacy missing-field behavior | Real API/PDF generation |
| 14 | Tracking URL | Safe HTTPS URL validation, persistence/removal, customer link and admin ownership | Unit/API/DB |
| 15 | History and tracking | Customer agreements/orders, filters/pagination, timeline and isolation | API/DB and browser |
| 16 | Broker management | CRUD/status/code normalization, duplicates/search/referrals/pagination | API/DB |
| 17 | Referral attribution | Valid/inactive/invalid codes, normalization and payment lock | API/DB |
| 18 | Monthly commissions | Kolkata boundaries, eligibility, courier exclusion, concurrent/deduplicated settlements | API/DB, gateway substituted |
| 19 | Rent receipts | Calendar/amount validation, private history, one/three-month actual browser PDFs | Unit/API/DB/native rendering/browser |
| 20 | Additional implemented APIs | Admin agreement types/templates/stamp options, customer profile/status, notifications, activity logs and health/readiness | API/DB/unit as enumerated below |

## API operations

Every operation is inventoried. A guard pass below demonstrates anonymous denial, not every possible successful mutation. Positive behavior is supported by the named regression cases in FUNCTIONAL_TEST_MATRIX.md.

| ID | Method | Path | Authorization | Source |
|---|---|---|---|---|
| API-001 | GET | `/api/v1/admin/agreement-types/:agreementTypeId/templates` | admin | `backend\src\routes\admin-agreement-template.routes.ts:28` |
| API-002 | POST | `/api/v1/admin/agreement-types/:agreementTypeId/templates` | admin | `backend\src\routes\admin-agreement-template.routes.ts:38` |
| API-003 | GET | `/api/v1/admin/templates/:id` | admin | `backend\src\routes\admin-agreement-template.routes.ts:48` |
| API-004 | PATCH | `/api/v1/admin/templates/:id` | admin | `backend\src\routes\admin-agreement-template.routes.ts:54` |
| API-005 | DELETE | `/api/v1/admin/templates/:id` | admin | `backend\src\routes\admin-agreement-template.routes.ts:64` |
| API-006 | GET | `/api/v1/admin/agreement-types` | admin | `backend\src\routes\admin-agreement-type.routes.ts:27` |
| API-007 | GET | `/api/v1/admin/agreement-types/:id` | admin | `backend\src\routes\admin-agreement-type.routes.ts:33` |
| API-008 | POST | `/api/v1/admin/agreement-types` | admin | `backend\src\routes\admin-agreement-type.routes.ts:43` |
| API-009 | PATCH | `/api/v1/admin/agreement-types/:id` | admin | `backend\src\routes\admin-agreement-type.routes.ts:53` |
| API-010 | DELETE | `/api/v1/admin/agreement-types/:id` | admin | `backend\src\routes\admin-agreement-type.routes.ts:63` |
| API-011 | POST | `/api/v1/auth/admin/login` | public/auth flow | `backend\src\routes\admin-auth.routes.ts:21` |
| API-012 | POST | `/api/v1/auth/admin/refresh` | public/auth flow | `backend\src\routes\admin-auth.routes.ts:28` |
| API-013 | POST | `/api/v1/auth/admin/logout` | public/auth flow | `backend\src\routes\admin-auth.routes.ts:35` |
| API-014 | POST | `/api/v1/auth/admin/logout-all` | public/auth flow | `backend\src\routes\admin-auth.routes.ts:37` |
| API-015 | GET | `/api/v1/auth/admin/me` | public/auth flow | `backend\src\routes\admin-auth.routes.ts:39` |
| API-016 | GET | `/api/v1/admin/dashboard/metrics` | admin | `backend\src\routes\admin-operations.routes.ts:13` |
| API-017 | GET | `/api/v1/admin/orders` | admin | `backend\src\routes\admin-operations.routes.ts:15` |
| API-018 | GET | `/api/v1/admin/orders/:orderId/courier-label` | admin | `backend\src\routes\admin-operations.routes.ts:16` |
| API-019 | PATCH | `/api/v1/admin/orders/:orderId/courier-sender` | admin | `backend\src\routes\admin-operations.routes.ts:17` |
| API-020 | GET | `/api/v1/admin/orders/:orderId` | admin | `backend\src\routes\admin-operations.routes.ts:39` |
| API-021 | PATCH | `/api/v1/admin/orders/:orderId/tracking-url` | admin | `backend\src\routes\admin-operations.routes.ts:40` |
| API-022 | PATCH | `/api/v1/admin/orders/:orderId/status` | admin | `backend\src\routes\admin-operations.routes.ts:45` |
| API-023 | GET | `/api/v1/admin/orders/:orderId/agreement-preview` | admin | `backend\src\routes\admin-operations.routes.ts:50` |
| API-024 | POST | `/api/v1/admin/orders/:orderId/agreement-pdf` | admin | `backend\src\routes\admin-operations.routes.ts:55` |
| API-025 | GET | `/api/v1/admin/documents/:documentId/download` | admin | `backend\src\routes\admin-operations.routes.ts:57` |
| API-026 | GET | `/api/v1/admin/customers` | admin | `backend\src\routes\admin-operations.routes.ts:63` |
| API-027 | GET | `/api/v1/admin/customers/:id` | admin | `backend\src\routes\admin-operations.routes.ts:64` |
| API-028 | PATCH | `/api/v1/admin/customers/:id/status` | admin | `backend\src\routes\admin-operations.routes.ts:65` |
| API-029 | POST | `/api/v1/admin/brokers` | admin | `backend\src\routes\admin-operations.routes.ts:67` |
| API-030 | GET | `/api/v1/admin/brokers` | admin | `backend\src\routes\admin-operations.routes.ts:68` |
| API-031 | GET | `/api/v1/admin/brokers/:id` | admin | `backend\src\routes\admin-operations.routes.ts:69` |
| API-032 | PATCH | `/api/v1/admin/brokers/:id` | admin | `backend\src\routes\admin-operations.routes.ts:70` |
| API-033 | PATCH | `/api/v1/admin/brokers/:id/status` | admin | `backend\src\routes\admin-operations.routes.ts:71` |
| API-034 | GET | `/api/v1/admin/brokers/:id/referrals` | admin | `backend\src\routes\admin-operations.routes.ts:72` |
| API-035 | GET | `/api/v1/admin/commissions/monthly` | admin | `backend\src\routes\admin-operations.routes.ts:75` |
| API-036 | GET | `/api/v1/admin/commissions/monthly/:brokerId` | admin | `backend\src\routes\admin-operations.routes.ts:80` |
| API-037 | POST | `/api/v1/admin/commissions/monthly/:brokerId/settle` | admin | `backend\src\routes\admin-operations.routes.ts:85` |
| API-038 | GET | `/api/v1/admin/commissions` | admin | `backend\src\routes\admin-operations.routes.ts:90` |
| API-039 | GET | `/api/v1/admin/commissions/:id` | admin | `backend\src\routes\admin-operations.routes.ts:91` |
| API-040 | PATCH | `/api/v1/admin/commissions/:id/status` | admin | `backend\src\routes\admin-operations.routes.ts:92` |
| API-041 | GET | `/api/v1/admin/payments` | admin | `backend\src\routes\admin-operations.routes.ts:98` |
| API-042 | GET | `/api/v1/admin/payments/:id` | admin | `backend\src\routes\admin-operations.routes.ts:99` |
| API-043 | GET | `/api/v1/admin/stamp-paper-options` | admin | `backend\src\routes\admin-operations.routes.ts:101` |
| API-044 | POST | `/api/v1/admin/stamp-paper-options` | admin | `backend\src\routes\admin-operations.routes.ts:102` |
| API-045 | PATCH | `/api/v1/admin/stamp-paper-options/:id` | admin | `backend\src\routes\admin-operations.routes.ts:103` |
| API-046 | GET | `/api/v1/admin/activity-logs` | admin | `backend\src\routes\admin-operations.routes.ts:109` |
| API-047 | GET | `/api/v1/agreement-types` | public/auth flow | `backend\src\routes\agreement-type.routes.ts:16` |
| API-048 | GET | `/api/v1/agreements` | customer | `backend\src\routes\agreement.routes.ts:24` |
| API-049 | PATCH | `/api/v1/agreements/:agreementId/request-contact` | customer | `backend\src\routes\agreement.routes.ts:25` |
| API-050 | GET | `/api/v1/agreements/:agreementId` | customer | `backend\src\routes\agreement.routes.ts:83` |
| API-051 | POST | `/api/v1/agreements/:agreementId/validate` | customer | `backend\src\routes\agreement.routes.ts:84` |
| API-052 | GET | `/api/v1/agreements/:agreementId/preview` | customer | `backend\src\routes\agreement.routes.ts:85` |
| API-053 | GET | `/api/v1/agreements/:agreementId/documents` | customer | `backend\src\routes\agreement.routes.ts:87` |
| API-054 | PUT | `/api/v1/agreements/:agreementId/stamp-paper` | customer | `backend\src\routes\agreement.routes.ts:88` |
| API-055 | GET | `/api/v1/agreements/:agreementId/pricing` | customer | `backend\src\routes\agreement.routes.ts:89` |
| API-056 | PUT | `/api/v1/agreements/:agreementId/referral` | customer | `backend\src\routes\agreement.routes.ts:101` |
| API-057 | DELETE | `/api/v1/agreements/:agreementId/referral` | customer | `backend\src\routes\agreement.routes.ts:102` |
| API-058 | POST | `/api/v1/auth/customer/signup` | public/auth flow | `backend\src\routes\auth.routes.ts:25` |
| API-059 | POST | `/api/v1/auth/customer/login` | public/auth flow | `backend\src\routes\auth.routes.ts:31` |
| API-060 | POST | `/api/v1/auth/customer/request-otp` | public/auth flow | `backend\src\routes\auth.routes.ts:39` |
| API-061 | POST | `/api/v1/auth/customer/verify-otp` | public/auth flow | `backend\src\routes\auth.routes.ts:46` |
| API-062 | POST | `/api/v1/auth/customer/refresh` | public/auth flow | `backend\src\routes\auth.routes.ts:53` |
| API-063 | GET | `/api/v1/auth/customer/google` | public/auth flow | `backend\src\routes\auth.routes.ts:61` |
| API-064 | GET | `/api/v1/auth/customer/google/callback` | public/auth flow | `backend\src\routes\auth.routes.ts:62` |
| API-065 | POST | `/api/v1/auth/customer/logout` | public/auth flow | `backend\src\routes\auth.routes.ts:69` |
| API-066 | POST | `/api/v1/auth/customer/logout-all` | public/auth flow | `backend\src\routes\auth.routes.ts:71` |
| API-067 | GET | `/api/v1/auth/customer/me` | public/auth flow | `backend\src\routes\auth.routes.ts:73` |
| API-068 | GET | `/api/v1/stamp-paper-options` | public/auth flow | `backend\src\routes\commerce.routes.ts:26` |
| API-069 | POST | `/api/v1/orders` | customer | `backend\src\routes\commerce.routes.ts:35` |
| API-070 | GET | `/api/v1/orders` | customer | `backend\src\routes\commerce.routes.ts:36` |
| API-071 | GET | `/api/v1/orders/:orderId` | customer | `backend\src\routes\commerce.routes.ts:37` |
| API-072 | GET | `/api/v1/orders/:orderId/tracking` | customer | `backend\src\routes\commerce.routes.ts:38` |
| API-073 | POST | `/api/v1/payments/razorpay/webhook` | public/auth flow | `backend\src\routes\commerce.routes.ts:43` |
| API-074 | GET | `/api/v1/payments` | customer | `backend\src\routes\commerce.routes.ts:45` |
| API-075 | POST | `/api/v1/payments/razorpay/order` | customer | `backend\src\routes\commerce.routes.ts:46` |
| API-076 | POST | `/api/v1/payments/razorpay/verify` | customer | `backend\src\routes\commerce.routes.ts:47` |
| API-077 | POST | `/api/v1/payments/razorpay/failure` | customer | `backend\src\routes\commerce.routes.ts:48` |
| API-078 | GET | `/api/v1/documents/:documentId/download` | customer | `backend\src\routes\commerce.routes.ts:53` |
| API-079 | GET | `/api/v1/customer/notifications` | customer | `backend\src\routes\commerce.routes.ts:62` |
| API-080 | PATCH | `/api/v1/customer/notifications/:notificationId/read` | customer | `backend\src\routes\commerce.routes.ts:63` |
| API-081 | GET | `/api/v1/customer/profile` | customer | `backend\src\routes\customer.routes.ts:19` |
| API-082 | PATCH | `/api/v1/customer/profile` | customer | `backend\src\routes\customer.routes.ts:21` |
| API-083 | POST | `/api/v1/customer/account/deactivate` | customer | `backend\src\routes\customer.routes.ts:24` |
| API-084 | POST | `/api/v1/agreements/customized-legal` | customer | `backend\src\routes\customized-legal.routes.ts:29` |
| API-085 | GET | `/api/v1/agreements/customized-legal/:agreementId` | customer | `backend\src\routes\customized-legal.routes.ts:40` |
| API-086 | PATCH | `/api/v1/agreements/customized-legal/:agreementId` | customer | `backend\src\routes\customized-legal.routes.ts:50` |
| API-087 | POST | `/api/v1/agreements/customized-legal/:agreementId/complete` | customer | `backend\src\routes\customized-legal.routes.ts:61` |
| API-088 | GET | `/api/v1/agreements/customized-legal/documents/:documentId/download` | customer | `backend\src\routes\customized-legal.routes.ts:71` |
| API-089 | GET | `/api/v1/health` | public/auth flow | `backend\src\routes\health.routes.ts:7` |
| API-090 | GET | `/api/v1/health/ready` | public/auth flow | `backend\src\routes\health.routes.ts:10` |
| API-091 | POST | `/api/v1/agreements/house-rental` | customer | `backend\src\routes\house-rental.routes.ts:27` |
| API-092 | GET | `/api/v1/agreements/house-rental/:agreementId` | customer | `backend\src\routes\house-rental.routes.ts:37` |
| API-093 | PATCH | `/api/v1/agreements/house-rental/:agreementId` | customer | `backend\src\routes\house-rental.routes.ts:47` |
| API-094 | POST | `/api/v1/agreements/house-rental/:agreementId/complete` | customer | `backend\src\routes\house-rental.routes.ts:57` |
| API-095 | POST | `/api/v1/agreements/lease` | customer | `backend\src\routes\lease.routes.ts:27` |
| API-096 | GET | `/api/v1/agreements/lease/:agreementId` | customer | `backend\src\routes\lease.routes.ts:33` |
| API-097 | PATCH | `/api/v1/agreements/lease/:agreementId` | customer | `backend\src\routes\lease.routes.ts:39` |
| API-098 | POST | `/api/v1/agreements/lease/:agreementId/complete` | customer | `backend\src\routes\lease.routes.ts:45` |
| API-099 | GET | `/api/v1/admin/pricing` | admin | `backend\src\routes\pricing-management.routes.ts:27` |
| API-100 | PUT | `/api/v1/admin/pricing` | admin | `backend\src\routes\pricing-management.routes.ts:34` |
| API-101 | GET | `/api/v1/admin/customized-requests` | admin | `backend\src\routes\pricing-management.routes.ts:57` |
| API-102 | GET | `/api/v1/admin/customized-requests/:agreementId` | admin | `backend\src\routes\pricing-management.routes.ts:136` |
| API-103 | GET | `/api/v1/admin/customized-requests/:agreementId/source` | admin | `backend\src\routes\pricing-management.routes.ts:146` |
| API-104 | POST | `/api/v1/admin/customized-requests/:agreementId/reconcile-payment` | admin | `backend\src\routes\pricing-management.routes.ts:164` |
| API-105 | POST | `/api/v1/admin/customized-requests/:agreementId/quotation` | admin | `backend\src\routes\pricing-management.routes.ts:178` |
| API-106 | POST | `/api/v1/admin/customized-requests/:agreementId/review` | admin | `backend\src\routes\pricing-management.routes.ts:200` |
| API-107 | GET | `/api/v1/rent-receipts/agreements` | customer | `backend\src\routes\rent-receipt.routes.ts:23` |
| API-108 | GET | `/api/v1/rent-receipts` | customer | `backend\src\routes\rent-receipt.routes.ts:24` |
| API-109 | POST | `/api/v1/rent-receipts` | customer | `backend\src\routes\rent-receipt.routes.ts:25` |
| API-110 | GET | `/api/v1/rent-receipts/:id/preview` | customer | `backend\src\routes\rent-receipt.routes.ts:26` |
| API-111 | GET | `/api/v1/rent-receipts/:id/pdf` | customer | `backend\src\routes\rent-receipt.routes.ts:27` |
| API-112 | POST | `/api/v1/agreements/shop-rental` | customer | `backend\src\routes\shop-rental.routes.ts:27` |
| API-113 | GET | `/api/v1/agreements/shop-rental/:agreementId` | customer | `backend\src\routes\shop-rental.routes.ts:33` |
| API-114 | PATCH | `/api/v1/agreements/shop-rental/:agreementId` | customer | `backend\src\routes\shop-rental.routes.ts:43` |
| API-115 | POST | `/api/v1/agreements/shop-rental/:agreementId/complete` | customer | `backend\src\routes\shop-rental.routes.ts:53` |

## Frontend URLs

- `/`
- `/customer/login`
- `/customer/signup`
- `/admin/login`
- `/auth/customer/google/callback`
- `/admin`
- `/admin/dashboard`
- `/admin/pricing`
- `/admin/orders/:id`
- `/admin/customized-requests/:id`
- `/customer`
- `/customer/`
- `/customer/dashboard`
- `/customer/rent-receipts`
- `/customer/rent-receipts/`
- `/customer/orders`
- `/customer/orders/:id`
- `/customer/orders/:id/payment`
- `/customer/agreements/:id/payment`
- `/customer/agreements/house-rental`
- `/customer/agreements/house-rental/:id`
- `/customer/agreements/house-rental/:id/preview`
- `/customer/agreements/house-rental/:id/confirmation`
- `/customer/agreements/lease`
- `/customer/agreements/lease/:id`
- `/customer/agreements/lease/:id/preview`
- `/customer/agreements/lease/:id/confirmation`
- `/customer/agreements/shop-rental`
- `/customer/agreements/shop-rental/:id`
- `/customer/agreements/shop-rental/:id/preview`
- `/customer/agreements/shop-rental/:id/confirmation`
- `/customer/agreements/customized-legal`
- `/customer/agreements/customized-legal/:id`
- `/customer/agreements/customized-legal/:id/preview`
- `/customer/agreements/customized-legal/:id/confirmation`

In-page dashboard scroll links: `/admin/dashboard?panel=orders`, `/admin/dashboard?panel=brokers`. Unmatched paths use the existing not-found page. Administrative customers/payments/templates/activity functions are API capabilities; no separate frontend pages are invented for them.
