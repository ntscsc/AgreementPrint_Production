/**
 * Unit tests for pure logic (no database).
 */

import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { RateLimiter } from '../src/middleware/rate-limit.middleware';
import {
  validateUploadedFile,
  sanitizeFilename,
  contentDisposition,
  generateStorageKey,
} from '../src/utils/file-upload.util';
import { generateTextPdf, wrapText } from '../src/utils/pdf.util';
import { renderTemplate } from '../src/services/agreement-document.service';
import {
  computeRazorpaySignature,
  verifyWebhookSignature,
} from '../src/services/providers/razorpay.gateway';
import { validateHouseRental, validateLease } from '../src/services/agreement-lifecycle.service';
import { durationToMs } from '../src/utils/token.util';
import { isValidStorageKey } from '../src/storage';
import { LocalStorageProvider } from '../src/storage/local-storage.provider';
import { ORDER_TRANSITIONS } from '../src/services/order.service';
import { COMMISSION_TRANSITIONS } from '../src/services/commission.service';
import { toPaise } from '../src/services/pricing.service';
import { PDF_BYTES, PNG_BYTES } from './helpers/factories';
import os from 'os';
import path from 'path';

const multerFile = (name: string, mimetype: string, buffer: Buffer): Express.Multer.File =>
  ({ originalname: name, mimetype, buffer, size: buffer.length }) as Express.Multer.File;

describe('RateLimiter', () => {
  it('allows up to max requests per window then rejects with 429', () => {
    const limiter = new RateLimiter({ name: 't', windowMs: 1000, max: 2 });
    expect(limiter.hit('a', 0)).toBe(1);
    expect(limiter.hit('a', 10)).toBe(0);
    expect(() => limiter.hit('a', 20)).toThrow(
      expect.objectContaining({ statusCode: 429, code: 'RATE_LIMIT_EXCEEDED' }),
    );
    // other keys are independent
    expect(limiter.hit('b', 20)).toBe(1);
    // window reset
    expect(limiter.hit('a', 1001)).toBe(1);
  });
});

