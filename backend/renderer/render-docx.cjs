/* Server-only OOXML renderer. Original files and DOCX bytes never reach customers. */
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { runOffice } = require('./office-process.cjs');
const unavailable = (message, code) => Object.assign(new Error(message), { code });

async function launchBrowser() {
  const options = { headless: true, timeout: 30000 };
  if (process.env.CHROMIUM_EXECUTABLE_PATH)
    return chromium.launch({ ...options, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
  try {
    return await chromium.launch(options);
  } catch {
    try {
      return await chromium.launch({ ...options, channel: 'chrome' });
    } catch {
      throw unavailable(
        'Document rendering runtime is unavailable. Configure Chromium on the server.',
        'CHROMIUM_UNAVAILABLE'
      );
    }
  }
}

async function convertLegacyDoc(source, work) {
  const binary =
    process.env.LIBREOFFICE_PATH || (process.platform === 'win32' ? 'soffice.exe' : 'soffice');
  try {
    await promisify(execFile)(
      binary,
      [
        `-env:UserInstallation=${pathToFileURL(path.join(work, 'profile')).href}`,
        '--headless',
        '--norestore',
        '--convert-to',
        'docx',
        '--outdir',
        work,
        source,
      ],
      { timeout: 60000, windowsHide: true }
    );
    const output = path.join(work, path.basename(source, '.doc') + '.docx');
    await fs.access(output);
    return output;
  } catch {
    throw unavailable(
      'This legacy agreement requires the server document converter. Configure LibreOffice and retry.',
      'LEGACY_CONVERTER_UNAVAILABLE'
    );
  }
}

async function rasterizeOnPage(page, pdf, customerPreview) {
  const pairedSpecimens = customerPreview?.stampValue === 200;
  let specimen = null;
  if (customerPreview && [100, 200].includes(customerPreview.stampValue)) {
    try {
      specimen =
        'data:image/png;base64,' +
        (
          await fs.readFile(
            path.join(
              __dirname,
              'specimens',
              `${pairedSpecimens ? 100 : customerPreview.stampValue}.png`
            )
          )
        ).toString('base64');
    } catch {
      if (pairedSpecimens) throw new Error('The approved Rs. 100 stamp specimen is unavailable');
      /* A missing specimen must not prevent viewing the agreement. */
    }
  }
  const pdfModule = await fs.readFile(require.resolve('pdfjs-dist/build/pdf.mjs'), 'utf8');
  const workerModule = await fs.readFile(
    require.resolve('pdfjs-dist/build/pdf.worker.mjs'),
    'utf8'
  );
  return await page.evaluate(
    async ({ pdfBase64, pdfModule, workerModule, customerPreview, specimen, pairedSpecimens }) => {
      const moduleUrl = URL.createObjectURL(new Blob([pdfModule], { type: 'text/javascript' }));
      const workerUrl = URL.createObjectURL(new Blob([workerModule], { type: 'text/javascript' }));
      try {
        const pdfjs = await import(moduleUrl);
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
        const loadingTask = pdfjs.getDocument({
          data: Uint8Array.from(atob(pdfBase64), (c) => c.charCodeAt(0)),
          isEvalSupported: false,
          // Draw embedded glyph outlines; avoid browser font-face loading races.
          disableFontFace: true,
          useSystemFonts: false,
        });
        const document = await loadingTask.promise;
        if (!document.numPages || document.numPages > 30) throw new Error('Invalid PDF page count');
        const output = [];
        try {
          for (let i = 1; i <= document.numPages; i++) {
            const page = await document.getPage(i),
              viewport = page.getViewport({ scale: 1.5 });
            if (viewport.width > 2000 || viewport.height > 3000)
              throw new Error('PDF page dimensions exceed the preview limit');
            const canvas = window.document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
            if (customerPreview) {
              const ctx = canvas.getContext('2d');
              if (i === 1 && customerPreview.stampValue) {
                // Compose real raster pages without changing the legal PDF or its pagination.
                const stampCanvas = pairedSpecimens
                  ? window.document.createElement('canvas')
                  : canvas;
                if (pairedSpecimens) {
                  stampCanvas.width = canvas.width;
                  stampCanvas.height = canvas.height;
                  const stampContext = stampCanvas.getContext('2d');
                  stampContext.fillStyle = '#fff';
                  stampContext.fillRect(0, 0, stampCanvas.width, stampCanvas.height);
                }
                const stampContext = stampCanvas.getContext('2d');
                // Measure the first actual PDF text rather than assuming template margins.
                const content = await page.getTextContent();
                const top = Math.min(
                  canvas.height,
                  ...content.items
                    .filter((item) => item.str?.trim())
                    .map((item) => {
                      const position = pdfjs.Util.transform(viewport.transform, item.transform);
                      return position[5] - Math.hypot(position[2], position[3]);
                    })
                );
                const inset = canvas.width * 0.08;
                const availableHeight = Math.max(0, top - inset * 0.5 - 18);
                let drawn = false;
                if (specimen && availableHeight > 40) {
                  try {
                    const img = new Image();
                    img.src = specimen;
                    await img.decode();
                    const scale = Math.min(
                      (canvas.width - inset * 2) / img.width,
                      availableHeight / img.height
                    );
                    const w = img.width * scale,
                      h = img.height * scale;
                    stampContext.drawImage(
                      img,
                      (canvas.width - w) / 2,
                      Math.max(8, (top - h - 18) / 2),
                      w,
                      h
                    );
                    drawn = true;
                  } catch {
                    if (pairedSpecimens)
                      throw new Error('The approved Rs. 100 stamp specimen could not be decoded');
                    /* Invalid image data also uses the compact fallback. */
                  }
                }
                if (!drawn) {
                  if (pairedSpecimens)
                    throw new Error('The approved stamp specimen does not fit the preview page');
                  ctx.fillStyle = '#756b60';
                  ctx.font = `${canvas.width * 0.016}px Arial`;
                  ctx.textAlign = 'center';
                  ctx.fillText(
                    `Rs. ${customerPreview.stampValue} stamp specimen unavailable`,
                    canvas.width / 2,
                    Math.max(16, top / 2)
                  );
                }
                if (pairedSpecimens) {
                  const stampPage = {
                    image: stampCanvas.toDataURL('image/png'),
                    width: canvas.width,
                    height: canvas.height,
                  };
                  output.push(stampPage, { ...stampPage });
                  stampContext.fillStyle = '#fff';
                  stampContext.fillRect(0, 0, stampCanvas.width, stampCanvas.height);
                  // Explicitly retain this unmarked blank page in the returned page list.
                  output.push({
                    ...stampPage,
                    image: stampCanvas.toDataURL('image/png'),
                  });
                  stampCanvas.width = 0;
                  stampCanvas.height = 0;
                }
              }
              // Bake the watermark into every protected page image, above the opaque PDF canvas.
              ctx.save();
              ctx.translate(canvas.width / 2, canvas.height / 2);
              ctx.rotate((-40 * Math.PI) / 180);
              ctx.fillStyle = 'rgba(132, 44, 57, 0.10)';
              ctx.font = `bold ${canvas.width * 0.22}px Georgia`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('DRAFT', 0, 0);
              ctx.restore();
            }
            output.push({
              image: canvas.toDataURL('image/png'),
              width: canvas.width,
              height: canvas.height,
            });
            canvas.width = 0;
            canvas.height = 0;
            // Keep shared embedded fonts alive until the whole PDF is destroyed.
          }
        } finally {
          await loadingTask.destroy();
        }
        return output;
      } finally {
        URL.revokeObjectURL(moduleUrl);
        URL.revokeObjectURL(workerUrl);
      }
    },
    {
      pdfBase64: pdf.toString('base64'),
      pdfModule,
      workerModule,
      customerPreview,
      specimen,
      pairedSpecimens,
    }
  );
}

async function rasterizePdf(pdf, customerPreview) {
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext();
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    await page.setContent('<!doctype html><html><body></body></html>');
    return await rasterizeOnPage(page, pdf, customerPreview);
  } finally {
    await browser.close();
  }
}

async function converterBinary() {
  if (process.env.LIBREOFFICE_PATH) return process.env.LIBREOFFICE_PATH;
  const local = path.resolve(
    __dirname,
    '../../.runtime/document-converter/libreoffice/program/soffice.com'
  );
  if (process.platform === 'win32') {
    try {
      await fs.access(local);
      return local;
    } catch {}
  }
  return process.platform === 'win32' ? 'soffice.com' : 'soffice';
}
let officeQueue = Promise.resolve();
let officeProfile;
const ownedOfficeProfiles = new Set();
process.once('exit', () => {
  for (const profile of ownedOfficeProfiles) {
    if (path.dirname(profile) !== path.resolve(os.tmpdir()) || !path.basename(profile).startsWith('agreement-office-')) continue;
    try { require('node:fs').rmSync(profile, { recursive: true, force: true }); } catch {}
  }
});
async function nativePdf(docx, work) {
  const operation = officeQueue.catch(() => undefined).then(() => convertNativePdf(docx, work));
  officeQueue = operation;
  return operation;
}
async function convertNativePdf(docx, work) {
  const input = path.join(work, 'agreement.docx');
  await fs.writeFile(input, docx, { flag: 'wx', mode: 0o600 });
  const font = await tamilFontPolicy();
  // Reuse initialized fonts/registry after success, but never reuse a failed profile.
  if (!officeProfile) {
    officeProfile = await fs.mkdtemp(path.join(os.tmpdir(), 'agreement-office-'));
    ownedOfficeProfiles.add(officeProfile);
  }
  const profile = officeProfile;
  await fs.mkdir(path.join(profile, 'user'), { recursive: true });
  await fs.writeFile(
    path.join(profile, 'user/registrymodifications.xcu'),
    '<?xml version="1.0"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item><item oor:path="/org.openoffice.Office.Common/Save/Document"><prop oor:name="UpdateDocMode" oor:op="fuse"><value>0</value></prop></item><item oor:path="/org.openoffice.Office.Common/Font/Substitution"><prop oor:name="Replacement" oor:op="fuse"><value>true</value></prop></item><item oor:path="/org.openoffice.Office.Common/Font/Substitution/FontPairs"><node oor:name="0" oor:op="replace"><prop oor:name="ReplaceFont"><value>Latha</value></prop><prop oor:name="SubstituteFont"><value>' +
      font.family +
      '</value></prop><prop oor:name="Always"><value>true</value></prop><prop oor:name="OnScreenOnly"><value>false</value></prop></node></item></oor:items>'
  );
  try {
    await runOffice(
      await converterBinary(),
      [
        '-env:UserInstallation=' + pathToFileURL(profile).href,
        '--headless',
        '--nologo',
        '--nodefault',
        '--norestore',
        '--convert-to',
        'pdf:writer_pdf_Export',
        '--outdir',
        work,
        input,
      ],
      {
        timeoutMs: 120000,
        env: { ...process.env, SAL_DISABLE_OPENCL: '1', SAL_DISABLESKIA: '1' },
      }
    );
    const pdf = await fs.readFile(path.join(work, 'agreement.pdf'));
    if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid converter output');
    return pdf;
  } catch (cause) {
    officeProfile = undefined;
    const failure = unavailable(
      'Native DOCX conversion failed. Configure LibreOffice on the server and run renderer:check.',
      'DOCX_CONVERTER_UNAVAILABLE'
    );
    // Never retain stdout/stderr: Writer can include document contents and private paths.
    failure.diagnostic = {
      code: ['string', 'number'].includes(typeof cause.code) ? cause.code : 'INVALID_OUTPUT',
      signal: cause.signal || null,
      killed: Boolean(cause.killed),
    };
    throw failure;
  } finally {
    if (officeProfile !== profile) {
      // If an OS lock temporarily prevents cleanup, keep ownership for exit cleanup.
      try {
        await fs.rm(profile, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
        ownedOfficeProfiles.delete(profile);
      } catch {}
    }
  }
}
async function render(source, replacements, customerPreview, options) {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'agreement-render-'));
  try {
    const documentPath = source.endsWith('.doc') ? await convertLegacyDoc(source, work) : source;
    const bytes = await fs.readFile(documentPath);
    const { populateAgreement } = require('./populate-docx.cjs');
    const populated = await populateAgreement(bytes, replacements, options);
    const pdf = await nativePdf(populated.docx, work);
    const pages = await rasterizePdf(pdf, customerPreview);
    return { ...populated, pdf, pages };
  } finally {
    if (
      path.resolve(work).startsWith(path.resolve(os.tmpdir()) + path.sep) &&
      path.basename(work).startsWith('agreement-render-')
    )
      await fs.rm(work, { recursive: true, force: true });
  }
}
async function previewDocx(docx) {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'agreement-render-'));
  try {
    return await rasterizePdf(await nativePdf(docx, work));
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
let fontPolicy;
async function tamilFontPolicy() {
  if (fontPolicy) return fontPolicy;
  if (process.platform === 'win32') {
    const directory = path.join(process.env.SystemRoot || 'C:/Windows', 'Fonts');
    for (const [file, family] of [
      ['latha.ttf', 'Latha'],
      ['Nirmala.ttc', 'Nirmala UI'],
    ]) {
      try {
        const bytes = await fs.readFile(path.join(directory, file));
        fontPolicy = {
          family,
          revision: require('node:crypto').createHash('sha256').update(bytes).digest('hex'),
        };
        return fontPolicy;
      } catch {}
    }
  } else {
    try {
      const { stdout } = await promisify(execFile)(
        'fc-match',
        ['-f', '%{family}\n%{file}', 'Noto Sans Tamil'],
        { timeout: 10000, windowsHide: true }
      );
      const [family, file] = stdout.trim().split('\n');
      if (family.includes('Noto Sans Tamil')) {
        const bytes = await fs.readFile(file);
        fontPolicy = {
          family: 'Noto Sans Tamil',
          revision: require('node:crypto').createHash('sha256').update(bytes).digest('hex'),
        };
        return fontPolicy;
      }
    } catch {}
  }
  throw unavailable(
    'Tamil typography is unavailable. Install Latha or Nirmala UI on Windows, or Noto Sans Tamil and fontconfig on Linux.',
    'TAMIL_FONT_UNAVAILABLE'
  );
}
let runtimeVersion;
async function rendererFingerprint() {
  if (runtimeVersion) return runtimeVersion;
  const font = await tamilFontPolicy(),
    binary = await converterBinary();
  let version;
  try {
    version = await fs.readFile(
      path.join(path.dirname(binary), process.platform === 'win32' ? 'version.ini' : 'versionrc')
    );
  } catch {
    try {
      version = (
        await promisify(execFile)(binary, ['--headless', '--version'], {
          timeout: 30000,
          windowsHide: true,
        })
      ).stdout;
    } catch {
      throw unavailable(
        'Configure LibreOffice and run renderer:check.',
        'DOCX_CONVERTER_UNAVAILABLE'
      );
    }
  }
  const english = require('node:crypto').createHash('sha256');
  try {
    if (process.platform === 'win32') {
      for (const name of ['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf'])
        english.update(
          await fs.readFile(path.join(process.env.SystemRoot || 'C:/Windows', 'Fonts', name))
        );
    } else {
      const faces = new Set();
      let selectedFamily;
      for (const style of ['Regular', 'Bold', 'Italic', 'Bold Italic']) {
        const { stdout } = await promisify(execFile)(
          'fc-match',
          ['-f', '%{family}\n%{file}', `Times New Roman:style=${style}`],
          { timeout: 10000, windowsHide: true }
        );
        const [family, file] = stdout.trim().split('\n');
        const approved = family.split(',').map((name) => name.trim());
        const chosen = approved.includes('Times New Roman')
          ? 'Times New Roman'
          : approved.includes('Liberation Serif') ? 'Liberation Serif' : null;
        if (!chosen || (selectedFamily && selectedFamily !== chosen))
          throw new Error('Missing approved English font family');
        selectedFamily = chosen;
        faces.add(file);
        english.update(chosen).update(style).update(await fs.readFile(file));
      }
      if (faces.size !== 4) throw new Error('Missing approved English font face');
    }
  } catch {
    throw unavailable(
      process.platform === 'win32'
        ? 'Install the licensed Times New Roman source font before rendering agreements.'
        : 'Install Times New Roman or the approved Liberation Serif regular, bold, italic and bold italic faces before rendering agreements.',
      'DOCUMENT_FONT_UNAVAILABLE'
    );
  }
  runtimeVersion = require('node:crypto')
    .createHash('sha256')
    .update(await fs.readFile(__filename))
    .update(await fs.readFile(path.join(__dirname, 'office-process.cjs')))
    .update(await fs.readFile(path.join(__dirname, 'office-process.cjs')))
    .update(await fs.readFile(path.join(__dirname, 'populate-docx.cjs')))
    .update(version)
    .update(font.revision)
    .update(english.digest('hex'))
    .update(process.platform)
    .digest('hex');
  return runtimeVersion;
}
async function protectPdf(pdf, customerPreview) {
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext();
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    await page.setContent('<!doctype html><html><body></body></html>');
    return await rasterizeOnPage(page, pdf, customerPreview);
  } finally {
    await browser.close();
  }
}
module.exports = {
  render,
  renderNative: render,
  previewDocx,
  nativePdf,
  converterBinary,
  tamilFontPolicy,
  rendererFingerprint,
  protectPdf,
  rasterizePdf,
  launchBrowser,
  convertLegacyDoc,
};
