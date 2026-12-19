import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import {
  createAdmin,
  createCustomer,
  seedReferenceData,
  completeDeliveryPayload,
} from './helpers/factories';
import { isSafeTrackingUrl } from '../src/utils/tracking-url';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const invalid = [
  '',
  'http://courier.example.com/a',
  'javascript:alert(1)',
  'data:text/html,test',
  'file:///C:/test',
  '/tracking/1',
  'https://user:pass@example.com/',
  'https://localhost/',
  'https://foo.local/',
  'https://intranet/',
  'https://127.0.0.1/',
  'https://2130706433/',
  'https://0x7f000001/',
  'https://10.0.0.1/',
  'https://172.16.0.1/',
  'https://192.168.0.1/',
  'https://169.254.169.254/',
  'https://[::1]/',
  'https://[fc00::1]/',
  'https://[::ffff:127.0.0.1]/',
  'https://example.com/%0d%0aX',
  'https://example.com/\nhello',
  'https://example.com\\@localhost',
  'https://example.com/' + 'a'.repeat(2000),
];
describe('Private per-order tracking links', () => {
  let admin: string, owner: string, other: string, orderId: string, secondId: string;
  const saved =
    'https://tracking.example.com/parcel/a%2Fb?token=private-tracking-token&lang=ta#updates';
  const endpoint = () => `/api/v1/admin/orders/${orderId}/tracking-url`;
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    admin = (await createAdmin()).token;
    const c = await createCustomer();
    owner = c.token;
    other = (await createCustomer()).token;
    const type = (await prisma.agreementType.findUniqueOrThrow({ where: { code: 'HOUSE_RENTAL' } }))
      .id;
    for (let i = 0; i < 2; i++) {
      const agreement = await prisma.agreement.create({
        data: {
          customerId: c.customer.id,
          agreementTypeId: type,
          referenceNumber: crypto.randomUUID(),
          status: 'SUBMITTED',
        },
      });
      const { deliveryConfirmed, ...delivery } = completeDeliveryPayload;
      const order = await prisma.order.create({
        data: {
          customerId: c.customer.id,
          agreementId: agreement.id,
          orderNumber: crypto.randomUUID(),
          baseAmount: 200,
          totalAmount: 300,
          courierName: 'Original courier',
          trackingNumber: 'ORIGINAL-NUMBER',
          ...delivery,
          deliveryConfirmedAt: deliveryConfirmed ? new Date() : null,
        },
      });
      if (i === 0) orderId = order.id;
      else secondId = order.id;
    }
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });
  it('supports authenticated HTTPS save/update/exact query and fragment preservation before dispatch, with no fulfillment mutation', async () => {
    const before = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    await request(app).patch(endpoint()).set(auth(admin)).send({ trackingUrl: saved }).expect(200);
    const adminRead = await request(app)
      .get(`/api/v1/admin/orders/${orderId}`)
      .set(auth(admin))
      .expect(200);
    expect(adminRead.body.data.order.trackingUrl).toBe(saved);
    const tracking = await request(app)
      .get(`/api/v1/orders/${orderId}/tracking`)
      .set(auth(owner))
      .expect(200);
    expect(tracking.body.data.tracking.trackingUrl).toBe(saved);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    for (const key of [
      'status',
      'senderName',
      'recipientName',
      'deliveryAddress',
      'courierName',
      'trackingNumber',
      'totalAmount',
    ] as const)
      expect(after[key]).toEqual(before[key]);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: secondId } })).trackingUrl,
    ).toBeNull();
    expect(await prisma.orderStatusHistory.count()).toBe(0);
    const dunzo = 'https://www.dunzo.com/tracking?shipment=ABC123';
    await request(app).patch(endpoint()).set(auth(admin)).send({ trackingUrl: dunzo }).expect(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).trackingUrl).toBe(
      dunzo,
    );
    await request(app).patch(endpoint()).set(auth(admin)).send({ trackingUrl: saved }).expect(200);
  });
  it.each(invalid)('rejects unsafe URL %s and retains previous data', async (trackingUrl) => {
    expect(isSafeTrackingUrl(trackingUrl)).toBe(false);
    await request(app).patch(endpoint()).set(auth(admin)).send({ trackingUrl }).expect(400);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).trackingUrl).toBe(
      saved,
    );
  });
  it('enforces ownership/admin authorization and rejects unrelated field updates', async () => {
    await request(app).patch(endpoint()).send({ trackingUrl: saved }).expect(401);
    await request(app).patch(endpoint()).set(auth(owner)).send({ trackingUrl: saved }).expect(403);
    await request(app).get(`/api/v1/orders/${orderId}/tracking`).set(auth(other)).expect(403);
    await request(app).get(`/api/v1/orders/${orderId}/tracking`).expect(401);
    await request(app)
      .patch(endpoint())
      .set(auth(admin))
      .send({ trackingUrl: saved, status: 'DISPATCHED' })
      .expect(400);
    await request(app)
      .patch('/api/v1/admin/orders/11111111-1111-4111-8111-111111111111/tracking-url')
      .set(auth(admin))
      .send({ trackingUrl: saved })
      .expect(404);
  });
  it('removes only the URL and audits operations without storing token-bearing URLs', async () => {
    await request(app).patch(endpoint()).set(auth(admin)).send({ trackingUrl: null }).expect(200);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(after.trackingUrl).toBeNull();
    expect(after.courierName).toBe('Original courier');
    expect(after.trackingNumber).toBe('ORIGINAL-NUMBER');
    expect(after.senderName).toBe(completeDeliveryPayload.senderName);
    expect(
      (await request(app).get(`/api/v1/orders/${orderId}/tracking`).set(auth(owner)).expect(200))
        .body.data.tracking.trackingUrl,
    ).toBeNull();
    const audit = await prisma.activityLog.findMany({
      where: { entityId: orderId, action: { startsWith: 'TRACKING_URL_' } },
    });
    expect(audit.some((row) => row.action === 'TRACKING_URL_ADDED')).toBe(true);
    expect(audit.some((row) => row.action === 'TRACKING_URL_UPDATED')).toBe(true);
    expect(audit.some((row) => row.action === 'TRACKING_URL_REMOVED')).toBe(true);
    expect(JSON.stringify(audit)).not.toContain('private-tracking-token');
    expect(await prisma.orderStatusHistory.count()).toBe(0);
  });
});
