import request from 'supertest';
import JSZip from 'jszip';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import {
  createAdmin,
  createCustomer,
  seedReferenceData,
  completeDeliveryPayload,
} from './helpers/factories';
import { reviewedCheckout } from './helpers/reviewed-checkout';
import { FakeRazorpayGateway } from './helpers/fakes';
import { providers } from '../src/services/providers';
import {
  buildClientReplacements,
  resolveClientTemplate,
} from '../src/services/client-template.service';
import { populateAgreement } from '../renderer/populate-docx.cjs';
import { previewDocx, render as nativeRender } from '../renderer/render-docx.cjs';

jest.mock('../renderer/render-docx.cjs', () => ({
  ...jest.requireActual('../renderer/render-docx.cjs'),
  previewDocx: jest.fn().mockResolvedValue([]),
  render: jest.fn(),
}));

const variants = [
  ['HOUSE_RENTAL', 'house-rental'],
  ['LEASE', 'lease'],
  ['SHOP_RENTAL', 'shop-rental'],
] as const;
const languages = ['ENGLISH', 'TAMIL'] as const;
const customRules = [
  'Keep the listed fixtures. <condition> & preserve wording.',
  'தமிழ் விதி ' + 'நிபந்தனை '.repeat(120),
];
const base = {
  premisesUsage: 'Residential',
  doorNumber: '12',
  street: 'Test Street',
  locality: 'Test Locality',
  city: 'Chennai',
  district: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600001',
  ownerAddress: 'Test Owner Street, ' + 'Long address segment, '.repeat(12),
  tenantAddress: 'Test Tenant Street',
  durationMonths: 6,
  startDate: '2027-01-15T00:00:00.000Z',
  endDate: '2027-07-14T00:00:00.000Z',
  electricityResponsibility: 'OWNER',
  electricityDepositResponsibility: 'TENANT',
  noticePeriodMonths: 1,
  wordParticulars: {
    ownerTitle: 'Mrs',
    tenantTitle: 'Mr',
    annualIncrease: 7.5,
    paintingDeduction: 0,
    customRules,
  },
  witness1Name: 'First Witness',
  reviewConfirmed: true,
};
function payload(type: string, agreementLanguage: string) {
  const lease = type === 'LEASE',
    shop = type === 'SHOP_RENTAL';
  const names = lease
    ? { lessorName: 'Mr. Test Owner', lesseeName: 'Test Tenant', leaseAmount: 250000 }
    : {
        landlordName: 'Mr. Test Owner',
        tenantName: 'Test Tenant',
        leasePeriodMonths: 6,
        monthlyRent: 12500,
        securityDeposit: 50000,
        rentDueDay: 5,
      };
  return {
    ...base,
    ...names,
    agreementLanguage,
    ...(shop
      ? {
          premisesUsage: 'Commercial',
          shopName: 'Test Shop',
          shopAddress: 'Test Shop Road',
          permittedUse: 'Retail',
          ownerAge: 51,
        }
      : { propertyType: 'house', propertyAddress: 'Test Property Road' }),
  };
}

describe('Word template and reading preview parity', () => {
  it.each(variants.flatMap(([type]) => languages.map((language) => [type, language] as const)))(
    '%s %s preserves both stamp layouts and produces the same complete agreement text',
    async (type, language) => {
      const data = payload(type, language);
      const all = [];
      for (const stamp of [100, 200]) {
        const { bytes, template } = await resolveClientTemplate(type, language, stamp);
        const replacements = buildClientReplacements(template, data);
        const options = { customRules, splitClauseAfter: template.splitClauseAfter };
        const preview = await populateAgreement(bytes, replacements, {
          ...options,
          textOnly: true,
        });
        const word = await populateAgreement(bytes, replacements, { ...options, finalWordLayout: true });
        expect(word.paragraphs).toEqual(preview.paragraphs);
        const zip = await JSZip.loadAsync(word.docx);
        const xml = await zip.file('word/document.xml')!.async('string');
        expect(xml).toContain('&lt;condition&gt; &amp;');
        expect(xml).toContain('w:numPr');
        expect(xml).toMatch(/<w:pgMar[^>]*w:top="1200"/);
        expect(xml).toMatch(/<w:pgSz[^>]*w:w="11906"[^>]*w:h="16838"/);
        expect(xml.match(/<w:sectPr\b/g)).toHaveLength(1);
        expect(xml).not.toMatch(/<w:drawing\b|<w:pict\b/);
        expect(xml).not.toMatch(/\bDRAFT\b|Demised|Shenbagaperumal|Ramasami/iu);
        const texts = preview.paragraphs.map(({ text }) => text);
        const text = texts.join('\n');
        expect(text).toContain(language === 'TAMIL' ? 'திருமதி.Test Owner' : 'Mrs. Test Owner');
        expect(text).toContain(language === 'TAMIL' ? 'திரு.Test Tenant' : 'Mr. Test Tenant');
        expect(text).not.toContain('Mr. Test Owner');
        expect(text).toContain('14/07/2027');
        expect(text).toContain('First Witness');
        expect(text).not.toContain('Shenbagaperumal');
        const clauses = preview.paragraphs.filter((paragraph) => paragraph.number !== null);
        expect(clauses.at(-2)?.text).toBe(customRules[0]);
        expect(clauses.at(-1)?.text).toBe(customRules[1].trim());
        expect(clauses.map((clause) => clause.number)).toEqual(clauses.map((_, i) => i + 1));
        if (type === 'HOUSE_RENTAL' && language === 'ENGLISH')
          expect(clauses.find((clause) => clause.number === 12)?.text).toContain('7.5%');
        if (language === 'ENGLISH') {
          expect(text).toContain('Rs.0/- towards painting');
          expect(text).toMatch(/\b(?:One Month|1 month’s) notice/u);
        } else {
          expect(text).toContain('1 மாத');
          expect(text).not.toContain('2022-ம் ஆண்டு');
        }
        const optional = await populateAgreement(
          bytes,
          buildClientReplacements(template, {
            ...data,
            ownerParentName: 'Owner Relative',
            ownerRelationship: 'SPOUSE_OF',
          }),
          { splitClauseAfter: template.splitClauseAfter, textOnly: true },
        );
        expect(optional.paragraphs.map((p) => p.text).join(' ')).toContain('Owner Relative');
        expect(optional.paragraphs.map((p) => p.text).join(' ')).not.toContain(customRules[0]);
        all.push(texts.map((line) => line.replace(/\s+/g, ' ').replace(/ +([.,;])/g, '$1')));
      }
      expect(all[1]).toEqual(all[0]);
    },
  );
});

