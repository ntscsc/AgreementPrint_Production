# AgreementPrint Phase 3 implementation

Phase 3 covers House Rental, Lease, and Shop Rental in English and Tamil. The collection flow has nine steps, with an optional Custom Rules step before Review. Owner and tenant titles are required independently. Drafts retain titles, rules, tenancy dates, and the financial particulars. Execution date and place are absent from collection and review. Existing stored execution data and finalized PDFs are retained.

The customer preview reads the approved Word source in memory and applies the same replacements as final Word generation. It displays selectable text with a draft label and does not run LibreOffice, Chromium, or PDF.js. The ₹100 source supplies the denomination-independent reading view. Stamp changes save the selection and pricing without fetching another preview. The English Shop Rental ₹200 source has two terms in one numbered paragraph. Population splits that paragraph to match ₹100 numbering while retaining the words and page setup. The English House Rental painting clause uses “Tenant” consistently for the same party.

| Source variant | Painting | Electricity | Notice |
| --- | --- | --- | --- |
| House Rental, English | Replace the ₹2,000 painting deduction. Zero accepted. | Select the payer of consumption charges. | Replace “Two Months” with a positive whole month count. |
| House Rental, Tamil | No painting clause. | Select the payer of the electricity connection charge. Keep the property tax and arrears terms. | Replace both three-month references with the same month count. |
| Lease, English | Replace the ₹2,000 painting deduction. Zero accepted. | Select the electricity payer. Maintenance stays with the Lessee, and property tax and conservancy remain with the Lessor. | Replace “3 months’ notice,” with singular wording for one month. |
| Lease, Tamil | No painting clause. | Select who pays the board for electricity consumed by the second party. | Replace both written three-month references with the same month count. |
| Shop Rental, English | Replace the ₹2,000 painting deduction. Zero accepted. | Select the payer of consumption charges. | Replace “Two Months” with a positive whole month count. |
| Shop Rental, Tamil | No painting clause. | Select the bill payer and deposit payer independently. | Replace both three-month references with the same month count. |

Custom rules accept up to 12 ordered entries of 3,000 characters each. Empty entries are ignored. They continue the source terms’ numbering and flow before the signing section. Text is escaped in Word XML and displayed as text in React.

Checkout freezes the source hash, denomination and confirmed replacements on the order. The existing successful-payment path queues a clean editable DOCX. An authorized admin can retry a failed or interrupted job from the paid order. Generation and download check the paid order independently, and a lock prevents duplicate stored documents. The download uses the existing private storage and admin stream. Customer order and agreement document lists omit the Word record. Historical PDF downloads remain available.

## Migration and deployment

`20261219000000_agreement_word_workflow` adds one nullable particulars JSON field to each structured agreement detail table, two nullable fields on orders, and a Word document enum value. The existing electricity and notice columns are reused. It does not change RLS or grant access. Historical rows require no backfill and historical orders without a frozen Word plan retain their existing PDF workflow.

After deployment review, use the approved production migration role and configured `DIRECT_URL`. From Codebase run `npm --prefix backend ci`, `npm --prefix backend run prisma:generate`, `npm --prefix backend run build`, `npm --prefix frontend ci`, and `npm --prefix frontend run build`. Apply `npm --prefix backend run prisma:deploy` before starting the new backend, verify backend health and that the existing private storage bucket accepts the DOCX MIME type, then deploy the frontend build. Keep approved source files available under their frozen filenames and SHA-256 hashes for generation and retry. No production command was run for this work.

## Evidence

