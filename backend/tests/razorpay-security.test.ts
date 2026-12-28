import { reviewedCheckout } from './helpers/reviewed-checkout';
import { completeDeliveryPayload } from './helpers/factories';
import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import config from '../src/config/env';
import { providers } from '../src/services/providers';
import { AppError } from '../src/utils/AppError';
import { resetDatabase } from './helpers/db';
import { createCustomer, seedReferenceData, completeHouseRentalPayload } from './helpers/factories';
import { FakeRazorpayGateway } from './helpers/fakes';

const root = '/api/v1/payments/razorpay';
describe('Razorpay security and reconciliation regressions (fake provider, real database)', () => {
  let gateway: FakeRazorpayGateway;
  let token: string, otherToken: string, orderId: string, gatewayOrderId: string;
  const auth = (value = token) => ({ Authorization: `Bearer ${value}` });
  const initialize = () =>
    request(app)
      .post(root + '/order')
      .set(auth())
      .send({ orderId });
  const verify = (body: object, value = token) =>
    request(app)
      .post(root + '/verify')
      .set(auth(value))
      .send(body);
  const webhook = (event: string, entity: object) => {
    const raw = JSON.stringify({ event, payload: { payment: { entity } } });
    return request(app)
      .post(root + '/webhook')
      .set('Content-Type', 'application/json')
      .set(
        'X-Razorpay-Signature',
        crypto.createHmac('sha256', config.razorpay.webhookSecret).update(raw).digest('hex'),
      )
      .send(raw);
  };
  const entity = (status = 'captured', id = 'pay_' + gatewayOrderId) => ({
    id,
    order_id: gatewayOrderId,
    amount: 32000,
    currency: 'INR',
    status,
  });
  const stored = () =>
    prisma.payment.findUniqueOrThrow({ where: { razorpayOrderId: gatewayOrderId } });
  const assertUnpaid = async () => {
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'PENDING_PAYMENT',
    );
    expect(await prisma.commission.count({ where: { orderId } })).toBe(0);
  };
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData({ serviceFee: 250 });
  });
  beforeEach(async () => {
    gateway = new FakeRazorpayGateway();
    providers.setPaymentGateway(gateway);
    const customer = await createCustomer();
    token = customer.token;
    otherToken = (await createCustomer()).token;
    const broker = await prisma.broker.create({
      data: {
        name: 'Test Agent',
        mobile: '9876543210',
        agentCode: 'TEST_' + crypto.randomBytes(6).toString('hex').toUpperCase(),
        commissionRate: 10,
      },
    });
    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set(auth())
      .send(completeHouseRentalPayload)
      .expect(201);
    const agreementId = created.body.data.agreement.id;
    await request(app)
      .post(`/api/v1/agreements/house-rental/${agreementId}/complete`)
      .set(auth())
      .expect(200);
    await request(app)
      .put(`/api/v1/agreements/${agreementId}/stamp-paper`)
      .set(auth())
      .send({ optionCode: 'STAMP_100' })
      .expect(200);
    await request(app)
      .put(`/api/v1/agreements/${agreementId}/referral`)
      .set(auth())
      .send({ agentCode: broker.agentCode })
      .expect(200);
    const order = await request(app)
      .post('/api/v1/orders')
      .set(auth())
      .send(
        await reviewedCheckout(token, {
          agreementId,
          ...completeDeliveryPayload,
          deliveryAddress: 'Test delivery street',
          deliveryCity: 'Chennai',
          deliveryState: 'Tamil Nadu',
          deliveryPincode: '600001',
        }),
      )
      .expect(201);
    orderId = order.body.data.order.id;
    gatewayOrderId = (await initialize().expect(201)).body.data.checkout.razorpayOrderId;
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  it('does not create commission before capture; amount override and unauthenticated init fail', async () => {
    await assertUnpaid();
    await request(app)
      .post(root + '/order')
      .set(auth())
      .send({ orderId, amount: 1 })
      .expect(400);
    await request(app)
      .post(root + '/order')
      .send({ orderId })
      .expect(401);
  });
  it('enforces ownership for verification, failure reports and payment listing', async () => {
    const paid = gateway.pay(gatewayOrderId);
    await verify({ razorpayOrderId: gatewayOrderId, ...paid }, otherToken).expect(403);
    await request(app)
      .post(root + '/failure')
      .set(auth(otherToken))
      .send({ razorpayOrderId: gatewayOrderId })
      .expect(403);
    const list = await request(app).get('/api/v1/payments').set(auth(otherToken)).expect(200);
    expect(list.body.data.payments).toHaveLength(0);
    await assertUnpaid();
  });
  it('rolls back local initialization on gateway creation failure', async () => {
    await prisma.payment.deleteMany({ where: { orderId } });
    jest
      .spyOn(gateway, 'createOrder')
      .mockRejectedValueOnce(
        new AppError('Unable to create payment order', 502, 'PAYMENT_GATEWAY_ERROR'),
      );
    await initialize().expect(502);
    expect(await prisma.payment.count({ where: { orderId } })).toBe(0);
    await assertUnpaid();
  });
  it('rejects gateway order currency mismatch without persisting an attempt', async () => {
    await prisma.payment.deleteMany({ where: { orderId } });
    jest.spyOn(gateway, 'createOrder').mockResolvedValueOnce({
      id: 'order_bad',
      amount: 32000,
      currency: 'USD',
      receipt: 'bad',
      status: 'created',
    });
    await initialize().expect(502);
    expect(await prisma.payment.count({ where: { orderId } })).toBe(0);
  });
  it('rechecks eligibility on initiation', async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    await prisma.agreement.update({ where: { id: order.agreementId }, data: { status: 'DRAFT' } });
    await initialize().expect(409);
    await assertUnpaid();
  });
  it('rejects a substituted gateway order and a fetched payment with the wrong order', async () => {
    const paid = gateway.pay(gatewayOrderId);
    await verify({ razorpayOrderId: 'order_other', ...paid }).expect(404);
    gateway.payments.get(paid.razorpayPaymentId)!.orderId = 'order_other';
    const response = await verify({ razorpayOrderId: gatewayOrderId, ...paid }).expect(400);
    expect(response.body.error.code).toBe('PAYMENT_ORDER_MISMATCH');
    await assertUnpaid();
  });
  it('rejects a fetched payment with the wrong payment identifier', async () => {
    const paid = gateway.pay(gatewayOrderId);
    gateway.payments.get(paid.razorpayPaymentId)!.id = 'pay_other';
    const response = await verify({ razorpayOrderId: gatewayOrderId, ...paid }).expect(400);
    expect(response.body.error.code).toBe('PAYMENT_ID_MISMATCH');
    await assertUnpaid();
  });
  it('rejects wrong gateway currency', async () => {
    const paid = gateway.pay(gatewayOrderId);
    gateway.payments.get(paid.razorpayPaymentId)!.currency = 'USD';
    await verify({ razorpayOrderId: gatewayOrderId, ...paid }).expect(400);
    await assertUnpaid();
  });
  it('keeps authorized payments processing until capture', async () => {
    const paid = gateway.pay(gatewayOrderId, { status: 'authorized' });
    await verify({ razorpayOrderId: gatewayOrderId, ...paid }).expect(200);
    expect((await stored()).status).toBe('PROCESSING');
    await assertUnpaid();
    gateway.payments.get(paid.razorpayPaymentId)!.status = 'captured';
    await verify({ razorpayOrderId: gatewayOrderId, ...paid }).expect(200);
    expect((await stored()).status).toBe('COMPLETED');
    expect((await prisma.commission.findUniqueOrThrow({ where: { orderId } })).status).toBe(
      'PENDING',
    );
  });
  it('verifies signatures even on completed retries', async () => {
    const paid = gateway.pay(gatewayOrderId);
    await verify({ razorpayOrderId: gatewayOrderId, ...paid }).expect(200);
    await verify({
      razorpayOrderId: gatewayOrderId,
      ...paid,
      razorpaySignature: 'a'.repeat(64),
    }).expect(400);
    expect((await stored()).status).toBe('COMPLETED');
  });
  describe('attempted orders with multiple bank failures', () => {
    const reconcile = () =>
      request(app).post(root + '/status').set(auth()).send({ orderId });
    const declined = () => {
      const failed = gateway.pay(gatewayOrderId, { status: 'failed' });
      const payment = gateway.payments.get(failed.razorpayPaymentId)!;
      Object.assign(payment, {
        errorCode: 'GATEWAY_ERROR',
        errorSource: 'bank',
        errorStep: 'payment_authorization',
        errorReason: 'bank_technical_error',
      });
    };

    it('permits the same checkout after two failed attempts and no captures', async () => {
      declined();
      declined();
      const order = gateway.orders.get(gatewayOrderId)!;
      Object.assign(order, { status: 'attempted', attempts: 2, amountPaid: 0 });
      expect((await reconcile().expect(200)).body.data.status).toBe('FAILED');
      await assertUnpaid();
      expect((await initialize().expect(201)).body.data.checkout.razorpayOrderId).toBe(gatewayOrderId);
      expect(gateway.createOrderCalls).toBe(1);
      expect(await prisma.payment.count({ where: { orderId } })).toBe(1);
      expect((await reconcile().expect(200)).body.data.status).toBe('FAILED');
      await assertUnpaid();
    });

    it('settles a capture after three failures and prevents another checkout', async () => {
      for (let n = 0; n < 3; n++) declined();
      const captured = gateway.pay(gatewayOrderId);
      const order = gateway.orders.get(gatewayOrderId)!;
      Object.assign(order, { status: 'paid', attempts: 4, amountPaid: order.amount });
      expect((await reconcile().expect(200)).body.data.status).toBe('LOCKED');
      expect((await stored()).razorpayPaymentId).toBe(captured.razorpayPaymentId);
      expect((await stored()).status).toBe('COMPLETED');
      await initialize().expect(409);
      expect(gateway.createOrderCalls).toBe(1);
      expect(await prisma.commission.count({ where: { orderId } })).toBe(1);
      expect(await prisma.orderStatusHistory.count({ where: { orderId, toStatus: 'PAYMENT_CONFIRMED' } })).toBe(1);
    });

    it('does not unlock a partial list, a missing payment or an authorization', async () => {
      declined();
      const order = gateway.orders.get(gatewayOrderId)!;
      Object.assign(order, { status: 'attempted', attempts: 2, amountPaid: 0 });
      expect((await reconcile().expect(200)).body.data.status).toBe('PENDING');
      await initialize().expect(409);
      gateway.pay(gatewayOrderId, { status: 'authorized' });
      expect((await reconcile().expect(200)).body.data.status).toBe('PENDING');
      await initialize().expect(409);
      await assertUnpaid();
      expect(gateway.createOrderCalls).toBe(1);
    });
  });

  it('cancellation is informational and reuses the same attempt', async () => {
    await request(app)
      .post(root + '/failure')
      .set(auth())
      .send({ razorpayOrderId: gatewayOrderId, code: 'CHECKOUT_DISMISSED' })
      .expect(200);
    expect((await stored()).status).toBe('PENDING');
    await assertUnpaid();
    expect((await initialize().expect(201)).body.data.checkout.razorpayOrderId).toBe(
      gatewayOrderId,
    );
    expect(await prisma.payment.count({ where: { orderId } })).toBe(1);
  });
  it('signed failure stays unpaid, reuses the gateway order, then accepts capture', async () => {
    await webhook('payment.failed', entity('failed')).expect(200);
    expect((await stored()).status).toBe('FAILED');
    await assertUnpaid();
    expect((await initialize().expect(201)).body.data.checkout.razorpayOrderId).toBe(
      gatewayOrderId,
    );
    await webhook('payment.captured', entity()).expect(200);
    expect((await stored()).status).toBe('COMPLETED');
  });
  it('processes concurrent duplicate webhooks and callbacks exactly once', async () => {
    const paid = gateway.pay(gatewayOrderId);
    const e = entity('captured', paid.razorpayPaymentId);
    const responses = await Promise.all([
      webhook('payment.captured', e),
      webhook('payment.captured', e),
      verify({ razorpayOrderId: gatewayOrderId, ...paid }),
    ]);
    responses.forEach((r) => expect(r.status).toBe(200));
    expect(await prisma.commission.count({ where: { orderId } })).toBe(1);
    expect(
      await prisma.orderStatusHistory.count({ where: { orderId, toStatus: 'PAYMENT_CONFIRMED' } }),
    ).toBe(1);
    const id = (await stored()).id;
    expect(
      await prisma.activityLog.count({ where: { entityId: id, action: 'PAYMENT_CAPTURED' } }),
    ).toBe(1);
    expect(
      await prisma.activityLog.count({
        where: { entityId: id, action: 'RAZORPAY_WEBHOOK_PROCESSED' },
      }),
    ).toBe(1);
  });
  it('late failed and authorized webhooks cannot downgrade a captured payment', async () => {
    await webhook('payment.captured', entity()).expect(200);
    await webhook('payment.failed', entity('failed')).expect(200);
    await webhook('payment.authorized', entity('authorized')).expect(200);
    expect((await stored()).status).toBe('COMPLETED');
    expect(await prisma.commission.count({ where: { orderId } })).toBe(1);
  });
  it('rejects webhook amount mismatch without confirming order', async () => {
    await webhook('payment.captured', { ...entity(), amount: 1 }).expect(400);
    await assertUnpaid();
  });
  it('a stale failure for another payment cannot downgrade current authorization', async () => {
    await webhook('payment.authorized', entity('authorized', 'pay_current')).expect(200);
    await webhook('payment.failed', entity('failed', 'pay_old')).expect(200);
    expect((await stored()).status).toBe('PROCESSING');
    await assertUnpaid();
  });
  it('duplicate failures create a single failure audit entry', async () => {
    await webhook('payment.failed', entity('failed')).expect(200);
    await webhook('payment.failed', entity('failed')).expect(200);
    expect(
      await prisma.activityLog.count({
        where: { entityId: (await stored()).id, action: 'PAYMENT_FAILED' },
      }),
    ).toBe(1);
  });
});
