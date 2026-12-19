import request from 'supertest';
import { Prisma } from '@prisma/client';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import {
  createAdmin,
  createCustomer,
  seedReferenceData,
  completeHouseRentalPayload,
  completeDeliveryPayload,
} from './helpers/factories';
import { providers } from '../src/services/providers';
import { FakeRazorpayGateway } from './helpers/fakes';
import { activePricing } from '../src/services/pricing-configuration.service';

(process.env.TEST_DATABASE_URL ? describe : describe.skip)(
  'Agent discount HTTP and stored payment snapshots',
  () => {
    let token: string, adminToken: string, agreementId: string;
    let original: Prisma.InputJsonValue;
    const gateway = new FakeRazorpayGateway();
    const previousGateway = providers.getPaymentGateway();
    const auth = (value = token) => ({ Authorization: `Bearer ${value}` });
    const pricing = async () =>
      (
        await request(app)
          .get(`/api/v1/agreements/${agreementId}/pricing?deliveryRegion=CHENNAI`)
          .set(auth())
          .expect(200)
      ).body.data.pricing;
    const apply = (agentCode: string) =>
      request(app)
        .put(`/api/v1/agreements/${agreementId}/referral`)
        .set(auth())
        .send({ agentCode });
    const save = async (amount: number) => {
      const current = await activePricing();
      return request(app)
        .put('/api/v1/admin/pricing')
        .set(auth(adminToken))
        .send({
          expectedVersion: current.version,
          configuration: { ...current.configuration, agentCodeDiscountPaise: amount },
        })
        .expect(200);
    };
    const order = async () =>
      request(app)
        .post('/api/v1/orders')
        .set(auth())
        .send({
          agreementId,
          ...completeDeliveryPayload,
          reviewToken: (await pricing()).reviewToken,
        })
        .expect((res) => {
          expect([200, 201]).toContain(res.status);
        });
    beforeAll(async () => {
      await resetDatabase();
      await seedReferenceData();
      token = (await createCustomer()).token;
      adminToken = (await createAdmin()).token;
      const current = await activePricing();
      original = current.configuration;
      await prisma.pricingRevision.create({
        data: { configuration: { ...current.configuration, agentCodeDiscountPaise: 3000 } },
      });
      for (const agentCode of ['DISCOUNT_A', 'DISCOUNT_B'])
        await prisma.broker.create({
          data: { name: agentCode, mobile: '9876543210', agentCode, commissionRate: 10 },
        });
      const created = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set(auth())
        .send(completeHouseRentalPayload)
        .expect(201);
      agreementId = created.body.data.agreement.id;
      await request(app)
        .post(`/api/v1/agreements/house-rental/${agreementId}/complete`)
        .set(auth())
        .expect(200);
      await request(app)
        .put(`/api/v1/agreements/${agreementId}/stamp-paper`)
        .set(auth())
        .send({ optionCode: 'STAMP_100' })
        .expect(200);
      providers.setPaymentGateway(gateway);
    });
    afterAll(async () => {
      providers.setPaymentGateway(previousGateway);
      if (original) await prisma.pricingRevision.create({ data: { configuration: original } });
      await prisma.$disconnect();
    });
    it('handles no code, repeated application, replacement, invalid replacement and removal', async () => {
      expect((await pricing()).totalAmount).toBe('350.00');
      for (const code of ['DISCOUNT_A', 'DISCOUNT_A', 'DISCOUNT_B']) {
        await apply(code).expect(200);
        expect(await pricing()).toMatchObject({
          originalAmount: '350.00',
          agentCodeDiscount: '30.00',
          totalAmount: '320.00',
        });
      }
      await apply('INVALID_CODE').expect(400);
      expect((await pricing()).totalAmount).toBe('350.00');
      await apply('DISCOUNT_A').expect(200);
      await request(app)
        .delete(`/api/v1/agreements/${agreementId}/referral`)
        .set(auth())
        .expect(200);
      expect((await pricing()).agentCodeDiscount).toBe('0.00');
      await apply('DISCOUNT_A').expect(200);
    });
    it('enforces admin access and amount validation, persists zero and new values', async () => {
      const current = await activePricing();
      await request(app)
        .put('/api/v1/admin/pricing')
        .set(auth())
        .send({ expectedVersion: current.version, configuration: current.configuration })
        .expect(403);
      for (const invalid of [-1, '', 'abc', null, 1.2, 1000000000]) {
        await request(app)
          .put('/api/v1/admin/pricing')
          .set(auth(adminToken))
          .send({
            expectedVersion: current.version,
            configuration: { ...current.configuration, agentCodeDiscountPaise: invalid },
          })
          .expect(400);
      }
      await save(0);
      expect(
        (await request(app).get('/api/v1/admin/pricing').set(auth(adminToken)).expect(200)).body
          .data.pricing.configuration.agentCodeDiscountPaise,
      ).toBe(0);
      expect((await pricing()).totalAmount).toBe('350.00');
      await save(4500);
      expect((await pricing()).totalAmount).toBe('305.00');
    });
    it('rejects a stale referral snapshot even when replacing a code leaves the amount unchanged', async () => {
      const first = (await order()).body.data.order;
      await apply('DISCOUNT_B').expect(200);
      await request(app)
        .post('/api/v1/payments/razorpay/order')
        .set(auth())
        .send({ orderId: first.id })
        .expect(409);
      expect(gateway.createOrderCalls).toBe(0);
      const refreshed = (await order()).body.data.order;
      expect(refreshed.referralCode).toBe('DISCOUNT_B');
      expect(refreshed.totalAmount).toBe(first.totalAmount);
    });
    it('requires renewed review before gateway creation and verifies an older payment after settings change', async () => {
      const stale = await pricing();
      const first = (await order()).body.data.order;
      await save(5000);
      await request(app)
        .post('/api/v1/orders')
        .set(auth())
        .send({ agreementId, ...completeDeliveryPayload, reviewToken: stale.reviewToken })
        .expect(409);
      await request(app)
        .post('/api/v1/payments/razorpay/order')
        .set(auth())
        .send({ orderId: first.id })
        .expect(409);
      expect(gateway.createOrderCalls).toBe(0);
      const updated = (await order()).body.data.order;
      expect(updated.pricingSnapshot).toMatchObject({
        originalAmount: '350.00',
        agentCodeDiscount: '50.00',
        totalAmount: '300.00',
      });
      const checkout = (
        await request(app)
          .post('/api/v1/payments/razorpay/order')
          .set(auth())
          .send({ orderId: updated.id })
          .expect(201)
      ).body.data.checkout;
      expect(checkout.amount).toBe(30000);
      expect(checkout.currency).toBe('INR');
      await save(1000);
      expect(await pricing()).toMatchObject({
        frozen: true,
        originalAmount: '350.00',
        agentCodeDiscount: '50.00',
        totalAmount: '300.00',
      });
      const resumed = (
        await request(app)
          .post('/api/v1/payments/razorpay/order')
          .set(auth())
          .send({ orderId: updated.id })
          .expect(201)
      ).body.data.checkout;
      expect(resumed.razorpayOrderId).toBe(checkout.razorpayOrderId);
      expect(resumed.amount).toBe(30000);
      const paid = gateway.pay(checkout.razorpayOrderId);
      await request(app)
        .post('/api/v1/payments/razorpay/verify')
        .set(auth())
        .send({ razorpayOrderId: checkout.razorpayOrderId, ...paid })
        .expect(200);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: updated.id } })).status).toBe(
        'PAYMENT_CONFIRMED',
      );
      expect(
        (
          await prisma.commission.findUniqueOrThrow({ where: { orderId: updated.id } })
        ).commissionAmount.toFixed(2),
      ).toBe('30.00');
    });
  },
);
