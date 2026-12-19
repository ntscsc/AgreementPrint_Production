import { randomUUID } from 'crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import config from '../src/config/env';
import {
  amountWords,
  decimal,
  paise,
  periods,
  receiptSchema,
  validDate,
} from '../src/services/rent-receipt.domain';

const input = (startDate = '2026-04-01', endDate = '2026-09-30') => ({
  requestKey: randomUUID(),
  tenantName: 'Receipt Test Tenant',
  tenantMobile: '',
  ownerName: 'Receipt Test Landlord',
  ownerMobile: '',
  ownerPan: '',
  ownerAddress: '14 Owner Street\nChennai 600042',
  propertyAddress: '20 Rental Street\nChennai 600042',
  monthlyRent: '15000.00',
  startDate,
  endDate,
  email: '',
  language: 'ENGLISH' as const,
  confirmation: true as const,
  payments: periods(startDate, endDate).map((m) => ({
    month: m.month,
    confirmed: true,
    amount: '15000.00',
    paymentDate: m.start,
    mode: 'UPI' as const,
  })),
});

describe('Rent receipt calendar, validation and currency', () => {
  it('handles single month, six months, twelve months, cross-year and leap years', () => {
    expect(periods('2026-04-12', '2026-04-20')).toEqual([
      { month: '2026-04', start: '2026-04-12', end: '2026-04-20', partial: true },
    ]);
    expect(periods('2026-04-01', '2026-09-30')).toHaveLength(6);
    expect(periods('2025-12-01', '2026-11-30')).toHaveLength(12);
    expect(periods('2025-12-01', '2026-02-28').map((m) => m.month)).toEqual([
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
    expect(periods('2024-02-01', '2024-03-31')[0].end).toBe('2024-02-29');
    expect(periods('2026-01-01', '2027-01-01')).toEqual([]);
    expect(periods('2026-03-02', '2026-03-01')).toEqual([]);
    for (const value of ['2026-02-29', '2026-99-99', '2026-02-30', 'not-a-date'])
      expect(validDate(value)).toBe(false);
  });
  it('uses paise arithmetic and bilingual currency words', () => {
    expect(paise('0.10') + paise('0.20')).toBe(30);
    expect(decimal(1500029)).toBe('15000.29');
    for (const value of ['-1', '0', '1e3', 'NaN', '1.234', '100000000', 'Infinity'])
      expect(paise(value)).toBe(0);
    expect(amountWords('15000.25', 'ENGLISH')).toContain('Twenty Five Paise');
    expect(amountWords('15000.25', 'TAMIL')).toContain('பைசா');
  });
  it('allows omitted PAN/email/mobile and normalizes PAN', () => {
    expect(receiptSchema.parse(input()).ownerPan).toBe('');
    expect(receiptSchema.parse({ ...input(), ownerPan: 'abcde1234f' }).ownerPan).toBe('ABCDE1234F');
  });
  it.each([
    'tenantName',
    'ownerName',
    'ownerAddress',
    'propertyAddress',
    'monthlyRent',
    'startDate',
    'endDate',
  ])('rejects invalid required %s', (field) => {
    const result = receiptSchema.safeParse({ ...input(), [field]: '' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((i) => i.path[0] === field)).toBe(true);
  });
  it('rejects invalid optional fields, missing dates, duplicate months and future/unconfirmed payments', () => {
    const base = input();
    for (const extra of [
      { ownerPan: 'invalid' },
      { tenantMobile: '123' },
      { ownerMobile: '123' },
      { email: 'invalid' },
      { confirmation: false },
      { payments: base.payments.map((p) => ({ ...p, confirmed: false })) },
      { payments: base.payments.map((p) => ({ ...p, paymentDate: '' })) },
      { payments: base.payments.map((p) => ({ ...p, paymentDate: '2099-01-01' })) },
      { payments: [base.payments[0], ...base.payments.slice(0, 5)] },
      { payments: base.payments.slice(0, 5) },
    ])
      expect(receiptSchema.safeParse({ ...base, ...extra }).success).toBe(false);
    expect(receiptSchema.safeParse(input('2099-01-01', '2099-01-31')).success).toBe(false);
  });
});

describe('Authenticated rent receipt persistence and downloads', () => {
  let customerId: string,
    otherId: string,
    token: string,
    otherToken: string,
    batchId: string,
    agreementId: string,
    agreementTypeId: string;
  beforeAll(async () => {
    const customer = await prisma.customer.create({
      data: { username: `rr_${randomUUID().slice(0, 8)}`, fullName: 'Rent Receipt Verification' },
    });
    const other = await prisma.customer.create({
      data: {
        googleId: `rr_google_${randomUUID()}`,
        email: 'receipt-test@example.invalid',
        fullName: 'Google Receipt Verification',
      },
    });
    customerId = customer.id;
    otherId = other.id;
    token = jwt.sign({ customerId, type: 'access', role: 'customer' }, config.jwtSecret);
    otherToken = jwt.sign(
      { customerId: otherId, type: 'access', role: 'customer' },
      config.jwtSecret,
    );
    const type = await prisma.agreementType.upsert({
      where: { code: 'HOUSE_RENTAL' },
      update: {},
      create: { code: 'HOUSE_RENTAL', name: 'House Rental', displayOrder: 1 },
    });
    agreementTypeId = type.id;
    const agreement = await prisma.agreement.create({
      data: {
        customerId,
        agreementTypeId,
        referenceNumber: `RR-TEST-${randomUUID()}`,
        houseRentalDetails: {
          create: {
            tenantName: 'Original Tenant',
            landlordName: 'Original Owner',
            ownerAddress: 'Original Owner Address',
            propertyAddress: 'Original Rental Address',
            monthlyRent: '12000',
          },
        },
      },
    });
    agreementId = agreement.id;
  });
  afterAll(async () => {
    if (customerId && otherId) {
      await prisma.rentReceiptBatch.deleteMany({
        where: { customerId: { in: [customerId, otherId] } },
      });
      await prisma.houseRentalAgreementDetails.deleteMany({ where: { agreementId } });
      await prisma.agreement.deleteMany({ where: { id: agreementId } });
      await prisma.customer.deleteMany({ where: { id: { in: [customerId, otherId] } } });
    }
    await prisma.$disconnect();
  });
  it('requires authentication and returns field-specific errors', async () => {
    expect((await request(app).get('/api/v1/rent-receipts')).status).toBe(401);
    const invalid = await request(app)
      .post('/api/v1/rent-receipts')
      .auth(token, { type: 'bearer' })
      .send({ ...input(), ownerPan: 'bad' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'ownerPan' })]),
    );
  });
  it('generates six receipts without an order and idempotently persists the snapshot', async () => {
    const ordersBefore = await prisma.order.count({ where: { customerId } });
    const data = input();
    const result = await request(app)
      .post('/api/v1/rent-receipts')
      .auth(token, { type: 'bearer' })
      .send(data);
    expect(result.status).toBe(201);
    const batch = result.body.data.batch;
    batchId = batch.id;
    expect(batch.receiptCount).toBe(6);
    expect(batch.totalPaid).toBe('90000');
    expect(
      new Set(batch.snapshot.receipts.map((r: { reference: string }) => r.reference)).size,
    ).toBe(6);
    const repeated = await request(app)
      .post('/api/v1/rent-receipts')
      .auth(token, { type: 'bearer' })
      .send(data);
    expect(repeated.body.data.batch.id).toBe(batchId);
    expect(await prisma.rentReceiptBatch.count({ where: { customerId } })).toBe(1);
    expect(await prisma.order.count({ where: { customerId } })).toBe(ordersBefore);
  });
  it('enforces history, preview, download and agreement ownership', async () => {
    for (const path of [`/${batchId}/pdf`, `/${batchId}/preview`])
      expect(
        (
          await request(app)
            .get('/api/v1/rent-receipts' + path)
            .auth(otherToken, { type: 'bearer' })
        ).status,
      ).toBe(404);
    expect(
      (await request(app).get('/api/v1/rent-receipts').auth(otherToken, { type: 'bearer' })).body
        .data.total,
    ).toBe(0);
    const forbidden = await request(app)
      .post('/api/v1/rent-receipts')
      .auth(otherToken, { type: 'bearer' })
      .send({ ...input(), agreementId });
    expect(forbidden.status).toBe(404);
    const agreements = await request(app)
      .get('/api/v1/rent-receipts/agreements')
      .auth(token, { type: 'bearer' });
    expect(agreements.body.data.agreements[0]).toMatchObject({
      id: agreementId,
      tenantName: 'Original Tenant',
      monthlyRent: '12000.00',
    });
    expect(
      (
        await request(app)
          .get('/api/v1/rent-receipts/agreements')
          .auth(otherToken, { type: 'bearer' })
      ).body.data.agreements,
    ).toEqual([]);
  });
  it('downloads real combined/individual PDFs without duplicating history', async () => {
    for (const suffix of ['', '?month=2026-04', '']) {
      const pdf = await request(app)
        .get(`/api/v1/rent-receipts/${batchId}/pdf${suffix}`)
        .auth(token, { type: 'bearer' });
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect(pdf.headers['content-disposition']).toContain('attachment; filename="Rent_Receipt');
      expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    }
    expect(await prisma.rentReceiptBatch.count({ where: { customerId } })).toBe(1);
    expect(
      (
        await request(app)
          .get(`/api/v1/rent-receipts/${batchId}/pdf?month=2025-01`)
          .auth(token, { type: 'bearer' })
      ).status,
    ).toBe(404);
  });
  it('uses actual partial payment, excludes unconfirmed months, and preserves original agreements', async () => {
    const data = input('2026-04-12', '2026-05-20');
    data.payments[0].amount = '8000.29';
    data.payments[1].confirmed = false;
    const result = await request(app)
      .post('/api/v1/rent-receipts')
      .auth(token, { type: 'bearer' })
      .send({ ...data, agreementId });
    expect(result.status).toBe(201);
    expect(result.body.data.batch.receiptCount).toBe(1);
    expect(result.body.data.batch.totalPaid).toBe('8000.29');
    expect(result.body.data.batch.snapshot.receipts[0]).toMatchObject({
      start: '2026-04-12',
      end: '2026-04-30',
      amount: '8000.29',
    });
    expect(
      (await prisma.houseRentalAgreementDetails.findUniqueOrThrow({ where: { agreementId } }))
        .tenantName,
    ).toBe('Original Tenant');
  });
  it('generates twelve cross-year receipts and Tamil mixed text for a Google customer', async () => {
    const twelve = await request(app)
      .post('/api/v1/rent-receipts')
      .auth(token, { type: 'bearer' })
      .send(input('2025-12-01', '2026-11-30'));
    expect(twelve.status).toBe(201);
    expect(twelve.body.data.batch.receiptCount).toBe(12);
    const tamil = await request(app)
      .post('/api/v1/rent-receipts')
      .auth(otherToken, { type: 'bearer' })
      .send({
        ...input('2024-02-01', '2024-02-29'),
        language: 'TAMIL',
        tenantName: 'மாதேஷ் R',
        propertyAddress: 'எண் 14, MGR Nagar, சென்னை 600042',
      });
    expect(tamil.status).toBe(201);
    expect(tamil.body.data.batch.snapshot.receipts[0].end).toBe('2024-02-29');
  });
});
