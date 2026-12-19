# Technical indexing implementation

Local changes only. Nothing committed, pushed, deployed or changed in production. Existing UI, hash navigation, footer pages and application workflows are preserved. Backend, database, authentication, payments and document generation code were not changed. Pre-existing modifications (including the untracked `frontend/public/_headers`) were left intact.

## Files

- `frontend/index.html`: current AgreementPrint title and description; homepage canonical and robots metadata.
- `frontend/public/_redirects`: twelve explicit permanent redirects, including trailing slash variants; native Pages SPA fallback replaces the broad rewrite so static assets remain directly accessible.
- `frontend/public/robots.txt`: allow crawling, reference production sitemap. Drafts are crawlable so crawlers can observe noindex.
- `frontend/public/sitemap.xml`: homepage only.
- `frontend/src/shared/useIndexing.js`: route-aware titles, descriptions, canonicals and robots metadata; unknown and account routes are noindex and have no public canonical.
- `frontend/src/Router.jsx`: invokes metadata hook on route changes.
- `frontend/src/legal/Pages.jsx`: moves existing metadata responsibility to the shared hook, preserving rendered page content.
- `frontend/tests/indexing.browser.cjs`: focused production-build browser and configuration verification.
- `docs/INDEXING_IMPLEMENTATION_REPORT.md`: this report.

## Permanent mappings

Each mapping also covers the old URL with a trailing slash. All use HTTP 301 declarations in the Pages `_redirects` file.

| Old path | Destination |
| --- | --- |
| `/how-it-works` | `/#how-it-works` |
| `/rental-agreement` | `/#agreements` |
| `/lease-agreement` | `/#agreements` |
| `/about` | `/about-us` |
| `/terms` | `/terms-and-conditions` |
| `/order` | `/#agreements` |

The actual navbar and section IDs confirm that rental and lease both use `#agreements`. The homepage canonical is always `https://agreementprint.in/`, without fragments or query parameters. `/order` and `/order/` map to the existing public agreement selection section, `/#agreements`, also used by the homepage Create Agreement link. Visitors can reach this section without authentication; the existing subsequent application workflows are unchanged. These legacy sources were explicitly identified by implementation.txt. No further obsolete URLs could be independently confirmed: the production URL was inaccessible through the web tool and site searches returned no results. Unknown URLs retain the existing SPA not-found view and are noindex.

## Sitemap and publication status

The sole sitemap entry is `https://agreementprint.in/`.

All six existing footer routes display the shared “Draft for business and legal review” notice, including About Us and Contact Us. Consequently `/privacy-policy`, `/terms-and-conditions`, `/refund-policy`, `/delivery-policy`, `/about-us` and `/contact-us` remain functional standalone routes, with their existing titles/descriptions and self canonicals, but receive rendered `noindex, follow` metadata and are excluded from the sitemap. No approval status was invented. After explicit publication approval, update the route indexing decision and sitemap together. Account, dashboard, payment, document and unknown routes are excluded as well.

Metadata for SPA routes is applied by React, consistent with the existing informational-page implementation. The static HTML contains homepage metadata; rendered route metadata requires JavaScript. No prerendering framework or business content was added.

## Verification

Final correction: changed only `frontend/public/_redirects`, `frontend/tests/indexing.browser.cjs` and this report. Both `/order` variants now target `/#agreements` with status 301. The focused test checks both declarations and visits each configured destination without authentication, confirming the agreement heading, Create Agreement link and homepage canonical/indexing metadata. Production build and the focused browser test were rerun and passed; whitespace verification passed. The broader test results below are retained from the initial implementation and were not rerun for this correction.

- `npm run build` in frontend: PASS, 81 modules transformed.
- `npm test` in frontend: PASS, all 75 existing tests.
- `node frontend/tests/indexing.browser.cjs` against the production Vite preview: PASS. Covers navbar hash targets, all six footer routes and reloads, canonical/robots transitions, homepage metadata restoration, Login, Create Agreement, signed-out Rent Receipt routing, unknown URL behavior and browser errors.
- Same focused check: sitemap parsed with browser XML parser, correct sitemap namespace and exactly one URL; robots/sitemap returned their correct static content types; public crawler files and redirect configuration copied identically into dist; no top-level 404.html; all twelve redirect declarations match expected destinations/statuses.
- Existing `frontend/tests/legal-pages.browser.cjs`: PASS, 30 route/viewport checks including reloads, metadata, section links, overflow, footer, keyboard navigation, auth references and payment policy references, using mocked API responses.
- `git diff --check`: PASS.

Cloudflare routing compatibility was checked against its [redirect documentation](https://developers.cloudflare.com/pages/configuration/redirects/) and [native SPA fallback documentation](https://developers.cloudflare.com/pages/configuration/serving-pages/). Explicit redirects apply before normal asset handling; native SPA fallback applies only when no static asset is found and no top-level 404.html exists. Vite preview does not execute `_redirects`, so local verification checks declarations rather than claiming actual Cloudflare HTTP 301 responses. Effective edge statuses, Location headers, existing zone rules and crawler retrieval must be verified after an approved deployment. No production configuration was touched. Google controls recrawling and search-result replacement timing.

## Exact selective staging commands

Run from the Codebase root after review. These commands exclude pre-existing audit changes, the pre-existing `_headers`, build output and temporary verification output. No staging has been performed.

```powershell
git add -- frontend/index.html frontend/public/_redirects frontend/public/robots.txt frontend/public/sitemap.xml frontend/src/shared/useIndexing.js frontend/src/Router.jsx frontend/src/legal/Pages.jsx frontend/tests/indexing.browser.cjs docs/INDEXING_IMPLEMENTATION_REPORT.md
git diff --cached --check
git diff --cached --stat
git diff --cached -- frontend/index.html frontend/public/_redirects frontend/public/robots.txt frontend/public/sitemap.xml frontend/src/shared/useIndexing.js frontend/src/Router.jsx frontend/src/legal/Pages.jsx frontend/tests/indexing.browser.cjs docs/INDEXING_IMPLEMENTATION_REPORT.md
```

To rerun browser verification, first run the build, then in a separate terminal from frontend:

```powershell
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 3027 --strictPort
```

From the root:

```powershell
$env:CHROMIUM_EXECUTABLE='C:/Program Files/Google/Chrome/Application/chrome.exe'
node frontend/tests/indexing.browser.cjs
$env:LEGAL_TEST_ORIGIN='http://127.0.0.1:3027'
node frontend/tests/legal-pages.browser.cjs
```
