import { Prisma, type Payment } from '@prisma/client';
import prisma from '../src/config/database';
import { PaymentService } from '../src/services/payment.service';

afterEach(() => jest.restoreAllMocks());

it.each([
  ['paid', ['failed'], 'PENDING'],
  ['attempted', ['created', 'failed'], 'PENDING'],
  ['attempted', ['failed'], 'FAILED'],
  ['created', [], 'READY'],
  ['attempted', ['failed', 'captured'], 'LOCKED'],
] as const)('reconciles %s with %j as %s', async (status, states, expected) => {
  const service = new PaymentService();
  const order = { id: 'order_fixture', amount: 10000, currency: 'INR', status };
  const items = states.map((state) => ({
    id: 'pay_' + state,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    status: state,
  }));
  jest.spyOn(prisma.payment, 'findMany').mockResolvedValue([
    {
      id: 'fixture',
      orderId: 'local',
      amount: new Prisma.Decimal(100),
      currency: order.currency,
      razorpayOrderId: order.id,
      razorpayPaymentId: null,
      razorpaySignature: null,
      status: 'PENDING',
      paymentMethod: null,
      gatewayResponse: null,
      signatureVerified: false,
      verifiedAt: null,
      verificationSource: null,
      failureCode: null,
      failureReason: null,
      failedAt: null,
      paidAt: null,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    } satisfies Payment,
  ]);
  const apply = jest.fn();
  Object.assign(service, {
    loadOwnedOrder: jest
      .fn()
      .mockResolvedValueOnce({ status: 'PENDING_PAYMENT' })
      .mockResolvedValue({
        status: expected === 'LOCKED' ? 'CONFIRMED' : 'PENDING_PAYMENT',
        paidAt: expected === 'LOCKED',
      }),
    gateway: () => ({ fetchOrder: async () => order, fetchOrderPayments: async () => items }),
    applyGatewayPayment: apply,
  });
  expect(await service.reconcileCustomer('customer', 'local')).toEqual({ status: expected });
  expect(apply.mock.calls.map((call) => call[1].status)).toEqual(
    expected === 'LOCKED' ? ['captured'] : expected === 'FAILED' ? ['failed'] : [],
  );
});
