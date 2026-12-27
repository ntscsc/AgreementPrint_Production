# AgreementPrint.in — final release decision

**HOLD production. Local release-blocker corrections passed.** The outstanding gates are hosted configuration evidence, a clean broker preflight on the target and the applicable client approvals. There is no confirmed critical application security finding in this review. Keep Shop Lease checkout closed for every unapproved language. The earlier formatting backlog is separate from this decision.

## Final follow-up evidence

**Courier PDF regression fixed.** Server-fixed orders intentionally store null sender mobile, city, state and PIN. The PDF service already recognizes the company name and full address. The admin component incorrectly treated the four nulls as missing. Admin order detail now returns hasFixedSender using the same server predicate. The UI skips repair for fixed snapshots, and a legacy PATCH cannot add sender data to them. Historical incomplete orders still need the original contact details. The earlier sender entry was an unnecessary workaround. The fresh browser probe saw zero prompts, made no repair request and downloaded HTTP 200. Extracted PDF confirmed the fixed FROM block and independent TO street. The targeted historical-label regression covers a direct fixed download, legacy denial, admin repair, Tamil PDF and access checks.

**Broker management fixed.** The dashboard had creation and deactivation but no edit control for the existing authorized PATCH. Reused the form, sent only changed fields and kept the used referral code locked. Authenticated admin edited the name, deactivated the broker and saw the inactive state after reload. A synthetic approved ₹2 commission was settled with a simulated external reference. The monthly record showed ₹2 paid and ₹0 outstanding after reload. No transfer occurred.

**Authenticated Chromium** used the local production bundles, separate synthetic accounts and audit_runtime for the application. Fixture administration only prepared isolated test data. Browser traffic outside the local origin was blocked.

|Journey|Observed outcome|
|---|---|
|Lease and Shop Rental|English draft creation returned 201. Reload fetched each saved draft with 200.|
|Shop Lease|The test catalog initially lacked the Shop Lease row and returned 404. After isolated reference setup an English draft returned 201 and reopened in English. Confirm the hosted catalog contains this type. No approval flag changed and no checkout attempted.|
|Customized Legal Agreement|Uploaded a synthetic PDF, restored the saved review, submitted, marked under review and published a ₹450 test quote before courier. Customer reached checkout. In-memory Razorpay order returned 201 and verification 200. Restricted SQL confirmed PAYMENT_CONFIRMED.|
|Delivery|Selected Owner, Tenant and Property in Chennai and observed the reused contact, address, city, state and PIN. Checked custom Other District at checkout. The first three were selection and prefill checks, with no separate charge.|
|Fulfillment|Test order reached processing, printed, dispatched with courier and tracking ID, then delivered. Customer tracking showed Delivered and the matching POD. Restricted SQL confirmed DELIVERED.|
|Admin documents|Fixed label downloaded directly and the earlier editable document result was retained.|

No payment code or source wording was changed in this follow-up. The earlier 383 tests and 16 combinations were left in place. This run passed one selected backend integration regression and three courier frontend cases, zero failures. Jest filtered 24 unrelated cases. Both builds and git diff --check passed. Browser workflows are reported separately from runner totals. The first attempts hit harness issues including competing loopback ports, missing local Shop Lease catalog data, an unaccepted quotation confirmation dialog and an incorrect simulated tracking transition sequence. Corrected the isolated setup, selected the required states explicitly and verified persisted states. Local evidence files include .verify/r6test.log, r6couriertest.log, r6admin3.log, r6edit.log, r6fixed.pdf, r6customer.log, r6cust2.log, r6addr2.log, r6publish.log and r6custom.log. Keep these and all synthetic database files private.

## Final security findings

