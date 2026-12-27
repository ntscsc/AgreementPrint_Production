/** Stabilization regressions: real isolated PostgreSQL + HTTP; only the external gateway is injected. */
import request from 'supertest';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { providers } from '../src/services/providers';
import { FakeRazorpayGateway } from './helpers/fakes';
import {
  createAdmin,
  createCustomer,
  completeDeliveryPayload,
  seedReferenceData,
} from './helpers/factories';
import { generateTextPdf } from '../src/utils/pdf.util';
import { activePricing } from '../src/services/pricing-configuration.service';
import { assertTestDatabase } from './helpers/test-safety';

const enabled = !!process.env.TEST_DATABASE_URL;
(enabled ? describe : describe.skip)(
  'Critical customized workflow stabilization (isolated database, fake external gateway)',
  () => {
    const gateway = new FakeRazorpayGateway(),
      previous = providers.getPaymentGateway();
    let customer: string,
      other: string,
      admin: string,
      customerId: string,
      a: string,
      b: string,
      orderId: string,
      gatewayId: string;
    let configuration: Prisma.JsonValue;
    const ownedIds: string[] = [];
    const auth = (token = customer) => ({ Authorization: `Bearer ${token}` });
    const originalA = generateTextPdf({
        title: 'Customer A source',
        body: 'Original distinct customer A agreement alpha.',
      }),
      originalB = generateTextPdf({
        title: 'Customer B source',
        body: 'Original distinct customer B agreement beta.',
      });
    const dest = {
      ...completeDeliveryPayload,
      deliveryRegion: 'CHENNAI',
      deliveryPincode: '600999',
    };
    const upload = async (bytes: Buffer, name: string) => {
      const r = await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set(auth())
        .field('contactMobile', '9876543210')
        .attach('document', bytes, { filename: name, contentType: 'application/pdf' })
        .expect(201);
      const id = r.body.data.agreement.id as string;
      ownedIds.push(id);
      await request(app)
        .post(`/api/v1/agreements/customized-legal/${id}/complete`)
        .set(auth())
        .expect(200);
      return id;
    };
    const publish = (id: string, version: number, amount = 150000) =>
      request(app)
        .post(`/api/v1/admin/customized-requests/${id}/quotation`)
        .set(auth(admin))
        .send({ expectedVersion: version, amountPaise: amount, contacted: true });
    beforeAll(async () => {
      assertTestDatabase(process.env.TEST_DATABASE_URL);
      await seedReferenceData();
      configuration = (await activePricing()).configuration;
      const created = await createCustomer();
      customer = created.token;
      customerId = created.customer.id;
      other = (await createCustomer()).token;
      admin = (await createAdmin()).token;
      providers.setPaymentGateway(gateway);
      a = await upload(originalA, 'Original_A.pdf');
      b = await upload(originalB, 'Original_B.pdf');
    });
    afterAll(async () => {
      providers.setPaymentGateway(previous);
      if (configuration)
        await prisma.pricingRevision.create({
          data: {
            configuration: configuration as Prisma.InputJsonValue,
            adminName: 'Critical integration restoration',
          },
        });
      for (const id of ownedIds)
        await prisma.activityLog.create({
          data: {
            actorType: 'SYSTEM',
            action: 'INTERNAL_VERIFICATION_RECORD_CONFIRMED',
            entityType: 'AGREEMENT',
            entityId: id,
            metadata: {
              provenance:
                'Owned fixture created by critical-workflow.integration.test.ts in isolated database',
            },
          },
        });
      await prisma.$disconnect();
    });
    it('filters at database level by type, submission, workflow and explicit fixture provenance; preserves history', async () => {
      const type = await prisma.agreementType.findUniqueOrThrow({
          where: { code: 'HOUSE_RENTAL' },
        }),
        custom = await prisma.agreementType.findUniqueOrThrow({
          where: { code: 'CUSTOMIZED_LEGAL' },
        });
      const standard = await prisma.agreement.create({
        data: {
          customerId,
          agreementTypeId: type.id,
          referenceNumber: 'LEGITIMATE-TEST-NAME-' + crypto.randomUUID(),
          status: 'SUBMITTED',
          submittedAt: new Date(),
        },
      });
      ownedIds.push(standard.id);
      const legacy = await prisma.agreement.create({
        data: {
          customerId,
          agreementTypeId: custom.id,
          referenceNumber: 'HISTORICAL-' + crypto.randomUUID(),
          status: 'SUBMITTED',
          customizedDetails: { create: {} },
        },
      });
      ownedIds.push(legacy.id);
      const internal = await upload(originalA, 'Internal.pdf');
      await prisma.activityLog.create({
        data: {
          actorType: 'SYSTEM',
          action: 'INTERNAL_VERIFICATION_RECORD_CONFIRMED',
          entityType: 'AGREEMENT',
          entityId: internal,
          metadata: { provenance: 'Explicit internal fixture, not identified by a name filter' },
        },
      });
      const list = await request(app)
        .get('/api/v1/admin/customized-requests?limit=100')
        .set(auth(admin))
        .expect(200);
      const ids = list.body.data.requests.map((r: { id: string }) => r.id);
      expect(ids).toEqual(expect.arrayContaining([a, b]));
      expect(ids).not.toContain(standard.id);
      expect(ids).not.toContain(legacy.id);
      expect(ids).not.toContain(internal);
      const history = await request(app)
        .get('/api/v1/admin/customized-requests?scope=history&limit=100')
        .set(auth(admin))
        .expect(200);
      expect(history.body.data.requests.map((r: { id: string }) => r.id)).toContain(legacy.id);
    });
    it('returns original request-specific filenames and exact binary hashes; denies cross-customer and customer/admin access', async () => {
      for (const [id, bytes, name] of [
        [a, originalA, 'Original_A.pdf'],
        [b, originalB, 'Original_B.pdf'],
      ] as const) {
        const file = await request(app)
          .get(`/api/v1/admin/customized-requests/${id}/source`)
          .set(auth(admin))
          .expect(200);
        expect(file.headers['content-disposition']).toContain(name);
        expect(crypto.createHash('sha256').update(file.body).digest('hex')).toBe(
          crypto.createHash('sha256').update(bytes).digest('hex'),
        );
      }
      await request(app)
        .get(`/api/v1/admin/customized-requests/${a}/source`)
        .set(auth(customer))
        .expect(403);
      await request(app).get(`/api/v1/agreements/${a}`).set(auth(other)).expect(403);
    });
    it('rejects missing and cross-associated source metadata instead of returning a fallback document', async () => {
      const details = await prisma.customizedAgreementDetails.findUniqueOrThrow({
          where: { agreementId: a },
        }),
        source = await prisma.document.findUniqueOrThrow({
          where: { id: details.sourceDocumentId! },
        });
      const foreign = await prisma.document.create({
        data: {
          agreementId: b,
          documentType: 'CUSTOMIZED_SOURCE',
          originalFilename: 'Foreign.pdf',
          storagePath: 'foreign-fixture-' + crypto.randomUUID() + '.pdf',
          mimeType: 'application/pdf',
          fileSize: 1,
        },
      });
      try {
        await prisma.customizedAgreementDetails.update({
          where: { agreementId: a },
          data: { sourceDocumentId: foreign.id },
        });
        await request(app)
          .get(`/api/v1/admin/customized-requests/${a}/source`)
          .set(auth(admin))
          .expect(409);
        const view = await request(app)
          .get(`/api/v1/admin/customized-requests/${a}`)
          .set(auth(admin))
          .expect(200);
        expect(view.body.data.request.customizedDetails.sourceDocument).toBeNull();
        expect(view.body.data.request.customizedDetails.sourceDocumentError).toContain(
          'association',
        );
        await prisma.customizedAgreementDetails.update({
          where: { agreementId: a },
          data: { sourceDocumentId: null },
        });
        await request(app)
          .get(`/api/v1/admin/customized-requests/${a}/source`)
          .set(auth(admin))
          .expect(404);
      } finally {
        await prisma.customizedAgreementDetails.update({
          where: { agreementId: a },
          data: { sourceDocumentId: source.id },
        });
      }
    });
    it('publishes the first quotation with no payment and with a local pending order/payment lacking any gateway ID', async () => {
      expect(await prisma.order.count({ where: { agreementId: a } })).toBe(0);
      await publish(a, 0).expect(200);
      await prisma.order.create({
        data: {
          agreementId: b,
          customerId,
          orderNumber: 'LOCAL-UNPAID-' + crypto.randomUUID(),
          status: 'PENDING_PAYMENT',
          baseAmount: 200,
          totalAmount: 200,
          payments: { create: { amount: 200, status: 'PENDING' } },
        },
      });
      await request(app)
        .post(`/api/v1/admin/customized-requests/${b}/review`)
        .set(auth(admin))
        .expect(200);
      await publish(b, 0).expect(200);
      const q = await request(app)
        .get(`/api/v1/agreements/${a}/pricing?deliveryRegion=CHENNAI`)
        .set(auth())
        .expect(200);
      expect(q.body.data.pricing.totalAmount).toBe('1550.00');
    });
    it('serializes concurrent quotation revisions and rejects stale versions', async () => {
      const results = await Promise.all([publish(a, 1, 151000), publish(a, 1, 152000)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const current = await prisma.customizedAgreementDetails.findUniqueOrThrow({
        where: { agreementId: a },
      });
      await publish(a, current.quotationVersion, 150000).expect(200);
    });
    it('requires a region, uses active server prices, ignores PIN eligibility and rejects monetary overrides', async () => {
      for (const region of ['', 'INVALID', 'WITHIN_CHENNAI'])
        await request(app)
          .get(`/api/v1/agreements/${a}/pricing?deliveryRegion=${region}`)
          .set(auth())
          .expect(400);
      await request(app)
        .post('/api/v1/orders')
        .set(auth())
        .send({ agreementId: a, ...dest, reviewToken: 'stale', courierCharge: 0 })
        .expect(400);
      const q = await request(app)
        .get(`/api/v1/agreements/${a}/pricing?deliveryRegion=OTHER_DISTRICT`)
        .set(auth())
        .expect(200);
      expect(q.body.data.pricing.totalAmount).toBe('1600.00');
    });
    it('blocks unpaid/unpublished legacy checkout even if a legacy gateway identifier exists', async () => {
      const id = await upload(originalA, 'Unquoted_Legacy.pdf');
      const legacy = await prisma.order.create({
        data: {
          agreementId: id,
          customerId,
          orderNumber: 'UNQUOTED-LEGACY-' + crypto.randomUUID(),
          baseAmount: 200,
          totalAmount: 200,
          ...Object.fromEntries(
            Object.entries(dest).filter(([key]) => key !== 'deliveryConfirmed'),
          ),
        },
      });
      const g = await gateway.createOrder({
        amountPaise: 20000,
        currency: 'INR',
        receipt: legacy.orderNumber,
      });
      await prisma.payment.create({
        data: { orderId: legacy.id, amount: 200, razorpayOrderId: g.id },
      });
      const blocked = await request(app)
        .post('/api/v1/payments/razorpay/order')
        .set(auth())
        .send({ orderId: legacy.id })
        .expect(409);
      expect(blocked.body.error.code).toBe('QUOTATION_REQUIRED');
      const q = await request(app).get(`/api/v1/agreements/${id}/pricing`).set(auth()).expect(200);
      expect(q.body.data.pricing.awaitingQuotation).toBe(true);
      expect(q.body.data.pricing.totalAmount).toBeNull();
    });
    it('creates and reuses one frozen gateway order at the reviewed region/quotation amount', async () => {
      const q = await request(app)
        .get(`/api/v1/agreements/${a}/pricing?deliveryRegion=CHENNAI`)
        .set(auth())
        .expect(200);
      const order = await request(app)
        .post('/api/v1/orders')
        .set(auth())
        .send({ agreementId: a, ...dest, reviewToken: q.body.data.pricing.reviewToken })
        .expect(201);
      orderId = order.body.data.order.id;
      const baseline = gateway.createOrderCalls;
      const attempts = await Promise.all(
        [1, 2].map(() =>
          request(app)
            .post('/api/v1/payments/razorpay/order')
            .set(auth())
            .send({ orderId })
            .expect(201),
        ),
      );
      expect(gateway.createOrderCalls - baseline).toBe(1);
      gatewayId = attempts[0].body.data.checkout.razorpayOrderId;
      expect(attempts[0].body.data.checkout.amount).toBe(155000);
      const awaiting = await request(app)
        .get('/api/v1/admin/customized-requests?status=AWAITING_PAYMENT&limit=100')
        .set(auth(admin))
        .expect(200);
      expect(
        awaiting.body.data.requests.find((row: { id: string }) => row.id === a)?.displayStatus,
      ).toBe('AWAITING_PAYMENT');

      const current = await prisma.customizedAgreementDetails.findUniqueOrThrow({
        where: { agreementId: a },
      });
      await publish(a, current.quotationVersion, 180000).expect(409);
    });
    it('rejects an obsolete quotation snapshot even if its numeric amount has not changed', async () => {
      const current = await prisma.customizedAgreementDetails.findUniqueOrThrow({
        where: { agreementId: a },
      });
      try {
        await prisma.customizedAgreementDetails.update({
          where: { agreementId: a },
          data: { quotationVersion: { increment: 1 } },
        });
        const response = await request(app)
          .post('/api/v1/payments/razorpay/order')
          .set(auth())
          .send({ orderId })
          .expect(409);
        expect(response.body.error.code).toBe('QUOTATION_SNAPSHOT_CONFLICT');
      } finally {
        await prisma.customizedAgreementDetails.update({
          where: { agreementId: a },
          data: { quotationVersion: current.quotationVersion },
        });
      }
    });
    it('reconciles a failed attempt without assuming cancellation and keeps the payable quotation locked', async () => {
      const customerStatus = () =>
        request(app).post('/api/v1/payments/razorpay/status').set(auth()).send({ orderId });
      await customerStatus()
        .expect(200)
        .expect((r) => expect(r.body.data.status).toBe('READY'));
      const failure = gateway.pay(gatewayId, { status: 'failed' });
      await customerStatus()
        .expect(200)
        .expect((r) => expect(r.body.data.status).toBe('FAILED'));
      await request(app)
        .post('/api/v1/payments/razorpay/verify')
        .set(auth())
        .send({ razorpayOrderId: gatewayId, ...failure })
        .expect(200);
      const reconciled = await request(app)
        .post(`/api/v1/admin/customized-requests/${a}/reconcile-payment`)
        .set(auth(admin))
        .expect(200);
      expect(reconciled.body.data.reconciliation.locked).toBe(true);
      expect(reconciled.body.data.reconciliation.message).toContain('resume');
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).paidAt).toBeNull();
    });
    it('reconciles actual captured provider state idempotently and retains the original paid snapshot', async () => {
      gateway.pay(gatewayId, { status: 'authorized' });
      const statusUrl = '/api/v1/payments/razorpay/status';
      await request(app)
        .post(statusUrl)
        .set(auth())
        .send({ orderId })
        .expect(200)
        .expect((r) => expect(r.body.data.status).toBe('PENDING'));
      await request(app)
        .post('/api/v1/payments/razorpay/order')
        .set(auth())
        .send({ orderId })
        .expect(409);
      gateway.pay(gatewayId);
      await request(app)
        .post(statusUrl)
        .set(auth())
        .send({ orderId })
        .expect(200)
        .expect((r) => expect(r.body.data.status).toBe('LOCKED'));
      for (let n = 0; n < 2; n++)
        await request(app)
          .post(`/api/v1/admin/customized-requests/${a}/reconcile-payment`)
          .set(auth(admin))
          .expect(200);
      const paid = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(paid.status).toBe('PAYMENT_CONFIRMED');
      expect(paid.totalAmount.toFixed(2)).toBe('1550.00');
      const current = await prisma.customizedAgreementDetails.findUniqueOrThrow({
        where: { agreementId: a },
      });
      await publish(a, current.quotationVersion, 180000).expect(409);
      const config = await activePricing();
      await prisma.pricingRevision.create({
        data: {
          configuration: {
            ...config.configuration,
            withinCourierPaise: 6000,
            outsideCourierPaise: 12000,
          },
        },
      });
      const snapshot = await request(app)
        .get(`/api/v1/agreements/${a}/pricing`)
        .set(auth())
        .expect(200);
      expect(snapshot.body.data.pricing.totalAmount).toBe('1550.00');
    });
  },
);
