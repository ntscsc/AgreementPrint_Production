import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { AppError } from '../utils/AppError';
import { AgreementFull, agreementLifecycle } from './agreement-lifecycle.service';
import { amountWords, integerWords } from '../utils/agreement-number-words';
import logger from '../utils/logger';
import { render, protectPdf, rendererFingerprint } from '../../renderer/render-docx.cjs';

export interface SourceRule {
  context: string;
  sample: string;
  field: string;
  transform: string;
  optional: boolean;
  occurrences: number;
}
export interface ClientTemplate {
  file: string;
  sha256: string;
  agreementType: string;
  language: string;
  stampValue: number;
  format: string;
  pageCount: number | null;
  rules: SourceRule[];
  renderedFields: string[];
}
export interface RenderedAgreement {
  pages: { image: string; width: number; height: number }[];
  pdf: Buffer;
  text: string;
  docx?: Buffer;
}
export interface Replacement extends SourceRule {
  value: string;
}
const backendRoot = path.resolve(__dirname, '../..');
export const templateDirectory = () =>
  process.env.CLIENT_TEMPLATE_DIR
    ? path.resolve(process.env.CLIENT_TEMPLATE_DIR)
    : path.resolve(backendRoot, '../Agreements_for_website');
export const readClientTemplates = async (): Promise<ClientTemplate[]> =>
  JSON.parse(await fs.readFile(path.join(backendRoot, 'config/client-template-map.json'), 'utf8'));

export async function resolveClientTemplate(
  type: string,
  language: string | null,
  stampValue: number | null
) {
  const templates = await readClientTemplates();
  const selected = templates.find(
    (t) => t.agreementType === type && t.language === language && t.stampValue === stampValue
  );
  if (!selected)
    throw new AppError(
      'Agreement template is not available for the selected language and stamp-paper type.',
      409,
      'CLIENT_TEMPLATE_UNAVAILABLE',
      { agreementType: type, language, stampValue }
    );
  const source = path.join(templateDirectory(), selected.file);
  let bytes: Buffer;
  try {
    bytes = await fs.readFile(source);
  } catch {
    throw new AppError(
      'The selected agreement template file is unavailable.',
      503,
      'CLIENT_TEMPLATE_MISSING',
      { agreementType: type, language, stampValue, expectedTemplate: selected.file }
    );
  }
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== selected.sha256)
    throw new AppError(
      'The agreement template has changed and its field mapping must be reviewed.',
      409,
      'CLIENT_TEMPLATE_CHANGED',
      { expectedTemplate: selected.file }
    );
  return { template: selected, source, bytes };
}

export function agreementDetails(a: AgreementFull): Record<string, unknown> {
  return (a.houseRentalDetails || a.leaseDetails || a.shopRentalDetails || {}) as unknown as Record<
    string,
    unknown
  >;
}

const dateValue = (v: unknown) =>
  new Date(String(v)).toISOString().slice(0, 10).split('-').reverse().join('/');
export function buildClientReplacements(
  template: ClientTemplate,
  details: Record<string, unknown>,
  _customerPreview = false
): Replacement[] {
  const errors: { field: string; message: string }[] = [];
  const labels: Record<string, string> = {
    executionPlace: 'Place of execution',
    executionDate: 'Date of execution',
    landlordName: 'Owner name',
    lessorName: 'Owner name',
    tenantName: 'Tenant name',
    lesseeName: 'Tenant name',
    ownerParentName: 'Owner parent or spouse name',
    tenantParentName: 'Tenant parent or spouse name',
    ownerRelationship: 'Owner relationship',
    tenantRelationship: 'Tenant relationship',
    ownerAge: 'Owner age',
    ownerAddress: 'Owner address',
    tenantAddress: 'Tenant address',
    propertyAddress: 'Property address',
    shopAddress: 'Shop address',
    shopName: 'Shop name',
    permittedUse: 'Permitted business use',
    monthlyRent: 'Monthly rent',
    securityDeposit: 'Security deposit',
    leaseAmount: 'Lease amount',
    durationMonths: 'Duration in months',
    rentDueDay: 'Rent due day',
    startDate: 'Start date',
    endDate: 'End date',
  };
  const tamil = template.language === 'TAMIL';
  const replacements = template.rules.map((rule) => {
    const raw = /^witness[12]$/.test(rule.field)
      ? [details[`${rule.field}Name`], details[`${rule.field}Address`]].filter(Boolean).join('\n')
      : rule.field === 'durationMonths'
        ? (details.durationMonths ??
          details.leasePeriodMonths ??
          (Number(details.leasePeriodYears) * 12 || null))
        : details[rule.field];
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      if (!rule.optional && !errors.some((error) => error.field === rule.field))
        errors.push({
          field: rule.field,
          message: `${labels[rule.field] || 'This particular'} is required by the selected client template`,
        });
      return {
        ...rule,
        value: /^witness[12]$/.test(rule.field) ? rule.field.slice(-1) + '.' : '',
      };
    }
    let value = raw instanceof Date ? raw.toISOString() : String(raw);
    switch (rule.transform) {
      case 'date':
        value = dateValue(value);
        break;
      case 'money':
        value = Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });
        break;
      case 'words':
        value = amountWords(value, tamil);
        break;
      case 'numberWords':
        value = `${value}(${integerWords(Number(value))})`;
        break;
      case 'tamilMonths':
        value = `${value} மாதம்`;
        break;
      case 'quotedShop':
        value = `”${value}”`;
        break;
      case 'ordinal': {
        const n = Number(value);
        value +=
          n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
        break;
      }
      case 'tamilDueDay':
        value += '-க்குள்';
        break;
      case 'relationship':
        value =
          (
            { SON_OF: 'மகன்', DAUGHTER_OF: 'மகள்', SPOUSE_OF: 'வாழ்க்கைத் துணை' } as Record<
              string,
              string
            >
          )[value] || '';
        break;
      case 'witness':
        break;
      case 'tamilDate': {
        const d = new Date(value);
        const months = [
          'ஜனவரி',
          'பிப்ரவரி',
          'மார்ச்',
          'ஏப்ரல்',
          'மே',
          'ஜூன்',
          'ஜூலை',
          'ஆகஸ்ட்',
          'செப்டம்பர்',
          'அக்டோபர்',
          'நவம்பர்',
          'டிசம்பர்',
        ];
        value = `${d.getUTCFullYear()}-ம் ஆண்டு ${months[d.getUTCMonth()]} மாதம் ${d.getUTCDate()}ஆம் தேதி`;
        break;
      }
    }
    if (/^witness[12]$/.test(rule.field)) value = `${rule.field.slice(-1)}. ${value}`;
    return { ...rule, value };
  });
  if (errors.length)
    throw new AppError(
      'Complete the particulars required by the selected client template.',
      400,
      'INCOMPLETE_AGREEMENT',
      { errors }
    );
  return replacements;
}

