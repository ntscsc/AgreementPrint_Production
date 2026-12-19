import { customerOrderStateSelect } from './paid-order';
/**
 * Agreement lifecycle, ownership and completion validation shared by all agreement types.
 *
 * States used:
 *   DRAFT      - in progress; customer can save partial data and continue later
 *   SUBMITTED  - completed/ready: validated, immutable, template version locked;
 *                eligible for stamp-paper selection, order and payment
 * Orders/payments are never created by the lifecycle itself.
 */

import {
  Prisma,
  HouseRentalAgreementDetails,
  LeaseAgreementDetails,
  ShopRentalAgreementDetails,
} from '@prisma/client';
import prisma from '../config/database';
import { AppError, ForbiddenError, NotFoundError } from '../utils/AppError';
import { isValidMobileNumber } from '../utils/mobile.util';
import { isValidEmail } from '../utils/email.util';
import { getStorage } from '../storage';
import { validateShopLease } from './shop-lease-particulars';
import { activityLog } from './activity-log.service';

export const AGREEMENT_TYPE_CODES = [
  'HOUSE_RENTAL',
  'LEASE',
  'SHOP_RENTAL',
  'SHOP_LEASE',
  'CUSTOMIZED_LEGAL',
] as const;
export type AgreementTypeCode = (typeof AGREEMENT_TYPE_CODES)[number];

export const agreementFullInclude = {
  agreementType: true,
  houseRentalDetails: true,
  leaseDetails: true,
  shopRentalDetails: true,
  shopLeaseDetails: true,
  customizedDetails: { include: { sourceDocument: true } },
  template: { select: { id: true, name: true, version: true } },
  stampPaperOption: true,
  broker: { select: { id: true, name: true, agentCode: true, isActive: true } },
  order: { select: customerOrderStateSelect },
} satisfies Prisma.AgreementInclude;

export type AgreementFull = Prisma.AgreementGetPayload<{ include: typeof agreementFullInclude }>;

export interface ValidationIssue {
  field: string;
  message: string;
}

const isBlank = (value: string | null | undefined): boolean => !value || value.trim() === '';

const isValidContact = (value: string): boolean =>
  isValidMobileNumber(value) || isValidEmail(value.trim());

/** Approximate span for compatibility with manually entered and historical dates. */
export const monthsBetween = (start: Date, end: Date): number => {
  const calendarSpan =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    end.getUTCMonth() - start.getUTCMonth();
  const distance = (months: number) => {
    const anniversary = new Date(start);
    const day = anniversary.getUTCDate();
    anniversary.setUTCDate(1);
    anniversary.setUTCMonth(anniversary.getUTCMonth() + months);
    const lastDay = new Date(anniversary);
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
    anniversary.setUTCDate(Math.min(day - 1, lastDay.getUTCDate()));
    return Math.abs(end.getTime() - anniversary.getTime());
  };
  return [calendarSpan - 1, calendarSpan, calendarSpan + 1]
    .filter((months) => months >= 0)
    .reduce((closest, months) => (distance(months) <= distance(closest) ? months : closest), 0);
};

interface CommonRentalFields {
  startDate: Date | null;
  endDate: Date | null;
  securityDeposit: Prisma.Decimal | null;
}

const validateCommon = (
  issues: ValidationIssue[],
  d: CommonRentalFields,
  periodMonths: number | null,
  periodField: string,
): void => {
  if (
    (d.securityDeposit === null || d.securityDeposit === undefined) &&
    !('leaseAmount' in d && 'agreementLanguage' in d && d.agreementLanguage)
  ) {
    issues.push({ field: 'securityDeposit', message: 'Security deposit is required' });
  } else if (d.securityDeposit && d.securityDeposit.lt(0)) {
    issues.push({ field: 'securityDeposit', message: 'Security deposit cannot be negative' });
  }
  if (!d.startDate) issues.push({ field: 'startDate', message: 'Start date is required' });
  if (!d.endDate) issues.push({ field: 'endDate', message: 'End date is required' });
  if (d.startDate && d.endDate) {
    if (d.endDate <= d.startDate) {
      issues.push({ field: 'endDate', message: 'End date must be after start date' });
    } else if (periodMonths !== null && periodMonths > 0) {
      const span = monthsBetween(d.startDate, d.endDate);
      if (Math.abs(span - periodMonths) > 1) {
        issues.push({
          field: periodField,
          message: `Agreement period does not match the start and end dates (dates span about ${span} months)`,
        });
      }
    }
  }
};

const requireText = (
  issues: ValidationIssue[],
  field: string,
  value: string | null,
  label: string,
): void => {
  if (isBlank(value)) issues.push({ field, message: `${label} is required` });
};