- **Preview benchmark:** One equivalent cold raster workflow took **71,024 ms** and returned **2,923,720 bytes** of page data for the same synthetic ₹200 House Rental agreement. The text function took **399 ms cold** and **68–100 ms** over four subsequent runs, returning **7,947 bytes** of preview data. These are local in-process measurements, excluding HTTP and database time. The raster benchmark includes native conversion and stamp composition, but excludes the former browser launch for DOCX population.
- **Browser:** Both languages passed for House Rental at 320 px, Lease at 768 px, and Shop Rental at 1366 px. The checks covered independent titles, resume with saved rules, removal of a rule, live end date, review confirmation, safe text output, and no horizontal overflow. A stamp switch produced one selection/pricing request and zero new preview requests.
- **DOCX matrix:** ₹100 and ₹200 passed for all six source variants. Each Word package opened as a ZIP with valid body XML and retained numbering, margins, signature structure, and correct text values. The preview and final content matched across both stamp options for each variant. Four long-content examples were exported locally and visually checked: House Rental English ₹100 (4 pages), House Rental Tamil ₹100 (3), Lease Tamil ₹200 (3), and Shop Rental English ₹200 (4). The two long English examples flowed onto a fourth page for witnesses without clipping or overlapping the footer.
- **Builds and regression:** Both production builds, backend type checking, targeted ESLint, and Git whitespace checks passed. All 75 frontend tests passed. The final focused backend run passed all 59 tests across 6 suites. The earlier database run also passed the agreement lifecycle, document rendering, authentication, Customized Legal, Rent Receipt, and dynamic pricing suites. Isolated PostgreSQL applied all 14 migrations, and the application tests ran as a restricted runtime role.
- **Payment and private storage:** Tests used the existing fake Razorpay integration. Unpaid and failed orders could not generate a Word file. A verified Tamil Shop Rental payment generated its DOCX automatically. The English House Rental test forced a missing template version, confirmed the payment remained successful, restored the version, and ran two concurrent admin retries that returned the same stored file. The authorized download opened as DOCX with the correct MIME type. Unauthenticated, customer, and cross-account attempts were denied, and customer order responses did not list the Word file. Mocked private Supabase uploads verified the exact DOCX MIME and immutable, nonpublic object endpoint.

## Client decision

The English Lease still says “The Lease Period shall be for [duration] from the date of execution of this lease Agreement” while its first term states the selected start and end dates. Confirm whether that clause should instead refer to possession when the dates differ. The Tamil House and Shop sources retain “இன்றைய தேதியில் கையொப்பம் இடுகிறோம்” in their signing statement. Confirm if the signing-day reference should be removed. The standalone Tamil Shop example date and the English rental reference to “the Day, Month and Year first above written” were removed because the generated document no longer states an execution date. No date was inferred or substituted.

## Selective staging for review

Several files already had pending changes. Review each hunk when staging the Phase 3 changes. These commands were not run.

```powershell
git add -p -- backend/package.json backend/package-lock.json backend/config/client-template-map.json backend/prisma/schema.prisma
git add -p -- backend/renderer/populate-docx.cjs backend/renderer/populate-docx.d.cts backend/renderer/render-docx.cjs backend/renderer/render-docx.d.cts
git add -p -- backend/src/controllers/agreement.controller.ts backend/src/controllers/admin-operations.controller.ts backend/src/routes/admin-operations.routes.ts
git add -p -- backend/src/services/admin-order.service.ts backend/src/services/agreement-document.service.ts backend/src/services/agreement-lifecycle.service.ts backend/src/services/client-template.service.ts backend/src/services/document.service.ts backend/src/services/house-rental.service.ts backend/src/services/lease.service.ts backend/src/services/shop-rental.service.ts backend/src/services/order.service.ts backend/src/services/payment.service.ts backend/src/validators/collection-fields.ts
git add -p -- backend/src/storage/storage.provider.ts backend/src/storage/supabase-storage.provider.ts
git add -p -- backend/tests/agreement-lifecycle.test.ts backend/tests/checkout-contract.test.ts backend/tests/client-template.test.ts backend/tests/helpers/factories.ts backend/tests/supabase-storage.test.ts backend/tests/unit.test.ts
git add -p -- frontend/src/admin/Pages.jsx frontend/src/customer/Collection.jsx frontend/src/customer/Collection.css frontend/src/customer/Workflow.jsx frontend/src/customer/workflow.css frontend/src/customer/collection-steps.js frontend/tests/delivery-workflow.test.cjs
git add -- backend/prisma/migrations/20261219000000_agreement_word_workflow/migration.sql backend/src/services/agreement-word.service.ts backend/tests/agreement-word-workflow.test.ts PHASE_3_IMPLEMENTATION_REPORT.md
```

**Verdict: NOT READY** for deployment until the client resolves the execution wording above. Local implementation and verification are complete.
