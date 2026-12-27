# AgreementPrint production corrections — verification record

Base revision 2bbd909. Local changes, no commit or deployment. Hold production release until the issues below are dispositioned.

## Incident and evidence

The previous browser payment-failure event handler closed checkout and returned a failure before the application knew the order outcome. A verified capture could then be committed independently by a webhook. The callback also awaited work after the payment transaction. A delayed callback, interruption or notification problem could prevent the customer from seeing the committed state. The previous code path establishes a possible cause. It cannot identify the actual Razorpay state for the reported 26 December transaction.

The authenticated payment status endpoint authenticates and checks ownership, compares the stored snapshot to the retrieved order and payment attempts, and passes provider states through the existing capture transaction. Only a confirmed order leads to success. An unresolved authorization blocks checkout. Signed checkout verification and signed webhooks remain enabled. Status checks and capture outcomes log internal references without raw gateway data. Gateway checkout is still hosted by Razorpay. SBI Net Banking requires external evidence.

## Requirement status

| Area | Status | Result or remaining check |
|---|---|---|
| 1.1 Checkout and payment recovery | IMPLEMENTED BUT NOT FULLY VERIFIED | Customer-owned reconciliation, gateway order, amount, currency and payment association checks, bounded polling and manual refresh. Same open gateway order is reused. Authorization blocks a second initiation. Webhook/capture updates remain conditional. |
| 1.1 Historical order | BLOCKED — EXTERNAL VERIFICATION REQUIRED | Compare the original Razorpay order and attempts, captured amount, capture time, order ownership, event IDs and signature-verified processing outcomes against the application ledger. Four HTTP 200 responses do not establish four captures. |
| 1.2 SBI Net Banking | BLOCKED — EXTERNAL VERIFICATION REQUIRED | No SBI-specific checkout restriction found. Inspect the attempt in the Razorpay dashboard, bank availability, account enablement and error code. No gateway configuration or credentials changed. |
| 1.3 House Rental | IMPLEMENTED BUT NOT FULLY VERIFIED | English and Tamil collection through preview, both stamps, and Word parity verified in isolation. Legacy completion fixtures lacked the current legal particulars. The exact failure reported on the live site was not independently reproduced. |
| 2 Brand | IMPLEMENTED AND VERIFIED | Shared brand and loader use lowercase. Public, customer and administrator login pages checked in Chrome. |
| 3.1 Premises | IMPLEMENTED AND VERIFIED | Removed the dropdown and summary row. Preserve old stored values and derive defaults for new drafts. |
| 3.2 Titles | IMPLEMENTED AND VERIFIED | Independent Mr., Mrs., Ms. for both parties. Ms. remains neutral in Tamil. Reviewed text and DOCX share the same replacement map. |
| 3.3 Phone | IMPLEMENTED BUT NOT FULLY VERIFIED | Optional structured tenant number, including Shop Lease. Missing courier numbers still require completion when that destination is chosen. The legacy API contract for records without a document language remains separate. |
| 3.4–3.5 Business purpose and permitted use | IMPLEMENTED BUT NOT FULLY VERIFIED | Optional inputs and examples. Empty Shop Lease purpose removes the dependent phrases. Tamil Shop Rental uses the generic shop reference from its source. Review the optional variants with the client before publication. |
| 3.6 Tamil Shop Rental collection | IMPLEMENTED BUT NOT FULLY VERIFIED | Hides electricity charge and electricity deposit payer inputs and makes both phones optional. Existing saved payer choices are retained. Rent and the security advance remain separate. |
| 3.6 Removing contractual liability | BLOCKED — CLIENT APPROVAL REQUIRED | The Tamil originals assign consumption charges and electricity deposit to the tenant. New omissions keep those source sentences. Client approval is required to remove or change the obligations. |
| 4.1–4.3 Owner, tenant and property | IMPLEMENTED BUT NOT FULLY VERIFIED | Reusable permanent-address components and an explicit optional property recipient are stored with existing draft particulars. They are excluded from legal address substitutions. |
| 4.4–4.5 Checkout | IMPLEMENTED BUT NOT FULLY VERIFIED | Owner, tenant, property and custom destinations remain available. Saved choices show a summary and missing fields. Incomplete historic records can be completed at checkout. Recheck switching and restoring an old real draft on staging. |
| 4.6 Courier labels | IMPLEMENTED AND VERIFIED | Fixed server sender, editable destination completion, frozen snapshots and protected PDF checks passed in the local database. |
| 5 Dates | IMPLEMENTED AND VERIFIED | Shared display format dd/mm/yyyy. Verified generated end dates including the leap-day Shop Lease example. ISO dates retained. |
| 6 Rules | IMPLEMENTED BUT NOT FULLY VERIFIED | Eight sections, legacy links, editor under the text preview, saved ordered rules and renewed review. Quote token includes saved structured details. Verify the full real browser path through checkout after editing and removing rules. |
| 7 English House Rental | IMPLEMENTED AND VERIFIED | Both stamp sources contain the combined annual increase and painting deduction at condition 12. Percentage defaults to the template’s 10%, can be edited from 0 to 100, and was tested at 7.5%. Existing money-to-words and zero deduction are retained. |
| 7 Other clauses | BLOCKED — CLIENT APPROVAL REQUIRED | English Lease uses condition 14 for painting. English Shop Rental uses 13 and 12 in the two sources. Neither supplies the same combined clause. Approval is required to unify those terms or add a combined clause in other languages. |
| 8 Readiness | IMPLEMENTED BUT NOT FULLY VERIFIED | Public content remains accessible during background startup. Foreground readiness, message rotation and recovery were exercised. The entire three-minute timeout and live Google authentication were not exercised end to end. |
| 9 Preview and Word | IMPLEMENTED BUT NOT FULLY VERIFIED | All 16 mappings produced matching fast and final paragraphs. Admin and customer access tests passed. Source color regression remains open. No paid historical documents changed. |
| 10 Other operations | IMPLEMENTED BUT NOT FULLY VERIFIED | Checkout, protected documents, pricing, customized agreements, OTP-disabled flows, commissions and access-control suites ran. Broker administration has two outstanding assertions. Shop Lease approval gates remain enforced. |
| 11 Consolidated verification | IMPLEMENTED BUT NOT FULLY VERIFIED | See results below. Provider, browser and storage integrations have separate limitations. |
| 12 Production safeguards | IMPLEMENTED AND VERIFIED | Local fixture database and fake payment provider only. No production writes, secrets, approval changes, migrations, new dependencies, commits or deployments. |