describe('Upload validation', () => {
  it('accepts a real PDF and PNG', () => {
    expect(validateUploadedFile(multerFile('a.pdf', 'application/pdf', PDF_BYTES)).mimeType).toBe(
      'application/pdf',
    );
    expect(validateUploadedFile(multerFile('a.PNG', 'image/png', PNG_BYTES)).extension).toBe(
      '.png',
    );
  });

  it('accepts JPEG by signature', () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
    expect(validateUploadedFile(multerFile('a.jpeg', 'image/jpeg', jpg)).extension).toBe('.jpg');
  });

  it('rejects missing, empty, mismatched, disguised and wrong-extension files', () => {
    expect(() => validateUploadedFile(undefined)).toThrow(
      expect.objectContaining({ code: 'FILE_REQUIRED' }),
    );
    expect(() =>
      validateUploadedFile(multerFile('a.pdf', 'application/pdf', Buffer.alloc(0))),
    ).toThrow(expect.objectContaining({ code: 'EMPTY_FILE' }));
    expect(() => validateUploadedFile(multerFile('a.png', 'application/pdf', PDF_BYTES))).toThrow(
      expect.objectContaining({ code: 'FILE_TYPE_MISMATCH' }),
    );
    expect(() =>
      validateUploadedFile(
        multerFile('evil.pdf', 'application/pdf', Buffer.from('MZ\x90\x00 executable')),
      ),
    ).toThrow(expect.objectContaining({ code: 'INVALID_FILE_CONTENT' }));
    expect(() => validateUploadedFile(multerFile('run.exe', 'application/pdf', PDF_BYTES))).toThrow(
      expect.objectContaining({ code: 'INVALID_FILE_EXTENSION' }),
    );
    expect(() => validateUploadedFile(multerFile('a.gif', 'image/gif', PDF_BYTES))).toThrow(
      expect.objectContaining({ code: 'INVALID_FILE_TYPE' }),
    );
  });

  it('sanitizes filenames and never keeps path components', () => {
    expect(sanitizeFilename('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeFilename('..\\..\\win\\x.pdf')).toBe('x.pdf');
    expect(sanitizeFilename('a"b<c>.pdf')).toBe('a_b_c_.pdf');
    expect(sanitizeFilename('')).toBe('document');
    expect(contentDisposition('résumé "x".pdf')).toMatch(
      /^attachment; filename="r_sum_ _x_.pdf"; filename\*=UTF-8''/,
    );
  });

  it('generates random storage keys that pass strict key validation', () => {
    const key = generateStorageKey('.pdf');
    expect(isValidStorageKey(key)).toBe(true);
    expect(isValidStorageKey('../secret.pdf')).toBe(false);
    expect(isValidStorageKey('a/b.pdf')).toBe(false);
  });

  it('local storage refuses path traversal keys', async () => {
    const storage = new LocalStorageProvider(path.join(os.tmpdir(), 'nts-unit-storage'));
    await expect(storage.save('../escape.pdf', PDF_BYTES)).rejects.toMatchObject({
      code: 'INVALID_STORAGE_KEY',
    });
    const key = generateStorageKey('.pdf');
    await storage.save(key, PDF_BYTES);
    expect(await storage.exists(key)).toBe(true);
    expect((await storage.readBuffer(key)).equals(PDF_BYTES)).toBe(true);
    await storage.delete(key);
    expect(await storage.exists(key)).toBe(false);
  });
});

describe('PDF generation', () => {
  it('produces a structurally valid PDF with correct xref offsets', () => {
    const body = Array.from(
      { length: 120 },
      (_, i) => `Line ${i} (with parens) and \\ backslash`,
    ).join('\n');
    const pdf = generateTextPdf({ title: 'Agreement', body, footer: 'REF-1' });
    const text = pdf.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = parseInt(/startxref\n(\d+)/.exec(text)![1], 10);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const offsets = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => parseInt(m[1], 10));
    offsets.forEach((off, i) => expect(text.slice(off).startsWith(`${i + 1} 0 obj`)).toBe(true));
    expect(text).toContain('/Count 3');
  });

  it('wraps long lines', () => {
    const lines = wrapText('word '.repeat(100), 20);
    expect(lines.every((l) => l.length <= 20)).toBe(true);
  });
});

describe('Template rendering', () => {
  it('substitutes known values and blanks missing ones without adding wording', () => {
    const { text, missing } = renderTemplate(
      'Tenant: {{tenantName}}; Rent: {{ monthlyRent }}; X: {{unknown}}',
      {
        tenantName: 'Ravi',
        monthlyRent: '1000.00',
      },
    );
    expect(text).toBe('Tenant: Ravi; Rent: 1000.00; X: __________');
    expect(missing).toEqual(['unknown']);
  });
});

describe('Razorpay signatures', () => {
  it('computes checkout signature as HMAC_SHA256(order_id|payment_id)', () => {
    const expected = crypto.createHmac('sha256', 's').update('order_1|pay_1').digest('hex');
    expect(computeRazorpaySignature('order_1', 'pay_1', 's')).toBe(expected);
  });

  it('verifies webhook signature over the raw body', () => {
    const body = Buffer.from('{"event":"payment.captured"}');
    const sig = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
    expect(verifyWebhookSignature(body, sig, 'whsec')).toBe(true);
    expect(verifyWebhookSignature(body, sig, 'other')).toBe(false);
    expect(verifyWebhookSignature(Buffer.from('{"event":"x"}'), sig, 'whsec')).toBe(false);
    expect(verifyWebhookSignature(body, '', 'whsec')).toBe(false);
  });

  it('converts rupees to integer paise', () => {
    expect(toPaise(new Prisma.Decimal('300.50'))).toBe(30050);
  });
});

