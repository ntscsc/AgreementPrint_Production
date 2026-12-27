import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { AppError } from '../utils/AppError';
import { AgreementFull, agreementLifecycle } from './agreement-lifecycle.service';
import { amountWords, integerWords } from '../utils/agreement-number-words';
import logger from '../utils/logger';
import { render, protectPdf, rendererFingerprint } from '../../renderer/render-docx.cjs';
import { populateAgreement } from '../../renderer/populate-docx.cjs';
import { isValidAgreementText, wordParticularsSchema } from '../validators/collection-fields';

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
  splitClauseAfter?: string;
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
export function agreementWordParticulars(details: Record<string, unknown>) {
  return wordParticularsSchema.parse(details.wordParticulars ?? {});
}
export const templateDirectory = () =>
  process.env.CLIENT_TEMPLATE_DIR
    ? path.resolve(process.env.CLIENT_TEMPLATE_DIR)
    : path.resolve(backendRoot, '../Agreements_for_website');
export const readClientTemplates = async (): Promise<ClientTemplate[]> =>
  JSON.parse(await fs.readFile(path.join(backendRoot, 'config/client-template-map.json'), 'utf8'));

export async function resolveClientTemplate(
  type: string,
  language: string | null,
  stampValue: number | null,
) {
  const templates = await readClientTemplates();
  const selected = templates.find(
    (t) => t.agreementType === type && t.language === language && t.stampValue === stampValue,
  );
  if (!selected)
    throw new AppError(
      'Agreement template is not available for the selected language and stamp-paper type.',
      409,
      'CLIENT_TEMPLATE_UNAVAILABLE',
      { agreementType: type, language, stampValue },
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
      { agreementType: type, language, stampValue, expectedTemplate: selected.file },
    );
  }
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== selected.sha256)
    throw new AppError(
      'The agreement template has changed and its field mapping must be reviewed.',
      409,
      'CLIENT_TEMPLATE_CHANGED',
      { expectedTemplate: selected.file },
    );
  return { template: selected, source, bytes };
}

export function agreementDetails(a: AgreementFull): Record<string, unknown> {
  return (a.houseRentalDetails || a.leaseDetails || a.shopRentalDetails || a.shopLeaseDetails || {}) as unknown as Record<
    string,
    unknown
  >;
}

const dateValue = (v: unknown) =>
  new Date(String(v)).toISOString().slice(0, 10).split('-').reverse().join('/');
const relationshipNames: Record<string, { english: string; tamil: string }> = {
  SON_OF: { english: 'son of', tamil: 'மகன்' },
  DAUGHTER_OF: { english: 'daughter of', tamil: 'மகள்' },
  SPOUSE_OF: { english: 'spouse of', tamil: 'வாழ்க்கைத் துணை' },
};

function parentParticular(
  details: Record<string, unknown>,
  party: 'owner' | 'tenant',
  tamil: boolean,
): string {
  const name = String(details[party + 'ParentName'] ?? '').trim();
  if (!name) return '';
  const relationship = relationshipNames[String(details[party + 'Relationship'])];
  if (tamil) {
    return relationship
      ? `${name} அவர்களின் ${relationship.tamil} `
      : `(பெற்றோர் / வாழ்க்கைத் துணை பெயர்: ${name}) `;
  }
  return relationship
    ? `, ${relationship.english} ${name}`
    : ` (Parent / Spouse: ${name})`;
}

