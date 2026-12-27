import {
  buildClientReplacements,
  readClientTemplates,
} from '../src/services/client-template.service';
import * as templates from '../src/services/client-template.service';
import { agreementDocumentService } from '../src/services/agreement-document.service';
import { documentService } from '../src/services/document.service';
import { AgreementFull } from '../src/services/agreement-lifecycle.service';

describe('Customer preview isolation', () => {
  afterEach(() => jest.restoreAllMocks());
  it('uses separate name/address lines and preserves production values for all variants', async () => {
    for (const template of await readClientTemplates()) {
      const details: Record<string, unknown> = {};
      for (const r of template.rules) details[r.field] = 'Test';
      Object.assign(details, {
        monthlyRent: 15000,
        securityDeposit: 30000,
        leaseAmount: 900000,
        noticePeriodMonths: 1,
        durationMonths: 11,
        rentDueDay: 5,
        startDate: '2026-09-01',
        endDate: '2027-07-31',
        executionDate: '2026-12-01',
        witness1Name: 'Name, with comma',
        witness1Address: 'Tamil தமிழ், address\nSecond line',
        witness2Name: null,
        witness2Address: null,
      });
      const clean = buildClientReplacements(template, details);
      const customer = buildClientReplacements(template, details, true);
      expect(customer.find((r) => r.field === 'witness1')?.value).toBe(
        '1. ' + details.witness1Name + '\n' + details.witness1Address,
      );
      expect(customer.find((r) => r.field === 'witness2')?.value).toBe('2.');
      expect(customer).toEqual(clean);
    }
  });
  it('defaults shared/admin previews to clean output and explicitly enables customer mode', async () => {
    jest.spyOn(documentService, 'listForAgreement').mockResolvedValue([]);
    const render = jest.spyOn(templates, 'renderClientAgreement').mockResolvedValue({
      pages: [],
      pdf: Buffer.from(''),
      text: '',
      fingerprint: 'test',
      template: { file: 'test.docx', sha256: 'test', language: 'ENGLISH', stampValue: 100 },
    } as never);
    const agreement = {
      id: 'test',
      agreementType: { code: 'HOUSE_RENTAL' },
      stampPaperValue: 100,
      houseRentalDetails: {},
    } as unknown as AgreementFull;
    await agreementDocumentService.preview(agreement);
    expect(render).toHaveBeenLastCalledWith(agreement, false, true);
    const textPreview = jest.spyOn(templates, 'agreementTextPreview').mockResolvedValue({
      mode: 'AGREEMENT_TEXT',
      language: 'ENGLISH',
      paragraphs: [],
    });
    await agreementDocumentService.preview(agreement, true);
    expect(textPreview).toHaveBeenCalledWith(agreement);
    expect(render).toHaveBeenCalledTimes(1);
  });
});
