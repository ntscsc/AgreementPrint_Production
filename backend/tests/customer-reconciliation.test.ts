import { Prisma, type Payment } from '@prisma/client';
import prisma from '../src/config/database';
import { PaymentService } from '../src/services/payment.service';

afterEach(() => jest.restoreAllMocks());

interface Observation {
  attempts?: number;
  amountPaid?: number;
  localStatus?: 'FAILED' | 'PROCESSING';
}

const cases: [string, string[], string, Observation?][] = [
  ['paid', ['failed'], 'PENDING'],
  ['attempted', ['created', 'failed'], 'PENDING'],
  ['attempted', ['failed'], 'FAILED'],
  ['created', [], 'READY'],
  ['created', [], 'READY', { attempts: 0, amountPaid: 0 }],
  ['attempted', [], 'PENDING'],
  ['created', [], 'PENDING', { attempts: 1 }],
  ['created', [], 'PENDING', { amountPaid: 10000 }],
  ['attempted', ['failed'], 'PENDING', { attempts: 2 }],
  ['attempted', ['failed', 'authorized'], 'PENDING'],
  ['created', ['created'], 'PENDING'],
  ['attempted', ['failed', 'failed'], 'FAILED', { attempts: 2 }],
  ['created', [], 'FAILED', { localStatus: 'FAILED' }],
  ['attempted', ['failed'], 'FAILED', { localStatus: 'FAILED' }],
  ['attempted', [], 'PENDING', { localStatus: 'FAILED', attempts: 1 }],
  ['paid', ['failed', 'captured'], 'LOCKED', { localStatus: 'FAILED' }],
  ['created', [], 'PENDING', { localStatus: 'PROCESSING' }],
  ['attempted', ['authorized'], 'PENDING', { localStatus: 'FAILED' }],
  ['unknown', [], 'PENDING'],
  ['attempted', ['failed', 'captured'], 'LOCKED'],
];

for (const [status, states, expected, observation] of cases) {
  it(`reconciles ${status} with ${states.join(',')} and ${JSON.stringify(observation)} as ${expected}`, async () => {
    const service = new PaymentService();
    const order = { ...observation, id: 'order_fixture', amount: 10000, currency: 'INR', status };
    const items = states.map((state, index) => ({
      id: 'pay_' + state + index,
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
        razorpayPaymentId: observation?.localStatus ? 'pay_local' : null,
        razorpaySignature: null,
        status: observation?.localStatus ?? 'PENDING',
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
      expected === 'LOCKED'
        ? ['captured']
        : expected === 'FAILED' && observation?.localStatus !== 'FAILED'
          ? ['failed']
          : !observation?.localStatus && states.includes('authorized')
            ? ['authorized']
            : [],
    );
  });
}
