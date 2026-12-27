import request from 'supertest';
import JSZip from 'jszip';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import { createAdmin, createCustomer, seedReferenceData, completeDeliveryPayload } from './helpers/factories';
import { reviewedCheckout } from './helpers/reviewed-checkout';
import { FakeRazorpayGateway } from './helpers/fakes';
import { providers } from '../src/services/providers';
import { buildClientReplacements, resolveClientTemplate } from '../src/services/client-template.service';
import { populateAgreement } from '../renderer/populate-docx.cjs';
import { previewDocx } from '../renderer/render-docx.cjs';
import { shopLeaseEndDate } from '../src/services/shop-lease-particulars';

jest.mock('../renderer/render-docx.cjs', () => ({
  ...jest.requireActual('../renderer/render-docx.cjs'),
  previewDocx: jest.fn().mockResolvedValue([]),
}));

const base = {
  lessorName: 'Sample Owner', lesseeName: 'Sample Tenant',
  lessorContact: '9876543210', lesseeContact: '9876543211',
  ownerAge: 42, tenantAge: 39,
  ownerAddress: '17 Synthetic Owner Lane', tenantAddress: '24 Synthetic Tenant Lane',
  shopName: 'Sample Studio', permittedUse: 'Ceramics studio',
  doorNumber: '16', street: 'Synthetic Road', locality: 'Test Area', city: 'Chennai',
  state: 'Tamil Nadu', pincode: '600001',
  leaseAmount: 465123.50, durationMonths: 1, startDate: '2028-01-31T00:00:00.000Z',
  electricityResponsibility: 'OWNER', noticePeriodMonths: 4,
  witness2Name: 'Test Witness', witness2Address: 'Witness Lane',
  wordParticulars: { ownerTitle: 'Mrs', tenantTitle: 'Mr', customRules: ['First custom condition.\nSecond line & details.', 'தமிழ் விதி'] },
  reviewConfirmed: true,
};

