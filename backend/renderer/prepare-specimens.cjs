// Offline build utility. Originals stay private; output markings are baked into pixels.
const fs = require('node:fs/promises');
const path = require('node:path');
const { launchBrowser } = require('./render-docx.cjs');
(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await fs.mkdir(path.join(__dirname, 'specimens'), { recursive: true });
    for (const [value, source] of [[100, '100rs_stamp.jpeg'], [200, '200rs_stamp.jpg']]) {
      const bytes = await fs.readFile(path.resolve(__dirname, '../..', source));
      const output = await page.evaluate(async base64 => {
        const img = new Image();
        img.src = 'data:image/jpeg;base64,' + base64;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(640, img.width);
        canvas.height = Math.round(img.height * canvas.width / img.width);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const band = canvas.height * 0.20;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fillRect(0, (canvas.height - band) / 2, canvas.width, band);
        ctx.fillStyle = '#782c39';
        ctx.font = `bold ${canvas.width * 0.047}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SPECIMEN – PREVIEW ONLY', canvas.width / 2, canvas.height / 2);
        return canvas.toDataURL('image/png').split(',')[1];
      }, bytes.toString('base64'));
      await fs.writeFile(path.join(__dirname, 'specimens', `${value}.png`), Buffer.from(output, 'base64'));
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
