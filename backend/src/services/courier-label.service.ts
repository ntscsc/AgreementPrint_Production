import { hasFixedSender } from '../config/fixed-sender';
import prisma from '../config/database';
import { AppError, NotFoundError } from '../utils/AppError';
import { launchBrowser, tamilFontPolicy } from '../../renderer/render-docx.cjs';

export const senderKeys = [
  'senderName',
  'senderMobile',
  'senderAddress',
  'senderCity',
  'senderState',
  'senderPincode',
] as const;

export async function courierLabel(orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new NotFoundError('Order not found');
  const required = [
    ...(hasFixedSender(order) ? ['senderName', 'senderAddress'] as const : senderKeys),
    'recipientName',
    'recipientMobile',
    'deliveryAddress',
    'deliveryCity',
    'deliveryState',
    'deliveryPincode',
  ] as const;
  const missing = required.filter((key) => !order[key]?.trim());
  if (missing.length)
    throw new AppError(
      'Complete the missing courier address fields: ' + missing.join(', '),
      409,
      'INCOMPLETE_COURIER_ADDRESS',
      { errors: missing.map((field) => ({ field, message: 'Required for courier label' })) },
    );
  const text = required.map((key) => order[key]).join('');
  // Verify a local Tamil font before printing instead of silently producing missing glyphs.
  const family = /[\u0B80-\u0BFF]/.test(text) ? (await tamilFontPolicy()).family : 'Arial';
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext();
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      @page{size:A4;margin:18mm}
      *{box-sizing:border-box}body{margin:0;color:#000;background:#fff;font:12pt/1.5 Arial,sans-serif}
      section{width:160mm;max-width:100%;border:0.75pt solid #000;padding:7mm}
      h2{font:700 15pt/1.3 Arial,sans-serif;margin:0 0 3mm}
      p{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
      .name{font-weight:700;margin-bottom:1mm}#to{font-size:14pt;line-height:1.55}
      hr{margin:6mm 0;border:0;border-top:0.5pt solid #000}
    </style></head><body><section><article id="from"><h2>FROM:</h2><p class="name"></p><p class="address"></p></article>
    <hr><article id="to"><h2>TO:</h2><p class="name"></p><p class="address"></p></article></section></body></html>`);
    await page.locator('body').evaluate((body, font) => {
      body.style.fontFamily = `Arial,"${font}",sans-serif`;
    }, family);
    const printable = (value: string | null) => {
      const lines = (value || '')
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      return lines.length > 6 ? lines.join(' ') : lines.join('\n');
    };
    for (const [id, name, address] of [
      [
        'from',
        order.senderName,
        hasFixedSender(order) ? order.senderAddress : [
          order.senderAddress,
          `${order.senderCity}, ${order.senderState} - ${order.senderPincode}`,
          `Mobile: ${order.senderMobile}`,
        ].join('\n'),
      ],
      [
        'to',
        order.recipientName,
        [
          order.deliveryAddress,
          `${order.deliveryCity}, ${order.deliveryState} - ${order.deliveryPincode}`,
          `Mobile: ${order.recipientMobile}`,
        ].join('\n'),
      ],
    ]) {
      // textContent prevents customer-provided text from becoming HTML or script.
      await page.locator(`#${id} .name`).evaluate((node, value) => {
        node.textContent = value;
      }, printable(name));
      await page.locator(`#${id} .address`).evaluate((node, value) => {
        node.textContent = value;
      }, printable(address));
    }
    await page.evaluate('document.fonts.ready');
    // Bounded input can still contain many explicit line breaks. Fit long labels on A4
    // without clipping, while retaining readable type for ordinary addresses.
    for (const size of [12, 11, 10]) {
      await page.locator('section').evaluate((node, points) => {
        node.style.fontSize = points + 'pt';
      }, size);
      await page.locator('#to').evaluate((node, points) => {
        node.style.fontSize = points + 2 + 'pt';
      }, size);
      const height = await page
        .locator('section')
        .evaluate((node) => node.getBoundingClientRect().height);
      if (height <= (261 * 96) / 25.4) break;
    }
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
    return {
      pdf,
      filename: `Courier_Label_${order.orderNumber.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`,
    };
  } finally {
    await browser.close();
  }
}