const requireContact = (
  issues: ValidationIssue[],
  field: string,
  value: string | null,
  label: string,
): void => {
  if (isBlank(value)) {
    issues.push({ field, message: `${label} is required` });
  } else if (!isValidContact(value as string)) {
    issues.push({ field, message: `${label} must be a valid mobile number or email address` });
  }
};

const validateCollection = (
  issues: ValidationIssue[],
  d: HouseRentalAgreementDetails | LeaseAgreementDetails | ShopRentalAgreementDetails,
): void => {
  if (!d.agreementLanguage) return;
  for (const field of [
    'premisesUsage',
    'doorNumber',
    'street',
    'locality',
    'city',
    'state',
    'pincode',
    'ownerAddress',
    'tenantAddress',
  ] as const) {
    requireText(issues, field, d[field], field);
  }
  if (!d.reviewConfirmed)
    issues.push({ field: 'reviewConfirmed', message: 'Confirm the agreement particulars' });
};

export const validateHouseRental = (d: HouseRentalAgreementDetails | null): ValidationIssue[] => {
  if (!d) return [{ field: 'houseRentalDetails', message: 'House rental details are missing' }];
  const issues: ValidationIssue[] = [];
  requireText(issues, 'propertyAddress', d.propertyAddress, 'Property address');
  if (!d.agreementLanguage || 'landlordName' in d)
    requireText(issues, 'propertyType', d.propertyType, 'Property type');
  requireText(issues, 'landlordName', d.landlordName, 'Landlord name');
  if (!d.agreementLanguage || d.landlordContact)
    requireContact(issues, 'landlordContact', d.landlordContact, 'Landlord contact');
  requireText(issues, 'tenantName', d.tenantName, 'Tenant name');
  if (!d.agreementLanguage || d.tenantContact)
    requireContact(issues, 'tenantContact', d.tenantContact, 'Tenant contact');
  if (!d.monthlyRent || d.monthlyRent.lte(0)) {
    issues.push({
      field: 'monthlyRent',
      message: 'Monthly rent is required and must be greater than 0',
    });
  }
  const periodMonths = d.durationMonths ?? d.leasePeriodMonths;
  if (!periodMonths || periodMonths <= 0) {
    issues.push({
      field: 'leasePeriodMonths',
      message: 'Lease period is required and must be greater than 0',
    });
  }
  validateCommon(issues, d, periodMonths, 'durationMonths');
  validateCollection(issues, d);
  return issues;
};

export const validateLease = (d: LeaseAgreementDetails | null): ValidationIssue[] => {
  if (!d) return [{ field: 'leaseDetails', message: 'Lease details are missing' }];
  const issues: ValidationIssue[] = [];
  requireText(issues, 'propertyAddress', d.propertyAddress, 'Property address');
  if (!d.agreementLanguage || 'landlordName' in d)
    requireText(issues, 'propertyType', d.propertyType, 'Property type');
  requireText(issues, 'lessorName', d.lessorName, 'Lessor name');
  if (!d.agreementLanguage || d.lessorContact)
    requireContact(issues, 'lessorContact', d.lessorContact, 'Lessor contact');
  requireText(issues, 'lesseeName', d.lesseeName, 'Lessee name');
  if (!d.agreementLanguage || d.lesseeContact)
    requireContact(issues, 'lesseeContact', d.lesseeContact, 'Lessee contact');
  if (!d.leaseAmount || d.leaseAmount.lte(0)) {
    issues.push({
      field: 'leaseAmount',
      message: 'Lease amount is required and must be greater than 0',
    });
  }
  if (!d.durationMonths && (!d.leasePeriodYears || d.leasePeriodYears <= 0)) {
    issues.push({
      field: 'leasePeriodYears',
      message: 'Lease period is required and must be greater than 0',
    });
  }
  validateCommon(
    issues,
    d,
    d.durationMonths ?? (d.leasePeriodYears ? d.leasePeriodYears * 12 : null),
    'leasePeriodYears',
  );
  validateCollection(issues, d);
  return issues;
};

export const validateShopRental = (d: ShopRentalAgreementDetails | null): ValidationIssue[] => {
  if (!d) return [{ field: 'shopRentalDetails', message: 'Shop rental details are missing' }];
  const issues: ValidationIssue[] = [];
  requireText(issues, 'shopAddress', d.shopAddress, 'Shop address');
  if (!d.agreementLanguage) requireText(issues, 'shopArea', d.shopArea, 'Shop area');
  requireText(issues, 'landlordName', d.landlordName, 'Landlord name');
  if (!d.agreementLanguage || d.landlordContact)
    requireContact(issues, 'landlordContact', d.landlordContact, 'Landlord contact');
  requireText(issues, 'tenantName', d.tenantName, 'Tenant name');
  if (!d.agreementLanguage || d.tenantContact)
    requireContact(issues, 'tenantContact', d.tenantContact, 'Tenant contact');
  if (!d.monthlyRent || d.monthlyRent.lte(0)) {
    issues.push({
      field: 'monthlyRent',
      message: 'Monthly rent is required and must be greater than 0',
    });
  }
  const periodMonths = d.durationMonths ?? d.leasePeriodMonths;
  if (!periodMonths || periodMonths <= 0) {
    issues.push({
      field: 'leasePeriodMonths',
      message: 'Lease period is required and must be greater than 0',
    });
  }
  validateCommon(issues, d, periodMonths, 'durationMonths');
  validateCollection(issues, d);
  return issues;
};

