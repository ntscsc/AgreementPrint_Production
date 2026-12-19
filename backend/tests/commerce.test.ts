import { reviewedCheckout } from './helpers/reviewed-checkout';
import { completeDeliveryPayload } from './helpers/factories';
/**
 * Objectives 14-20, 25-26: stamp paper & pricing, referrals, orders, Razorpay payments,
 * commissions, status lifecycle, customer tracking, notifications and activity logs.
 * Razorpay is replaced by an in-memory fake that uses real HMAC signatures.
 */

import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import config from '../src/config/env';
import { providers } from '../src/services/providers';
import { resetDatabase } from './helpers/db';
import {
  createAdmin,
  createCustomer,
  seedReferenceData,
  completeHouseRentalPayload,
} from './helpers/factories';
import { FakeRazorpayGateway, UnconfiguredGateway } from './helpers/fakes';

const delivery = {
  ...completeDeliveryPayload,
  deliveryAddress: '45 Anna Salai, T Nagar',
  deliveryCity: 'Chennai',
  deliveryState: 'Tamil Nadu',
  deliveryPincode: '600017',
};

describe('Checkout, orders, payments, commissions', () => {
  const gateway = new FakeRazorpayGateway();
  let customerToken: string;
  let otherToken: string;
  let adminToken: string;
  let agreementId: string;
  let orderId: string;
  let razorpayOrderId: string;
  let brokerId: string;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    await resetDatabase();
    providers.setPaymentGateway(gateway);
    await seedReferenceData({ serviceFee: 250 });
    customerToken = (await createCustomer()).token;
    otherToken = (await createCustomer()).token;
    adminToken = (await createAdmin()).token;
    const broker = await prisma.broker.create({
      data: {
        name: 'Agent One',
        mobile: '+919812345678',
        agentCode: 'AGENT01',
        commissionRate: 10,
      },
    });
    brokerId = broker.id;
    await prisma.broker.create({
      data: {
        name: 'Inactive Agent',
        mobile: '+919812345679',
        agentCode: 'OLDAGENT',
        isActive: false,
      },
    });

    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set(auth(customerToken))
      .send(completeHouseRentalPayload);
    agreementId = created.body.data.agreement.id;
  });

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  it('lists stamp paper options filtered by agreement type', async () => {
    const house = await request(app).get('/api/v1/stamp-paper-options?agreementType=HOUSE_RENTAL');
    expect(house.status).toBe(200);
    expect(house.body.data.options.map((o: { code: string }) => o.code)).toEqual(['STAMP_100']);
    const lease = await request(app).get('/api/v1/stamp-paper-options?agreementType=LEASE');
    expect(lease.body.data.options.map((o: { code: string }) => o.code)).toEqual([
      'STAMP_100',
      'STAMP_200',
    ]);
  });

  it('refuses an order before the agreement is completed', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .set(auth(customerToken))
      .send(await reviewedCheckout(customerToken, { agreementId, ...delivery }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('AGREEMENT_NOT_COMPLETED');
    await request(app)
      .post(`/api/v1/agreements/house-rental/${agreementId}/complete`)
      .set(auth(customerToken))
      .expect(200);
  });

  it('refuses an order without stamp paper selection', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .set(auth(customerToken))
      .send(await reviewedCheckout(customerToken, { agreementId, ...delivery }));
    expect(res.body.error.code).toBe('STAMP_PAPER_REQUIRED');
  });

  it('rejects stamp paper not applicable to the agreement type', async () => {
    const res = await request(app)
      .put(`/api/v1/agreements/${agreementId}/stamp-paper`)
      .set(auth(customerToken))
      .send({ optionCode: 'STAMP_200' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('STAMP_PAPER_NOT_APPLICABLE');
  });

  it('calculates the price on the server and ignores client prices', async () => {
    const res = await request(app)
      .put(`/api/v1/agreements/${agreementId}/stamp-paper`)
      .set(auth(customerToken))
      .send({ optionCode: 'STAMP_100' });
    expect(res.status).toBe(200);
    expect(res.body.data.pricing).toMatchObject({
      serviceFee: '200.00',
      stampPaperCost: '100.00',
      totalAmount: '300.00',
    });

    const tampered = await request(app)
      .put(`/api/v1/agreements/${agreementId}/stamp-paper`)
      .set(auth(customerToken))
      .send({ optionCode: 'STAMP_100', price: 1 });
    expect(tampered.status).toBe(400);
  });

  it('validates referral codes (invalid, inactive) and applies an active one', async () => {
    const invalid = await request(app)
      .put(`/api/v1/agreements/${agreementId}/referral`)
      .set(auth(customerToken))
      .send({ agentCode: 'NOPE' });
    expect(invalid.body.error.code).toBe('INVALID_AGENT_CODE');
    const inactive = await request(app)
      .put(`/api/v1/agreements/${agreementId}/referral`)
      .set(auth(customerToken))
      .send({ agentCode: 'oldagent' });
    expect(inactive.body.error.code).toBe('INACTIVE_AGENT_CODE');
    const ok = await request(app)
      .put(`/api/v1/agreements/${agreementId}/referral`)
      .set(auth(customerToken))
      .send({ agentCode: 'agent01' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.referral.agentCode).toBe('AGENT01');
  });

  it('creates exactly one order with a pricing snapshot, even on retries', async () => {
    const first = await request(app)
      .post('/api/v1/orders')
      .set(auth(customerToken))
      .send(await reviewedCheckout(customerToken, { agreementId, ...delivery, totalAmount: 1 }));
    expect(first.status).toBe(400); // unknown field rejected (no mass assignment)

    const created = await request(app)
      .post('/api/v1/orders')
      .set(auth(customerToken))
      .send(await reviewedCheckout(customerToken, { agreementId, ...delivery }));
    expect(created.status).toBe(201);
    orderId = created.body.data.order.id;
    expect(created.body.data.order.status).toBe('PENDING_PAYMENT');
    expect(created.body.data.order.totalAmount).toBe('320');

    const retries = await Promise.all([
      request(app)
        .post('/api/v1/orders')
        .set(auth(customerToken))
        .send(await reviewedCheckout(customerToken, { agreementId, ...delivery })),
      request(app)
        .post('/api/v1/orders')
        .set(auth(customerToken))
        .send(await reviewedCheckout(customerToken, { agreementId, ...delivery })),
    ]);
    retries.forEach((r) => expect(r.body.data.order.id).toBe(orderId));
    expect(await prisma.order.count({ where: { agreementId } })).toBe(1);

    // later price change does not affect the snapshot... until the order is refreshed
    await prisma.agreementType.update({
      where: { code: 'HOUSE_RENTAL' },
      data: { serviceFee: 999 },
    });
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(stored.totalAmount.toFixed(2)).toBe('320.00');
    await prisma.agreementType.update({
      where: { code: 'HOUSE_RENTAL' },
      data: { serviceFee: 250 },
    });
  });

  it('prevents other customers from reading or paying the order', async () => {
    expect((await request(app).get(`/api/v1/orders/${orderId}`).set(auth(otherToken))).status).toBe(
      403,
    );
    expect(
      (
        await request(app)
          .post('/api/v1/payments/razorpay/order')
          .set(auth(otherToken))
          .send({ orderId })
      ).status,
    ).toBe(403);
  });

  it('returns 503 when the gateway is not configured', async () => {
    providers.setPaymentGateway(new UnconfiguredGateway());
    const res = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(customerToken))
      .send({ orderId });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PAYMENT_GATEWAY_NOT_CONFIGURED');
    providers.setPaymentGateway(gateway);
  });

  it('initiates payment with the server amount and reuses the gateway order on retry', async () => {
    const res = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(customerToken))
      .send({ orderId, amount: 1 });
    expect(res.status).toBe(400); // client amount is not accepted

    const priorCalls = gateway.createOrderCalls;
    const [ok, concurrent] = await Promise.all(
      Array.from({ length: 2 }, () =>
        request(app)
          .post('/api/v1/payments/razorpay/order')
          .set(auth(customerToken))
          .send({ orderId }),
      ),
    );
    expect(concurrent.status).toBe(201);
    expect(concurrent.body.data.checkout.razorpayOrderId).toBe(
      ok.body.data.checkout.razorpayOrderId,
    );
    expect(gateway.createOrderCalls - priorCalls).toBe(1);
    expect(ok.status).toBe(201);
    expect(ok.body.data.checkout.amount).toBe(32000);
    razorpayOrderId = ok.body.data.checkout.razorpayOrderId;

    const calls = gateway.createOrderCalls;
    const retry = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(customerToken))
      .send({ orderId });
    expect(retry.body.data.checkout.razorpayOrderId).toBe(razorpayOrderId);
    expect(gateway.createOrderCalls).toBe(calls);
  });

  it('rejects a forged signature and does not mark anything paid', async () => {
    const { razorpayPaymentId } = gateway.pay(razorpayOrderId);
    const res = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set(auth(customerToken))
      .send({ razorpayOrderId, razorpayPaymentId, razorpaySignature: 'a'.repeat(64) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_PAYMENT_SIGNATURE');
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status).toBe('PENDING_PAYMENT');
  });

  it('a client-reported failure never marks the payment paid', async () => {
    const res = await request(app)
      .post('/api/v1/payments/razorpay/failure')
      .set(auth(customerToken))
      .send({ razorpayOrderId, code: 'BAD_REQUEST_ERROR', description: 'cancelled' });
    expect(res.status).toBe(200);
    expect(res.body.data.payment.status).toBe('PENDING');
  });

  it('verifies a genuine payment, confirms the order and creates one commission (idempotent)', async () => {
    const paid = gateway.pay(razorpayOrderId);
    const body = { razorpayOrderId, ...paid };
    const [a, b] = await Promise.all([
      request(app).post('/api/v1/payments/razorpay/verify').set(auth(customerToken)).send(body),
      request(app).post('/api/v1/payments/razorpay/verify').set(auth(customerToken)).send(body),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.data.payment.status).toBe('COMPLETED');
    expect(a.body.data.payment.signatureVerified).toBe(true);

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { statusHistory: true },
    });
    expect(order.status).toBe('PAYMENT_CONFIRMED');
    expect(order.brokerId).toBe(brokerId);
    expect(order.statusHistory.filter((h) => h.toStatus === 'PAYMENT_CONFIRMED')).toHaveLength(1);

    const commissions = await prisma.commission.findMany({ where: { orderId } });
    expect(commissions).toHaveLength(1);
    expect(commissions[0].commissionAmount.toFixed(2)).toBe('30.00');
    expect(commissions[0].status).toBe('PENDING');

    // payment records never expose secrets
    expect(a.body.data.payment).not.toHaveProperty('razorpaySignature');
    expect(await prisma.activityLog.count({ where: { action: 'PAYMENT_CAPTURED' } })).toBe(1);
  });

  it('locks referral and stamp paper after payment', async () => {
    const ref = await request(app)
      .delete(`/api/v1/agreements/${agreementId}/referral`)
      .set(auth(customerToken));
    expect(ref.status).toBe(409);
    expect(ref.body.error.code).toBe('AGREEMENT_COMMITTED');
    const stamp = await request(app)
      .put(`/api/v1/agreements/${agreementId}/stamp-paper`)
      .set(auth(customerToken))
      .send({ optionCode: 'STAMP_100' });
    expect(stamp.status).toBe(409);
    const reorder = await request(app)
      .post('/api/v1/orders')
      .set(auth(customerToken))
      .send(await reviewedCheckout(customerToken, { agreementId, ...delivery }));
    expect(reorder.status).toBe(409);
  });

  it('webhook: rejects bad signatures and processes duplicates idempotently', async () => {
    const event = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_webhook_dup',
            order_id: razorpayOrderId,
            amount: 32000,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
          },
        },
      },
    };
    const raw = JSON.stringify(event);
    const bad = await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'deadbeef')
      .send(raw);
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');

    const sig = crypto
      .createHmac('sha256', config.razorpay.webhookSecret)
      .update(raw)
      .digest('hex');
    const ok = await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sig)
      .send(raw);
    expect(ok.status).toBe(200);
    expect(await prisma.commission.count({ where: { orderId } })).toBe(1);
    expect(await prisma.payment.count({ where: { orderId, status: 'COMPLETED' } })).toBe(1);
  });

  it('rejects an amount mismatch from the gateway', async () => {
    const second = await createCustomer();
    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set(auth(second.token))
      .send(completeHouseRentalPayload);
    const id = created.body.data.agreement.id;
    await request(app)
      .post(`/api/v1/agreements/house-rental/${id}/complete`)
      .set(auth(second.token))
      .expect(200);
    await request(app)
      .put(`/api/v1/agreements/${id}/stamp-paper`)
      .set(auth(second.token))
      .send({ optionCode: 'STAMP_100' })
      .expect(200);
    const order = await request(app)
      .post('/api/v1/orders')
      .set(auth(second.token))
      .send(await reviewedCheckout(second.token, { agreementId: id, ...delivery }))
      .expect(201);
    const init = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(second.token))
      .send({ orderId: order.body.data.order.id })
      .expect(201);
    const rzpOrder = init.body.data.checkout.razorpayOrderId;
    const paid = gateway.pay(rzpOrder, { amount: 100 });
    const res = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set(auth(second.token))
      .send({ razorpayOrderId: rzpOrder, ...paid });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PAYMENT_AMOUNT_MISMATCH');
    const o = await prisma.order.findUniqueOrThrow({ where: { id: order.body.data.order.id } });
    expect(o.status).toBe('PENDING_PAYMENT');
  });

  it('enforces the admin-only status lifecycle with history', async () => {
    // customers cannot change status
    const custAttempt = await request(app)
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set(auth(customerToken))
      .send({ status: 'DELIVERED' });
    expect(custAttempt.status).toBe(403);

    const skip = await request(app)
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set(auth(adminToken))
      .send({ status: 'PENDING_PAYMENT' });
    expect(skip.status).toBe(400);
    expect(skip.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    for (const status of ['PROCESSING', 'PRINTED', 'DISPATCHED', 'DELIVERED']) {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/${orderId}/status`)
        .set(auth(adminToken))
        .send({
          status,
          ...(status === 'DISPATCHED'
            ? { courierName: 'India Post', trackingNumber: 'EE123456789IN' }
            : {}),
        });
      expect(res.status).toBe(200);
      expect(res.body.data.order.status).toBe(status);
    }

    const repeat = await request(app)
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set(auth(adminToken))
      .send({ status: 'DELIVERED' });
    expect(repeat.status).toBe(200);
    expect(repeat.body.data.changed).toBe(false);

    const back = await request(app)
      .patch(`/api/v1/admin/orders/${orderId}/status`)
      .set(auth(adminToken))
      .send({ status: 'PAYMENT_CONFIRMED' });
    expect(back.status).toBe(400);
  });

  it('lets the customer track their order, history and notifications', async () => {
    const tracking = await request(app)
      .get(`/api/v1/orders/${orderId}/tracking`)
      .set(auth(customerToken));
    expect(tracking.status).toBe(200);
    expect(tracking.body.data.tracking.currentStatus).toBe('DELIVERED');
    expect(tracking.body.data.tracking.trackingNumber).toBe('EE123456789IN');
    expect(
      tracking.body.data.tracking.steps.every((s: { completed: boolean }) => s.completed),
    ).toBe(true);

    const list = await request(app).get('/api/v1/orders').set(auth(customerToken));
    expect(list.body.data.orders).toHaveLength(1);
    expect(list.body.data.orders[0]).not.toHaveProperty('customerId');

    const payments = await request(app).get('/api/v1/payments').set(auth(customerToken));
    expect(payments.body.data.payments.length).toBeGreaterThanOrEqual(1);

    const notes = await request(app).get('/api/v1/customer/notifications').set(auth(customerToken));
    expect(notes.status).toBe(200);
    expect(notes.body.data.notifications.length).toBeGreaterThanOrEqual(5);
    const read = await request(app)
      .patch(`/api/v1/customer/notifications/${notes.body.data.notifications[0].id}/read`)
      .set(auth(customerToken));
    expect(read.status).toBe(200);
    const othersRead = await request(app)
      .patch(`/api/v1/customer/notifications/${notes.body.data.notifications[1].id}/read`)
      .set(auth(otherToken));
    expect(othersRead.status).toBe(404);
  });

  it('manages commissions: To Commission -> Paid, with audit', async () => {
    const list = await request(app)
      .get('/api/v1/admin/commissions?status=PENDING')
      .set(auth(adminToken));
    expect(list.status).toBe(200);
    expect(list.body.data.commissions[0].statusLabel).toBe('To Commission');
    const id = list.body.data.commissions[0].id;

    const paid = await request(app)
      .patch(`/api/v1/admin/commissions/${id}/status`)
      .set(auth(adminToken))
      .send({ status: 'PAID', paymentReference: 'UTR123' });
    expect(paid.status).toBe(200);
    expect(paid.body.data.commission.statusLabel).toBe('Paid');

    const undo = await request(app)
      .patch(`/api/v1/admin/commissions/${id}/status`)
      .set(auth(adminToken))
      .send({ status: 'CANCELLED' });
    expect(undo.status).toBe(400);

    const custAttempt = await request(app)
      .get('/api/v1/admin/commissions')
      .set(auth(customerToken));
    expect(custAttempt.status).toBe(403);
    expect(await prisma.activityLog.count({ where: { action: 'COMMISSION_STATUS_CHANGED' } })).toBe(
      1,
    );
  });

  it('records a capture at an old price without confirming the repriced order', async () => {
    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set(auth(customerToken))
      .send(completeHouseRentalPayload)
      .expect(201);
    const id = created.body.data.agreement.id;
    await request(app)
      .post(`/api/v1/agreements/house-rental/${id}/complete`)
      .set(auth(customerToken))
      .expect(200);
    await request(app)
      .put(`/api/v1/agreements/${id}/stamp-paper`)
      .set(auth(customerToken))
      .send({ optionCode: 'STAMP_100' })
      .expect(200);
    const pending = await request(app)
      .post('/api/v1/orders')
      .set(auth(customerToken))
      .send(await reviewedCheckout(customerToken, { agreementId: id, ...delivery }))
      .expect(201);
    const pendingId = pending.body.data.order.id;
    const checkout = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(customerToken))
      .send({ orderId: pendingId })
      .expect(201);
    const gatewayId = checkout.body.data.checkout.razorpayOrderId;
    await prisma.order.update({
      where: { id: pendingId },
      data: { baseAmount: 300, totalAmount: 400 },
    });
    const captured = gateway.pay(gatewayId);
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set(auth(customerToken))
      .send({ razorpayOrderId: gatewayId, ...captured })
      .expect(200);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: pendingId } });
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(await prisma.commission.count({ where: { orderId: pendingId } })).toBe(0);
    expect(
      await prisma.activityLog.count({
        where: { entityId: pendingId, action: 'PAYMENT_CAPTURED_AT_STALE_PRICE' },
      }),
    ).toBe(1);
  });
});
