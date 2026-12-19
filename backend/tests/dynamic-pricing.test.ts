import { resolveAgreementOrder } from '../src/services/paid-order';
import { Prisma } from '@prisma/client';
import {
  configurationSchema,
  classifyDelivery,
  fromPaise,
  savePricing,
} from '../src/services/pricing-configuration.service';
import { pricingService, toPaise } from '../src/services/pricing.service';
import prisma from '../src/config/database';
import { createCustomizedLegalSchema } from '../src/validators/customized-legal.validator';
import { createOrderSchema } from '../src/validators/commerce.validator';
import { publishQuotation } from '../src/services/customized-quotation.service';

const defaults = () => ({
  standard: {
    HOUSE_RENTAL: { '100': 30000, '200': 40000 },
    LEASE: { '100': 30000, '200': 40000 },
    SHOP_RENTAL: { '100': 30000, '200': 40000 },
  },
  agentCodeDiscountPaise: 3000,
  withinCourierPaise: 5000,
  outsideCourierPaise: 10000,
  withinPincodes: ['600001'],
  outsidePincodes: ['625001'],
  regionSource: 'Synthetic test fixtures only; not a client-approved production boundary',
});
const within = {
  deliveryRegion: 'CHENNAI',
  deliveryPincode: '600001',
  deliveryCity: 'Chennai',
  deliveryState: 'Tamil Nadu',
};
const outside = {
  deliveryRegion: 'OTHER_DISTRICT',
  deliveryPincode: '625001',
  deliveryCity: 'Madurai',
  deliveryState: 'Tamil Nadu',
};

