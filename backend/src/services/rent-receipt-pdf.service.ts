import { launchBrowser, tamilFontPolicy } from '../../renderer/render-docx.cjs';
import { AppError } from '../utils/AppError';
import { amountWords, money, ReceiptSnapshot } from './rent-receipt.domain';

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export const monthLabel = (month: string, tamil = false) =>
  new Date(month + '-01T00:00:00Z').toLocaleDateString(tamil ? 'ta-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
const dateLabel = (date: string, tamil: boolean) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString(tamil ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

// Version 1 is retained for immutable historical snapshots.
export async function rentReceiptPdf(snapshot: ReceiptSnapshot, month?: string): Promise<Buffer> {
  const receipts = snapshot.receipts.filter((r) => !month || r.month === month);
  if (!receipts.length) throw new AppError('Receipt not found', 404, 'NOT_FOUND');
  const ta = snapshot.language === 'TAMIL';
  const label = (en: string, tamil: string) => (ta ? tamil : en);
  const family =
    ta || /[\u0B80-\u0BFF]/.test(JSON.stringify(snapshot))
      ? (await tamilFontPolicy()).family
      : 'Arial';
  const line = (heading: string, value: string) =>
    value ? `<p><b>${heading}:</b> ${escape(value)}</p>` : '';
  const modeLabels: Record<string, string> = {
    Cash: 'ரொக்கம்',
    UPI: 'UPI',
    'Bank Transfer': 'வங்கி பரிமாற்றம்',
    Cheque: 'காசோலை',
    Other: 'மற்றவை',
  };
  const html = receipts
    .map(
      (r) => `<article>
    <header><h1>${label('RENT RECEIPT', 'வாடகை ரசீது')}</h1><h2>${escape(monthLabel(r.month, ta))}</h2></header>
    <div class="meta">${line(label('Receipt No', 'ரசீது எண்'), r.reference)}${line(label('Payment Date', 'பணம் செலுத்திய தேதி'), dateLabel(r.paymentDate, ta))}</div>
    <section class="amount"><p>${label('Received a sum of', 'பெற்றுக்கொண்ட தொகை')} <strong>${money(r.amount)}</strong></p><p>(${escape(amountWords(r.amount, snapshot.language))})</p></section>
    <section><h3>${label('From', 'செலுத்தியவர்')}</h3>${line(label('Tenant Name', 'வாடகைதாரர் பெயர்'), snapshot.tenantName)}${line(label('Tenant Mobile', 'வாடகைதாரர் கைபேசி'), snapshot.tenantMobile)}</section>
    <section><h3>${label('Towards rent for the period', 'வாடகை காலம்')}</h3><p>${dateLabel(r.start, ta)} ${label('to', 'முதல்')} ${dateLabel(r.end, ta)}${ta ? ' வரை' : ''}</p></section>
    <section><h3>${label('Rented Property Address', 'வாடகை சொத்தின் முகவரி')}</h3><p class="address">${escape(snapshot.propertyAddress)}</p></section>
    <section>${line(label('Rent Amount', 'செலுத்திய வாடகை'), money(r.amount))}${line(label('Payment Mode', 'பணம் செலுத்திய முறை'), ta ? modeLabels[r.mode] : r.mode)}</section>
    <section><h3>${label('Landlord Details', 'உரிமையாளர் விவரங்கள்')}</h3>${line(label('Name', 'பெயர்'), snapshot.ownerName)}${line(label('Mobile', 'கைபேசி'), snapshot.ownerMobile)}${line(label('PAN', 'PAN'), snapshot.ownerPan)}<p class="address"><b>${label('Address', 'முகவரி')}:</b> ${escape(snapshot.ownerAddress)}</p></section>
    <div class="signature"><div>________________________</div><p>${label("Landlord's Signature", 'உரிமையாளர் கையொப்பம்')}</p></div>
    <footer>${label("Based on information supplied by the customer. Obtain the landlord's signature or acknowledgement as proof of payment.", 'வாடிக்கையாளர் வழங்கிய தகவல்களின் அடிப்படையில் உருவாக்கப்பட்டது. பணம் செலுத்தியதற்கான ஆதாரமாக உரிமையாளரின் கையொப்பம் அல்லது ஒப்புதலைப் பெறவும்.')}</footer>
  </article>`,
    )
    .join('');
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({ javaScriptEnabled: false });
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(`<!doctype html><html lang="${ta ? 'ta' : 'en'}"><meta charset="utf-8"><style>
      @page{size:A4;margin:18mm}*{box-sizing:border-box}body{width:174mm;margin:0;background:white;color:#000;font:11pt/1.5 Arial,"${family}",sans-serif}
      article{break-after:page;overflow-wrap:anywhere}article:last-child{break-after:auto}header{text-align:center;border-bottom:1px solid black;padding-bottom:4mm;margin-bottom:5mm}
      h1{font-size:21pt;margin:0 0 2mm;font-weight:700}h2{font-size:13pt;margin:0;font-weight:700}h3{font-size:inherit;margin:0 0 1mm}p{margin:1mm 0}
      section{margin-top:4mm}.meta{font-size:9pt}.amount{padding:3mm 0;border-bottom:1px solid black}.amount strong{font-size:15pt}.address{white-space:pre-wrap}
      .signature{text-align:right;padding-top:14mm}footer{font-size:8pt;margin-top:8mm;border-top:1px solid black;padding-top:3mm}
    </style><body>${html}</body></html>`);
    await page.evaluate('document.fonts.ready');
    // Fit bounded long input without allowing extra pages, clipping or overlap.
    for (const size of [11, 10, 9]) {
      await page.locator('body').evaluate((node, points) => {
        node.style.fontSize = points + 'pt';
      }, size);
      const heights = await page
        .locator('article')
        .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height));
      if (heights.every((h) => h <= 980))
        return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    }
    throw new AppError(
      'Names or addresses are too long to fit a receipt. Shorten the addresses or remove excessive line breaks and try again.',
      400,
      'RECEIPT_TOO_LONG',
      {
        errors: [
          {
            field: 'propertyAddress',
            message: 'Shorten addresses or remove excessive line breaks to fit A4',
          },
          {
            field: 'ownerAddress',
            message: 'Shorten addresses or remove excessive line breaks to fit A4',
          },
        ],
      },
    );
  } finally {
    await browser.close();
  }
}
