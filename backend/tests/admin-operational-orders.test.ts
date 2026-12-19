import { reviewedCheckout } from './helpers/reviewed-checkout';
import { completeDeliveryPayload } from './helpers/factories';
import { hashPassword } from '../src/utils/password.util';
/** Isolated database fixtures test queue semantics; no gateway charge or payout is represented as real. */
import request from 'supertest';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import { createAdmin, createCustomer, seedReferenceData } from './helpers/factories';

describe('Admin paid queue and fulfillment', () => {
  let admin: string,
    customer: string,
    other: string,
    customerId: string,
    typeId: string,
    brokerId: string;
  const paidIds: string[] = [];
  let unpaidId: string;
  let unpaidFixtureIndex = 200;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function fixture(
    index: number,
    status: OrderStatus,
    paymentStatus: PaymentStatus,
    paid: boolean,
  ) {
    const agreement = await prisma.agreement.create({
      data: {
        customerId,
        agreementTypeId: typeId,
        referenceNumber: `TEST-ADMIN-QUEUE-${index}`,
        status: 'SUBMITTED',
      },
    });
    return prisma.order.create({
      data: {
        orderNumber: `TEST-ADMIN-ORDER-${index}`,
        agreementId: agreement.id,
        customerId,
        brokerId,
        referralCode: 'QUEUE_AGENT',
        status,
        baseAmount: 250,
        totalAmount: 350,
        stampPaperCost: 100,
        paidAt: paid ? new Date() : null,
        payments: { create: { amount: 350, status: paymentStatus } },
      },
    });
  }
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData({ serviceFee: 250 });
    admin = (await createAdmin()).token;
    const c = await createCustomer();
    customer = c.token;
    customerId = c.customer.id;
    other = (await createCustomer()).token;
    typeId = (await prisma.agreementType.findUniqueOrThrow({ where: { code: 'HOUSE_RENTAL' } })).id;
    brokerId = (
      await prisma.broker.create({
        data: { name: 'Queue Test Broker', mobile: '+919876543210', agentCode: 'QUEUE_AGENT' },
      })
    ).id;
    for (const [i, status] of (
      [
        'PAYMENT_CONFIRMED',
        'PROCESSING',
        'PRINTED',
        'DISPATCHED',
        'DELIVERED',
        'CANCELLED',
      ] as OrderStatus[]
    ).entries())
      paidIds.push((await fixture(i, status, 'COMPLETED', true)).id);
    unpaidId = (await fixture(10, 'PENDING_PAYMENT', 'PENDING', false)).id;
    await fixture(11, 'PENDING_PAYMENT', 'FAILED', false);
    await fixture(12, 'PENDING_PAYMENT', 'PROCESSING', false);
    await fixture(13, 'PENDING_PAYMENT', 'COMPLETED', false); // stale capture: order not financially confirmed
    await fixture(14, 'PAYMENT_CONFIRMED', 'FAILED', true); // timestamp alone must not qualify
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });
  it('requires completed payment and confirmed order payment, regardless of fulfillment state', async () => {
    const r = await request(app).get('/api/v1/admin/orders?limit=100').set(auth(admin)).expect(200);
    expect(r.body.data.orders.map((o: { id: string }) => o.id).sort()).toEqual([...paidIds].sort());
    expect(r.body.data.pagination.total).toBe(6);
    const pending = await request(app)
      .get('/api/v1/admin/orders?status=PENDING_PAYMENT')
      .set(auth(admin))
      .expect(200);
    expect(pending.body.data.orders).toHaveLength(0);
  });
  it('preserves order/customer/referral search and broker filters without leaking unpaid orders', async () => {
    for (const search of ['TEST-ADMIN-ORDER-', 'Test Customer', 'QUEUE_AGENT']) {
      const r = await request(app)
        .get('/api/v1/admin/orders')
        .query({ search, brokerId, limit: 100 })
        .set(auth(admin))
        .expect(200);
      expect(r.body.data.pagination.total).toBe(6);
    }
    const r = await request(app)
      .get('/api/v1/admin/orders?search=TEST-ADMIN-ORDER-0')
      .set(auth(admin))
      .expect(200);
    expect(r.body.data.orders).toHaveLength(1);
    expect(r.body.data.orders[0].id).toBe(paidIds[0]);
  });
  it('enforces admin-only operations and customer ownership', async () => {
    await request(app).get('/api/v1/admin/orders').expect(401);
    await request(app).get('/api/v1/admin/orders').set(auth(customer)).expect(403);
    await request(app).get(`/api/v1/admin/orders/${paidIds[0]}`).set(auth(customer)).expect(403);
    await request(app)
      .patch(`/api/v1/admin/orders/${paidIds[0]}/status`)
      .set(auth(customer))
      .send({ status: 'PROCESSING' })
      .expect(403);
    await request(app).get(`/api/v1/orders/${paidIds[0]}`).set(auth(other)).expect(403);
    await request(app).get(`/api/v1/admin/orders/${unpaidId}`).set(auth(admin)).expect(200); // authorized detail is retained
  });
  it.each([
    ['PENDING_PAYMENT', 'PENDING', false, 'PROCESSING'],
    ['PAYMENT_CONFIRMED', 'FAILED', true, 'PROCESSING'],
    ['PAYMENT_CONFIRMED', 'COMPLETED', false, 'PROCESSING'],
    ['PROCESSING', 'PENDING', false, 'PRINTED'],
    ['PRINTED', 'COMPLETED', false, 'DISPATCHED'],
    ['DISPATCHED', 'PROCESSING', true, 'DELIVERED'],
  ] as Array<[OrderStatus, PaymentStatus, boolean, OrderStatus]>)(
    'rejects fulfillment from %s with payment %s and paidAt=%s',
    async (status, paymentStatus, paid, next) => {
      const id = (await fixture(unpaidFixtureIndex++, status, paymentStatus, paid)).id;
      const before = await prisma.order.findUniqueOrThrow({ where: { id } });
      const response = await request(app)
        .patch(`/api/v1/admin/orders/${id}/status`)
        .set(auth(admin))
        .send({ status: next })
        .expect(409);
      expect(response.body.error.code).toBe('ORDER_NOT_PAID');
      expect(await prisma.order.findUniqueOrThrow({ where: { id } })).toEqual(before);
      expect(await prisma.orderStatusHistory.count({ where: { orderId: id } })).toBe(0);
    },
  );

  it('persists each valid fulfillment transition/history and exposes the same customer tracking state', async () => {
    const id = paidIds[0];
    await request(app)
      .patch(`/api/v1/admin/orders/${id}/status`)
      .set(auth(admin))
      .send({ status: 'PENDING_PAYMENT' })
      .expect(400);
    for (const status of ['PROCESSING', 'PRINTED', 'DISPATCHED', 'DELIVERED']) {
      await request(app)
        .patch(`/api/v1/admin/orders/${id}/status`)
        .set(auth(admin))
        .send({
          status,
          note: 'Test fulfillment transition',
          ...(status === 'DISPATCHED'
            ? { courierName: 'Test Courier', trackingNumber: 'TEST-TRACK' }
            : {}),
        })
        .expect(200);
      expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe(status);
      const refreshed = await request(app)
        .get(`/api/v1/admin/orders/${id}`)
        .set(auth(admin))
        .expect(200);
      expect(refreshed.body.data.order.status).toBe(status);
      const tracking = await request(app)
        .get(`/api/v1/orders/${id}/tracking`)
        .set(auth(customer))
        .expect(200);
      expect(tracking.body.data.tracking.currentStatus).toBe(status);
      expect(tracking.body.data.tracking.history.at(-1).toStatus).toBe(status);
      const list = await request(app).get('/api/v1/admin/orders').set(auth(admin)).expect(200);
      expect(list.body.data.orders.some((o: { id: string }) => o.id === id)).toBe(true);
    }
    const history = await prisma.orderStatusHistory.findMany({ where: { orderId: id } });
    expect(history).toHaveLength(4);
    expect(history.every((h) => h.actorType === 'ADMIN' && h.adminId)).toBe(true);
    await request(app)
      .patch(`/api/v1/admin/orders/${id}/status`)
      .set(auth(admin))
      .send({ status: 'PAYMENT_CONFIRMED' })
      .expect(400);
  });
  it('resolves paid agreements and filters customer orders from persisted payments across requests', async () => {
    const orders = await request(app)
      .get('/api/v1/orders?limit=100')
      .set(auth(customer))
      .expect(200);
    expect(orders.body.data.orders.map((o: { id: string }) => o.id).sort()).toEqual(
      [...paidIds].sort(),
    );
    const agreements = await request(app)
      .get('/api/v1/agreements?limit=100')
      .set(auth(customer))
      .expect(200);
    const paid = agreements.body.data.agreements.find(
      (a: { order?: { id: string } }) => a.order?.id === paidIds[0],
    );
    expect(paid.isPaid).toBe(true);
    expect(paid.status).toBe('SUBMITTED');
    expect(paid.displayStatus).toBe('DELIVERED');
    expect(paid.checkoutAllowed).toBe(false);
    const unpaid = agreements.body.data.agreements.find(
      (a: { order?: { id: string } }) => a.order?.id === unpaidId,
    );
    expect(unpaid.isPaid).toBe(false);
    expect(unpaid.checkoutAllowed).toBe(true);
    for (const status of ['PROCESSING', 'PRINTED', 'DISPATCHED', 'DELIVERED', 'CANCELLED']) {
      await request(app)
        .patch(`/api/v1/admin/orders/${paidIds[0]}/status`)
        .set(auth(admin))
        .send({ status })
        .expect(200);
      const tracking = await request(app)
        .get(`/api/v1/orders/${paidIds[0]}/tracking`)
        .set(auth(customer))
        .expect(200);
      expect(tracking.body.data.tracking.currentStatus).toBe(status);
      if (status !== 'CANCELLED') {
        const steps = tracking.body.data.tracking.steps as Array<{
          status: string;
          completed: boolean;
          at: string | null;
        }>;
        const current = steps.findIndex((step) => step.status === status);
        expect(steps.every((step, index) => step.completed === index <= current)).toBe(true);
        expect(steps.slice(current + 1).every((step) => step.at === null)).toBe(true);
        expect(steps[current].at).toBe(tracking.body.data.tracking.history.at(-1).createdAt);
      }

      expect(
        await prisma.payment.count({ where: { orderId: paidIds[0], status: 'COMPLETED' } }),
      ).toBe(1);
    }
  });

  it('keeps paid agreement resolution after a real logout and fresh password login', async () => {
    const username = 'lifecycle_login_test';
    const password = 'Lifecycle-Test-Password';
    await prisma.customer.update({
      where: { id: customerId },
      data: { username, passwordHash: await hashPassword(password) },
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      const login = await request(app)
        .post('/api/v1/auth/customer/login')
        .send({ username, password })
        .expect(200);
      const response = await request(app)
        .get('/api/v1/agreements?limit=100')
        .set(auth(login.body.data.accessToken))
        .expect(200);
      const agreement = response.body.data.agreements.find(
        (a: { order?: { id: string } }) => a.order?.id === paidIds[0],
      );
      expect(agreement.isPaid).toBe(true);
      expect(agreement.displayStatus).toBe('CANCELLED');
      expect(agreement.checkoutAllowed).toBe(false);
      await request(app)
        .post('/api/v1/orders')
        .set(auth(login.body.data.accessToken))
        .send(
          await reviewedCheckout(login.body.data.accessToken, {
            agreementId: agreement.id,
            ...completeDeliveryPayload,
            deliveryAddress: 'Test lifecycle address',
            deliveryCity: 'Chennai',
            deliveryState: 'Tamil Nadu',
            deliveryPincode: '600001',
          }),
        )
        .expect(409);
      await request(app)
        .post('/api/v1/auth/customer/logout')
        .send({ refreshToken: login.body.data.refreshToken })
        .expect(200);
    }
  });
});