describe('Versioned pricing and explicit customer-selected delivery regions (unit tests, database mocked)', () => {
  let config: ReturnType<typeof defaults>;
  beforeEach(() => {
    config = defaults();
    jest.spyOn(prisma.pricingRevision, 'findFirst').mockImplementation(
      () =>
        Promise.resolve({
          version: 1,
          configuration: config,
          createdAt: new Date(),
          adminId: null,
          adminName: null,
        }) as unknown as ReturnType<typeof prisma.pricingRevision.findFirst>,
    );
    jest.spyOn(prisma.agreementType, 'findUnique').mockImplementation(
      (args: Prisma.AgreementTypeFindUniqueArgs) =>
        Promise.resolve({
          id: args.where.id,
          code: args.where.id,
          serviceFee: new Prisma.Decimal(999),
        }) as unknown as ReturnType<typeof prisma.agreementType.findUnique>,
    );
    jest.spyOn(prisma.stampPaperOption, 'findUnique').mockImplementation(
      (args: Prisma.StampPaperOptionFindUniqueArgs) =>
        Promise.resolve({
          id: args.where.id,
          code: args.where.id,
          stampValue: Number(args.where.id),
          price: new Prisma.Decimal(999),
          isActive: true,
          applicableAgreementTypes: [],
        }) as unknown as ReturnType<typeof prisma.stampPaperOption.findUnique>,
    );
  });
  afterEach(() => jest.restoreAllMocks());
  it.each(
    ['HOUSE_RENTAL', 'LEASE', 'SHOP_RENTAL'].flatMap((type) =>
      [100, 200].flatMap((stamp) =>
        [false, true].map((remote) => ({
          type,
          stamp,
          remote,
          expected: stamp + 200 + (remote ? 100 : 50),
        })),
      ),
    ),
  )('$type / $stamp / outside=$remote = $expected', async ({ type, stamp, remote, expected }) => {
    const q = await pricingService.quote(type, String(stamp), 'test', remote ? outside : within);
    expect(q.totalAmount).toBe(expected.toFixed(2));
    expect(q.serviceFee).toBe('200.00');
    expect(q.stampPaperCost).toBe(stamp.toFixed(2));
    expect(toPaise(q.raw.total)).toBe(expected * 100);
  });
  it('defaults missing discount settings to INR 30 and accepts saved zero', () => {
    const legacy = { ...defaults(), agentCodeDiscountPaise: undefined };
    expect(configurationSchema.parse(legacy).agentCodeDiscountPaise).toBe(3000);
    expect(
      configurationSchema.parse({ ...legacy, agentCodeDiscountPaise: 0 }).agentCodeDiscountPaise,
    ).toBe(0);
  });
  it.each([-1, '', '3000', null, 1.5, 1000000000])('rejects unsupported discount %s', (value) => {
    expect(
      configurationSchema.safeParse({
        ...defaults(),
        agentCodeDiscountPaise: value,
      }).success,
    ).toBe(false);
  });
  it('applies a single flat discount and recalculates without a referral', async () => {
    const quote = () =>
      pricingService.quote('HOUSE_RENTAL', '100', 'test', within, prisma, {
        isActive: true,
      });
    expect((await quote()).originalAmount).toBe('350.00');
    expect((await quote()).agentCodeDiscount).toBe('30.00');
    expect(toPaise((await quote()).raw.total)).toBe(32000);
    expect((await pricingService.quote('HOUSE_RENTAL', '100', 'test', within)).totalAmount).toBe(
      '350.00',
    );
    config.agentCodeDiscountPaise = 0;
    expect((await quote()).totalAmount).toBe('350.00');
    config.agentCodeDiscountPaise = 999999999;
    expect((await quote()).totalAmount).toBe('1.00');
    expect((await quote()).agentCodeDiscount).toBe('349.00');
  });
  it('revalidates agent activity before quoting', async () => {
    await expect(
      pricingService.quote('HOUSE_RENTAL', '100', 'test', within, prisma, {
        isActive: false,
      }),
    ).rejects.toMatchObject({ code: 'INACTIVE_AGENT_CODE' });
  });
  it('uses independent dynamic prices and zero delivery with exact paise', async () => {
    config.standard.HOUSE_RENTAL['100'] = 35001;
    config.withinCourierPaise = 0;
    expect((await pricingService.quote('HOUSE_RENTAL', '100', 'test', within)).totalAmount).toBe(
      '350.01',
    );
    expect((await pricingService.quote('LEASE', '100', 'test', within)).totalAmount).toBe('300.00');
    expect(fromPaise(1).toFixed(2)).toBe('0.01');
  });
  it('does not include courier before the delivery address is supplied', async () => {
    const q = await pricingService.quote('HOUSE_RENTAL', '100');
    expect(q.totalAmount).toBe('300.00');
    expect(q.courierCharge).toBeNull();
    expect(q.deliveryRegion).toBeNull();
  });
  it('changes the review token whenever pricing changes', async () => {
    const old = await pricingService.quote('LEASE', '100', 'test', within);
    config.withinCourierPaise = 6000;
    const current = await pricingService.quote('LEASE', '100', 'test', within);
    expect(old.totalAmount).toBe('350.00');
    expect(current.totalAmount).toBe('360.00');
    expect(old.reviewToken).not.toBe(current.reviewToken);
  });
  it.each(['600999', '999999'])(
    'uses the selected region without a PIN eligibility requirement: %s',
    (pin) => {
      expect(classifyDelivery(config, { ...within, deliveryPincode: pin }).courierPaise).toBe(5000);
      expect(classifyDelivery(config, { ...outside, deliveryPincode: pin }).courierPaise).toBe(
        10000,
      );
    },
  );
  it('requires an explicit region and never infers it from city or PIN', () => {
    for (const deliveryRegion of [undefined, '', 'WITHIN_CHENNAI', 'unknown'])
      expect(() => classifyDelivery(config, { ...within, deliveryRegion })).toThrow(
        'Select Chennai or Other District',
      );
    expect(
      classifyDelivery(config, {
        ...outside,
        deliveryCity: 'Chennai',
        deliveryPincode: '600001',
      }).region,
    ).toBe('OTHER_DISTRICT');
  });
  it.each([-1, 1.5, Number.NaN, Infinity, 1000000000])(
    'rejects unsupported courier paise %s',
    (n) => {
      expect(configurationSchema.safeParse({ ...config, withinCourierPaise: n }).success).toBe(
        false,
      );
    },
  );
  it('rejects under-denomination prices while deprecated PIN configuration cannot block checkout', () => {
    config.standard.LEASE['100'] = 9999;
    expect(configurationSchema.safeParse(config).success).toBe(false);
    config = defaults();
    config.outsidePincodes = ['600001'];
    config.regionSource = '';
    expect(configurationSchema.safeParse(config).success).toBe(true);
    config.withinPincodes = [];
    expect(classifyDelivery(config, within).courierPaise).toBe(5000);
  });
  it('requires a published custom quotation and never uses the old fixed fee', async () => {
    jest.spyOn(prisma.customizedAgreementDetails, 'findUnique').mockResolvedValue(null);
    await expect(
      pricingService.quote('CUSTOMIZED_LEGAL', null, 'test', within),
    ).rejects.toMatchObject({ code: 'QUOTATION_REQUIRED' });
  });
  it.each([
    [within, '700.00'],
    [outside, '750.00'],
  ] as const)('adds only courier to a customized quotation', async (delivery, total) => {
    jest.spyOn(prisma.customizedAgreementDetails, 'findUnique').mockResolvedValue({
      quotationAmount: new Prisma.Decimal(650),
      quotationPublishedAt: new Date(),
      quotationVersion: 2,
    } as unknown as Prisma.CustomizedAgreementDetailsGetPayload<Record<string, never>>);
    const q = await pricingService.quote('CUSTOMIZED_LEGAL', '100', 'test', delivery);
    expect(q.totalAmount).toBe(total);
    expect(q.stampPaperCost).toBe('0.00');
    expect(q.stampPaper).toBeNull(); // Legacy custom stamp fields are not a second pricing source.
    expect(q.quotationVersion).toBe(2);
  });
  it('rejects concurrent admin saves using expected version', async () => {
    const tx = {
      $executeRaw: jest.fn(),
      pricingRevision: prisma.pricingRevision,
    };
    jest
      .spyOn(prisma, '$transaction')
      .mockImplementation(async (fn: unknown) =>
        (fn as (client: typeof tx) => Promise<unknown>)(tx),
      );
    await expect(savePricing({ id: 'admin', fullName: 'Admin' }, 99, config)).rejects.toMatchObject(
      { code: 'PRICING_VERSION_CONFLICT' },
    );
  });
});

