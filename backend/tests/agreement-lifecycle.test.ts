/**
 * Objectives 11, 12, 13, 20: draft/progress, review & validation, preview & PDF, history.
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import { createCustomer, seedReferenceData, completeHouseRentalPayload } from './helpers/factories';

describe('Agreement lifecycle, validation, preview & PDF', () => {
  let tokenA: string;
  let tokenB: string;
  let draftId: string;
  let submittedId: string;

  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    tokenA = (await createCustomer()).token;
    tokenB = (await createCustomer()).token;
  });

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  it('saves a partial draft and continues later', async () => {
    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ propertyAddress: 'Partial address' });
    expect(created.status).toBe(201);
    draftId = created.body.data.agreement.id;

    const patched = await request(app)
      .patch(`/api/v1/agreements/house-rental/${draftId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ tenantName: 'Later Tenant' });
    expect(patched.status).toBe(200);
    expect(patched.body.data.agreement.houseRentalDetails.propertyAddress).toBe('Partial address');
    expect(patched.body.data.agreement.houseRentalDetails.tenantName).toBe('Later Tenant');
  });

  it('returns structured validation errors without changing state', async () => {
    const res = await request(app)
      .post(`/api/v1/agreements/${draftId}/validate`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body.data.valid).toBe(false);
    expect(res.body.data.status).toBe('DRAFT');
    const fields = res.body.data.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['landlordName', 'monthlyRent', 'startDate']));
  });

  it('rejects completion of an incomplete agreement with field errors', async () => {
    const res = await request(app)
      .post(`/api/v1/agreements/house-rental/${draftId}/complete`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCOMPLETE_AGREEMENT');
    expect(Array.isArray(res.body.error.details.errors)).toBe(true);
  });

  it('rejects invalid contact formats at completion', async () => {
    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...completeHouseRentalPayload, tenantContact: '12345' });
    const res = await request(app)
      .post(`/api/v1/agreements/house-rental/${created.body.data.agreement.id}/complete`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(400);
    expect(res.body.error.details.errors.map((e: { field: string }) => e.field)).toContain(
      'tenantContact'
    );
  });

  it('completes a valid agreement and makes it immutable', async () => {
    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(completeHouseRentalPayload);
    submittedId = created.body.data.agreement.id;

    const done = await request(app)
      .post(`/api/v1/agreements/house-rental/${submittedId}/complete`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(done.status).toBe(200);
    expect(done.body.data.agreement.status).toBe('SUBMITTED');

    const again = await request(app)
      .post(`/api/v1/agreements/house-rental/${submittedId}/complete`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(again.status).toBe(400);

    const edit = await request(app)
      .patch(`/api/v1/agreements/house-rental/${submittedId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ tenantName: 'Changed' });
    expect(edit.status).toBe(400);
    expect(edit.body.error.code).toBe('CANNOT_MODIFY_SUBMITTED');

    // No order or payment was created by completion
    expect(await prisma.order.count({ where: { agreementId: submittedId } })).toBe(0);
  });

  it('rejects type confusion (lease endpoint on a house rental agreement)', async () => {
    const res = await request(app)
      .get(`/api/v1/agreements/lease/${submittedId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_AGREEMENT_TYPE');
  });

  it('lists only the customer own agreements with pagination', async () => {
    const mine = await request(app)
      .get('/api/v1/agreements?limit=2')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(mine.status).toBe(200);
    expect(mine.body.data.agreements.length).toBe(2);
    expect(mine.body.data.pagination.total).toBe(3);

    const other = await request(app)
      .get('/api/v1/agreements')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(other.body.data.pagination.total).toBe(0);

    const idor = await request(app)
      .get(`/api/v1/agreements/${submittedId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(idor.status).toBe(403);
  });

  it('requires stamp selection before rendering and exposes no customer PDF action', async () => {
    const preview = await request(app)
      .get(`/api/v1/agreements/${submittedId}/preview`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(preview.status).toBe(200);
    expect(preview.body.data.preview.mode).toBe('STAMP_SELECTION_REQUIRED');
    const pdf = await request(app)
      .post(`/api/v1/agreements/${submittedId}/pdf`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(pdf.status).toBe(404);
  });

  it('blocks generated-document downloads for customers while retaining template version locking', async () => {
    const type = await prisma.agreementType.findUniqueOrThrow({ where: { code: 'HOUSE_RENTAL' } });
    const template = await prisma.agreementTemplate.create({
      data: {
        agreementTypeId: type.id,
        name: 'Approved House Template',
        version: '1.0',
        isActive: true,
        isDefault: true,
        content: 'Tenant: {{tenantName}}\nLandlord: {{landlordName}}\nRent: {{monthlyRent}}',
      },
    });
    const doc = await prisma.document.create({
      data: {
        agreementId: submittedId,
        documentType: 'GENERATED_AGREEMENT',
        originalFilename: 'test.pdf',
        storagePath: 'test-only.pdf',
        mimeType: 'application/pdf',
        fileSize: 10,
      },
    });
    const download = await request(app)
      .get(`/api/v1/documents/${doc.id}/download`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(download.status).toBe(403);
    const forbidden = await request(app)
      .get(`/api/v1/documents/${doc.id}/download`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(forbidden.status).toBe(403);

    // Template version used by an agreement becomes immutable
    const lockedAgreementId = (
      await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(completeHouseRentalPayload)
    ).body.data.agreement.id;
    await request(app)
      .post(`/api/v1/agreements/house-rental/${lockedAgreementId}/complete`)
      .set('Authorization', `Bearer ${tokenA}`);
    const locked = await prisma.agreement.findUniqueOrThrow({ where: { id: lockedAgreementId } });
    expect(locked.templateId).toBe(template.id);
  });
});