## Test record

The main backend pass used isolated PostgreSQL with existing migrations, an application login, and a separate fixture owner. The database was disposable and bound to loopback. Tests used mocked providers. The dual-connection runtime permission checks passed.

- Backend: 605 passed, 3 failed, 0 skipped, 608 total in 51 suites. The five-suite final targeted run passed 50/50. Reruns are not additional unique tests.
- Frontend: 79 passed, 0 failed, 0 skipped. Combined: 687 tests, 684 passed, 3 failed, 0 skipped.
- Backend build, TypeScript checks, frontend production build and git diff whitespace check passed.
- Browser and document checks below are additional exercises and excluded from those counts.

| Backend focus | Passed | Failed |
|---|---:|---:|
| document-rendering.test.ts | 4 | 1 |
| house-rental.test.ts | 25 | 0 |
| admin-operations.test.ts | 6 | 2 |
| agreement-word-workflow.test.ts | 14 | 0 |
| checkout-contract.test.ts | 4 | 0 |
| razorpay-security.test.ts | 17 | 0 |
| shop-lease.test.ts | 4 | 0 |
| delivery.test.ts | 25 | 0 |
| commerce.test.ts | 20 | 0 |
| critical-workflow.integration.test.ts | 11 | 0 |
| runtime-security.integration.test.ts | 18 | 0 |
| customer-preview.test.ts | 2 | 0 |

The regression fixtures for completion now include the required structured details. The courier fixtures verify the fixed server sender instead of treating customer input as the sender. The preview isolation test now checks the fast customer text path and clean administrative render separately. The frontend gateway harness explicitly covers a dropped verify response, provider failure before reconciliation, callback loss and same-tab retry suppression.

### Open test failures

- document-rendering.test.ts — pins all twelve black-text sources with native page fields and intact witness slots
- admin-operations.test.ts — creates, searches, updates and deactivates brokers (no broker login)
- admin-operations.test.ts — exposes an operational audit trail

The broker suite expected uppercase normalization and received the lowercase value. The subsequent audit test did not find the deactivation event after the earlier assertion stopped the scenario. The document source check encountered theme color 365F91 instead of 000000. It scans all non-theme XML including styles. This does not identify which styles are visible in a printed document. Source DOCX packages and their pinned hashes were left intact.

### Structured document matrix

Generated DOCX packages and fast text previews were compared by paragraph, including ordered custom clauses. Dates, neutral titles, XML escaping and 1200-twip top margins were checked on synthetic examples. Each row represents a separate source mapping.

| Category | Language | Stamp | Text / DOCX extraction |
|---|---|---:|---|
| HOUSE_RENTAL | ENGLISH | 100 | Passed |
| HOUSE_RENTAL | ENGLISH | 200 | Passed |
| LEASE | ENGLISH | 100 | Passed |
| LEASE | ENGLISH | 200 | Passed |
| SHOP_RENTAL | ENGLISH | 100 | Passed |
| SHOP_RENTAL | ENGLISH | 200 | Passed |
| SHOP_RENTAL | TAMIL | 100 | Passed |
| SHOP_RENTAL | TAMIL | 200 | Passed |
| LEASE | TAMIL | 100 | Passed |
| LEASE | TAMIL | 200 | Passed |
| HOUSE_RENTAL | TAMIL | 100 | Passed |
| HOUSE_RENTAL | TAMIL | 200 | Passed |
| SHOP_LEASE | TAMIL | 100 | Passed |
| SHOP_LEASE | TAMIL | 200 | Passed |
| SHOP_LEASE | ENGLISH | 100 | Passed |
| SHOP_LEASE | ENGLISH | 200 | Passed |

