/** Real database/HTTP quotation pricing regressions; external gateway injected. */
import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { providers } from '../src/services/providers';
import { FakeRazorpayGateway } from './helpers/fakes';
import { resetDatabase } from './helpers/db';
import {
  createAdmin,
  createCustomer,
  PDF_BYTES,
  seedReferenceData,
  completeDeliveryPayload,
} from './helpers/factories';
import { reviewedCheckout } from './helpers/reviewed-checkout';
describe('Customized checkout uses the published request-specific quotation', () => {
  let customer: string, admin: string;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    customer = (await createCustomer()).token;
    admin = (await createAdmin()).token;
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });
  async function submission() {
    const uploaded = await request(app)
      .post('/api/v1/agreements/customized-legal')
      .set(auth(customer))
      .field('contactMobile', '9876543210')
      .attach('document', PDF_BYTES, { filename: 'pricing.pdf', contentType: 'application/pdf' })
      .expect(201);
    const id = uploaded.body.data.agreement.id;
    await request(app)
      .post(`/api/v1/agreements/customized-legal/${id}/complete`)
      .set(auth(customer))
      .expect(200);
    return id as string;
  }
  it('requires publication and creates no local order before quotation', async () => {
    const id = await submission();
    const quote = await request(app)
      .get(`/api/v1/agreements/${id}/pricing`)
      .set(auth(customer))
      .expect(200);
    expect(quote.body.data.pricing).toMatchObject({ awaitingQuotation: true, totalAmount: null });
    const attempted = await request(app)
      .post('/api/v1/orders')
      .set(auth(customer))
      .send({ ...completeDeliveryPayload, agreementId: id, reviewToken: 'no-quotation' })
      .expect(409);
    expect(attempted.body.error.code).toBe('QUOTATION_REQUIRED');
    expect(await prisma.order.count({ where: { agreementId: id } })).toBe(0);
  });
  it.each([307.45, 618.9])(
    'charges quoted preparation price %s plus courier exactly once',
    async (fee) => {
      const id = await submission();
      const otherTypes = await prisma.agreementType.findMany();
      await request(app)
        .post(`/api/v1/admin/customized-requests/${id}/quotation`)
        .set(auth(admin))
        .send({ expectedVersion: 0, amountPaise: Math.round(fee * 100), contacted: true })
        .expect(200);
      const quote = await request(app)
        .get(`/api/v1/agreements/${id}/pricing?deliveryRegion=CHENNAI`)
        .set(auth(customer))
        .expect(200);
      expect(quote.body.data.pricing).toMatchObject({
        serviceFee: fee.toFixed(2),
        courierCharge: '50.00',
        totalAmount: (fee + 50).toFixed(2),
        stampPaperCost: '0.00',
        stampPaper: null,
      });
      const orderResponse = await request(app)
        .post('/api/v1/orders')
        .set(auth(customer))
        .send(await reviewedCheckout(customer, { ...completeDeliveryPayload, agreementId: id }))
        .expect(201);
      const order = orderResponse.body.data.order;
      expect(Number(order.baseAmount)).toBe(fee);
      expect(Number(order.totalAmount)).toBe(Number((fee + 50).toFixed(2)));
      const original = providers.getPaymentGateway(),
        gateway = new FakeRazorpayGateway();
      providers.setPaymentGateway(gateway);
      try {
        const init = await request(app)
          .post('/api/v1/payments/razorpay/order')
          .set(auth(customer))
          .send({ orderId: order.id })
          .expect(201);
        expect(init.body.data.checkout.amount).toBe(Math.round((fee + 50) * 100));
        expect(gateway.orders.get(init.body.data.checkout.razorpayOrderId)?.amount).toBe(
          Math.round((fee + 50) * 100),
        );
        expect(
          (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paidAt,
        ).toBeNull();
      } finally {
        providers.setPaymentGateway(original);
      }
      expect(await prisma.agreementType.findMany()).toEqual(otherTypes);
    },
  );
});
