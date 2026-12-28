import Razorpay from 'razorpay';
import {
  RazorpayGateway,
  computeRazorpaySignature,
} from '../src/services/providers/razorpay.gateway';

const fetchGatewayOrder = jest.fn(),
  fetchGatewayPayments = jest.fn();
const create = jest.fn(),
  fetchPayment = jest.fn();
jest.mock('razorpay', () =>
  jest.fn().mockImplementation(() => ({
    api: { rq: { defaults: {} } },
    orders: { create, fetch: fetchGatewayOrder, fetchPayments: fetchGatewayPayments },
    payments: { fetch: fetchPayment },
  })),
);

describe('Official Razorpay SDK Test Mode adapter', () => {
  it('fetches order and associated authoritative payment states for safe reconciliation', async () => {
    const gateway = new RazorpayGateway({ keyId: 'rzp_test_unit', keySecret: 'unit-only-secret' });
    fetchGatewayOrder.mockResolvedValueOnce({
      attempts: 1, amount_paid: 0,
      id: 'order_reconcile',
      amount: '155000',
      currency: 'INR',
      status: 'attempted',
      receipt: 'fixture',
    });
    expect(await gateway.fetchOrder('order_reconcile')).toEqual({
      attempts: 1,
      amountPaid: 0,
      id: 'order_reconcile',
      amount: 155000,
      currency: 'INR',
      status: 'attempted',
      receipt: 'fixture',
    });
    fetchGatewayPayments.mockResolvedValueOnce({
      items: [
        {
          id: 'pay_attempt',
          order_id: 'order_reconcile',
          amount: 155000,
          currency: 'INR',
          status: 'failed',
          method: 'upi',
        },
      ],
    });
    expect((await gateway.fetchOrderPayments('order_reconcile'))[0]).toMatchObject({
      id: 'pay_attempt',
      orderId: 'order_reconcile',
      amount: 155000,
      status: 'failed',
    });
  });

  beforeEach(() => jest.clearAllMocks());
  const cfg = { keyId: 'rzp_test_unit', keySecret: 'unit-only-secret' };
  it('uses the installed SDK to create INR orders in paise', async () => {
    create.mockResolvedValueOnce({
      id: 'order_unit',
      amount: 35000,
      currency: 'INR',
      receipt: 'receipt',
      status: 'created',
    });
    const gateway = new RazorpayGateway(cfg);
    expect(
      (await gateway.createOrder({ amountPaise: 35000, currency: 'INR', receipt: 'receipt' })).id,
    ).toBe('order_unit');
    expect(Razorpay).toHaveBeenCalledWith({ key_id: cfg.keyId, key_secret: cfg.keySecret });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 35000, currency: 'INR' }),
    );
  });
  it('fetches and maps authoritative payment details', async () => {
    fetchPayment.mockResolvedValueOnce({
      id: 'pay_unit',
      order_id: 'order_unit',
      amount: 35000,
      currency: 'INR',
      status: 'captured',
      method: 'card',
    });
    expect(await new RazorpayGateway(cfg).fetchPayment('pay_unit')).toMatchObject({
      orderId: 'order_unit',
      status: 'captured',
      amount: 35000,
    });
  });
  it.each(['rzp_live_forbidden', '', 'invalid'])(
    'rejects non-Test Mode key %s before any SDK request',
    async (keyId) => {
      const gateway = new RazorpayGateway({ ...cfg, keyId });
      expect(gateway.isConfigured()).toBe(false);
      await expect(gateway.fetchPayment('pay_unit')).rejects.toMatchObject({
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
      });
      expect(Razorpay).not.toHaveBeenCalled();
    },
  );
  it('sanitizes SDK errors without returning credential-bearing provider objects', async () => {
    create.mockRejectedValueOnce({ request: { auth: cfg }, error: { description: cfg.keySecret } });
    await expect(
      new RazorpayGateway(cfg).createOrder({
        amountPaise: 35000,
        currency: 'INR',
        receipt: 'receipt',
      }),
    ).rejects.toMatchObject({
      message: 'Unable to create payment order',
      code: 'PAYMENT_GATEWAY_ERROR',
    });
  });
  it('uses the stored order ID and constant-time HMAC comparison', () => {
    const gateway = new RazorpayGateway(cfg);
    const signature = computeRazorpaySignature('order_unit', 'pay_unit', cfg.keySecret);
    expect(gateway.verifyPaymentSignature('order_unit', 'pay_unit', signature)).toBe(true);
    expect(gateway.verifyPaymentSignature('order_other', 'pay_unit', signature)).toBe(false);
  });
});
