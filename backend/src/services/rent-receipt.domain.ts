import { z } from 'zod';
import { createRequire } from 'module';
const { ToWords } = createRequire(__filename)('to-words') as {
  ToWords: new (options: { localeCode: string; converterOptions: { currency: boolean } }) => {
    convert: (value: number) => string;
  };
};

export const paymentModes = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'] as const;
export const todayIndia = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function validDate(value: string): boolean {
  const parsed = new Date(value + 'T00:00:00Z');
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= '1900-01-01' &&
    value <= '2100-12-31' &&
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
export function paise(value: string): number {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return 0;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
export const decimal = (value: number) =>
  `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
export const money = (value: string) =>
  '₹' +
  new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    paise(value) / 100,
  );
export function periods(start: string, end: string) {
  if (!validDate(start) || !validDate(end) || end < start) return [];
  const first = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
  const last = Number(end.slice(0, 4)) * 12 + Number(end.slice(5, 7)) - 1;
  if (last - first >= 12) return [];
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const year = Math.floor((first + index) / 12),
      month = ((first + index) % 12) + 1;
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const beginning = key + '-01',
      ending = key + '-' + new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      month: key,
      start: start > beginning ? start : beginning,
      end: end < ending ? end : ending,
      partial: start > beginning || end < ending,
    };
  });
}
const text = (limit: number) =>
  z
    .string()
    .max(limit)
    .refine((v) => Boolean(v.trim()), 'This field is required')
    .refine(
      (v) => !Array.from(v).some((c) => c.charCodeAt(0) < 32 && !['\t', '\n', '\r'].includes(c)),
      'Unsupported control character',
    );
const mobile = z
  .string()
  .max(16)
  .refine((v) => !v || /^(?:\+91[ -]?)?[6-9]\d{9}$/.test(v), 'Enter a valid Indian mobile number');
const amount = z
  .string()
  .refine(
    (v) => paise(v) > 0,
    'Enter an amount from ₹0.01 to ₹9,99,99,999.99 with at most two decimals',
  );
const date = z.string().refine(validDate, 'Enter a valid date');
export const receiptSchema = z
  .object({
    requestKey: z.string().uuid(),
    agreementId: z.string().uuid().optional(),
    tenantName: text(200),
    tenantMobile: mobile.default(''),
    ownerName: text(200),
    ownerMobile: mobile.default(''),
    ownerPan: z
      .string()
      .max(10)
      .transform((v) => v.toUpperCase())
      .refine((v) => !v || /^[A-Z]{5}\d{4}[A-Z]$/.test(v), 'Enter a valid PAN format (ABCDE1234F)')
      .default(''),
    ownerAddress: text(1000),
    propertyAddress: text(1000),
    monthlyRent: amount,
    startDate: date,
    endDate: date,
    email: z
      .union([z.literal(''), z.string().email('Enter a valid email address').max(254)])
      .default(''),
    language: z.enum(['ENGLISH', 'TAMIL']),
    confirmation: z.literal(true, {
      error: () => ({
        message: 'Confirm that the selected rent payments have actually been made',
      }),
    }),
    payments: z
      .array(
        z.object({
          month: z.string().regex(/^\d{4}-\d{2}$/),
          confirmed: z.boolean(),
          amount: z.string(),
          paymentDate: z.string(),
          mode: z.enum(paymentModes),
        }),
      )
      .min(1)
      .max(12),
  })
  .superRefine((data, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    const months = periods(data.startDate, data.endDate);
    if (!months.length)
      issue(
        ['endDate'],
        'End date must follow start date and the period must cover at most 12 calendar months',
      );
    const seen = new Set<string>(),
      today = todayIndia();
    if (!data.payments.some((p) => p.confirmed))
      issue(['payments'], 'Confirm at least one actual monthly payment');
    data.payments.forEach((p, i) => {
      const period = months.find((m) => m.month === p.month);
      if (!period || seen.has(p.month))
        issue(['payments', i, 'month'], 'Each month must occur once within the selected period');
      seen.add(p.month);
      if (!p.confirmed) return;
      if (!paise(p.amount))
        issue(['payments', i, 'amount'], 'Enter the actual amount paid with up to two decimals');
      if (!validDate(p.paymentDate) || p.paymentDate > today)
        issue(['payments', i, 'paymentDate'], 'Enter the actual payment date, no later than today');
      if (period && period.start > today)
        issue(['payments', i, 'confirmed'], 'Future rental periods cannot be receipted');
    });
    if (months.some((m) => !seen.has(m.month)))
      issue(['payments'], 'Include a payment row for every selected month');
  });
export type ReceiptInput = z.infer<typeof receiptSchema>;
export type Receipt = ReturnType<typeof periods>[number] &
  ReceiptInput['payments'][number] & { reference: string };
export type ReceiptSnapshot = Omit<ReceiptInput, 'requestKey' | 'payments' | 'agreementId'> & {
  receipts: Receipt[];
};
export function amountWords(value: string, language: 'ENGLISH' | 'TAMIL') {
  return new ToWords({
    localeCode: language === 'TAMIL' ? 'ta-IN' : 'en-IN',
    converterOptions: { currency: true },
  }).convert(paise(value) / 100);
}