- Public npm registry audits succeeded after a sandbox network retry. Backend production-only audit returned zero findings. Frontend full audit returned zero. Backend full audit returned two moderate development findings, one affected nested minimatch 10.2.6 and one dependent nodemon 3.1.14. The reported issues are glob amplification and unintended literal matching. See [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4). The available compatible v10 range did not offer a patched release at check time. Keep untrusted globs away from the development watcher. Track a compatible upstream update. No forced major dependency override. No high or critical findings. This checks npm advisories only.
- Scanned the complete locally available non-shallow Git graph across all refs and reflogs, 22 commits and 1,020 distinct blobs. The offline pattern scan included key blocks, cloud and payment tokens, JWTs, credential URLs, secret assignments and sensitive filenames. Only example env files were tracked. URI and assignment matches were consistent with documentation examples, test fixtures or code expressions. No confirmed usable credential or full signed token found. No candidate was tested against a provider. Unfetched remote-only refs, deleted unreachable objects, and secrets outside the detector patterns are outside coverage.
- Local read-only runtime checker passed membership, no ownership, no DDL, no migration metadata access, operation grants and backend-only policies across 25 models. The loopback role lacked elevated attributes. The local collision query returned zero groups. Earlier duplicates raced on a clean audit database and the expression index rejected one case variant while preserving the other. The restricted read-only preflight found the valid lower-case index. The cluster was stopped afterward. Render configuration declares Supabase storage, agreementprint-files and disabled OTP. Production guards require explicit origins, distinct signing secrets, complete Google settings if enabled, and explicit authorization for live gateway keys. Signature validation requires the configured webhook secret.
- No authenticated production connection or hosted control-plane credentials were available to this session. The hosted database role and RLS, storage privacy and cross-user denial, actual Google redirect and auth configuration, allowed origins, HTTPS cookie behavior, webhook endpoint, event subscriptions, signing-secret pairing and delivery history remain **unverified**. Confirm them using the operator's read-only dashboards and restricted role check before opening checkout. No live payment, production data query, production setting change, staging, commit, push or deployment was performed.

## Client and external gates

Require written Shop Lease wording and pricing approval per language, retain the approved-language guard, and confirm prices for both stamp variants before enabling either language. Keep the existing Tamil utility/deposit obligations and the instrument-specific painting and increase clauses until the client approves changes. Obtain layout sign-off for the Tamil Shop Rental witness split. Live Razorpay and SBI investigation needs authorized order, capture, refund and webhook evidence. A mocked verification does not settle the historical incident.

## Production broker preflight

Use a read-only identity that sees **all** rows, including inactive brokers. Confirm intended database, collation, backup, migration history, role privileges and a write-lock window. Pause broker creation and edits for the check and index build. Run the following exactly. It must return zero rows in the first SELECT and either no index before a pending migration or one valid matching unique index for an already applied migration.

~~~sql
BEGIN TRANSACTION READ ONLY;
SELECT lower("agentCode") AS folded_code, count(*) AS occurrences
FROM public.brokers
GROUP BY lower("agentCode")
HAVING count(*) > 1
ORDER BY folded_code;

SELECT i.indisvalid, i.indisready, i.indisunique, pg_get_indexdef(i.indexrelid)
FROM pg_index AS i
WHERE i.indexrelid = to_regclass('public."brokers_agentCode_lower_key"');
COMMIT;
~~~

Stop on any collision, partial index, drift, unexpected pending migration or inconsistent history. Escalate for an authorized resolution. The migration does not trim, rename, merge, delete or recalculate records. Check legacy surrounding whitespace separately. Ordinary CREATE UNIQUE INDEX blocks broker writes and leaves agent code capitalization, broker IDs, order references, historical commissions and grants intact. Validate on staging with the same collation. No seed or runtime privilege expansion is required.

## Exact selective staging and release procedure

The five implementation and test edits are backend/src/controllers/admin-operations.controller.ts, backend/src/services/admin-order.service.ts, backend/tests/delivery.test.ts, frontend/src/admin/CourierLabel.jsx and frontend/src/admin/Pages.jsx. This report is also updated. The complete pending release includes the earlier uncommitted changes, index migration and reconciliation test. These commands select the 45 reviewed release paths only. Inspect the staged diff and stop if anything unexpected is present. Do not stage the local database or verification artifacts.

