/** Client-source agreement previews; customized uploads retain their original flow. */

import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import { AppError } from '../utils/AppError';
import { agreementDetails, agreementTextPreview, renderClientAgreement } from './client-template.service';
import { AgreementFull, AgreementTypeCode } from './agreement-lifecycle.service';
import { documentService, toPublicDocument, PublicDocument } from './document.service';
import { activityLog } from './activity-log.service';

type Value = string | number | null;

const formatValue = (value: unknown): Value => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Prisma.Decimal.isDecimal(value))
    return new Prisma.Decimal(value as Prisma.Decimal).toFixed(2);
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return null;
};

const DETAIL_KEYS: Record<Exclude<AgreementTypeCode, 'CUSTOMIZED_LEGAL'>, string[]> = {
  HOUSE_RENTAL: [
    'propertyAddress',
    'propertyType',
    'landlordName',
    'landlordContact',
    'tenantName',
    'tenantContact',
    'monthlyRent',
    'securityDeposit',
    'leasePeriodMonths',
    'startDate',
    'endDate',
  ],
  LEASE: [
    'propertyAddress',
    'propertyType',
    'lessorName',
    'lessorContact',
    'lesseeName',
    'lesseeContact',
    'leaseAmount',
    'securityDeposit',
    'leasePeriodYears',
    'startDate',
    'endDate',
  ],
  SHOP_LEASE: [
    'shopAddress', 'shopName', 'permittedUse', 'lessorName', 'lessorContact', 'lesseeName',
    'lesseeContact', 'leaseAmount', 'startDate', 'endDate',
  ],
  SHOP_RENTAL: [
    'shopAddress',
    'shopArea',
    'landlordName',
    'landlordContact',
    'tenantName',
    'tenantContact',
    'monthlyRent',
    'securityDeposit',
    'leasePeriodMonths',
    'startDate',
    'endDate',
  ],
};

/** Values available to templates as {{key}} (and {{additionalTerms.key}}). */
export const buildTemplateValues = (agreement: AgreementFull): Record<string, Value> => {
  const code = agreement.agreementType.code as AgreementTypeCode;
  const values: Record<string, Value> = {
    referenceNumber: agreement.referenceNumber,
    agreementType: agreement.agreementType.name,
    stampPaperValue: agreement.stampPaperValue,
    submittedDate: formatValue(agreement.submittedAt),
  };
  const details =
    code === 'HOUSE_RENTAL'
      ? agreement.houseRentalDetails
      : code === 'LEASE'
        ? agreement.leaseDetails
        : code === 'SHOP_RENTAL'
          ? agreement.shopRentalDetails
          : code === 'SHOP_LEASE' ? agreement.shopLeaseDetails : null;
  if (details && code !== 'CUSTOMIZED_LEGAL') {
    const record = details as unknown as Record<string, unknown>;
    for (const key of [
      ...DETAIL_KEYS[code],
      'executionPlace',
      'executionDate',
      'ownerRelationship',
      'ownerAge',
      'tenantRelationship',
      'tenantAge',
      'shopName',

      'agreementLanguage',
      'premisesUsage',
      'doorNumber',
      'street',
      'locality',
      'city',
      'district',
      'state',
      'pincode',
      'ownerParentName',
      'ownerAddress',
      'ownerEmail',
      'tenantParentName',
      'tenantAddress',
      'tenantEmail',
      'rentDueDay',
      'durationMonths',
      'electricityResponsibility',
      'electricityDepositResponsibility',
      'propertyTaxResponsibility',
      'noticePeriodMonths',
      'renewal',
      'permittedUse',
      'witness1Name',
      'witness1Address',
      'witness2Name',
      'witness2Address',
      'reviewConfirmed',
    ])
      values[key] = formatValue(record[key]);
    const extra = record.additionalTerms;
    if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
      for (const [k, v] of Object.entries(extra as Record<string, unknown>)) {
        values[`additionalTerms.${k}`] = formatValue(v);
      }
    }
  }
  return values;
};

const PLACEHOLDER = /\{\{\s*([a-zA-Z][a-zA-Z0-9_.]*)\s*\}\}/g;

/** Substitute placeholders; unknown/missing values render as a blank line to fill by hand. */
export const renderTemplate = (
  content: string,
  values: Record<string, Value>,
): { text: string; missing: string[] } => {
  const missing = new Set<string>();
  const text = content.replace(PLACEHOLDER, (_m, key: string) => {
    const v = values[key];
    if (v === null || v === undefined || v === '') {
      missing.add(key);
      return '__________';
    }
    return String(v);
  });
  return { text, missing: [...missing] };
};

