const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const {
  launchBrowser,
  converterBinary,
  rendererFingerprint,
  tamilFontPolicy,
} = require('./render-docx.cjs');
(async () => {
  const status = {
    chromium: false,
    nativeConverter: false,
    tamilFont: null,
    clientSourceHashes: false,
  };
  try {
    const browser = await launchBrowser();
    await browser.close();
    status.chromium = true;
  } catch {}
  try {
    await rendererFingerprint();
    status.nativeConverter = true;
    status.tamilFont = (await tamilFontPolicy()).family;
    status.converter = await converterBinary();
  } catch (error) {
    status.error = error.code || 'RENDERER_UNAVAILABLE';
  }
  const templates = JSON.parse(
    await fs.readFile(path.join(__dirname, '../config/client-template-map.json'), 'utf8')
  );
  const directory =
    process.env.CLIENT_TEMPLATE_DIR || path.join(__dirname, '../../Agreements_for_website');
  try {
    status.clientSourceHashes = (
      await Promise.all(
        templates.map(
          async (t) =>
            crypto
              .createHash('sha256')
              .update(await fs.readFile(path.join(directory, t.file)))
              .digest('hex') === t.sha256
        )
      )
    ).every(Boolean);
  } catch {}
  console.log(JSON.stringify(status, null, 2));
  process.exitCode =
    status.chromium && status.nativeConverter && status.tamilFont && status.clientSourceHashes
      ? 0
      : 1;
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