The native renderer opened English and Tamil House Rental ₹100 samples and produced three raster pages each. The exercise covered structural parity and successful rendering. Manual legal proofreading, pagination and font review across all 16 stamp variants and live storage/download checks remain outstanding. Both English House Rental stamps have the same combined condition number and financial values, but refer to the other party as Lessee and Tenant respectively. The mapping preserves the wording in the pinned files. Approval is needed to standardize that noun. The English lease and shop sources keep their original separate numbering. The Tamil Shop Rental terms concern electricity consumption and the electricity deposit, distinct from the main rental security deposit.

### Browser and production limits

Chrome used the production frontend with intercepted responses, local request validators and synthetic data. The eight language/category pairs reached review, edited custom rules, returned through review and restored the edited rule on preview. Preview overflow checks used five viewport widths from 320 to 1920. Public, customer-login and admin-login screens were tested at 320, 375, 768, 1366 and 1920. Slow readiness was simulated and login fields remained usable before submission. A foreground loader rotated its message and recovered. Shop Lease used test-only availability responses. No actual gateway, bank redirect, production hosting, live Google account, customer delivery or private production files were used.

## Technical scope

No SQL migration, application environment change or new dependency. The existing JSON particulars carry courier city, state and PIN separate from legal address text, property recipient details and the applicable annual increase. The approved source hashes, frozen paid plans, fixed courier sender, Shop Lease publication controls and customized-legal flow remain in force. The review token now includes a digest of saved structured details. Customers with an older unfrozen checkout may be asked to review the quote again.

## Selective staging

Review these paths before staging. The commands exclude the report, test database, generated files and any unrelated changes.

```powershell
git add -- "backend/src/controllers/order.controller.ts" "backend/src/routes/commerce.routes.ts" "backend/src/services/agreement-lifecycle.service.ts" "backend/src/services/client-template.service.ts" "backend/src/services/payment.service.ts" "backend/src/services/pricing.service.ts" "backend/src/services/shop-lease-particulars.ts" "backend/src/validators/collection-fields.ts"
git add -- "backend/tests/agreement-word-workflow.test.ts" "backend/tests/checkout-contract.test.ts" "backend/tests/critical-workflow.integration.test.ts" "backend/tests/customer-preview.test.ts" "backend/tests/delivery.test.ts" "backend/tests/house-rental.test.ts" "backend/tests/lease.test.ts" "backend/tests/shop-lease.test.ts" "backend/tests/shop-rental.test.ts"
git add -- "frontend/src/auth/google.js" "frontend/src/commerce/DeliveryDetails.jsx" "frontend/src/commerce/Pages.jsx" "frontend/src/commerce/delivery.js" "frontend/src/commerce/payment.js" "frontend/src/customer/Collection.css" "frontend/src/customer/Collection.jsx" "frontend/src/customer/Workflow.jsx" "frontend/src/customer/collection-steps.js" "frontend/src/shared/AppBrand.jsx" "frontend/src/shared/GlobalLoading.jsx" "frontend/src/shared/backend-readiness.js" "frontend/src/shared/global-loading.css"
git add -- "frontend/tests/connectivity-errors.test.cjs" "frontend/tests/courier-download.test.cjs" "frontend/tests/delivery-workflow.test.cjs" "frontend/tests/google-popup.test.cjs" "frontend/tests/razorpay-checkout.test.cjs"
git diff --cached --check
git diff --cached --stat
```

## Rollout and rollback

1. Resolve the source-style and broker assertions. Obtain the legal wording decisions listed above. Keep unapproved Shop Lease combinations blocked.
2. Build and test both tiers together on staging with a dedicated database, mock or official test-mode Razorpay, test webhook signing secret and private document storage. Rebuild the backend with npm run build in backend and the frontend with npm run build in frontend. No production migration is needed.
3. Deploy the backend first in a coordinated release window, then the frontend. Old structured review tokens may trigger renewed consent. Verify the readiness endpoint and check logs for provider timeouts and entitlement errors.
4. Check customer and admin login, Google popup and redirects, one old draft, fresh English and Tamil House drafts, revised rules, both stamp prices, discount and courier totals, and the fixed FROM and actual TO PDF. Confirm that an unapproved Shop Lease cannot be purchased.
5. On test keys, simulate callback loss, capture before callback, authorized, failed, blocked retry and duplicate events. Confirm one order, commission and private Word file, and check protected admin download, tracking, receipt and previous paid PDF access. Monitor provider status API latency and request volume.
6. Have an authorized operator compare the reported order to Razorpay captures, refunds and webhook deliveries. Check the SBI bank error code and availability. Never infer a gateway event from an HTTP 200. If rollback is needed, restore the previous frontend followed by the backend in a coordinated window, preserving the database, template directory and private documents. Older validators may reject new JSON fields. Rehearse that compatibility before rolling back.

## Release decision

Application: hold for the remaining regressions and staging checks. Production deployment: hold. Live payment verification: unresolved. No transaction was initiated with a live payment provider.