describe('Shop Lease document content', () => {
  it('uses the inclusive end date for leap years and month-end anniversaries', () => {
    expect(shopLeaseEndDate(new Date('2028-01-31'), 1)?.toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(shopLeaseEndDate(new Date('2027-01-31'), 1)?.toISOString()).toBe('2027-02-28T00:00:00.000Z');
    expect(shopLeaseEndDate(new Date('2028-02-29'), 12)?.toISOString()).toBe('2029-02-28T00:00:00.000Z');
    expect(shopLeaseEndDate(new Date('2028-02-01'), 1)?.toISOString()).toBe('2028-02-29T00:00:00.000Z');
  });

  it.each(['TAMIL', 'ENGLISH'])('preserves seven standard conditions and editable %s particulars for both stamps', async (language) => {
    const digest = [];
    const tamil = language === 'TAMIL';
    for (const stamp of [100, 200]) {
      const { bytes, template } = await resolveClientTemplate('SHOP_LEASE', language, stamp);
      const replacements = buildClientReplacements(template, { ...base, endDate: '2028-02-29' });
        const optional = buildClientReplacements(template, {
          ...base,
          permittedUse: '',
          lesseeContact: '',
          endDate: '2028-02-29',
        });
        const blank = await populateAgreement(bytes, optional, { textOnly: true });
        expect(blank.paragraphs.map((p) => p.text).join(' ')).not.toMatch(/{{|}}|“”/);
      const options = { customRules: base.wordParticulars.customRules };
      const { paragraphs } = await populateAgreement(bytes, replacements, { ...options, textOnly: true });
      const final = await populateAgreement(bytes, replacements, { ...options, finalWordLayout: true });
      expect(final.paragraphs).toEqual(paragraphs);
      digest.push(template.sha256);
      const numbered = paragraphs.filter((p) => p.number);
      expect(numbered.map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(numbered[1].text).toContain('4,65,123.5');
      expect(numbered[1].text).toMatch(tamil ? /கொடுக்கவேண்டும்/ : /shall pay/);
      expect(numbered[2].text).toMatch(tamil ? /வாடகை ஏதும்.*வட்டி ஏதும்/ : /no rent.*no interest/);
      expect(numbered[3].text).toContain(tamil ? '1-வது பார்ட்டி' : 'by the first party');
      expect(numbered[4].text).toContain('29/02/2028');
      expect(numbered[6].text.match(tamil ? /4 மாத/g : /4 months/g)).toHaveLength(2);
      expect(numbered[7].text).toBe(options.customRules[0]);
      const schedule = paragraphs.find((p) => /PROPERTY SCHEDULE|குத்தகை விவரம்/u.test(p.text));
      expect(paragraphs.indexOf(schedule!)).toBeGreaterThan(paragraphs.indexOf(numbered[8]));
      expect(paragraphs.map((p) => p.text).join(' ')).toContain(tamil
        ? '600001, Tamil Nadu, Chennai, Test Area, Synthetic Road, 16'
        : '16, Synthetic Road, Test Area, Chennai, Tamil Nadu, 600001');
      const zip = await JSZip.loadAsync(final.docx);
      const xml = await zip.file('word/document.xml')!.async('string');
      expect(xml).toMatch(/<w:pgMar[^>]*w:top="1200"/);
      expect(xml).toMatch(/<w:pgSz[^>]*w:w="11906"[^>]*w:h="16838"/);
      expect(xml).toContain('Sample Owner');
      expect(xml).toContain('Test Witness');
      expect(xml).not.toMatch(/DRAFT|\{\{|<w:drawing|Aadhaar|ஆதார்/u);
    }
    expect(digest[0]).toBe(digest[1]);
  });
});

describe('Shop Lease checkout against an isolated database', () => {
  const headers = (token: string) => ({ Authorization: 'Bearer ' + token });
  const root = '/api/v1/agreements/shop-lease';
  const gateway = new FakeRazorpayGateway();
  let owner: string, admin: string, other: string;
  const previousPreview = process.env.SHOP_LEASE_LOCAL_PREVIEW;
  const previousLanguages = process.env.SHOP_LEASE_APPROVED_LANGUAGES;

  beforeAll(async () => {
    delete process.env.SHOP_LEASE_APPROVED_LANGUAGES;
    delete process.env.SHOP_LEASE_LOCAL_PREVIEW;
    await resetDatabase();
    await seedReferenceData();
    await prisma.agreementType.create({ data: { code: 'SHOP_LEASE', name: 'Shop Lease Agreement' } });
    await prisma.stampPaperOption.update({ where: { code: 'STAMP_200' }, data: { applicableAgreementTypes: [] } });
    await prisma.broker.create({ data: { name: 'Test Broker', mobile: '9876543214', agentCode: 'SHOPTEST', commissionRate: 5 } });
    admin = (await createAdmin()).token;
    owner = (await createCustomer()).token;
    other = (await createCustomer()).token;
    providers.setPaymentGateway(gateway);
  });
  afterAll(async () => {
    if (previousPreview === undefined) delete process.env.SHOP_LEASE_LOCAL_PREVIEW;
    else process.env.SHOP_LEASE_LOCAL_PREVIEW = previousPreview;
    if (previousLanguages === undefined) delete process.env.SHOP_LEASE_APPROVED_LANGUAGES;
    else process.env.SHOP_LEASE_APPROVED_LANGUAGES = previousLanguages;
    await resetDatabase();
    await prisma.$disconnect();
  });

  it('gates publication and uses approved pricing, broker discounts and private Word delivery', async () => {
    const list = async () => (await request(app).get('/api/v1/agreement-types').expect(200)).body.data.agreementTypes;
    expect((await list()).some((type: { code: string }) => type.code === 'SHOP_LEASE')).toBe(true);
    await request(app).post(root).set(headers(owner)).send({ agreementLanguage: 'ENGLISH' }).expect(201);
    process.env.SHOP_LEASE_LOCAL_PREVIEW = 'true';
    expect(await list()).toContainEqual(expect.objectContaining({ code: 'SHOP_LEASE', languages: ['TAMIL', 'ENGLISH'] }));
    const created = await request(app).post(root).set(headers(owner)).send({ agreementLanguage: 'TAMIL' }).expect(201);
    const id = created.body.data.agreement.id;
    expect(created.body.data.agreement.shopLeaseDetails).toMatchObject({
      durationMonths: 11, electricityResponsibility: 'TENANT', noticePeriodMonths: 3,
    });
    const typed = root + '/' + id;
    const generic = '/api/v1/agreements/' + id;
    await request(app).get(typed).set(headers(other)).expect(403);
    await request(app).post(typed + '/complete').set(headers(owner)).expect(400);
    await request(app).patch(typed).set(headers(owner)).send({ leaseAmount: 0 }).expect(400);
    await request(app).patch(typed).set(headers(owner)).send({ monthlyRent: 100 }).expect(400);
    await request(app).patch(typed).set(headers(owner)).send({ ...base, reviewConfirmed: false }).expect(200);
    await request(app).get(generic + '/preview').set(headers(owner)).expect(400);
    await request(app).patch(typed).set(headers(owner)).send({ reviewConfirmed: true }).expect(200);
    const restored = await request(app).get(typed).set(headers(owner)).expect(200);
    expect(restored.body.data.agreement.shopLeaseDetails).toMatchObject({
      endDate: '2028-02-29T00:00:00.000Z', leaseAmount: '465123.5', permittedUse: 'Ceramics studio',
    });
    expect(restored.body.data.agreement.shopLeaseDetails.leaseAmountWords).toMatch(/[\u0B80-\u0BFF]/);
    const preview = async () => (await request(app).get(generic + '/preview').set(headers(owner)).expect(200)).body.data.preview;
    const beforeStamp = await preview();
    expect(beforeStamp).toMatchObject({ mode: 'AGREEMENT_TEXT', language: 'TAMIL' });

    const pricingPath = '/api/v1/admin/pricing';
    const { pricing } = (await request(app).get(pricingPath).set(headers(admin)).expect(200)).body.data;
    const configuration = {
      ...pricing.configuration, agentCodeDiscountPaise: 3000, withinCourierPaise: 5000,
      shopLeasePricingApproved: false,
      standard: { ...pricing.configuration.standard, SHOP_LEASE: { 100: 39900, 200: 57900 } },
    };
    const pending = await request(app).put(pricingPath).set(headers(admin))
      .send({ expectedVersion: pricing.version, configuration }).expect(200);
    await request(app).put(generic + '/stamp-paper').set(headers(owner)).send({ optionCode: 'STAMP_100' }).expect(200);
    const blocked = await request(app).get(generic + '/pricing').set(headers(owner)).expect(200);
    expect(blocked.body.data.pricing).toMatchObject({
      awaitingShopLeaseApproval: true, stampPaper: { stampValue: 100 },
    });
    process.env.SHOP_LEASE_APPROVED_LANGUAGES = 'TAMIL';
    await request(app).put(pricingPath).set(headers(admin)).send({
      expectedVersion: pending.body.data.pricing.version,
      configuration: { ...configuration, shopLeasePricingApproved: true },
    }).expect(200);
    await request(app).put(generic + '/referral').set(headers(owner)).send({ agentCode: 'SHOPTEST' }).expect(200);
    for (const stamp of [100, 200]) {
      const selected = await request(app).put(generic + '/stamp-paper').set(headers(owner)).send({ optionCode: 'STAMP_' + stamp }).expect(200);
      expect(selected.body.data.pricing.stampPaper.stampValue).toBe(stamp);
      expect(await preview()).toEqual(beforeStamp);
    }
    await request(app).post(typed + '/complete').set(headers(owner)).expect(200);
    const checkout = await reviewedCheckout(owner, { ...completeDeliveryPayload, agreementId: id, deliveryRegion: 'CHENNAI', deliveryAddressSource: 'OWNER', deliveryAddress: base.ownerAddress });
    const order = (await request(app).post('/api/v1/orders').set(headers(owner)).send(checkout).expect(201)).body.data.order;
    expect(order).toMatchObject({ agreement: { id }, totalAmount: '599', deliveryAddress: base.ownerAddress, deliveryAddressSource: 'OWNER' });
    const docRoute = '/api/v1/admin/orders/' + order.id + '/agreement-word';
    await request(app).post(docRoute).set(headers(admin)).expect(404);
    const started = await request(app).post('/api/v1/payments/razorpay/order').set(headers(owner)).send({ orderId: order.id });
    expect([200, 201]).toContain(started.status);
    const razorpayOrderId = started.body.data.checkout.razorpayOrderId;
    const paid = { ...gateway.pay(razorpayOrderId), razorpayOrderId };
    for (let i = 0; i < 2; i++)
      await request(app).post('/api/v1/payments/razorpay/verify').set(headers(owner)).send(paid).expect(200);
    const document = (await request(app).post(docRoute).set(headers(admin)).expect(200)).body.data.document;
    expect(document.originalFilename).toMatch(/\.docx$/);
    const downloadPath = '/api/v1/admin/documents/' + document.id + '/download';
    await request(app).get(downloadPath).set(headers(owner)).expect(403);
    const download = await request(app).get(downloadPath).set(headers(admin)).buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      }).expect(200).expect('Content-Type', /wordprocessingml/);
    await request(app).get('/api/v1/admin/orders/' + order.id + '/agreement-preview').set(headers(admin)).expect(200);
    expect(previewDocx).toHaveBeenCalledWith(download.body);
    await request(app).patch('/api/v1/admin/orders/' + order.id + '/tracking-details').set(headers(admin))
      .send({ courierName: 'Fixture Courier', trackingNumber: 'FIXTURE-POD-1' }).expect(200);
    const tracking = await request(app).get('/api/v1/orders/' + order.id + '/tracking').set(headers(owner)).expect(200);
    expect(JSON.stringify(tracking.body)).toContain('FIXTURE-POD-1');
    const checked = await request(app).get('/api/v1/admin/orders/' + order.id).set(headers(admin)).expect(200);
    expect(checked.body.data.order).toMatchObject({
      agreementWordEligible: true, stampPaperValue: 200, deliveryAddress: base.ownerAddress,
      agreement: { agreementType: { code: 'SHOP_LEASE' } },
      commission: { commissionAmount: '28.95' },
    });
    const filtered = await request(app).get('/api/v1/admin/orders').query({ search: 'Shop Lease' })
      .set(headers(admin)).expect(200);
    expect(filtered.body.data.orders).toContainEqual(expect.objectContaining({ id: order.id }));
    expect(await prisma.document.count({ where: { orderId: order.id, documentType: 'GENERATED_AGREEMENT_WORD' } })).toBe(1);
  });
});