export class AgreementDocumentService {
  async preview(agreement: AgreementFull, customerPreview = false) {
    const code = agreement.agreementType.code as AgreementTypeCode;
    if (customerPreview && code !== 'CUSTOMIZED_LEGAL') return agreementTextPreview(agreement);
    const documents = await documentService.listForAgreement(agreement.id);
    const base = {
      agreementId: agreement.id,
      referenceNumber: agreement.referenceNumber,
      agreementType: code,
      status: agreement.status,
      documents,
    };

    if (code === 'CUSTOMIZED_LEGAL') {
      const src = agreement.customizedDetails?.sourceDocument;
      return {
        ...base,
        mode: 'SOURCE_SUBMISSION' as const,
        description: agreement.customizedDetails?.description ?? null,
        sourceDocument: src && src.status === 'ACTIVE' ? toPublicDocument(src) : null,
      };
    }

    const details = agreementDetails(agreement);
    const selected = agreement.stampPaperValue ?? agreement.stampPaperOption?.stampValue;
    if (!selected)
      return {
        ...base,
        mode: 'STAMP_SELECTION_REQUIRED' as const,
        language: details.agreementLanguage,
      };
    const output = await renderClientAgreement(agreement, customerPreview, true);
    return {
      ...base,
      mode: 'CLIENT_TEMPLATE' as const,
      language: output.template.language,
      stampValue: output.template.stampValue,
      template: { name: output.template.file, version: output.template.sha256.slice(0, 12) },
      pages: output.pages,
    };
  }

  /**
   * Generate (or return the existing) agreement PDF for a completed agreement.
   * Completed agreements are immutable, so one generated document per agreement suffices.
   */
  async generatePdf(
    agreement: AgreementFull,
    actor: { type: 'CUSTOMER' | 'ADMIN'; id: string },
  ): Promise<{ document: PublicDocument; generated: boolean }> {
    const code = agreement.agreementType.code as AgreementTypeCode;

    if (code === 'CUSTOMIZED_LEGAL') {
      const src = agreement.customizedDetails?.sourceDocument;
      if (!src || src.status !== 'ACTIVE') {
        throw new AppError('Source document is missing', 409, 'SOURCE_DOCUMENT_MISSING');
      }
      return { document: toPublicDocument(src), generated: false };
    }

    if (agreement.status !== 'SUBMITTED') {
      throw new AppError(
        'Complete the agreement before generating its PDF',
        400,
        'AGREEMENT_NOT_COMPLETED',
      );
    }

    const activePdf = {
      where: {
        agreementId: agreement.id,
        documentType: 'GENERATED_AGREEMENT',
        status: 'ACTIVE',
      },
      orderBy: { createdAt: 'desc' },
    } satisfies Prisma.DocumentFindFirstArgs;
    const existing = await prisma.document.findFirst(activePdf);
    if (existing) return { document: toPublicDocument(existing), generated: false };
    const output = await renderClientAgreement(agreement);
    const filename = `${agreement.referenceNumber}-${output.fingerprint.slice(0, 16)}.pdf`;
    const pdf = output.pdf;
    const result = await documentService.storeThenPersist(
      { buffer: pdf, extension: '.pdf' },
      (storageKey) =>
        prisma.$transaction(async (tx) => {
          // The first finalized file stays authoritative across template changes.
          await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${agreement.id} FOR UPDATE`;
          const finalized = await tx.document.findFirst(activePdf);
          if (finalized) return { doc: finalized, unusedStorageKey: storageKey };
          const created = await tx.document.create({
            data: {
              documentType: 'GENERATED_AGREEMENT',
              originalFilename: filename,
              storagePath: storageKey,
              mimeType: 'application/pdf',
              fileSize: pdf.length,
              status: 'ACTIVE',
              agreementId: agreement.id,
              orderId: agreement.order?.id ?? null,
            },
          });
          await activityLog.record(
            {
              actorType: actor.type,
              actorId: actor.id,
              action: 'AGREEMENT_PDF_GENERATED',
              entityType: 'AGREEMENT',
              entityId: agreement.id,
              metadata: {
                documentId: created.id,
                clientTemplate: output.template.file,
                templateVersion: output.template.sha256,
              },
            },
            tx,
          );
          return { doc: created, unusedStorageKey: null };
        }),
    );
    if (result.unusedStorageKey) await documentService.removeStoredFile(result.unusedStorageKey);
    return { document: toPublicDocument(result.doc), generated: !result.unusedStorageKey };
  }
}

export const agreementDocumentService = new AgreementDocumentService();
