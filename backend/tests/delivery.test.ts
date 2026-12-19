import { reviewedCheckout } from './helpers/reviewed-checkout';
import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import {
  createCustomer,
  createAdmin,
  seedReferenceData,
  completeHouseRentalPayload,
  completeDeliveryPayload,
} from './helpers/factories';
import { deliveryDetailsSchema } from '../src/validators/delivery.validator';
import { providers } from '../src/services/providers';
import { FakeRazorpayGateway } from './helpers/fakes';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
describe('Confirmed sender and recipient delivery snapshots', () => {
  let token: string, other: string, admin: string, customerId: string;
  const gateway = new FakeRazorpayGateway();
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData({ serviceFee: 250 });
    const customer = await createCustomer();
    token = customer.token;
    customerId = customer.customer.id;
    other = (await createCustomer()).token;
    admin = (await createAdmin()).token;
    providers.setPaymentGateway(gateway);
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });
  async function agreement() {
    const created = await request(app)
      .post('/api/v1/agreements/house-rental')
      .set(auth(token))
      .send(completeHouseRentalPayload)
      .expect(201);
    const id = created.body.data.agreement.id;
    await request(app)
      .post(`/api/v1/agreements/house-rental/${id}/complete`)
      .set(auth(token))
      .expect(200);
    await request(app)
      .put(`/api/v1/agreements/${id}/stamp-paper`)
      .set(auth(token))
      .send({ optionCode: 'STAMP_100' })
      .expect(200);
    return id as string;
  }
  it('accepts Unicode and the supported phone formats; trims and normalizes safely', () => {
    const result = deliveryDetailsSchema.parse({
      ...completeDeliveryPayload,
      senderName: '  தமிழ் பெயர்  ',
      senderAddress: '12, தமிழ் தெரு',
      recipientName: 'தமிழ் பெறுநர்',
      senderMobile: '+91 98765 43210',
    });
    expect(result.senderName).toBe('தமிழ் பெயர்');
    expect(result.senderMobile).toBe('+919876543210');
    expect(result.senderAddress).toBe('12, தமிழ் தெரு');
  });
  it.each([
    'senderName',
    'senderMobile',
    'senderAddress',
    'senderCity',
    'senderState',
    'senderPincode',
    'recipientName',
    'recipientMobile',
    'deliveryAddress',
    'deliveryCity',
    'deliveryState',
    'deliveryPincode',
    'deliveryAddressSource',
  ])('rejects empty %s with a field-level error', async (field) => {
    const result = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(
        await reviewedCheckout(token, {
          agreementId: '11111111-1111-4111-8111-111111111111',
          ...completeDeliveryPayload,
          [field]: '   ',
        }),
      )
      .expect(400);
    expect(
      result.body.error.details.some((issue: { field: string }) => issue.field === `body.${field}`),
    ).toBe(true);
  });
  it.each([
    { senderMobile: '1234567890' },
    { recipientMobile: 'abc9876543210' },
    { deliveryPincode: '012345' },
    { senderPincode: '60001' },
    { deliveryConfirmed: false },
  ])('rejects invalid delivery input %j', (patch) => {
    expect(deliveryDetailsSchema.safeParse({ ...completeDeliveryPayload, ...patch }).success).toBe(
      false,
    );
  });
  it('stores a confirmed snapshot, reuses pending orders and permits owner/admin-only access', async () => {
    const id = await agreement();
    const before = await prisma.houseRentalAgreementDetails.findUniqueOrThrow({
      where: { agreementId: id },
    });
    const created = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(await reviewedCheckout(token, { agreementId: id, ...completeDeliveryPayload }))
      .expect(201);
    const orderId = created.body.data.order.id;
    expect(created.body.data.order.senderMobile).toBe(
      (await prisma.customer.findUniqueOrThrow({ where: { id: customerId } })).mobile,
    );
    expect(created.body.data.order.deliveryConfirmedAt).toBeTruthy();
    const changed = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(
        await reviewedCheckout(token, {
          agreementId: id,
          ...completeDeliveryPayload,
          recipientName: 'தமிழ் பெறுநர்',
          deliveryAddress: '25, தமிழ் தெரு',
        }),
      )
      .expect(200);
    expect(changed.body.data.order.id).toBe(orderId);
    expect(changed.body.data.order.recipientName).toBe('தமிழ் பெறுநர்');
    expect(await prisma.order.count({ where: { agreementId: id } })).toBe(1);
    await request(app).get(`/api/v1/orders/${orderId}`).set(auth(other)).expect(403);
    await request(app).get(`/api/v1/orders/${orderId}`).expect(401);
    const adminResult = await request(app)
      .get(`/api/v1/admin/orders/${orderId}`)
      .set(auth(admin))
      .expect(200);
    expect(adminResult.body.data.order.deliveryAddress).toBe('25, தமிழ் தெரு');
    expect(adminResult.body.data.order.senderName).toBe('Test Customer');
    expect(
      await prisma.houseRentalAgreementDetails.findUniqueOrThrow({ where: { agreementId: id } }),
    ).toEqual(before);
    const init = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(token))
      .send({ orderId })
      .expect(201);
    const again = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(token))
      .send({ orderId })
      .expect(201);
    expect(again.body.data.checkout.razorpayOrderId).toBe(init.body.data.checkout.razorpayOrderId);
    expect(init.body.data.checkout.amount).toBe(35000);
    const paid = gateway.pay(init.body.data.checkout.razorpayOrderId);
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set(auth(token))
      .send({ ...paid, razorpayOrderId: init.body.data.checkout.razorpayOrderId })
      .expect(200);
    await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(
        await reviewedCheckout(token, {
          agreementId: id,
          ...completeDeliveryPayload,
          recipientName: 'Changed after payment',
        }),
      )
      .expect(409);
    await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(token))
      .send({ orderId })
      .expect(409);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).recipientName).toBe(
      'தமிழ் பெறுநர்',
    );
  });
  it('keeps historical records readable but blocks unpaid legacy checkout until delivery is completed', async () => {
    const id = await agreement();
    const historical = await prisma.order.create({
      data: {
        orderNumber: 'TASK04-HISTORICAL',
        agreementId: id,
        customerId,
        status: 'PENDING_PAYMENT',
        baseAmount: 250,
        totalAmount: 350,
        deliveryAddress: 'Existing delivery address',
      },
    });
    const response = await request(app)
      .get(`/api/v1/orders/${historical.id}`)
      .set(auth(token))
      .expect(200);
    expect(response.body.data.order.senderName).toBeNull();
    expect(response.body.data.order.deliveryAddress).toBe('Existing delivery address');
    const count = gateway.createOrderCalls;
    const invalid = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(token))
      .send({ orderId: historical.id })
      .expect(409);
    expect(invalid.body.error.code).toBe('DELIVERY_DETAILS_REQUIRED');
    expect(gateway.createOrderCalls).toBe(count);
    const corrected = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(await reviewedCheckout(token, { agreementId: id, ...completeDeliveryPayload }))
      .expect(200);
    expect(corrected.body.data.order.id).toBe(historical.id);
    await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(auth(token))
      .send({ orderId: historical.id })
      .expect(201);
  });
  it('requires missing customer address before creating an order and preserves its saved snapshot', async () => {
    const id = await agreement();
    const { senderAddress: omitted, ...withoutAddress } = completeDeliveryPayload;
    expect(omitted).toBeTruthy();
    const rejected = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(await reviewedCheckout(token, { agreementId: id, ...withoutAddress }))
      .expect(400);
    expect(rejected.body.error.code).toBe('INCOMPLETE_SENDER_DETAILS');
    expect(await prisma.order.count({ where: { agreementId: id } })).toBe(0);
    const placed = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(await reviewedCheckout(token, { agreementId: id, ...completeDeliveryPayload }))
      .expect(201);
    const saved = placed.body.data.order;
    expect(saved.senderAddress).toBe(completeDeliveryPayload.senderAddress);
    expect(saved.senderAddress).not.toBe(saved.deliveryAddress);
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    await prisma.customer.update({
      where: { id: customerId },
      data: { fullName: 'Changed Customer Name' },
    });
    const retry = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(
        await reviewedCheckout(token, {
          agreementId: id,
          ...completeDeliveryPayload,
          senderAddress: 'Another contact address',
        }),
      )
      .expect(200);
    expect(retry.body.data.order.senderName).toBe(saved.senderName);
    expect(retry.body.data.order.senderAddress).toBe(saved.senderAddress);
    await prisma.customer.update({
      where: { id: customerId },
      data: { fullName: customer.fullName },
    });
  });
  it('supports Google customers without profile mobiles and never infers the sender from legal parties', async () => {
    const id = await agreement();
    const original = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    await prisma.customer.update({
      where: { id: customerId },
      data: { googleId: 'courier-google-customer', mobile: null },
    });
    const result = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(await reviewedCheckout(token, { agreementId: id, ...completeDeliveryPayload }))
      .expect(201);
    expect(result.body.data.order.senderMobile).toBe('+919876543210');
    expect(result.body.data.order.senderName).toBe(original.fullName);
    expect(result.body.data.order.senderAddress).toBe(completeDeliveryPayload.senderAddress);
    await prisma.customer.update({
      where: { id: customerId },
      data: { googleId: null, mobile: original.mobile },
    });
  });
  it('validates admin order UUIDs and rejects missing orders', async () => {
    await request(app)
      .get('/api/v1/admin/orders/not-a-uuid/courier-label')
      .set(auth(admin))
      .expect(400);
    await request(app)
      .get('/api/v1/admin/orders/11111111-1111-4111-8111-111111111111/courier-label')
      .set(auth(admin))
      .expect(404);
  });
  it('handles historical missing sender details and generates protected Tamil courier labels', async () => {
    const id = await agreement();
    const simple = {
      recipientName: '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd Recipient',
      recipientMobile: '9876543210',
      deliveryAddress:
        '25, \u0ba4\u0bae\u0bbf\u0bb4\u0bcd Street, \u0b9a\u0bc6\u0ba9\u0bcd\u0ba9\u0bc8',
      deliveryCity: '\u0b9a\u0bc6\u0ba9\u0bcd\u0ba9\u0bc8',
      deliveryState: '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd Nadu',
      deliveryPincode: '600001',
    };
    const created = await request(app)
      .post('/api/v1/orders')
      .set(auth(token))
      .send(
        await reviewedCheckout(token, { agreementId: id, ...completeDeliveryPayload, ...simple }),
      )
      .expect(201);
    const order = created.body.data.order;
    expect(order.senderName).toBe('Test Customer');
    await prisma.order.update({ where: { id: order.id }, data: { senderAddress: null } });
    const url = `/api/v1/admin/orders/${order.id}/courier-label`;
    await request(app).get(url).expect(401);
    await request(app).get(url).set(auth(token)).expect(403);
    await request(app).get(url).set(auth(admin)).expect(409);
    await request(app)
      .patch(`/api/v1/admin/orders/${order.id}/courier-sender`)
      .set(auth(admin))
      .send({
        senderName: order.senderName,
        senderMobile: order.senderMobile,
        senderAddress:
          '12, \u0ba4\u0bae\u0bbf\u0bb4\u0bcd Street, ' +
          '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd Road '.repeat(15),
        senderCity: '\u0b9a\u0bc6\u0ba9\u0bcd\u0ba9\u0bc8',
        senderState: '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd Nadu',
        senderPincode: '600001',
      })
      .expect(200);
    const label = await request(app).get(url).set(auth(admin)).expect(200);
    expect(label.headers['content-type']).toContain('application/pdf');
    expect(label.headers['content-disposition']).toContain(order.orderNumber);
    const fs = await import('fs/promises');
    const path = await import('path');
    await fs.writeFile(
      path.resolve(__dirname, '../../.verify/courier-label/tamil-long-label.pdf'),
      label.body,
    );
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).deliveryAddress,
    ).toBe(simple.deliveryAddress);
  });
});
