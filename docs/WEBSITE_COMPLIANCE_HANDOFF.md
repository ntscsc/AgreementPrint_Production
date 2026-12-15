# Website compliance implementation — review draft

Prepared 15 December 2026. Technical implementation is separate from business approval, legal compliance and Razorpay merchant eligibility. Do not publish the present draft pages until the missing disclosures and commercial conditions are approved. No commit, push, deployment, migration, payment configuration or production data changes were performed for this task.

## Routes and files

All six routes are public, outside customer/admin gates, and support trailing slashes:

| Page                           | Route                   |
| ------------------------------ | ----------------------- |
| Privacy Policy                 | `/privacy-policy`       |
| Terms and Conditions           | `/terms-and-conditions` |
| Cancellation and Refund Policy | `/refund-policy`        |
| Shipping and Delivery Policy   | `/delivery-policy`      |
| Contact Us                     | `/contact-us`           |
| About Us                       | `/about-us`             |

Created `frontend/src/legal/business.js` (central business details and policy links), `content.js` (six sectioned drafts), `Pages.jsx` (public layout, metadata and shared references), `legal.css` (responsive styling), `frontend/tests/legal-pages.browser.cjs` and this report.

Modified `frontend/src/Router.jsx`, `components/Header.jsx`, `components/Footer.jsx`, `shared/support.js`, `auth/Pages.jsx` and `commerce/Pages.jsx`. Header home/section links now resolve to the landing page from policy routes. Footer has real policy, About and Contact links. Customer authentication, including the Google option, displays references before continuing; checkout retains its unchecked confirmation control with policy acknowledgement and links. Payment status displays policy and support links. Policy links in forms open a new tab so unsaved work is preserved. Admin authentication is unaffected.

No new dependency or database change is required. Earlier discount changes in `backend/src/services/payment.service.ts`, `backend/tests/agent-discount.integration.test.ts` and `docs/AGENT_CODE_DISCOUNT_HANDOFF.md` were already present at the start and were not changed in this task. The user-supplied `implementation.txt` was not edited.

## Verified implementation and content

- Existing branding: AgreementPrint / Agreement Print.in, operating name Net Time Systems; supplied production origin `https://agreementprint.in`. These do not establish the registered legal entity.
- Existing support address: `ntscsc@gmail.com`, previously in `frontend/src/shared/support.js`. Its mailbox ownership, monitoring and grievance suitability still need owner confirmation.
- Services: house rental, lease, shop rental, customized document requests and rent receipts; supported English/Tamil templates. No claimed government affiliation, licence, certification, experience or customer count.
- Customer account, Google identity, contact, party/property particulars, uploads, rent receipt PAN where supplied, generated files, payment references and browser visitor counting informed the privacy draft. No claim that the application collects card credentials or Aadhaar was added. The browser identifier is hashed by day on the server; the draft does not falsely claim no browser storage or cookies.
- Server ownership checks and private storage exist. Customer generated-agreement and customized-source downloads are restricted in `document.service.ts`. View-only previews are distinguished from the separate rent receipt PDF download flow. No post-payment agreement download or email delivery promise was invented.
- Server-calculated prices and agent discount are shown before payment. Physical checkout collects sender/recipient details and explicit Chennai/Other District pricing selection. Printing, dispatch and tracking exist. Pricing regions are not represented as a verified serviceability map.
- Cancellation/refund drafts distinguish unpaid, processing, generated/printed/delivered, failed, duplicate and excess payment scenarios. There is no automated customer cancellation/refund flow or Razorpay refund initiation implementation. No arbitrary fee, blanket exclusion or invented initiation/credit timeline was added.

## Client inputs and publication blockers

Obtain one written approval containing:

1. Registered legal business name; whether Net Time Systems is that entity or a trading name; registration type and applicable registration/tax particulars.
2. Registered/principal business address and relevant branches, verified customer care phone, email ownership and monitoring, working hours and working-day definitions.
3. Named grievance/privacy responsible contact, designation, email/phone/address and escalation ownership. Establish the complaint process required by applicable consumer rules; statutory deadlines are not optional commercial terms.
4. Cancellation eligibility by actual work stage; treatment of provider defects and customer errors; any justified, lawful and disclosed costs; authorised refund decision maker, method, merchant initiation time and bank credit estimate.
5. Digital preparation/customized review estimates, printing time, physical serviceability, courier arrangements, transit estimates, failed-delivery/redelivery rules and whether collection exists.
6. Retention schedule for accounts, agreements, uploads, payment/audit records, visitor data and backups; identity checks and procedure for access, correction, deletion and security complaints; provider/international processing review.
7. Stamp procurement/vendor authorisations and state-specific duty, registration and execution requirements. Validate that the actual procurement and printing activity is lawful; selected INR 100/200 denominations alone do not establish sufficient duty or authority.
8. Eligibility/minor/representative policy, governing jurisdiction consistent with consumer rights, legal approval, policy version and approved effective date.

The draft banners and explanatory missing-information paragraphs are deliberate local review content. Replace them with confirmed disclosures after approval; do not simply hide the banners and publish unresolved text. Confirm the supplied support address before making it the formal privacy/grievance channel.

## Official sources and compliance assessment

Sources checked during implementation:

- [Razorpay Business Website Details](https://razorpay.com/docs/payments/dashboard/account-settings/business-website-details/): asks for About, Contact, Pricing, Terms, Privacy and Refund links, sample invoice and test access where login is needed. The six pages and pre-payment pricing references address the frontend portion. A separate public pricing URL, suitable invoice and restricted review account may still need owner/Razorpay agreement; no fabricated static prices or production account were created.
- [Razorpay merchant terms and prohibited activities](https://razorpay.com/terms/): the listed restrictions include counterfeit stamps and fraudulent government documents. This is not a finding that ordinary agreement preparation is prohibited or that this business is eligible. Send the real document preparation, stamp procurement and printing model to Razorpay for written eligibility clarification, especially given the prior rejection. Do not obscure the actual activity. Pages alone cannot guarantee approval.
- [MeitY DPDP Act commencement notification, G.S.R. 843(E)](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) and [DPDP Rules 2025, rule 1](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf): staged commencement distinguishes operational machinery/consent-manager provisions from the later substantive processing/notice/rights cohort. The latter is scheduled eighteen months after Gazette publication; the draft does not claim all rights were operational on 15 December 2026. Recheck notifications at publication and obtain advice on the applicable IT Act/SPDI framework during transition. Do not invent a universal three-year retention obligation from a schedule that applies to specified classes/thresholds.
- [Consumer Protection (E-Commerce) Rules, 2020, government-hosted copy](https://thc.nic.in/Central%20Governmental%20Rules/Consumer%20Protection%20%28E-Commerce%29%20Rules%2C%202020.pdf): applicable entity/contact/grievance disclosures, complaint handling, accurate information and consumer remedies are substantive obligations, not just website aesthetics. Where applicable, acknowledgement is due within 48 hours and redress within one month. These are distinct from refund settlement estimates.
- [Department of Consumer Affairs 2026 amendment notification](https://consumeraffairs.gov.in/public/upload/files/E%20Commerce%20Amendment%20Rules%202026_1789128659.pdf): reviewed for upcoming disclosure/grievance changes. Its commencement must be checked in the original Gazette by the legal reviewer; it should not be assumed already operative solely because it is published. The machine-readable copy omits some printed numerals, so no exact commencement date is asserted here.
- [Indian Stamp Act, 1899, government-hosted text](https://igrsup.gov.in/prernadoc/Adhiniyam/3/IndianStampActEnglish.pdf): stamping and execution requirements are separate from document generation and subject to applicable state law. State-specific vendor authority, duty and registration need professional confirmation; the website makes no legal-validity guarantee.

Readable headings, table of contents, canonical tags, draft labels, responsive spacing and new-tab announcements are website practices; they do not establish legal compliance. Public policies and accurate service disclosures also support gateway review, but do not replace licences, business evidence or operational grievance/refund procedures.

## Acceptance records

No persistent policy acceptance or policy-version audit record was introduced. Existing checkout confirmation remains a client acknowledgement, not evidence of a stored policy version. Before requiring auditable acceptance, obtain legal/operational approval for the scope, retention and lawful basis. Proposed separately: record authenticated customer ID, immutable policy version, timestamp and acknowledgement context at registration/order confirmation, including an OAuth continuation path. That would require a separately approved backend/schema change. Do not gate or modify OAuth popup security for this frontend task.

## Verification

- Existing frontend suite: 75/75 passed, including Google popup and Razorpay checkout/payment regression tests.
- Final frontend production build passed after integration and content changes. Prettier checks passed for all new source/test files and this report; `git diff --check` passed.
- Browser checks use local Chromium and fake API fixtures; no real customer, OAuth or gateway transaction is made. All six pages are checked at 320, 375, 768, 1024 and 1440 pixels, with direct navigation/reload, metadata, canonical URL, footer links, in-page anchors, no horizontal overflow, heading/header separation, keyboard skip link and browser errors. Authentication references and mocked checkout/payment-status references are checked.
- Visual inspection caught an absolute-header overlap; page top spacing was corrected and a browser assertion was added.
- Existing Cloudflare `frontend/public/_redirects` remains `/* /index.html 200`. Local direct access/reloads were tested. A real deployed Cloudflare refresh and HTTPS/certificate validation remain post-approval checks; the web fetch of the supplied live origin was unavailable during research.
- No backend rendering suites were run because no backend/document/payment behavior changed in this task. No claim of a full accessibility audit, screen-reader certification or new real OAuth/payment transaction is made.

Reproduce with a local Vite server on port 3011 (from `frontend`):

```powershell
npm test
npm run build
npm run dev -- --port 3011
# In another terminal in frontend; set CHROMIUM_EXECUTABLE if needed for installed Chromium:
node tests/legal-pages.browser.cjs
```

The browser script accepts `LEGAL_TEST_ORIGIN` and `CHROMIUM_EXECUTABLE`. Screenshots are written under ignored `.verify/legal-pages/`.

## Exact staging commands and release steps

From the repository root, stage only this task's files after review:

```powershell
git add -- frontend/src/legal/business.js frontend/src/legal/content.js frontend/src/legal/Pages.jsx frontend/src/legal/legal.css frontend/src/Router.jsx frontend/src/components/Header.jsx frontend/src/components/Footer.jsx frontend/src/shared/support.js frontend/src/auth/Pages.jsx frontend/src/commerce/Pages.jsx frontend/tests/legal-pages.browser.cjs docs/WEBSITE_COMPLIANCE_HANDOFF.md
git diff --cached --check
git diff --cached --stat
```

The commands deliberately exclude earlier backend changes and `implementation.txt`. Nothing has been staged automatically.

After owner and legal approval: populate confirmed details centrally and in the applicable policy sections, approve an effective date/version, remove resolved draft notices, rerun the focused checks, review the diff, then commit/push only when authorised. This update requires a **frontend Cloudflare Pages redeployment only**; no backend redeployment, migration, storage/OAuth/payment change or Render provisioning is needed.

After that approved frontend release, manually check every public HTTPS URL on production including refresh and phone/mail links, signup/Google references, checkout confirmation and policy links. Confirm pricing and actual fulfilment disclosures, provide the approved policy/pricing URLs, sample invoice and dedicated review credentials through the Razorpay dashboard, and request a fresh eligibility review with truthful business and authorisation evidence. Keep live mode disabled unless separately authorised. No merchant review request was sent by this implementation.