export function buildClientReplacements(
  template: ClientTemplate,
  details: Record<string, unknown>,
  _customerPreview = false,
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
  const particulars = agreementWordParticulars(details);
  const addressParts = ["doorNumber", "street", "locality", "city", "district", "state", "pincode"]
    .map((key) => String(details[key] ?? "").trim()).filter(Boolean);
  const uniqueParts = [...new Set(addressParts)];
  const propertyAddress = uniqueParts.length ? (tamil ? [...uniqueParts].reverse() : uniqueParts).join(", ") : null;
  const replacements = template.rules.map((rule) => {
    if (rule.transform === 'omit') return { ...rule, value: '' };
    if (rule.transform === 'rentalPartyLabel') return { ...rule, value: 'The Tenant agrees' };
    const raw = /^witness[12]$/.test(rule.field)
      ? [details[`${rule.field}Name`], details[`${rule.field}Address`]].filter(Boolean).join('\n')
      : rule.field === 'durationMonths'
        ? (details.durationMonths ??
          details.leasePeriodMonths ??
          (Number(details.leasePeriodYears) * 12 || null))
        : ['propertyAddress', 'shopAddress'].includes(rule.field) && propertyAddress
          ? propertyAddress
        : rule.field === 'paintingDeduction'
          ? particulars.paintingDeduction
          : details[rule.field];
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      if (rule.field === 'permittedUse' && template.agreementType === 'SHOP_LEASE')
        return { ...rule, value: '' };
      // These two Tamil clauses contain the original party designations and no personal data.
      if (
        rule.transform === 'tamilElectricitySentence' ||
        (rule.field === 'permittedUse' && rule.transform === 'quotedShop')
      )
        return { ...rule, value: rule.sample };
      if (!rule.optional && !errors.some((error) => error.field === rule.field))
        errors.push({
          field: rule.field,
          message: `${labels[rule.field] || 'This particular'} is required by the selected client template`,
        });
      return {
        ...rule,
        value: /^witness[12]$/.test(rule.field)
          ? rule.field.slice(-1) + '.'
          : ['paintingDeduction', 'noticePeriodMonths', 'electricityResponsibility', 'electricityDepositResponsibility'].includes(rule.field)
            ? rule.sample
            : '',
      };
    }
    let value = raw instanceof Date ? raw.toISOString() : String(raw);
    switch (rule.transform) {
      case 'executionLocation':
        value = (rule.sample.startsWith(' AT ') ? ' AT ' : ' ') + value.trim();
        break;
      case 'englishParent':
      case 'tamilParent':
        value = parentParticular(details, rule.field === 'ownerParentName' ? 'owner' : 'tenant', tamil);
        break;
      case 'ownerTitledName':
      case 'tenantTitledName': {
        const party = rule.transform === 'ownerTitledName' ? 'owner' : 'tenant';
        const title = particulars[party === 'owner' ? 'ownerTitle' : 'tenantTitle'];
        // Retain the neutral abbreviation in Tamil rather than inferring marital status.
        const prefix = title
          ? tamil && title !== 'Ms'
            ? title === 'Mr'
              ? 'திரு.'
              : 'திருமதி.'
            : title + '. '
          : rule.sample.match(/^(?:(?:Mr|Mrs|Ms)\.|திரு\.|திருமதி\.|செல்வி\.)\s*/u)?.[0] || '';
        value =
          prefix +
          value.trim().replace(/^(?:(?:(?:Mr|Mrs|Ms)\b\.?|திரு\.|திருமதி\.|செல்வி\.)\s*)+/iu, '');
        if (!tamil && template.agreementType === 'LEASE')
          value += parentParticular(details, party, false);
        break;
      }
      case 'englishNotice':
        value = `${integerWords(Number(value))} ${Number(value) === 1 ? 'Month' : 'Months'}`;
        break;
      case 'englishNoticePossessive':
        value += Number(value) === 1 ? ' month’s' : ' months’';
        break;
      case 'tamilNotice':
        value += ' மாத';
        break;
      case 'shopLeaseElectricity':
        value = value === 'OWNER' ? (tamil ? '1-வது பார்ட்டி' : 'the first party')
          : (tamil ? '2-வது பார்ட்டி' : 'the second party');
        break;
      case 'rentalElectricity':
        value = `The ${value === 'OWNER' ? 'Owner' : 'Tenant'} shall pay the electricity consumption charges.`;
        break;
      case 'leaseElectricity':
        value = `the ${value === 'OWNER' ? 'Lessor' : 'Lessee'} shall pay the Electricity consumption charges and the Lessee shall pay`;
        break;
      case 'tamilElectricity':
        value = value === 'OWNER' ? 'உரிமையாளர்' : 'வாடகைதாரர்';
        break;
      case 'tamilElectricitySentence':
        value = rule.sample.replace('வாடகைதாரர்', value === 'OWNER' ? 'உரிமையாளர்' : 'வாடகைதாரர்');
        break;
      case 'tamilLeaseElectricity':
        value = `வீட்டில் 2-வது பார்ட்டி உபயோகப்படுத்தும் மின்சாரத்துக்கு உண்டான மின் கட்டணத்தை ${value === 'OWNER' ? '1-வது' : '2-வது'} பார்ட்டி மின் வாரியத்தின் வசம் செலுத்த வேண்டும்.`;
        break;
      case 'date':
        value = dateValue(value);
        break;
      case 'money':
        value = Number(value).toLocaleString('en-IN', {
          maximumFractionDigits: 2,
          minimumFractionDigits: template.agreementType === 'SHOP_LEASE' && !Number.isInteger(Number(value)) ? 2 : 0,
        });
        break;
      case 'words':
        value = amountWords(value, tamil);
        break;
      case 'monthsInWords':
        value = `${integerWords(Number(value))} ${Number(value) === 1 ? 'Month' : 'Months'}`;
        break;
      case 'monthsWithWords':
      case 'months': {
        const label = rule.transform === 'monthsWithWords' ? `${value}(${integerWords(Number(value))})` : value;
        value = `${label} ${Number(value) === 1 ? 'month' : 'months'}`;
        break;
      }
      case 'tamilMonths':
        value = `${value} மாதம்`;
        break;
      case 'tamilLeaseTerm':
        value = `${dateValue(details.endDate)} (${value} மாதம்)`;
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
      case 'witness':
        break;
      case 'tamilDate':
        value = dateValue(value);
        break;
    }
    if (/^witness[12]$/.test(rule.field)) value = `${rule.field.slice(-1)}. ${value}`;
    if (!isValidAgreementText(value))
      errors.push({ field: rule.field, message: `${labels[rule.field] || 'This particular'} contains an invalid character` });
    return { ...rule, value };
  });
  if (errors.length)
    throw new AppError(
      'Complete the particulars required by the selected client template.',
      400,
      'INCOMPLETE_AGREEMENT',
      { errors },
    );
  if (template.agreementType === 'HOUSE_RENTAL' && !tamil && particulars.annualIncrease != null) {
    const clause = template.rules.find((rule) => rule.field === 'paintingDeduction');
    if (!clause?.context.includes('10%')) throw new Error('House rent increase mapping mismatch');
    replacements.push({
      ...clause,
      field: 'annualIncrease',
      sample: '10%',
      value: particulars.annualIncrease + '%',
      transform: 'text',
      occurrences: 1,
    });
  }
  if (template.agreementType === 'SHOP_LEASE' && !String(details.permittedUse ?? '').trim()) {
    // Match the entire dependent phrase so the second edit cannot overlap the first.
    const placeholder = template.rules.find((rule) => rule.field === 'permittedUse')?.sample;
    if (!placeholder) throw new Error('Shop Lease business purpose mapping mismatch');
    const quoted = '“' + placeholder + '”';
    const fragments = tamil
      ? [
          [quoted + ' நடத்துவதற்கு ', ''],
          [quoted + ' கடை', 'கடை'],
        ]
      : [
          [' for carrying on ' + quoted, ''],
          [' used for ' + quoted, ''],
        ];
    return replacements
      .filter((rule) => rule.field !== 'permittedUse')
      .concat(
        fragments.map(([sample, value]) => ({
          field: 'permittedUse',
          context: sample,
          sample,
          value,
          transform: 'omit',
          optional: true,
          occurrences: 1,
        })),
      );
  }
  return replacements;
}

