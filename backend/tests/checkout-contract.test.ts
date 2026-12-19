import { reviewedCheckout } from './helpers/reviewed-checkout';
import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { providers } from '../src/services/providers';
import { resetDatabase } from './helpers/db';
import {
  createAdmin,
  createCustomer,
  seedReferenceData,
  completeHouseRentalPayload,
  completeCollectionParticulars,
  PDF_BYTES,
} from './helpers/factories';
import { FakeRazorpayGateway } from './helpers/fakes';

// Isolated test provider only. No real gateway payment is simulated in the running app.
describe('Checkout contact snapshots and courier labels across all agreement types', () => {
  const gateway = new FakeRazorpayGateway();
  let token: string, admin: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const destination = {
    senderAddress: '45 Customer Contact Street',
    senderCity: 'Madurai',
    senderState: 'Tamil Nadu',
    senderPincode: '625001',
    recipientName: 'Test Recipient',
    recipientMobile: '98765 43210',
    deliveryAddress: '12 Checkout Test Street',
    deliveryCity: 'Chennai',
    deliveryState: 'Tamil Nadu',
    deliveryPincode: '600001',
    deliveryRegion: 'CHENNAI',
  };
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData({ serviceFee: 250 });
    token = (await createCustomer()).token;
    admin = (await createAdmin()).token;
    providers.setPaymentGateway(gateway);
    await prisma.broker.create({
      data: {
        name: 'Checkout Broker',
        mobile: '9876543210',
        agentCode: 'CHECKOUT08',
        commissionRate: 10,
      },
    });
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });
  it.each(['house-rental', 'lease', 'shop-rental', 'customized-legal'])(
    '%s saves independent sender and destination, verifies payment and downloads a PDF',
    async (type) => {
      let created;
      if (type === 'customized-legal')
        created = await request(app)
          .post('/api/v1/agreements/' + type)
          .set(auth(token))
          .field('contactMobile', '9876543210')
          .attach('document', PDF_BYTES, {
            filename: 'checkout.pdf',
            contentType: 'application/pdf',
          })
          .expect(201);
      else {
        const payload =
          type === 'house-rental'
            ? completeHouseRentalPayload
            : type === 'lease'
              ? {
                  ...completeCollectionParticulars,
                  durationMonths: 12,
                  propertyAddress: '12 Test Street',
                  propertyType: 'apartment',
                  lessorName: 'Test Owner',
                  lessorContact: '9876543210',
                  lesseeName: 'Test Tenant',
                  lesseeContact: '9876543211',
                  leaseAmount: 100000,
                  securityDeposit: 30000,
                  leasePeriodYears: 1,
                  startDate: '2025-01-01T00:00:00.000Z',
                  endDate: '2025-12-31T00:00:00.000Z',
                }
              : {
                  ...completeCollectionParticulars,
                  durationMonths: 11,
                  rentDueDay: 5,
                  shopName: 'Test Shop',
                  permittedUse: 'Retail',
                  shopAddress: '12 Test Shop Street',
                  shopArea: '500 sq ft',
                  landlordName: 'Test Owner',
                  landlordContact: '9876543210',
                  tenantName: 'Test Tenant',
                  tenantContact: '9876543211',
                  monthlyRent: 15000,
                  securityDeposit: 30000,
                  leasePeriodMonths: 11,
                  startDate: '2025-01-01T00:00:00.000Z',
                  endDate: '2025-11-30T00:00:00.000Z',
                };
        created = await request(app)
          .post('/api/v1/agreements/' + type)
          .set(auth(token))
          .send(payload)
          .expect(201);
      }
      const id = created.body.data.agreement.id;
      if (type !== 'customized-legal')
        await request(app)
          .put(`/api/v1/agreements/${id}/stamp-paper`)
          .set(auth(token))
          .send({ optionCode: 'STAMP_100' })
          .expect(200);
      const referred = type === 'house-rental' || type === 'customized-legal';
      if (referred)
        await request(app)
          .put(`/api/v1/agreements/${id}/referral`)
          .set(auth(token))
          .send({ agentCode: 'CHECKOUT08' })
          .expect(200);
      await request(app)
        .post(`/api/v1/agreements/${type}/${id}/complete`)
        .set(auth(token))
        .expect(200);
      if (type === 'customized-legal')
        await request(app)
          .post(`/api/v1/admin/customized-requests/${id}/quotation`)
          .set(auth(admin))
          .send({ expectedVersion: 0, amountPaise: 25000, contacted: true })
          .expect(200);
      for (const [field, value] of Object.entries({
        deliveryAddress: '',
        recipientMobile: '123',
        deliveryPincode: '012345',
      })) {
        const invalid = await request(app)
          .post('/api/v1/orders')
          .set(auth(token))
          .send(await reviewedCheckout(token, { agreementId: id, ...destination, [field]: value }))
          .expect(400);
        expect(JSON.stringify(invalid.body.error.details)).toContain(field);
        expect(await prisma.order.count({ where: { agreementId: id } })).toBe(0);
      }
      const order = (
        await request(app)
          .post('/api/v1/orders')
          .set(auth(token))
          .send(await reviewedCheckout(token, { agreementId: id, ...destination }))
          .expect(201)
      ).body.data.order;
      expect(order.senderAddress).toBe(destination.senderAddress);
      expect(order.senderName).toBe('Test Customer');
      expect(order.recipientMobile).toBe('+919876543210');
      const retry = (
        await request(app)
          .post('/api/v1/orders')
          .set(auth(token))
          .send(await reviewedCheckout(token, { agreementId: id, ...destination }))
          .expect(200)
      ).body.data.order;
      expect(retry.id).toBe(order.id);
      const before = gateway.createOrderCalls;
      const attempts = await Promise.all(
        [1, 2].map(() =>
          request(app)
            .post('/api/v1/payments/razorpay/order')
            .set(auth(token))
            .send({ orderId: order.id }),
        ),
      );
      for (const result of attempts) expect([200, 201]).toContain(result.status);
      const checkout = attempts[0].body.data.checkout;
      expect(attempts[1].body.data.checkout.razorpayOrderId).toBe(checkout.razorpayOrderId);
      expect(gateway.createOrderCalls).toBe(before + 1);
      expect(checkout.currency).toBe('INR');
      expect(checkout.amount).toBe(
        (type === 'customized-legal' ? 30000 : 35000) - (referred ? 3000 : 0),
      );
      await request(app)
        .post('/api/v1/payments/razorpay/failure')
        .set(auth(token))
        .send({ razorpayOrderId: checkout.razorpayOrderId, code: 'CHECKOUT_DISMISSED' })
        .expect(200);
      const restarted = await request(app)
        .post('/api/v1/payments/razorpay/order')
        .set(auth(token))
        .send({ orderId: order.id });
      expect([200, 201]).toContain(restarted.status);
      expect(restarted.body.data.checkout.razorpayOrderId).toBe(checkout.razorpayOrderId);
      const paid = gateway.pay(checkout.razorpayOrderId);
      for (let i = 0; i < 2; i++)
        await request(app)
          .post('/api/v1/payments/razorpay/verify')
          .set(auth(token))
          .send({ ...paid, razorpayOrderId: checkout.razorpayOrderId })
          .expect(200);
      const tracking = await request(app)
        .get('/api/v1/orders/' + order.id)
        .set(auth(token))
        .expect(200);
      expect(tracking.body.data.order.status).toBe('PAYMENT_CONFIRMED');
      const visible = await request(app)
        .get('/api/v1/admin/orders/' + order.id)
        .set(auth(admin))
        .expect(200);
      expect(visible.body.data.order.status).toBe('PAYMENT_CONFIRMED');
      expect(await prisma.order.count({ where: { agreementId: id } })).toBe(1);
      expect(await prisma.commission.count({ where: { orderId: order.id } })).toBe(
        referred ? 1 : 0,
      );
      // Every supported agreement uses the same order-based PDF pipeline.
      const pdf = await request(app)
        .get(`/api/v1/admin/orders/${order.id}/courier-label`)
        .set(auth(admin))
        .expect(200);
      expect(pdf.headers['content-disposition']).toContain(
        `Courier_Label_${order.orderNumber}.pdf`,
      );
      expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    },
  );
});