describe('Phase 3 workflow against an isolated database', () => {
  const customerAuth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const gateway = new FakeRazorpayGateway();
  let admin: string;
  let owner: string;
  let other: string;
  let payable = '';
  let autoPayable = '';

  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData({ serviceFee: 250 });
    await prisma.stampPaperOption.update({
      where: { code: 'STAMP_200' },
      data: { applicableAgreementTypes: [] },
    });
    admin = (await createAdmin()).token;
    owner = (await createCustomer()).token;
    other = (await createCustomer()).token;
    providers.setPaymentGateway(gateway);
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  it.each(
    variants.flatMap(([type, slug]) =>
      languages.map((language) => [type, slug, language] as const),
    ),
  )(
    '%s %s %s saves particulars, requires both titles and previews before stamp selection',
    async (type, slug, language) => {
      const data = payload(type, language);
      const draft = await request(app)
        .post(`/api/v1/agreements/${slug}`)
        .set(customerAuth(owner))
        .send({
          ...data,
          wordParticulars: { ...base.wordParticulars, ownerTitle: null, tenantTitle: null },
        })
        .expect(201);
      const id = draft.body.data.agreement.id;
      const root = `/api/v1/agreements/${id}`;
      const typeRoot = `/api/v1/agreements/${slug}/${id}`;
      const invalid = await request(app)
        .post(`${root}/validate`)
        .set(customerAuth(owner))
        .expect(200);
      expect(invalid.body.data.errors.map((e: { field: string }) => e.field)).toEqual(
        expect.arrayContaining(['ownerTitle', 'tenantTitle']),
      );
      await request(app)
        .patch(typeRoot)
        .set(customerAuth(owner))
        .send({ wordParticulars: { ...base.wordParticulars, customRules: [' ', ...customRules] } })
        .expect(200);
      const saved = await request(app).get(root).set(customerAuth(owner)).expect(200);
      const detail = Object.values(saved.body.data.agreement).find(
        (v) => v && typeof v === 'object' && 'wordParticulars' in v,
      );
      expect(detail).toMatchObject({
        wordParticulars: { customRules: [customRules[0], customRules[1].trim()] },
      });
      await request(app).get(`${root}/preview`).set(customerAuth(other)).expect(403);
      await request(app).get(`${root}/preview`).expect(401);
      jest.mocked(nativeRender).mockClear();
      {
        const before = await request(app)
          .get(`${root}/preview`)
          .set(customerAuth(owner))
          .expect(200);
        expect(before.body.data.preview).toMatchObject({ mode: 'AGREEMENT_TEXT', language });
        expect(before.body.data.preview.pages).toBeUndefined();
        for (const [stamp, optionCode] of [
          [100, 'STAMP_100'],
          [200, 'STAMP_200'],
        ]) {
          const selected = await request(app)
            .put(`${root}/stamp-paper`)
            .set(customerAuth(owner))
            .send({ optionCode })
            .expect(200);
          expect(selected.body.data.pricing.stampPaper.stampValue).toBe(stamp);
        }
        const after = await request(app)
          .get(`${root}/preview`)
          .set(customerAuth(owner))
          .expect(200);
        expect(after.body.data.preview).toEqual(before.body.data.preview);
        expect(nativeRender).not.toHaveBeenCalled();
      }
      if (type === 'HOUSE_RENTAL' && language === 'ENGLISH') {
        await request(app).post(`${typeRoot}/complete`).set(customerAuth(owner)).expect(200);
        payable = id;
      }
      if (type === 'SHOP_RENTAL' && language === 'TAMIL') {
        await request(app).post(`${typeRoot}/complete`).set(customerAuth(owner)).expect(200);
        autoPayable = id;
      }
    },
  );

  it('generates only after verified payment, retries safely and protects the Word download', async () => {
    const body = await reviewedCheckout(owner, {
      ...completeDeliveryPayload,
      agreementId: payable,
    });
    const made = await request(app)
      .post('/api/v1/orders')
      .set(customerAuth(owner))
      .send(body)
      .expect(201);
    const orderId = made.body.data.order.id;
    const path = `/api/v1/admin/orders/${orderId}/agreement-word`;
    await request(app).post(path).expect(401);
    await request(app).post(path).set(customerAuth(owner)).expect(403);
    await request(app).post(path).set(customerAuth(admin)).expect(404);
    const frozen = (await prisma.order.findUniqueOrThrow({ where: { id: orderId } }))
      .agreementWordPlan;
    expect(frozen).toMatchObject({ stampValue: 200 });
    const started = await request(app)
      .post('/api/v1/payments/razorpay/order')
      .set(customerAuth(owner))
      .send({ orderId });
    expect([200, 201]).toContain(started.status);
    const razorpayOrderId = started.body.data.checkout.razorpayOrderId;
    await request(app)
      .post('/api/v1/payments/razorpay/failure')
      .set(customerAuth(owner))
      .send({ razorpayOrderId, code: 'CHECKOUT_DISMISSED' })
      .expect(200);
    await request(app).post(path).set(customerAuth(admin)).expect(404);
    await prisma.order.update({
      where: { id: orderId },
      data: { agreementWordPlan: { ...(frozen as object), sha256: 'unavailable-fixture-source' } },
    });
    const capture = { ...gateway.pay(razorpayOrderId), razorpayOrderId };
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set(customerAuth(other))
      .send(capture)
      .expect(403);
    for (let i = 0; i < 2; i++)
      await request(app)
        .post('/api/v1/payments/razorpay/verify')
        .set(customerAuth(owner))
        .send(capture)
        .expect(200);
    await request(app).post(path).set(customerAuth(admin)).expect(503);
    const paid = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(paid.paidAt).not.toBeNull();
    expect(paid.agreementWordFailedAt).not.toBeNull();
    await prisma.order.update({
      where: { id: orderId },
      data: { agreementWordPlan: frozen as object },
    });
    const replies = await Promise.all(
      [1, 2].map(() => request(app).post(path).set(customerAuth(admin)).expect(200)),
    );
    const doc = replies[0].body.data.document;
    expect(doc.originalFilename).toMatch(/\.docx$/);
    expect(doc.id).toBe(replies[1].body.data.document.id);
    expect(
      await prisma.document.count({ where: { orderId, documentType: 'GENERATED_AGREEMENT_WORD' } }),
    ).toBe(1);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).agreementWordFailedAt,
    ).toBeNull();
    const download = `/api/v1/admin/documents/${doc.id}/download`;
    await request(app).get(download).set(customerAuth(owner)).expect(403);
    await request(app).get(download).expect(401);
    const file = await request(app).get(download).set(customerAuth(admin)).buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
        res.on('error', callback);
      }).expect(200);
    expect(file.headers['content-type']).toMatch(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    const downloaded = await JSZip.loadAsync(file.body);
    expect(await downloaded.file('word/document.xml')!.async('string')).toContain('Test Owner');
    await request(app).get(`/api/v1/admin/orders/${orderId}/agreement-preview`)
      .set(customerAuth(admin)).expect(200);
    expect(previewDocx).toHaveBeenCalledWith(file.body);
    const customerOrder = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set(customerAuth(owner))
      .expect(200);
    expect(customerOrder.body.data.order.documents).not.toContainEqual(
      expect.objectContaining({ id: doc.id }),
    );
  });

  it('automatically persists the final Tamil Word document after a verified capture', async () => {
    const body = await reviewedCheckout(owner, { ...completeDeliveryPayload, agreementId: autoPayable });
    const made = await request(app).post('/api/v1/orders').set(customerAuth(owner)).send(body).expect(201);
    const orderId = made.body.data.order.id;
    const started = await request(app).post('/api/v1/payments/razorpay/order').set(customerAuth(owner)).send({ orderId });
    expect([200, 201]).toContain(started.status);
    const razorpayOrderId = started.body.data.checkout.razorpayOrderId;
    await request(app).post('/api/v1/payments/razorpay/verify').set(customerAuth(owner))
      .send({ ...gateway.pay(razorpayOrderId), razorpayOrderId }).expect(200);
    const where = { orderId, documentType: 'GENERATED_AGREEMENT_WORD' as const, status: 'ACTIVE' as const };
    let doc = await prisma.document.findFirst({ where });
    for (let attempt = 0; !doc && attempt < 40; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      doc = await prisma.document.findFirst({ where });
    }
    expect(doc?.originalFilename).toMatch(/\.docx$/);
  });
});
