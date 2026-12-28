import crypto from 'crypto';
import Razorpay from 'razorpay';
import { AppError } from '../../utils/AppError';

export interface GatewayOrder {
  attempts?: number;
  amountPaid?: number;
  id: string;
  amount: number; // paise
  currency: string;
  receipt: string;
  status: string;
}

export interface GatewayPayment {
  id: string;
  orderId: string;
  amount: number; // paise
  currency: string;
  status: string; // created | authorized | captured | refunded | failed
  method?: string;
  errorCode?: string | null;
  errorDescription?: string | null;
}

export interface PaymentGateway {
  isConfigured(): boolean;
  getKeyId(): string;
  createOrder(input: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<GatewayOrder>;
  fetchPayment(paymentId: string): Promise<GatewayPayment>;
  fetchOrder?(orderId: string): Promise<GatewayOrder>;
  fetchOrderPayments?(orderId: string): Promise<GatewayPayment[]>;
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean;
}

export const safeEqualHex = (a: string, b: string): boolean => {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

export const computeRazorpaySignature = (
  orderId: string,
  paymentId: string,
  secret: string,
): string => crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

export const verifyWebhookSignature = (
  rawBody: Buffer,
  signature: string,
  secret: string,
): boolean => {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
};

/** Live credentials require explicit production configuration; test mode is the default. */
export class RazorpayGateway implements PaymentGateway {
  private client?: Razorpay;

  constructor(
    private readonly cfg: {
      keyId: string;
      keySecret: string;
      allowLive?: boolean;
      nodeEnv?: string;
    },
  ) {}

  isConfigured(): boolean {
    return (
      Boolean(this.cfg.keySecret) &&
      (this.cfg.keyId.startsWith('rzp_test_') ||
        (this.cfg.keyId.startsWith('rzp_live_') &&
          this.cfg.allowLive === true &&
          this.cfg.nodeEnv === 'production'))
    );
  }

  getKeyId(): string {
    return this.cfg.keyId;
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new AppError(
        'Razorpay is not configured for the enabled payment mode',
        503,
        'PAYMENT_GATEWAY_NOT_CONFIGURED',
      );
    }
  }

  private sdk(): Razorpay {
    this.assertConfigured();
    if (!this.client) {
      this.client = new Razorpay({ key_id: this.cfg.keyId, key_secret: this.cfg.keySecret });
      // The SDK has no public timeout option. Bound its underlying HTTP client.
      (
        this.client.api as unknown as { rq: { defaults: { timeout: number } } }
      ).rq.defaults.timeout = 10000;
    }
    return this.client;
  }

  async createOrder(input: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<GatewayOrder> {
    const sdk = this.sdk();
    try {
      const order = await sdk.orders.create({
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        notes: input.notes,
      });
      return {
        id: order.id,
        amount: Number(order.amount),
        currency: order.currency,
        receipt: order.receipt ?? input.receipt,
        status: order.status,
      };
    } catch {
      // SDK errors may contain request credentials; never log or expose them.
      throw new AppError('Unable to create payment order', 502, 'PAYMENT_GATEWAY_ERROR');
    }
  }

  async fetchPayment(paymentId: string): Promise<GatewayPayment> {
    const sdk = this.sdk();
    try {
      const payment = await sdk.payments.fetch(paymentId);
      return {
        id: payment.id,
        orderId: payment.order_id,
        amount: Number(payment.amount),
        currency: payment.currency,
        status: payment.status,
        method: payment.method,
        errorCode: payment.error_code ?? null,
        errorDescription: payment.error_description ?? null,
      };
    } catch {
      throw new AppError('Unable to retrieve payment details', 502, 'PAYMENT_GATEWAY_ERROR');
    }
  }

  async fetchOrder(orderId: string): Promise<GatewayOrder> {
    try {
      const order = await this.sdk().orders.fetch(orderId);
      return {
        attempts: Number(order.attempts),
        amountPaid: Number(order.amount_paid),
        id: order.id,
        amount: Number(order.amount),
        currency: order.currency,
        receipt: order.receipt || '',
        status: order.status,
      };
    } catch {
      throw new AppError(
        'Razorpay order status could not be verified. Check the configured account/mode and retry. No payment lock was removed.',
        502,
        'PAYMENT_RECONCILIATION_UNAVAILABLE',
      );
    }
  }
  async fetchOrderPayments(orderId: string): Promise<GatewayPayment[]> {
    try {
      const collection = await this.sdk().orders.fetchPayments(orderId);
      return collection.items.map((payment) => ({
        id: payment.id,
        orderId: payment.order_id,
        amount: Number(payment.amount),
        currency: payment.currency,
        status: payment.status,
        method: payment.method,
        errorCode: payment.error_code ?? null,
        errorDescription: payment.error_description ?? null,
      }));
    } catch {
      throw new AppError(
        'Razorpay payment attempts could not be verified. Retry reconciliation; no payment lock was removed.',
        502,
        'PAYMENT_RECONCILIATION_UNAVAILABLE',
      );
    }
  }
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
    this.assertConfigured();
    return safeEqualHex(
      computeRazorpaySignature(orderId, paymentId, this.cfg.keySecret),
      signature,
    );
  }
}