const textPreviews = new Map<string, ReturnType<typeof populateTextPreview>>();
const populateTextPreview = (
  selected: Awaited<ReturnType<typeof resolveClientTemplate>>,
  replacements: Replacement[],
  customRules: string[],
) => populateAgreement(selected.bytes, replacements, {
  textOnly: true,
  customRules,
  splitClauseAfter: selected.template.splitClauseAfter,
});

export async function agreementTextPreview(agreement: AgreementFull) {
  const details = agreementDetails(agreement);
  if (agreement.status !== 'DRAFT' && !details.agreementLanguage)
    return { mode: 'AGREEMENT_DETAILS_REQUIRED' as const };
  const errors = await agreementLifecycle.validate(agreement);
  if (errors.length)
    throw new AppError('Complete the agreement particulars before previewing.', 400, 'INCOMPLETE_AGREEMENT', { errors });
  // The customer view always uses the same approved source regardless of stamp selection.
  const selected = await resolveClientTemplate(agreement.agreementType.code, details.agreementLanguage as string, 100);
  const replacements = buildClientReplacements(selected.template, details);
  const customRules = agreementWordParticulars(details).customRules ?? [];
  const key = crypto.createHash('sha256').update(JSON.stringify([
    agreement.id, selected.template.sha256, selected.template.splitClauseAfter, replacements, customRules,
  ])).digest('hex');
  let output = textPreviews.get(key);
  if (!output) {
    const oldest = textPreviews.keys().next().value;
    if (textPreviews.size >= 32 && oldest) textPreviews.delete(oldest);
    output = populateTextPreview(selected, replacements, customRules);
    textPreviews.set(key, output);
  }
  let paragraphs;
  try {
    ({ paragraphs } = await output);
  } catch (error) {
    if (textPreviews.get(key) === output) textPreviews.delete(key);
    throw error;
  }
  return { mode: 'AGREEMENT_TEXT' as const, language: selected.template.language, paragraphs };
}

