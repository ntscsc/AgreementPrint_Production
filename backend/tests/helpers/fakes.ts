import crypto from 'crypto';
import {
  GatewayOrder,
  GatewayPayment,
  PaymentGateway,
  computeRazorpaySignature,
  safeEqualHex,
} from '../../src/services/providers/razorpay.gateway';
import {
  GoogleIdentity,
  GoogleOAuthProvider,
} from '../../src/services/providers/google-oauth.provider';
import { IOtpProvider } from '../../src/services/providers/otp-provider.interface';

export const FAKE_KEY_SECRET = 'fake_razorpay_secret_for_tests';

/** In-memory Razorpay stand-in using real HMAC signatures. */
export class FakeRazorpayGateway implements PaymentGateway {
  orders = new Map<string, GatewayOrder>();
  payments = new Map<string, GatewayPayment>();
  createOrderCalls = 0;

  isConfigured(): boolean {
    return true;
  }
  getKeyId(): string {
    return 'rzp_test_fake';
  }
  async createOrder(input: {
    amountPaise: number;
    currency: string;
    receipt: string;
  }): Promise<GatewayOrder> {
    this.createOrderCalls += 1;
    const order = {
      id: `order_${crypto.randomBytes(7).toString('hex')}`,
      amount: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt,
      status: 'created',
    };
    this.orders.set(order.id, order);
    return order;
  }
  async fetchOrder(orderId: string): Promise<GatewayOrder> {
    const order = this.orders.get(orderId);
    if (!order) throw new Error('unknown order');
    return order;
  }
  async fetchOrderPayments(orderId: string): Promise<GatewayPayment[]> {
    return [...this.payments.values()].filter((payment) => payment.orderId === orderId);
  }
  async fetchPayment(paymentId: string): Promise<GatewayPayment> {
    const p = this.payments.get(paymentId);
    if (!p) throw new Error('payment not found');
    return p;
  }
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
    return safeEqualHex(computeRazorpaySignature(orderId, paymentId, FAKE_KEY_SECRET), signature);
  }

  /** Simulate the customer paying in Razorpay Checkout. */
  pay(razorpayOrderId: string, opts: { status?: string; amount?: number } = {}) {
    const order = this.orders.get(razorpayOrderId);
    if (!order) throw new Error('unknown order');
    const id = `pay_${crypto.randomBytes(7).toString('hex')}`;
    this.payments.set(id, {
      id,
      orderId: razorpayOrderId,
      amount: opts.amount ?? order.amount,
      currency: order.currency,
      status: opts.status ?? 'captured',
      method: 'upi',
    });
    return {
      razorpayPaymentId: id,
      razorpaySignature: computeRazorpaySignature(razorpayOrderId, id, FAKE_KEY_SECRET),
    };
  }
}

export class UnconfiguredGateway extends FakeRazorpayGateway {
  isConfigured(): boolean {
    return false;
  }
}

export class FakeGoogleProvider implements GoogleOAuthProvider {
  constructor(
    public identity: GoogleIdentity,
    private configured = true,
  ) {}
  lastNonce: string | null = null;
  isConfigured(): boolean {
    return this.configured;
  }
  getAuthorizationUrl(state: string, nonce: string): string {
    this.lastNonce = nonce;
    return `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`;
  }
  async exchangeCode(code: string, expectedNonce: string): Promise<GoogleIdentity> {
    if (code !== 'valid-code' || expectedNonce !== this.lastNonce) {
      throw new Error('bad code');
    }
    return this.identity;
  }
}

export class CapturingOtpProvider implements IOtpProvider {
  sent: Array<{ mobile: string; otp: string }> = [];
  async sendOtp(mobileNumber: string, otp: string): Promise<void> {
    this.sent.push({ mobile: mobileNumber, otp });
  }
  last(): string {
    return this.sent[this.sent.length - 1].otp;
  }
}