// Render operations are bounded and serialized to avoid starting unbounded browser processes.
let running: Promise<unknown> = Promise.resolve();
let waiting = 0;
const legalCache = new Map<string, { expiresAt: number; output: Promise<RenderedAgreement> }>();
const renderedCache = new Map<string, { expiresAt: number; output: Promise<RenderedAgreement> }>();
export async function renderClientAgreement(
  agreement: AgreementFull,
  customerPreview = false
): Promise<RenderedAgreement & { template: ClientTemplate; fingerprint: string }> {
  const details = agreementDetails(agreement);
  const stampValue = agreement.stampPaperValue ?? agreement.stampPaperOption?.stampValue ?? null;
  let selected: Awaited<ReturnType<typeof resolveClientTemplate>> | undefined;
  try {
    selected = await resolveClientTemplate(
      agreement.agreementType.code,
      details.agreementLanguage as string | null,
      stampValue
    );
    const errors = await agreementLifecycle.validate(agreement);
    if (errors.length)
      throw new AppError(
        'Complete the agreement particulars before previewing.',
        400,
        'INCOMPLETE_AGREEMENT',
        { errors }
      );
    const replacements = buildClientReplacements(selected.template, details, customerPreview);
    const legalFingerprint = crypto
      .createHash('sha256')
      .update(agreement.id)
      .update(selected.template.sha256)
      .update(JSON.stringify(replacements))
      .update(await rendererFingerprint())
      .digest('hex');
    const fingerprint = crypto
      .createHash('sha256')
      .update(legalFingerprint)
      .update(customerPreview ? 'protected-pages-v2' : 'clean-document-v2')
      .digest('hex');
    const cached = renderedCache.get(fingerprint);
    if (cached && cached.expiresAt > Date.now())
      return { ...(await cached.output), template: selected.template, fingerprint };
    if (waiting >= 8)
      throw new AppError('Document preview is busy. Please retry shortly.', 503, 'RENDERER_BUSY');
    waiting++;
    const current = running
      .catch(() => undefined)
      .then(async () => {
        let legal = legalCache.get(legalFingerprint);
        if (!legal || legal.expiresAt <= Date.now()) {
          if (legalCache.size >= 4) {
            const oldest = legalCache.keys().next().value;
            if (oldest) legalCache.delete(oldest);
          }
          legal = {
            expiresAt: Date.now() + 120000,
            output: render(selected!.source, replacements),
          };
          legalCache.set(legalFingerprint, legal);
        }
        let output: RenderedAgreement;
        try {
          output = await legal.output;
        } catch (error) {
          legalCache.delete(legalFingerprint);
          throw error;
        }
        return customerPreview
          ? { ...output, pages: await protectPdf(output.pdf, { stampValue }) }
          : output;
      });
    running = current;
    if (renderedCache.size >= 4) {
      const oldest = renderedCache.keys().next().value;
      if (oldest) renderedCache.delete(oldest);
    }
    renderedCache.set(fingerprint, { expiresAt: Date.now() + 120000, output: current });
    try {
      return { ...(await current), template: selected.template, fingerprint };
    } catch (error) {
      renderedCache.delete(fingerprint);
      throw error;
    } finally {
      waiting--;
    }
  } catch (error) {
    logger.warn('Client agreement rendering failed', {
      agreementId: agreement.id,
      agreementType: agreement.agreementType.code,
      language: details.agreementLanguage,
      stampValue,
      selectedTemplate: selected?.template.file,
      stage: selected ? 'populate/render' : 'resolve',
      code: (error as { code?: string }).code || 'RENDER_FAILED',
    });
    if (error instanceof AppError) throw error;
    const rendererError = error as { code?: string; message?: string };
    if (
      rendererError.code &&
      [
        'CHROMIUM_UNAVAILABLE',
        'LEGACY_CONVERTER_UNAVAILABLE',
        'DOCX_CONVERTER_UNAVAILABLE',
        'TAMIL_FONT_UNAVAILABLE',
        'DOCUMENT_FONT_UNAVAILABLE',
      ].includes(rendererError.code)
    )
      throw new AppError(
        rendererError.message || 'Document rendering runtime is unavailable.',
        503,
        rendererError.code,
        {
          agreementType: agreement.agreementType.code,
          language: details.agreementLanguage,
          stampValue,
          expectedTemplate: selected?.template.file,
        }
      );
    throw new AppError(
      'The agreement could not be rendered. Please retry or contact support.',
      503,
      'CLIENT_TEMPLATE_RENDER_FAILED'
    );
  }
}
