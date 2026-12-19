CLIENT AGREEMENT RENDERER

The twelve DOCX files in ../Agreements_for_website are the legal-content authority.
config/client-template-map.json pins their SHA-256 hashes and exact replacement spans.
Original files and mappings from before the formatting correction are preserved in
../.verify/document-correction/originals. No database migration is required.

Pipeline: retained DOCX -> formatting-preserving OOXML population -> LibreOffice
Writer PDF export -> PDF.js raster pages. There is no DOCX-to-HTML pagination step.
English and Tamil, House Rental / Lease / Shop Rental, Rs.100 / Rs.200 all use this
pipeline. Customized Legal uploads keep their separate existing workflow.

Formatting: actual run/default/style text colors are black. Dynamic input is escaped
as text, and multiline input becomes real Word line breaks. Font family, font size,
bold, italic, underline and list definitions are preserved. Witness names and addresses
use separate lines in both customer and admin documents. Stale Word rendered-page
markers are ignored. First-page stamp space remains; empty continuation-page spacers
are replaced by paragraph spacing. Native footers provide aligned original signature
labels, signing space and automatic PAGE fields. Legal clause text/order is audited.

Runtime requirements:
- Node dependencies from npm ci; Chromium from npm run renderer:install, installed
  Chrome, or CHROMIUM_EXECUTABLE_PATH.
- LibreOffice Writer on Windows/Linux. Set LIBREOFFICE_PATH to soffice.com (Windows)
  or soffice (Linux), or put it on PATH. An isolated Windows runtime may alternatively
  reside at ../.runtime/document-converter/libreoffice/program/soffice.com.
- Windows: original Latha when installed, otherwise an explicit Nirmala UI substitution.
  Linux: install fontconfig and Noto Sans Tamil. Font availability is checked; missing
  Tamil fonts cause TAMIL_FONT_UNAVAILABLE rather than silent glyph substitutions.
  The DOCX font declaration remains Latha; the selected font is embedded in the PDF.
  Linux: genuine Times New Roman remains preferred. The client-approved free fallback
  is Liberation Serif (fonts-liberation2), mapped through provisioned fontconfig.
  Four distinct regular/bold/italic/bold italic faces are required. ENGLISH_FONT_DIR
  is optional when the approved fallback is available. Windows policy is unchanged.
  The Linux fontconfig fallback was checked with genuine Debian Liberation faces;
  agreement pagination/visual equivalence on Render still requires verification.
  An older RENDERER_PACKAGES_LOCK must be regenerated to include fonts-liberation2.
- Run npm run renderer:check before deployment. Ship renderer/, config/, the twelve
  private source templates, dist/, and node_modules. The converter/fonts must also exist
  on the target host; the application does not install dependencies at startup.

Conversion is local. No customer data is submitted to an external service. Each document
has a private temporary directory. Converter operations are serialized with a private
process-owned profile, bounded timeouts, disabled macros and external relationships
removed from the working DOCX. Temporary document files are removed after rendering.
The 120-second conversion deadline terminates only the invocation's process tree
(taskkill by owned PID on Windows, an isolated process group on Linux). Converter
output is drained with a 1 MiB bound and never retained in errors/logs. Successful
jobs reuse the initialized private profile; failed jobs discard it before the next
conversion. This avoids repeated font/registry initialization and stale-lock reuse.
The population browser closes before Writer starts, reducing overlapping memory use.
Safe failure codes/signals are logged internally; private paths and document text
are not included. Run npm run test:renderer-process to verify teardown/recovery.
The render queue is bounded to eight requests. Generated previews are limited to 30 pages.

Customer and admin views share the same clean PDF in a bounded, short-lived in-memory
cache. Only customer raster pages receive the DRAFT watermark and marked stamp specimen.
Production PDFs contain neither. Specimens live privately in renderer/specimens; keep
these files when deploying. Missing specimens use the existing compact fallback.
Customer routes never expose source DOCX or clean PDFs. Existing admin permissions apply.

Cache fingerprints include agreement values, source hash, renderer/population code,
converter version and selected Tamil font revision. Restart after changing renderer or
font/runtime assets. Reopened agreements are rendered from the current template; old
PDFs are retained as archived revisions when a corrected final PDF is generated.
No saved customer/order/agreement record is deleted by this pipeline.

Offline specimen regeneration remains: node renderer/prepare-specimens.cjs.
Never expose raw stamp images, source templates, verification files or upload storage
through public/static hosting.

Rasterization draws embedded PDF glyph outlines, rather than relying on asynchronous
browser font-face loading, and keeps document resources until all pages finish.
Independent PDF/image comparison is included in the document verification artifacts.
