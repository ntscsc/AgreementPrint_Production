import path from 'path';
import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import { agreementDocumentService } from '../src/services/agreement-document.service';
import { AgreementFull } from '../src/services/agreement-lifecycle.service';
import {
  readClientTemplates,
  resolveClientTemplate,
  buildClientReplacements,
} from '../src/services/client-template.service';

describe('Client template resolution and field policy', () => {
  it('resolves every actual type/language/denomination combination and checks source hashes', async () => {
    const templates = await readClientTemplates();
    expect(templates.filter((t) => t.agreementType !== 'SHOP_LEASE')).toHaveLength(12);
    expect(templates.filter((t) => t.agreementType === 'SHOP_LEASE')).toHaveLength(4);
    expect(
      new Set(templates.map((t) => `${t.agreementType}/${t.language}/${t.stampValue}`)).size,
    ).toBe(16);
    for (const template of templates) {
      const resolved = await resolveClientTemplate(
        template.agreementType,
        template.language,
        template.stampValue,
      );
      expect(resolved.template.file).toBe(template.file);
      expect(resolved.bytes.length).toBeGreaterThan(1000);
    }
  });
  it.each([100, 200])('uses the approved English Lease %i DOCX directly', async (stamp) => {
    const { template, source, bytes } = await resolveClientTemplate('LEASE', 'ENGLISH', stamp);
    expect(template.file).toBe(`LEASE_AGREEMENT_rs${stamp}.docx`);
    expect(template.format).toBe('DOCX');
    expect(source.endsWith('.docx')).toBe(true);
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    const data: Record<string, unknown> = {
      lessorName: 'Test Lessor',
      lesseeName: 'Test Lessee',
      ownerAddress: 'Owner address',
      tenantAddress: 'Tenant address',
      propertyAddress: 'Property address',
      executionPlace: 'Chennai',
      startDate: '2026-09-01',
      endDate: '2027-07-31',
      durationMonths: 11,
      leaseAmount: 900000,
      witness1Name: 'Witness One',
      witness2Name: 'Witness Two',
    };
    const values = buildClientReplacements(template, data);
    expect(values.find((r) => r.field === 'lessorName')?.value).toBe('Mrs. Test Lessor');
    expect(values.find((r) => r.field === 'leaseAmount' && r.transform === 'money')?.value).toBe(
      '9,00,000',
    );
    expect(template.rules.some((r) => r.field === 'executionDate')).toBe(false);
  });
  it('fails clearly for unavailable variants and missing source files', async () => {
    await expect(resolveClientTemplate('HOUSE_RENTAL', 'FRENCH', 100)).rejects.toMatchObject({
      code: 'CLIENT_TEMPLATE_UNAVAILABLE',
    });
    await expect(resolveClientTemplate('HOUSE_RENTAL', 'ENGLISH', 500)).rejects.toMatchObject({
      code: 'CLIENT_TEMPLATE_UNAVAILABLE',
    });
    const before = process.env.CLIENT_TEMPLATE_DIR;
    process.env.CLIENT_TEMPLATE_DIR = path.join(__dirname, 'missing-template-directory');
    try {
      await expect(resolveClientTemplate('HOUSE_RENTAL', 'ENGLISH', 100)).rejects.toMatchObject({
        code: 'CLIENT_TEMPLATE_MISSING',
      });
    } finally {
      if (before === undefined) delete process.env.CLIENT_TEMPLATE_DIR;
      else process.env.CLIENT_TEMPLATE_DIR = before;
    }
  });
  it('leaves unsupported metadata out and requires source-supported particulars', async () => {
    const template = (await readClientTemplates())[0];
    expect(template.rules.filter((r) => r.field === 'executionDate').map((r) => r.transform)).toEqual(['omit']);
    expect(template.rules.some((r) => r.field === 'ownerEmail')).toBe(false);
    expect(() => buildClientReplacements(template, {})).toThrow('Complete the particulars');
    const values: Record<string, unknown> = {};
    for (const rule of template.rules) values[rule.field] = 'TEST';
    Object.assign(values, {
      monthlyRent: 15000,
      securityDeposit: 30000,
      rentDueDay: 5,
      noticePeriodMonths: 2,
      durationMonths: 11,
      startDate: '2026-09-01',
      endDate: '2027-07-31',
      ownerEmail: 'NEVER_RENDER',
      executionDate: '2026-12-07',
    });
    const replacements = buildClientReplacements(template, values);
    expect(
      replacements.find((r) => r.field === 'monthlyRent' && r.transform === 'money')?.value,
    ).toBe('15,000');
    expect(
      replacements.find((r) => r.field === 'monthlyRent' && r.transform === 'words')?.value,
    ).toBe('Fifteen Thousand');
    expect(JSON.stringify(replacements)).not.toContain('NEVER_RENDER');
  });
  it('keeps unauthenticated customers out of previews and admin document endpoints', async () => {
    const id = '10000000-0000-4000-8000-000000000001';
    expect((await request(app).get(`/api/v1/agreements/${id}/preview`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/admin/orders/${id}/agreement-preview`)).status).toBe(
      401,
    );
  });
  it('returns the existing finalized document even when its template mapping has changed', async () => {
    const agreement = {
      id: '10000000-0000-4000-8000-000000000001',
      status: 'SUBMITTED',
      agreementType: { code: 'HOUSE_RENTAL' },
    } as AgreementFull;
    const now = new Date();
    const existing = {
      id: 'existing-pdf',
      agreementId: agreement.id,
      orderId: null,
      documentType: 'GENERATED_AGREEMENT',
      status: 'ACTIVE',
      originalFilename: 'historical-template.pdf',
      storagePath: 'historical.pdf',
      mimeType: 'application/pdf',
      fileSize: 123,
      createdAt: now,
      updatedAt: now,
    } as const;
    const lookup = jest.spyOn(prisma.document, 'findFirst').mockResolvedValue(existing);
    try {
      const result = await agreementDocumentService.generatePdf(agreement, {
        type: 'ADMIN',
        id: 'admin',
      });
      expect(result).toMatchObject({ generated: false, document: { id: existing.id } });
    } finally {
      lookup.mockRestore();
    }
  });
});
