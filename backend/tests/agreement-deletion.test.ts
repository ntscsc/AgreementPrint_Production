import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import { createCustomer, seedReferenceData } from './helpers/factories';
import { cleanupDeletedAgreementFiles } from '../src/services/agreement-cleanup.service';
import { getStorage, setStorage } from '../src/storage';

describe('Customer permanent agreement deletion', () => {
  let owner: Awaited<ReturnType<typeof createCustomer>>;
  let other: Awaited<ReturnType<typeof createCustomer>>;
  const auth = (token: string) => ({ Authorization: 'Bearer ' + token });
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    await prisma.agreementType.create({ data: { code: 'SHOP_LEASE', name: 'Shop Lease' } });
    owner = await createCustomer(); other = await createCustomer();
  });
  afterAll(async () => { await resetDatabase(); await prisma.$disconnect(); });
  const create = async (code = 'HOUSE_RENTAL') => {
    const type = await prisma.agreementType.findUniqueOrThrow({ where: { code } });
    return prisma.agreement.create({ data: {
      customerId: owner.customer.id, agreementTypeId: type.id, referenceNumber: 'DELETE-' + crypto.randomUUID(),
    } });
  };
  it.each(['HOUSE_RENTAL', 'LEASE', 'SHOP_RENTAL', 'SHOP_LEASE', 'CUSTOMIZED_LEGAL'])('permanently deletes owned %s and rejects duplicate deletion', async code => {
    const a = await create(code);
    const url = '/api/v1/agreements/' + a.id;
    await request(app).delete(url).expect(401);
    await request(app).delete(url).set(auth(other.token)).expect(404);
    await request(app).delete(url).set(auth(owner.token)).expect(200);
    expect(await prisma.agreement.findUnique({ where: { id: a.id } })).toBeNull();
    await request(app).delete(url).set(auth(owner.token)).expect(404);
  });
  it('cascades only owned particulars and retries failed private file cleanup', async () => {
    const a = await create('CUSTOMIZED_LEGAL');
    const doc = await prisma.document.create({ data: {
      agreementId: a.id, documentType: 'CUSTOMIZED_SOURCE', storagePath: 'deletion-test.pdf',
      originalFilename: 'test.pdf', mimeType: 'application/pdf', fileSize: 10,
    } });
    await prisma.customizedAgreementDetails.create({ data: { agreementId: a.id, sourceDocumentId: doc.id } });
    const original = getStorage();
    const remove = jest.fn().mockRejectedValueOnce(new Error('temporary storage outage')).mockResolvedValue(undefined);
    setStorage({ ...original, delete: remove } as typeof original);
    try {
      await request(app).delete('/api/v1/agreements/' + a.id).set(auth(owner.token)).expect(200);
      expect(await prisma.customizedAgreementDetails.count({ where: { agreementId: a.id } })).toBe(0);
      expect((await prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).storagePath).toBe('deletion-test.pdf');
      await cleanupDeletedAgreementFiles();
      expect((await prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).storagePath).toBe('');
    } finally { setStorage(original); }
  });
  it('rejects any associated order, including an unpaid order', async () => {
    const a = await create();
    await prisma.order.create({ data: {
      agreementId: a.id, customerId: owner.customer.id, orderNumber: 'DELETE-PROTECTED',
      baseAmount: 100, stampPaperCost: 100, totalAmount: 200, currency: 'INR',
    } });
    await request(app).delete('/api/v1/agreements/' + a.id).set(auth(owner.token)).expect(409);
    expect(await prisma.agreement.findUnique({ where: { id: a.id } })).not.toBeNull();
    await prisma.order.update({ where: { agreementId: a.id }, data: {
      paidAt: new Date(), status: 'PAYMENT_CONFIRMED',
    } });
    await request(app).delete('/api/v1/agreements/' + a.id).set(auth(owner.token)).expect(409);
  });
  it('waits for a concurrent checkout lock and protects the newly committed order', async () => {
    const a = await create();
    let begin!: () => void, release!: () => void;
    const locked = new Promise<void>((resolve) => { begin = resolve; });
    const released = new Promise<void>((resolve) => { release = resolve; });
    const checkout = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${a.id} FOR UPDATE`;
      begin();
      await released;
      await tx.order.create({ data: {
        agreementId: a.id, customerId: owner.customer.id, orderNumber: 'CONCURRENT-DELETE-PROTECTED',
        baseAmount: 100, stampPaperCost: 100, totalAmount: 200, currency: 'INR',
      } });
    });
    await locked;
    const deletion = request(app).delete('/api/v1/agreements/' + a.id).set(auth(owner.token)).then((response) => response);
    release();
    await checkout;
    expect((await deletion).status).toBe(409);
    expect(await prisma.agreement.findUnique({ where: { id: a.id } })).not.toBeNull();
  });
});