describe('Customized request input contracts', () => {
  it.each(['9876543210', '+91 98765 43210', '919876543210'])('normalizes mobile %s', (mobile) => {
    const parsed = createCustomizedLegalSchema.parse({
      body: { contactMobile: mobile, contactEmail: '' },
    });
    expect(parsed.body.contactMobile).toBe('+919876543210');
    expect(parsed.body.contactEmail).toBe('');
  });
  it.each(['123', '5555555555', 'letters9876543210'])('rejects invalid mobile %s', (mobile) =>
    expect(
      createCustomizedLegalSchema.safeParse({
        body: { contactMobile: mobile },
      }).success,
    ).toBe(false),
  );
  it('validates email only when present', () => {
    expect(createCustomizedLegalSchema.safeParse({ body: { contactEmail: '' } }).success).toBe(
      true,
    );
    expect(
      createCustomizedLegalSchema.safeParse({
        body: { contactEmail: 'person@example.com' },
      }).success,
    ).toBe(true);
    expect(
      createCustomizedLegalSchema.safeParse({
        body: { contactEmail: 'invalid' },
      }).success,
    ).toBe(false);
  });
  it('requires a reviewed pricing token on the public order contract and rejects supplied prices', () => {
    expect(
      createOrderSchema.safeParse({
        body: {
          agreementId: 'b91e2c9e-3f72-4c54-9b59-d7ba0ae9af13',
          totalAmount: 1,
        },
      }).success,
    ).toBe(false);
  });
});

