import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { getStorage } from '../src/storage';
import { createCustomer, seedReferenceData, PDF_BYTES } from './helpers/factories';
import { resetDatabase } from './helpers/db';
import { agreementLifecycle } from '../src/services/agreement-lifecycle.service';

describe('Release audit regressions (real HTTP/database/private storage)', () => {
  let token: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    token = (await createCustomer()).token;
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });
  it('prevents shared or browser caching of authenticated customer data', async () => {
    for (const route of ['/api/v1/customer/profile', '/api/v1/agreements', '/api/v1/orders']) {
      const response = await request(app).get(route).set(auth()).expect(200);
      expect(response.headers['cache-control']).toBe('private, no-store');
    }
  });
  it('serializes concurrent source replacements and retires both superseded files', async () => {
    const created = await request(app)
      .post('/api/v1/agreements/customized-legal')
      .set(auth())
      .attach('document', PDF_BYTES, { filename: 'original.pdf', contentType: 'application/pdf' })
      .expect(201);
    const id = created.body.data.agreement.id;
    // Hold the two real reads until both requests have loaded the same revision.
    // No DB data or service result is mocked; this controls only scheduling.
    const load = agreementLifecycle.loadOwned.bind(agreementLifecycle);
    let reads = 0,
      release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const schedule = jest
      .spyOn(agreementLifecycle, 'loadOwned')
      .mockImplementation(async (...args) => {
        const agreement = await load(...args);
        if (++reads <= 2) {
          if (reads === 2) release();
          await gate;
        }
        return agreement;
      });
    try {
      const updates = await Promise.all(
        ['replacement-A.pdf', 'replacement-B.pdf'].map((name) =>
          request(app)
            .patch(`/api/v1/agreements/customized-legal/${id}`)
            .set(auth())
            .attach('document', PDF_BYTES, { filename: name, contentType: 'application/pdf' }),
        ),
      );
      expect(updates.map((r) => r.status)).toEqual([200, 200]);
    } finally {
      schedule.mockRestore();
    }
    const docs = await prisma.document.findMany({ where: { agreementId: id } });
    expect(docs).toHaveLength(3);
    expect(docs.filter((d) => d.status === 'ACTIVE')).toHaveLength(1);
    const details = await prisma.customizedAgreementDetails.findUniqueOrThrow({
      where: { agreementId: id },
    });
    for (const doc of docs) {
      expect(doc.status === 'ACTIVE').toBe(doc.id === details.sourceDocumentId);
      expect(await getStorage().exists(doc.storagePath)).toBe(doc.status === 'ACTIVE');
    }
  });
  it.each([
    ['house-rental', 'monthlyRent'],
    ['lease', 'leaseAmount'],
    ['shop-rental', 'monthlyRent'],
  ])(
    'rejects overflowing and overprecise %s financial values before database writes',
    async (type, field) => {
      for (const value of [100000000, 15000.001]) {
        const response = await request(app)
          .post('/api/v1/agreements/' + type)
          .set(auth())
          .send({ [field]: value })
          .expect(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
      }
    },
  );
});