export class AgreementLifecycleService {
  /**
   * Load an agreement owned by the customer. Optionally require a specific type.
   * Not found -> 404, owned by someone else -> 403, wrong type -> 400.
   */
  async loadOwned(
    agreementId: string,
    customerId: string,
    expectedType?: AgreementTypeCode,
  ): Promise<AgreementFull> {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      include: agreementFullInclude,
    });
    if (!agreement) {
      throw new NotFoundError('Agreement not found');
    }
    if (agreement.customerId !== customerId) {
      throw new ForbiddenError('You do not have permission to access this agreement');
    }
    if (expectedType && agreement.agreementType.code !== expectedType) {
      throw new AppError(
        `Invalid agreement type. This is not a ${expectedType.toLowerCase().replace('_', ' ')} agreement`,
        400,
        'INVALID_AGREEMENT_TYPE',
      );
    }
    return agreement;
  }

  async loadAny(agreementId: string): Promise<AgreementFull> {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      include: agreementFullInclude,
    });
    if (!agreement) throw new NotFoundError('Agreement not found');
    return agreement;
  }

  /** Throw unless the agreement is still an editable draft. */
  assertEditable(agreement: { status: string }): void {
    if (agreement.status !== 'DRAFT') {
      throw new AppError('Only draft agreements can be modified', 400, 'CANNOT_MODIFY_SUBMITTED');
    }
  }

  /** Structured validation of everything required before completion. */
  async validate(agreement: AgreementFull): Promise<ValidationIssue[]> {
    if (agreement.agreementType.code === 'SHOP_LEASE') return validateShopLease(agreement.shopLeaseDetails);
    const details = agreement.houseRentalDetails ?? agreement.leaseDetails ?? agreement.shopRentalDetails;
    const wordIssues: ValidationIssue[] = [];
    if (agreement.status === 'DRAFT' && details && (details.wordParticulars || details.agreementLanguage)) {
      const particulars = details.wordParticulars as { ownerTitle?: string; tenantTitle?: string; paintingDeduction?: number } | null;
      if (!details.agreementLanguage)
        wordIssues.push({ field: 'agreementLanguage', message: 'Select the agreement language' });
      for (const [field, label] of [['ownerTitle', 'Owner title'], ['tenantTitle', 'Tenant title']] as const) {
        if (!['Mr', 'Mrs'].includes(particulars?.[field] ?? ''))
          wordIssues.push({ field, message: `${label} is required` });
      }
      if (details.agreementLanguage === 'ENGLISH' && particulars?.paintingDeduction == null)
        wordIssues.push({ field: 'paintingDeduction', message: 'Enter the painting deduction, including zero if none' });
      if (!details.electricityResponsibility)
        wordIssues.push({ field: 'electricityResponsibility', message: 'Select who pays the electricity charges' });
      if (details.agreementLanguage === 'TAMIL' && agreement.agreementType.code === 'SHOP_RENTAL' && !details.electricityDepositResponsibility)
        wordIssues.push({ field: 'electricityDepositResponsibility', message: 'Select who pays the electricity deposit' });
      if (!details.noticePeriodMonths)
        wordIssues.push({ field: 'noticePeriodMonths', message: 'Enter the notice period in months' });
      if (agreement.agreementType.code !== 'LEASE' && !details.rentDueDay)
        wordIssues.push({ field: 'rentDueDay', message: 'Enter the rent due day' });
      if (agreement.agreementType.code === 'SHOP_RENTAL') {
        requireText(wordIssues, 'shopName', details.shopName, 'Shop name');
        if (details.agreementLanguage === 'TAMIL') {
          if (!details.ownerAge) wordIssues.push({ field: 'ownerAge', message: 'Enter the owner’s age' });
          requireText(wordIssues, 'permittedUse', details.permittedUse, 'Permitted business use');
        }
      }
      if (agreement.agreementType.code !== 'LEASE' && !details.rentDueDay)
        wordIssues.push({ field: 'rentDueDay', message: 'Enter the rent due day' });
      if (agreement.agreementType.code === 'SHOP_RENTAL') {
        requireText(wordIssues, 'shopName', details.shopName, 'Shop name');
        if (details.agreementLanguage === 'TAMIL') {
          if (!details.ownerAge) wordIssues.push({ field: 'ownerAge', message: 'Enter the owner’s age' });
          requireText(wordIssues, 'permittedUse', details.permittedUse, 'Permitted business use');
        }
      }
    }
    switch (agreement.agreementType.code as AgreementTypeCode) {
      case 'HOUSE_RENTAL':
        return [...validateHouseRental(agreement.houseRentalDetails), ...wordIssues];
      case 'LEASE':
        return [...validateLease(agreement.leaseDetails), ...wordIssues];
      case 'SHOP_RENTAL':
        return [...validateShopRental(agreement.shopRentalDetails), ...wordIssues];
      case 'CUSTOMIZED_LEGAL': {
        // Legal content is not interpreted: only the presence of a valid source document.
        const doc = agreement.customizedDetails?.sourceDocument;
        if (!agreement.customizedDetails || !doc) {
          return [{ field: 'document', message: 'An uploaded source document is required' }];
        }
        if (
          doc.status !== 'ACTIVE' ||
          doc.documentType !== 'CUSTOMIZED_SOURCE' ||
          doc.agreementId !== agreement.id
        ) {
          return [{ field: 'document', message: 'Source document is missing or inactive' }];
        }
        if (!(await getStorage().exists(doc.storagePath))) {
          return [{ field: 'document', message: 'Uploaded source file is unavailable' }];
        }
        return [];
      }
      default:
        return [{ field: 'agreementType', message: 'Unsupported agreement type' }];
    }
  }

  /**
   * Complete (submit) a draft agreement: validate, lock the current default template
   * version, and move DRAFT -> SUBMITTED atomically (safe against double submission).
   */
  async submit(
    agreementId: string,
    customerId: string,
    expectedType: AgreementTypeCode,
  ): Promise<AgreementFull> {
    const agreement = await this.loadOwned(agreementId, customerId, expectedType);

    if (agreement.status !== 'DRAFT') {
      throw new AppError('Only draft agreements can be submitted', 400, 'CANNOT_SUBMIT_NON_DRAFT');
    }

    if (expectedType === 'CUSTOMIZED_LEGAL' && !agreement.customizedDetails?.contactMobile)
      throw new AppError(
        'Provide a valid mobile number in Customer Contact Details before submitting.',
        400,
        'CONTACT_REQUIRED',
      );
    const errors = expectedType === 'CUSTOMIZED_LEGAL' ? await this.validate(agreement) : [];
    if (errors.length > 0) {
      throw new AppError(
        'Agreement is incomplete or invalid. Please correct the highlighted fields',
        400,
        'INCOMPLETE_AGREEMENT',
        { errors },
      );
    }

    const template =
      agreement.agreementType.code === 'CUSTOMIZED_LEGAL'
        ? null
        : await prisma.agreementTemplate.findFirst({
            where: { agreementTypeId: agreement.agreementTypeId, isDefault: true, isActive: true },
            select: { id: true },
          });

    await prisma.$transaction(async (tx) => {
      if (expectedType !== 'CUSTOMIZED_LEGAL') {
        await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${agreementId} FOR UPDATE`;
        const current = await tx.agreement.findUniqueOrThrow({ where: { id: agreementId }, include: agreementFullInclude });
        this.assertEditable(current);
        const issues = await this.validate(current);
        if (issues.length)
          throw new AppError('Agreement is incomplete or invalid. Please correct the highlighted fields', 400, 'INCOMPLETE_AGREEMENT', { errors: issues });
      }
      const updated = await tx.agreement.updateMany({
        where: { id: agreementId, status: 'DRAFT' },
        data: { status: 'SUBMITTED', submittedAt: new Date(), templateId: template?.id ?? null },
      });
      if (updated.count !== 1) {
        throw new AppError(
          'Only draft agreements can be submitted',
          400,
          'CANNOT_SUBMIT_NON_DRAFT',
        );
      }
      if (expectedType === 'CUSTOMIZED_LEGAL')
        await tx.customizedAgreementDetails.update({
          where: { agreementId },
          data: { reviewStatus: 'AWAITING_REVIEW' },
        });
      await activityLog.record(
        {
          actorType: 'CUSTOMER',
          actorId: customerId,
          action: 'AGREEMENT_SUBMITTED',
          entityType: 'AGREEMENT',
          entityId: agreementId,
          metadata: { type: expectedType, templateId: template?.id ?? null },
        },
        tx,
      );
    });

    return this.loadOwned(agreementId, customerId);
  }
}

export const agreementLifecycle = new AgreementLifecycleService();
