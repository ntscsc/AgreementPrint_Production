import { reviewedCheckout } from './helpers/reviewed-checkout';
import { completeDeliveryPayload } from './helpers/factories';
/**
 * Objectives 10, 24, 28: customized legal upload security, replacement, document access.
 */

import fs from 'fs';
import path from 'path';
import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import config from '../src/config/env';
import { providers } from '../src/services/providers';
import { FakeRazorpayGateway } from './helpers/fakes';
import { resetDatabase } from './helpers/db';
import {
  createAdmin,
  createCustomer,
  seedReferenceData,
  PDF_BYTES,
  PNG_BYTES,
} from './helpers/factories';

describe('Customized legal upload security & document access', () => {
  let tokenA: string;
  let tokenB: string;
  let adminToken: string;
  let agreementId: string;
  let firstDocId: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    tokenA = (await createCustomer()).token;
    tokenB = (await createCustomer()).token;
    adminToken = (await createAdmin()).token;
  });

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  it('rejects disguised, mismatched, empty and oversized files with 4xx (never 500)', async () => {
    const cases: Array<[Buffer, string, string, number, string]> = [
      [
        Buffer.from('MZ\x90\x00 not a pdf'),
        'evil.pdf',
        'application/pdf',
        400,
        'INVALID_FILE_CONTENT',
      ],
      [PDF_BYTES, 'doc.png', 'image/png', 400, 'FILE_TYPE_MISMATCH'],
      [PDF_BYTES, 'script.exe', 'application/pdf', 400, 'INVALID_FILE_EXTENSION'],
      [PDF_BYTES, 'doc.gif', 'image/gif', 400, 'INVALID_FILE_TYPE'],
      [Buffer.alloc(0), 'empty.pdf', 'application/pdf', 400, 'EMPTY_FILE'],
      [
        Buffer.concat([PDF_BYTES, Buffer.alloc(config.upload.maxFileSize)]),
        'big.pdf',
        'application/pdf',
        413,
        'FILE_TOO_LARGE',
      ],
    ];
    for (const [buf, name, type, status, code] of cases) {
      const res = await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set(auth(tokenA))
        .attach('document', buf, { filename: name, contentType: type });
      expect({ name, status: res.status, code: res.body.error?.code }).toEqual({
        name,
        status,
        code,
      });
    }
    expect(await prisma.agreement.count()).toBe(0);
  });

  it('returns 401 (not ECONNRESET) when an unauthenticated client uploads a file', async () => {
    const res = await request(app)
      .post('/api/v1/agreements/customized-legal')
      .attach('document', Buffer.concat([PDF_BYTES, Buffer.alloc(1024 * 1024)]), {
        filename: 'a.pdf',
        contentType: 'application/pdf',
      });
    expect(res.status).toBe(401);
  });

  it('stores an upload under a random key with a sanitized name and no path leakage', async () => {
    const res = await request(app)
      .post('/api/v1/agreements/customized-legal')
      .set(auth(tokenA))
      .field('description', 'My contract')
      .attach('document', PDF_BYTES, {
        filename: '../../etc/contract.pdf',
        contentType: 'application/pdf',
      });
    expect(res.status).toBe(201);
    const src = res.body.data.agreement.customizedDetails.sourceDocument;
    expect(src.originalFilename).toBe('contract.pdf');
    expect(JSON.stringify(res.body)).not.toContain('storagePath');
    agreementId = res.body.data.agreement.id;
    firstDocId = src.id;
    const row = await prisma.document.findUniqueOrThrow({ where: { id: firstDocId } });
    expect(row.storagePath).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(fs.existsSync(path.join(config.upload.dir, row.storagePath))).toBe(true);
  });

  it('replaces the document without orphaning files or records', async () => {
    const old = await prisma.document.findUniqueOrThrow({ where: { id: firstDocId } });
    const res = await request(app)
      .patch(`/api/v1/agreements/customized-legal/${agreementId}`)
      .set(auth(tokenA))
      .attach('document', PNG_BYTES, { filename: 'scan.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    const newDoc = res.body.data.agreement.customizedDetails.sourceDocument;
    expect(newDoc.id).not.toBe(firstDocId);
    expect(newDoc.mimeType).toBe('image/png');

    const oldRow = await prisma.document.findUniqueOrThrow({ where: { id: firstDocId } });
    expect(oldRow.status).toBe('DELETED');
    expect(fs.existsSync(path.join(config.upload.dir, old.storagePath))).toBe(false);
    expect(
      (await request(app).get(`/api/v1/documents/${firstDocId}/download`).set(auth(tokenA))).status,
    ).toBe(404);
    expect(await prisma.document.count({ where: { agreementId, status: 'ACTIVE' } })).toBe(1);
  });

  it('blocks raw customer agreement downloads; authorized admins may download', async () => {
    const details = await prisma.customizedAgreementDetails.findUniqueOrThrow({
      where: { agreementId },
    });
    const docId = details.sourceDocumentId as string;
    const own = await request(app).get(`/api/v1/documents/${docId}/download`).set(auth(tokenA));
    expect(own.status).toBe(403);
    expect(
      (await request(app).get(`/api/v1/documents/${docId}/download`).set(auth(tokenB))).status,
    ).toBe(403);
    expect((await request(app).get(`/api/v1/documents/${docId}/download`)).status).toBe(401);
    expect(
      (await request(app).get(`/api/v1/admin/documents/${docId}/download`).set(auth(adminToken)))
        .status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/v1/admin/documents/${docId}/download`).set(auth(tokenA)))
        .status,
    ).toBe(403);
  });

  it('completes and then blocks modification; preview uses the uploaded source document', async () => {
    await request(app)
      .patch(`/api/v1/agreements/customized-legal/${agreementId}`)
      .set(auth(tokenA))
      .send({ contactMobile: '9876543210' })
      .expect(200);
    await request(app)
      .post(`/api/v1/agreements/customized-legal/${agreementId}/complete`)
      .set(auth(tokenA))
      .expect(200);
    const edit = await request(app)
      .patch(`/api/v1/agreements/customized-legal/${agreementId}`)
      .set(auth(tokenA))
      .attach('document', PDF_BYTES, { filename: 'late.pdf', contentType: 'application/pdf' });
    expect(edit.status).toBe(400);
    expect(edit.body.error.code).toBe('CANNOT_MODIFY_SUBMITTED');

    const preview = await request(app)
      .get(`/api/v1/agreements/${agreementId}/preview`)
      .set(auth(tokenA));
    expect(preview.body.data.preview.mode).toBe('SOURCE_SUBMISSION');
    const pdf = await request(app).post(`/api/v1/agreements/${agreementId}/pdf`).set(auth(tokenA));
    expect(pdf.status).toBe(404);
    expect(preview.body.data.preview.sourceDocument.documentType).toBe('CUSTOMIZED_SOURCE');
    expect(preview.body.data.preview).not.toHaveProperty('pages');
  });

  it('enters the shared order/payment flow without stamp paper, rendering or a template', async () => {
    await prisma.agreementType.update({
      where: { code: 'CUSTOMIZED_LEGAL' },
      data: { serviceFee: 500 },
    });
    await request(app)
      .post(`/api/v1/admin/customized-requests/${agreementId}/quotation`)
      .set(auth(adminToken))
      .send({ expectedVersion: 0, amountPaise: 50000, contacted: true })
      .expect(200);
    const agreement = await prisma.agreement.findUniqueOrThrow({ where: { id: agreementId } });
    expect(agreement.status).toBe('SUBMITTED');
    expect(agreement.templateId).toBeNull();
    expect(agreement.stampPaperOptionId).toBeNull();
    await request(app)
      .put(`/api/v1/agreements/${agreementId}/stamp-paper`)
      .set(auth(tokenA))
      .send({ optionCode: 'STAMP_100' })
      .expect(400);
    const options = await request(app)
      .get('/api/v1/stamp-paper-options?agreementType=CUSTOMIZED_LEGAL')
      .expect(200);
    expect(options.body.data.options).toHaveLength(0);
    const quote = await request(app)
      .get(`/api/v1/agreements/${agreementId}/pricing`)
      .set(auth(tokenA))
      .expect(200);
    expect(quote.body.data.pricing.totalAmount).toBe('500.00');
    expect(quote.body.data.pricing.stampPaper).toBeNull();
    const response = await request(app)
      .post('/api/v1/orders')
      .set(auth(tokenA))
      .send(
        await reviewedCheckout(tokenA, {
          agreementId,
          ...completeDeliveryPayload,
          deliveryAddress: 'Custom document delivery street',
          deliveryCity: 'Chennai',
          deliveryState: 'Tamil Nadu',
          deliveryPincode: '600001',
        }),
      )
      .expect(201);
    const order = response.body.data.order;
    expect(order.agreement.id).toBe(agreementId);
    expect(Number(order.totalAmount)).toBe(550);
    expect(Number(order.stampPaperCost)).toBe(0);
    const originalGateway = providers.getPaymentGateway();
    providers.setPaymentGateway(new FakeRazorpayGateway());
    try {
      const init = await request(app)
        .post('/api/v1/payments/razorpay/order')
        .set(auth(tokenA))
        .send({ orderId: order.id })
        .expect(201);
      expect(init.body.data.checkout.amount).toBe(55000);
      expect(init.body.data.checkout.orderId).toBe(order.id);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
        'PENDING_PAYMENT',
      );
    } finally {
      providers.setPaymentGateway(originalGateway);
    }
    const details = await prisma.customizedAgreementDetails.findUniqueOrThrow({
      where: { agreementId },
    });
    const source = await prisma.document.findUniqueOrThrow({
      where: { id: details.sourceDocumentId! },
    });
    expect(source.orderId).toBe(order.id);
    expect(
      await prisma.document.count({ where: { agreementId, documentType: 'GENERATED_AGREEMENT' } }),
    ).toBe(0);
    await request(app).get(`/api/v1/orders/${order.id}`).set(auth(tokenB)).expect(403);
    await request(app).get(`/api/v1/orders/${order.id}/tracking`).set(auth(tokenA)).expect(200);
    const admin = await request(app)
      .get(`/api/v1/admin/orders/${order.id}`)
      .set(auth(adminToken))
      .expect(200);
    expect(admin.body.data.order.documents.some((d: { id: string }) => d.id === source.id)).toBe(
      true,
    );
    await request(app)
      .get(`/api/v1/admin/documents/${source.id}/download`)
      .set(auth(adminToken))
      .expect(200);
    await request(app).get(`/api/v1/documents/${source.id}/download`).set(auth(tokenA)).expect(403);
  });

  it('does not serve customized endpoints for other agreement types', async () => {
    const house = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set(auth(tokenA))
      .send({});
    const res = await request(app)
      .get(`/api/v1/agreements/customized-legal/${house.body.data.agreement.id}`)
      .set(auth(tokenA));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_AGREEMENT_TYPE');
  });
});