// Render operations are bounded and serialized to avoid starting unbounded browser processes.
let running: Promise<unknown> = Promise.resolve();
let waiting = 0;
const legalCache = new Map<string, { expiresAt: number; output: Promise<RenderedAgreement> }>();
const renderedCache = new Map<string, { expiresAt: number; output: Promise<RenderedAgreement> }>();
export async function renderClientAgreement(
  agreement: AgreementFull,
  customerPreview = false,
  finalWordLayout = false,
): Promise<RenderedAgreement & { template: ClientTemplate; fingerprint: string }> {
  const details = agreementDetails(agreement);
  const stampValue = agreement.stampPaperValue ?? agreement.stampPaperOption?.stampValue ?? null;
  let selected: Awaited<ReturnType<typeof resolveClientTemplate>> | undefined;
  try {
    selected = await resolveClientTemplate(
      agreement.agreementType.code,
      details.agreementLanguage as string | null,
      stampValue,
    );
    const errors = await agreementLifecycle.validate(agreement);
    if (errors.length)
      throw new AppError(
        'Complete the agreement particulars before previewing.',
        400,
        'INCOMPLETE_AGREEMENT',
        { errors },
      );
    const replacements = buildClientReplacements(selected.template, details, customerPreview);
    const customRules = agreementWordParticulars(details).customRules ?? [];
    const legalFingerprint = crypto
      .createHash('sha256')
      .update(agreement.id)
      .update(selected.template.sha256)
      .update(JSON.stringify(replacements))
      .update(JSON.stringify(customRules))
      .update(finalWordLayout ? 'compact-word-layout' : '')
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
            output: render(selected!.source, replacements, undefined, {
              customRules, splitClauseAfter: selected!.template.splitClauseAfter, finalWordLayout,
            }),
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
      converter: (error as { diagnostic?: unknown }).diagnostic,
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
        },
      );
    throw new AppError(
      'The agreement could not be rendered. Please retry or contact support.',
      503,
      'CLIENT_TEMPLATE_RENDER_FAILED',
    );
  }
}