describe('Agreement completion validation', () => {
  const base = {
    agreementLanguage: null,
    wordParticulars: null,
    executionPlace: null,
    executionDate: null,
    ownerRelationship: null,
    ownerAge: null,
    tenantRelationship: null,
    tenantAge: null,
    shopName: null,
    premisesUsage: null,
    doorNumber: null,
    street: null,
    locality: null,
    city: null,
    district: null,
    state: null,
    pincode: null,
    ownerParentName: null,
    ownerAddress: null,
    ownerEmail: null,
    tenantParentName: null,
    tenantAddress: null,
    tenantEmail: null,
    rentDueDay: null,
    durationMonths: null,
    electricityResponsibility: null,
    electricityDepositResponsibility: null,
    propertyTaxResponsibility: null,
    noticePeriodMonths: null,
    renewal: null,
    permittedUse: null,
    witness1Name: null,
    witness1Address: null,
    witness2Name: null,
    witness2Address: null,
    reviewConfirmed: null,
    id: 'x',
    agreementId: 'a',
    propertyAddress: 'Addr',
    propertyType: 'flat',
    landlordName: 'L',
    landlordContact: '9876543210',
    tenantName: 'T',
    tenantContact: 'tenant@example.com',
    monthlyRent: new Prisma.Decimal(1000),
    securityDeposit: new Prisma.Decimal(0),
    leasePeriodMonths: 11,
    startDate: new Date('2025-01-01'),
    endDate: new Date('2025-11-30'),
    additionalTerms: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('accepts a complete house rental', () => {
    expect(validateHouseRental(base)).toEqual([]);
  });

  it('returns structured field errors', () => {
    const errors = validateHouseRental({
      ...base,
      tenantContact: '123',
      monthlyRent: new Prisma.Decimal(0),
      endDate: new Date('2024-01-01'),
    });
    const fields = errors.map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['tenantContact', 'monthlyRent', 'endDate']));
  });

  it('detects period / date inconsistency', () => {
    const errors = validateHouseRental({ ...base, leasePeriodMonths: 36 });
    expect(errors.map((e) => e.field)).toContain('leasePeriodMonths');
  });

  it('validates lease period in years against dates', () => {
    const lease = {
      agreementLanguage: null,
    wordParticulars: null,
      executionPlace: null,
      executionDate: null,
      ownerRelationship: null,
      ownerAge: null,
      tenantRelationship: null,
      tenantAge: null,
      shopName: null,
      premisesUsage: null,
      doorNumber: null,
      street: null,
      locality: null,
      city: null,
      district: null,
      state: null,
      pincode: null,
      ownerParentName: null,
      ownerAddress: null,
      ownerEmail: null,
      tenantParentName: null,
      tenantAddress: null,
      tenantEmail: null,
      rentDueDay: null,
      durationMonths: null,
      electricityResponsibility: null,
      electricityDepositResponsibility: null,
      propertyTaxResponsibility: null,
      noticePeriodMonths: null,
      renewal: null,
      permittedUse: null,
      witness1Name: null,
      witness1Address: null,
      witness2Name: null,
      witness2Address: null,
      reviewConfirmed: null,
      id: 'x',
      agreementId: 'a',
      propertyAddress: 'A',
      propertyType: 'land',
      lessorName: 'L',
      lessorContact: '9876543210',
      lesseeName: 'M',
      lesseeContact: '9876543211',
      leaseAmount: new Prisma.Decimal(5),
      securityDeposit: new Prisma.Decimal(1),
      leasePeriodYears: 5,
      startDate: new Date('2024-01-01'),
      endDate: new Date('2028-12-31'),
      additionalTerms: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    expect(validateLease(lease)).toEqual([]);
    expect(validateLease({ ...lease, leasePeriodYears: 2 }).map((e) => e.field)).toContain(
      'leasePeriodYears',
    );
  });
});

describe('Misc', () => {
  it('parses token durations', () => {
    expect(durationToMs('30d', 1)).toBe(30 * 86400000);
    expect(durationToMs('15m', 1)).toBe(900000);
    expect(durationToMs('garbage', 7)).toBe(7);
  });

  it('defines terminal states with no outgoing transitions', () => {
    expect(ORDER_TRANSITIONS.DELIVERED).toEqual([
      'PROCESSING',
      'PRINTED',
      'DISPATCHED',
      'CANCELLED',
    ]);
    expect(ORDER_TRANSITIONS.CANCELLED).toEqual([]);
    expect(ORDER_TRANSITIONS.PENDING_PAYMENT).not.toContain('PAYMENT_CONFIRMED');
    expect(COMMISSION_TRANSITIONS.PAID).toEqual([]);
  });
});