~~~powershell
git diff --cached --name-only
git add -- 'backend/src/controllers/admin-operations.controller.ts'
git add -- 'backend/src/controllers/order.controller.ts'
git add -- 'backend/src/routes/commerce.routes.ts'
git add -- 'backend/src/routes/shop-lease.routes.ts'
git add -- 'backend/src/services/admin-order.service.ts'
git add -- 'backend/src/services/agreement-lifecycle.service.ts'
git add -- 'backend/src/services/client-template.service.ts'
git add -- 'backend/src/services/payment.service.ts'
git add -- 'backend/src/services/pricing.service.ts'
git add -- 'backend/src/services/shop-lease-particulars.ts'
git add -- 'backend/src/validators/collection-fields.ts'
git add -- 'backend/tests/admin-operations.test.ts'
git add -- 'backend/tests/agreement-word-workflow.test.ts'
git add -- 'backend/tests/checkout-contract.test.ts'
git add -- 'backend/tests/critical-workflow.integration.test.ts'
git add -- 'backend/tests/customer-preview.test.ts'
git add -- 'backend/tests/delivery.test.ts'
git add -- 'backend/tests/document-rendering.test.ts'
git add -- 'backend/tests/house-rental.test.ts'
git add -- 'backend/tests/lease.test.ts'
git add -- 'backend/tests/shop-lease.test.ts'
git add -- 'backend/tests/shop-rental.test.ts'
git add -- 'frontend/src/admin/CourierLabel.jsx'
git add -- 'frontend/src/admin/Pages.jsx'
git add -- 'frontend/src/auth/google.js'
git add -- 'frontend/src/commerce/DeliveryDetails.jsx'
git add -- 'frontend/src/commerce/Pages.jsx'
git add -- 'frontend/src/commerce/delivery.js'
git add -- 'frontend/src/commerce/payment.js'
git add -- 'frontend/src/customer/Collection.css'
git add -- 'frontend/src/customer/Collection.jsx'
git add -- 'frontend/src/customer/Workflow.jsx'
git add -- 'frontend/src/customer/collection-steps.js'
git add -- 'frontend/src/shared/AppBrand.jsx'
git add -- 'frontend/src/shared/GlobalLoading.jsx'
git add -- 'frontend/src/shared/backend-readiness.js'
git add -- 'frontend/src/shared/global-loading.css'
git add -- 'frontend/tests/connectivity-errors.test.cjs'
git add -- 'frontend/tests/courier-download.test.cjs'
git add -- 'frontend/tests/delivery-workflow.test.cjs'
git add -- 'frontend/tests/google-popup.test.cjs'
git add -- 'frontend/tests/razorpay-checkout.test.cjs'
git add -- 'backend/tests/customer-reconciliation.test.ts'
git add -- 'backend/prisma/migrations/20261227000000_broker_code_case_uniqueness/migration.sql'
git add -- 'FINAL_PRODUCTION_READINESS_REPORT.md'
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Complete agreement checkout, broker administration and fixed courier labels"
git push origin main
~~~

Run the following only after approval, from a controlled job with migration-owner DIRECT_URL on a direct or session connection, restricted DATABASE_URL for runtime and RUNTIME_DATABASE_URL explicitly pointing at that restricted candidate. The status wrapper can report the expected pending change before deploy. Review history and the read-only SQL first. The runtime checker never falls back to DATABASE_URL.

~~~powershell
Push-Location backend
npm.cmd ci --include=dev
npm.cmd run prisma:generate
npm.cmd run prisma:status
# Stop unless the reviewed migration is the only expected pending change and preflight is clean.
npm.cmd run prisma:deploy
npm.cmd run prisma:status
npm.cmd run db:check-runtime
Pop-Location
~~~

Coordinate autodeploy triggers before pushing. Deploy Render first using render.yaml. Verify health, readiness, role, private document access and renderer. Deploy the frontend next, refresh cached sessions, smoke-test the admin label and broker editor, tracking and checkout recovery, then reopen writes. If needed freeze checkout, roll back frontend then compatible backend, keep the additive index and all financial history, and reconcile pending webhook events before resuming. No automatic DDL rollback, migration repair, data rewrite or seed.

---

## Earlier evidence retained for traceability

The final follow-up above supersedes the earlier outstanding browser, security and sender notes below. The earlier tests and document matrix were not repeated.

## Lint and corrections

Compared ESLint output on changed files at HEAD 2bbd909 and the working tree using the same configuration. Unchanged files account for 253 original diagnostics. HEAD versions of the touched files had 178 more. The incoming 521 comprised 518 Prettier diagnostics, two existing unused destructuring bindings in the Shop Lease route and one new explicit any in the reconciliation fixture. HEAD had 431 diagnostics, including 429 formatting reports. The net increase was 87 formatting reports and the explicit any.

The two ignored client-supplied fields were deliberately excluded. The route now deletes them from a rest copy before deriving the address and end date. The reconciliation test now supplies a complete typed Payment with a Decimal amount and nullable paidAt. Applied formatting to changed regions and the new fixture. Corrected two malformed test edits caught by TypeScript during this pass and reran the affected suites. No rule changes. No altered legal text. No lint rules suppressed. No payment algorithm change.

Final lint exited 1 with **429 prettier/prettier errors**, down from 521. Zero remaining parser, unused-variable or explicit-any diagnostics. No lint finding established a security vulnerability or functional failure. This is an aggregate baseline comparison. It does not guarantee identical line numbers after wrapping. The remaining errors can still fail strict CI.

## Restricted integration evidence