describe('Quotation lifecycle financial locks (transaction mocked)', () => {
  afterEach(() => jest.restoreAllMocks());
  const request = (
    order: {
      paidAt: Date | null;
      status: string;
      payments: { razorpayOrderId?: string; status: string }[];
    } | null = null,
    version = 1,
  ) => ({
    agreementType: { code: 'CUSTOMIZED_LEGAL' },
    status: 'SUBMITTED',
    customerId: 'customer',
    customizedDetails: {
      quotationVersion: version,
      contactMobile: '+919876543210',
      quotationAmount: new Prisma.Decimal(600),
    },
    order,
  });
  function transaction(a: ReturnType<typeof request>) {
    const tx = {
      $queryRaw: jest.fn(),
      agreement: { findUnique: jest.fn().mockResolvedValue(a) },
      customizedAgreementDetails: {
        update: jest.fn().mockResolvedValue({ quotationVersion: 2 }),
      },
      activityLog: { create: jest.fn() },
      notification: { create: jest.fn() },
    };
    jest
      .spyOn(prisma, '$transaction')
      .mockImplementation(async (fn: unknown) =>
        (fn as (client: typeof tx) => Promise<unknown>)(tx),
      );
    return tx;
  }
  const input = {
    expectedVersion: 1,
    amountPaise: 65000,
    contacted: true as const,
    notes: 'Reviewed',
  };
  it.each([
    { paidAt: new Date(), status: 'PAYMENT_CONFIRMED', payments: [] },
    {
      paidAt: null,
      status: 'PENDING_PAYMENT',
      payments: [{ razorpayOrderId: 'order_open', status: 'FAILED' }],
    },
  ])('blocks paid or outstanding gateway orders', async (order) => {
    const tx = transaction(request(order));
    await expect(publishQuotation('id', 'admin', input)).rejects.toMatchObject({
      code: 'QUOTATION_LOCKED',
    });
    expect(tx.customizedAgreementDetails.update).not.toHaveBeenCalled();
  });
  it('rejects an obsolete expected quotation version', async () => {
    transaction(request(null, 2));
    await expect(publishQuotation('id', 'admin', input)).rejects.toMatchObject({
      code: 'QUOTATION_VERSION_CONFLICT',
    });
  });
  it('records the previous amount and notifies the customer when publishing', async () => {
    const tx = transaction(request());
    await publishQuotation('id', 'admin', input);
    expect(
      tx.customizedAgreementDetails.update.mock.calls[0][0].data.quotationAmount.toFixed(2),
    ).toBe('650.00');
    expect(tx.activityLog.create.mock.calls[0][0].data.metadata).toMatchObject({
      previousAmount: '600.00',
      amount: '650.00',
      version: 2,
      contacted: true,
    });
    expect(tx.notification.create).toHaveBeenCalledTimes(1);
  });
  it('does not invent legacy contact information', async () => {
    const a = request();
    a.customizedDetails.contactMobile = '';
    transaction(a);
    await expect(publishQuotation('id', 'admin', input)).rejects.toMatchObject({
      code: 'CONTACT_REQUIRED',
    });
  });
});

describe('Customer pricing workflow status regressions', () => {
  it('keeps a submitted standard agreement out of the customized review lifecycle', () => {
    const a = resolveAgreementOrder({
      status: 'SUBMITTED',
      customizedDetails: null,
      order: null,
    });
    expect(a.displayStatus).toBe('SUBMITTED');
    expect(a.checkoutAllowed).toBe(true);
  });
  it('shows customized review status and blocks checkout until a quotation exists', () => {
    const a = resolveAgreementOrder({
      status: 'SUBMITTED',
      customizedDetails: {
        reviewStatus: 'AWAITING_REVIEW',
        quotationAmount: null,
      },
      order: null,
    });
    expect(a.displayStatus).toBe('AWAITING_REVIEW');
    expect(a.checkoutAllowed).toBe(false);
  });
  it('allows a published individualized quotation to proceed to checkout', () => {
    const a = resolveAgreementOrder({
      status: 'SUBMITTED',
      customizedDetails: {
        reviewStatus: 'QUOTATION_AVAILABLE',
        quotationAmount: new Prisma.Decimal(650),
      },
      order: null,
    });
    expect(a.displayStatus).toBe('QUOTATION_AVAILABLE');
    expect(a.checkoutAllowed).toBe(true);
  });
});
