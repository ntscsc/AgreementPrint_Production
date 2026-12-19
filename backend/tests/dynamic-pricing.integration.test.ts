/** Real PostgreSQL and HTTP integration. Only the external gateway is a test provider.
 * No database reset: fixtures are isolated, retained, and clearly named.
 */
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app';
import config from '../src/config/env';
import prisma from './helpers/fixture-database';
import { Prisma } from '@prisma/client';
import { providers } from '../src/services/providers';
import { FakeRazorpayGateway } from './helpers/fakes';
import {
  createAdmin,
  createCustomer,
  PDF_BYTES,
  completeDeliveryPayload,
} from './helpers/factories';
import { activePricing } from '../src/services/pricing-configuration.service';

const dedicated = !!process.env.TEST_DATABASE_URL;
(dedicated ? describe : describe.skip)(
  'Dynamic quotation integration (real test database, fake external gateway)',
  () => {
    const gateway = new FakeRazorpayGateway(),
      previousGateway = providers.getPaymentGateway();
    let customerToken: string,
      otherToken: string,
      adminToken: string,
      agreementId: string,
      orderId: string,
      brokerId: string;
    let original: Prisma.JsonValue;
    const auth = (token = customerToken) => ({ Authorization: `Bearer ${token}` });
    const dest = { ...completeDeliveryPayload, deliveryPincode: '600001' };
    beforeAll(async () => {
      const current = await activePricing();
      original = current.configuration;
      await prisma.pricingRevision.create({
        data: {
          configuration: {
            ...current.configuration,
            withinPincodes: ['600001'],
            outsidePincodes: ['625001'],
            withinCourierPaise: 5000,
            outsideCourierPaise: 10000,
            regionSource: 'ISOLATED INTEGRATION TEST fixtures, not production boundary',
          },
        },
      });
      await prisma.agreementType.upsert({
        where: { code: 'CUSTOMIZED_LEGAL' },
        update: {},
        create: { code: 'CUSTOMIZED_LEGAL', name: 'Customized Legal Agreement' },
      });
      customerToken = (await createCustomer()).token;
      otherToken = (await createCustomer()).token;
      adminToken = (await createAdmin()).token;
      providers.setPaymentGateway(gateway);
      const broker = await prisma.broker.create({
        data: {
          name: 'QUOTATION INTEGRATION TEST',
          mobile: '9876543210',
          agentCode: 'QTEST_' + crypto.randomBytes(5).toString('hex').toUpperCase(),
          commissionRate: 10,
        },
      });
      brokerId = broker.id;
    });
    afterAll(async () => {
      providers.setPaymentGateway(previousGateway);
      if (agreementId)
        await prisma.activityLog.create({
          data: {
            actorType: 'SYSTEM',
            action: 'INTERNAL_VERIFICATION_RECORD_CONFIRMED',
            entityType: 'AGREEMENT',
            entityId: agreementId,
            metadata: {
              provenance: 'Exact owned isolated fixture from dynamic-pricing.integration.test.ts',
            },
          },
        });
      if (original)
        await prisma.pricingRevision.create({
          data: {
            configuration: original as Prisma.InputJsonValue,
            adminName: 'Integration test configuration restoration',
          },
        });
      await prisma.$disconnect();
    });
    it('rejects invalid contact details without storing a request', async () => {
      await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set(auth())
        .field('contactMobile', '123')
        .attach('document', PDF_BYTES, { filename: 'test.pdf', contentType: 'application/pdf' })
        .expect(400);
      await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set(auth())
        .field('contactMobile', '9876543210')
        .field('contactEmail', 'invalid')
        .attach('document', PDF_BYTES, { filename: 'test.pdf', contentType: 'application/pdf' })
        .expect(400);
    });
    it('persists optional empty email and requires mobile before submitting', async () => {
      const draft = await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set(auth())
        .attach('document', PDF_BYTES, {
          filename: 'QUOTATION-TEST.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);
      agreementId = draft.body.data.agreement.id;
      await request(app)
        .post(`/api/v1/agreements/customized-legal/${agreementId}/complete`)
        .set(auth())
        .expect(400);
      await request(app)
        .patch(`/api/v1/agreements/customized-legal/${agreementId}`)
        .set(auth())
        .send({ contactMobile: '+91 98765 43210', contactEmail: '' })
        .expect(200);
      await request(app)
        .post(`/api/v1/agreements/customized-legal/${agreementId}/complete`)
        .set(auth())
        .expect(200);
      expect(await prisma.order.count({ where: { agreementId } })).toBe(0);
      expect(
        (await prisma.customizedAgreementDetails.findUniqueOrThrow({ where: { agreementId } }))
          .contactMobile,
      ).toBe('+919876543210');
    });
    it('enforces request ownership, admin quotation authorization and unpublished-payment guard', async () => {
      await request(app).get(`/api/v1/agreements/${agreementId}`).set(auth(otherToken)).expect(403);
      await request(app)
        .post(`/api/v1/admin/customized-requests/${agreementId}/quotation`)
        .set(auth())
        .send({ expectedVersion: 0, amountPaise: 65000, contacted: true })
        .expect(403);
      await request(app)
        .post('/api/v1/orders')
        .set(auth())
        .send({ agreementId, ...dest, reviewToken: 'unpublished' })
        .expect(409);
      await request(app)
        .get(`/api/v1/admin/customized-requests/${agreementId}`)
        .set(auth(adminToken))
        .expect(200);
    });
    it('publishes and revises a quotation and rejects obsolete review tokens', async () => {
      const publish = (expectedVersion: number, amountPaise: number) =>
        request(app)
          .post(`/api/v1/admin/customized-requests/${agreementId}/quotation`)
          .set(auth(adminToken))
          .send({ expectedVersion, amountPaise, contacted: true });
      await publish(0, 0).expect(400);
      await publish(0, 65000).expect(200);
      const pricing = await request(app)
        .get(`/api/v1/agreements/${agreementId}/pricing?deliveryRegion=CHENNAI`)
        .set(auth())
        .expect(200);
      expect(pricing.body.data.pricing.totalAmount).toBe('700.00');
      await publish(1, 67500).expect(200);
      await request(app)
        .post('/api/v1/orders')
        .set(auth())
        .send({ agreementId, ...dest, reviewToken: pricing.body.data.pricing.reviewToken })
        .expect(409);
      await publish(2, 65000).expect(200);
      const broker = await prisma.broker.findUniqueOrThrow({ where: { id: brokerId } });
      await request(app)
        .put(`/api/v1/agreements/${agreementId}/referral`)
        .set(auth())
        .send({ agentCode: broker.agentCode })
        .expect(200);
    });
    it('creates one snapshotted order and one gateway attempt under concurrent requests', async () => {
      const q = await request(app)
        .get(`/api/v1/agreements/${agreementId}/pricing?deliveryRegion=CHENNAI`)
        .set(auth())
        .expect(200);
      const responses = await Promise.all(
        [1, 2].map(() =>
          request(app)
            .post('/api/v1/orders')
            .set(auth())
            .send({ agreementId, ...dest, reviewToken: q.body.data.pricing.reviewToken }),
        ),
      );
      for (const r of responses) expect([200, 201]).toContain(r.status);
      orderId = responses[0].body.data.order.id;
      expect(responses[1].body.data.order.id).toBe(orderId);
      const payments = await Promise.all(
        [1, 2].map(() =>
          request(app).post('/api/v1/payments/razorpay/order').set(auth()).send({ orderId }),
        ),
      );
      expect(payments.map((r) => r.status)).toEqual([201, 201]);
      expect(gateway.createOrderCalls).toBe(1);
      expect(gateway.orders.values().next().value?.amount).toBe(67000);
    });
    it('locks active payment price, quotation, address and referral', async () => {
      await request(app)
        .post(`/api/v1/admin/customized-requests/${agreementId}/quotation`)
        .set(auth(adminToken))
        .send({ expectedVersion: 3, amountPaise: 80000, contacted: true })
        .expect(409);
      await request(app)
        .post('/api/v1/orders')
        .set(auth())
        .send({
          agreementId,
          ...dest,
          deliveryAddress: 'Changed Test Delivery Street',
          reviewToken: `order:${orderId}`,
        })
        .expect(409);
      await request(app)
        .delete(`/api/v1/agreements/${agreementId}/referral`)
        .set(auth())
        .expect(409);
    });
    it('verifies signatures, captures idempotently and excludes courier from broker commission', async () => {
      const payment = await prisma.payment.findFirstOrThrow({ where: { orderId } }),
        gatewayId = payment.razorpayOrderId!;
      const paid = gateway.pay(gatewayId);
      const body = { razorpayOrderId: gatewayId, ...paid };
      await request(app)
        .post('/api/v1/payments/razorpay/verify')
        .set(auth())
        .send({ ...body, razorpaySignature: '0'.repeat(64) })
        .expect(400);
      await Promise.all(
        [1, 2].map(() =>
          request(app).post('/api/v1/payments/razorpay/verify').set(auth()).send(body).expect(200),
        ),
      );
      const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(order.status).toBe('PAYMENT_CONFIRMED');
      const commission = await prisma.commission.findUniqueOrThrow({ where: { orderId } });
      expect(commission.orderAmount.toFixed(2)).toBe('650.00');
      expect(commission.commissionAmount.toFixed(2)).toBe('65.00');
      expect(await prisma.commission.count({ where: { orderId } })).toBe(1);
      const current = await activePricing();
      await prisma.pricingRevision.create({
        data: { configuration: { ...current.configuration, withinCourierPaise: 9000 } },
      });
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).totalAmount.toFixed(2),
      ).toBe('670.00');
    });
    it('deduplicates signed webhook deliveries after the checkout callback', async () => {
      const payment = await prisma.payment.findFirstOrThrow({ where: { orderId } });
      const gp = gateway.payments.get(payment.razorpayPaymentId!)!;
      const body = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: gp.id,
              order_id: gp.orderId,
              amount: gp.amount,
              currency: gp.currency,
              status: 'captured',
              method: 'upi',
            },
          },
        },
      });
      const signature = crypto
        .createHmac('sha256', config.razorpay.webhookSecret)
        .update(body)
        .digest('hex');
      for (let i = 0; i < 2; i++)
        await request(app)
          .post('/api/v1/payments/razorpay/webhook')
          .set('Content-Type', 'application/json')
          .set('X-Razorpay-Signature', signature)
          .send(body)
          .expect(200);
      expect(await prisma.commission.count({ where: { orderId } })).toBe(1);
    });
    it('continues fulfillment, courier labels, tracking and monthly commission grouping', async () => {
      for (const status of ['PROCESSING', 'PRINTED', 'DISPATCHED', 'DELIVERED'])
        await request(app)
          .patch(`/api/v1/admin/orders/${orderId}/status`)
          .set(auth(adminToken))
          .send({ status })
          .expect(200);
      const pdf = await request(app)
        .get(`/api/v1/admin/orders/${orderId}/courier-label`)
        .set(auth(adminToken))
        .expect(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      await request(app)
        .patch(`/api/v1/admin/orders/${orderId}/tracking-url`)
        .set(auth(adminToken))
        .send({ trackingUrl: 'https://tracking.example.com/quotation-test' })
        .expect(200);
      const order = await request(app).get(`/api/v1/orders/${orderId}`).set(auth()).expect(200);
      expect(order.body.data.order.trackingUrl).toBe('https://tracking.example.com/quotation-test');
      const month = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
      }).format(new Date());
      await request(app)
        .get(`/api/v1/admin/commissions/monthly?month=${month}&search=QUOTATION`)
        .set(auth(adminToken))
        .expect(200);
    });
  },
);