PostgreSQL 17 on 127.0.0.1:57429, ap928_test. Explicit TEST_DATABASE_URL used audit_runtime, with owner TEST_FIXTURE_DATABASE_URL reserved for isolated setup and fixture operations. Runtime account is a separate login inheriting agreementprint_runtime, with no superuser, createdb, createrole, replication or bypassrls flags. The earlier owner-as-runtime run was invalid for ACL checks. The earlier fixture role repair and restricted 27/27 security rerun are recorded below. No elevated account served browser requests. Stopped the temporary cluster after checks.

|Automated evidence|Passed|Failed|Skipped|
|---|---:|---:|---:|
|This pass, 25 database-backed files plus reconciliation|370|0|0|
|Focused critical workflow, customer preview and corrected reconciliation fixture|18|0|0|
|Earlier restricted role security checks retained|27|0|0|
|Earlier post-index broker and discount checks retained|12|0|0|

388 executions this pass, **383 distinct** because five reconciliation examples ran twice after correcting the typed fixture. 422 distinct including retained restricted runs. No runner-blocked automated cases. No new run of the standalone Razorpay security suite. The previous 699 unique latest outcomes remain historical evidence, not another run. No fresh full 699-test run. Backend production build, frontend Vite build, TypeScript including test types, and git diff --check passed. Local logs under .verify include restricted-final.json, r4focus.log, r4status.txt and r5lint.log.

## Authenticated browser results

Chromium used the production frontend bundle and compiled API on one loopback origin. Browser traffic outside that origin was blocked. Both roles signed in using forms and synthetic accounts. The customer created an English House Rental, saved and reloaded a draft, completed owner, tenant, property, rental and additional details, confirmed review and loaded preview. Two custom rules were applied, returned to review and confirmed again. Selected the first stamp option and Other District with a custom recipient. Checkout changed from ₹300 to ₹400. The browser checkout substitute called the in-memory FakeRazorpayGateway. Order creation and gateway order returned 201, verification returned 200 and authenticated customer tracking returned 200. The local database contained one paid order for this reference. No external payment request was allowed.

Administrator login loaded dashboard metrics, orders, broker list and commissions. Broker creation returned 201 and the name appeared in the portal. Admin opened the paid order, downloaded a valid editable Word ZIP with both custom conditions exactly once, the test owner and 15,000. After completing missing sender information with synthetic fixture details the courier-label endpoint returned 200. The one-page PDF had separate non-overlapping company FROM and Local Customer TO blocks, the supplied test street, Chennai, 600001 and synthetic mobile. Missing sender information initially prevented downloading as intended.

Earlier browser work included broker editing/deactivation and commission settlement, fulfillment to delivered with POD synchronization, alternate delivery sources, and the other agreement types through authenticated checkout. API coverage exists for these areas. Browser probes initially used an invalid origin, selected the wrong delivery control and waited on an incomplete sender. Corrected the local harness and supplied only synthetic particulars. Logs include browserops.log, journey927.log, preview927b.log, checkout928.log, admin927.log and admin929.log. Keep private test artifacts out of Git.

## Document matrix and acceptance

Generated synthetic preview paragraphs and final editable files with the repository replacement and DOCX population modules. Used the same ₹100 preview source for both stamp values as the application does. Rendered 16 DOCX files through local LibreOffice, inspected contact sheets for all 34 pages and checked page bounds with PyMuPDF. All 402 preview paragraph comparisons matched final XML after whitespace normalization. Both distinct test clauses appeared exactly once in every file. Direct Word text colors were black. No extracted block extended beyond page bounds and no replacement character was detected. English forms showed DD/MM/YYYY dates, sample rent ₹15,000, deposit ₹30,000 or lease ₹9,00,000 as applicable. Tamil text rendered with the local fonts and reversed structured property components. Signatures and witness positions were visible. The stamp variants can wrap differently.

|Instrument|English ₹100|English ₹200|Tamil ₹100|Tamil ₹200|
|---|---|---|---|---|
|House Rental|2 pages|2 pages|2 pages|2 pages|
|Lease|2 pages|2 pages|2 pages|2 pages|
|Shop Rental|2 pages|2 pages|3 pages|3 pages|
|Shop Lease|2 pages|2 pages|2 pages|2 pages|

The Tamil Shop Rental witnesses occupy a third page with two added rules. Obtain layout acceptance for that split. The matrix used direct renderer inputs and synthetic Latin-script party values. It establishes preview text inclusion and gross layout. It cannot certify every collected field, glyph shaping for long Tamil names, stamp print clearance on physical stock, Word desktop reflow or all 16 protected browser previews. One House Rental used the full authenticated UI and admin download. The four Shop Lease stamp/language combinations in both formats were generated offline without enabling purchase.
