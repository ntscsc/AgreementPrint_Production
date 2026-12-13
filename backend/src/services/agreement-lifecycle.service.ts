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
import { activityLog } from './activity-log.service';

export const AGREEMENT_TYPE_CODES = [
  'HOUSE_RENTAL',
  'LEASE',
  'SHOP_RENTAL',
  'CUSTOMIZED_LEGAL',
] as const;
export type AgreementTypeCode = (typeof AGREEMENT_TYPE_CODES)[number];

export const agreementFullInclude = {
  agreementType: true,
  houseRentalDetails: true,
  leaseDetails: true,
  shopRentalDetails: true,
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

/** Months spanned by [start, end] treating the end date as inclusive. */
const monthsBetween = (start: Date, end: Date): number => {
  const days = (end.getTime() - start.getTime()) / 86400000 + 1;
  return Math.round(days / 30.4375);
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
  periodField: string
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
  label: string
): void => {
  if (isBlank(value)) issues.push({ field, message: `${label} is required` });
};

const requireContact = (
  issues: ValidationIssue[],
  field: string,
  value: string | null,
  label: string
): void => {
  if (isBlank(value)) {
    issues.push({ field, message: `${label} is required` });
  } else if (!isValidContact(value as string)) {
    issues.push({ field, message: `${label} must be a valid mobile number or email address` });
  }
};

const validateCollection = (
  issues: ValidationIssue[],
  d: HouseRentalAgreementDetails | LeaseAgreementDetails | ShopRentalAgreementDetails
): void => {
  if (!d.agreementLanguage) return;
  for (const field of [
    'premisesUsage',
    'doorNumber',
    'street',
    'locality',
    'city',
    'district',
    'state',
    'pincode',
    'ownerAddress',
    'tenantAddress',
  ] as const) {
    requireText(issues, field, d[field], field);
  }
  if (!d.reviewConfirmed)
    issues.push({ field: 'reviewConfirmed', message: 'Confirm the agreement particulars' });
  if (!d.durationMonths) issues.push({ field: 'durationMonths', message: 'Duration is required' });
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
  if (!d.leasePeriodMonths || d.leasePeriodMonths <= 0) {
    issues.push({
      field: 'leasePeriodMonths',
      message: 'Lease period is required and must be greater than 0',
    });
  }
  if (d.leasePeriodMonths !== 11 || (d.durationMonths != null && d.durationMonths !== 11))
    issues.push({ field: 'durationMonths', message: 'House rental term must be 11 months' });
  if (d.startDate && d.endDate && monthsBetween(d.startDate, d.endDate) !== 11)
    issues.push({ field: 'endDate', message: 'Dates must span an inclusive 11-month term' });
  validateCommon(issues, d, d.leasePeriodMonths, 'leasePeriodMonths');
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
    'leasePeriodYears'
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
  if (!d.leasePeriodMonths || d.leasePeriodMonths <= 0) {
    issues.push({
      field: 'leasePeriodMonths',
      message: 'Lease period is required and must be greater than 0',
    });
  }
  validateCommon(issues, d, d.leasePeriodMonths, 'leasePeriodMonths');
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
    expectedType?: AgreementTypeCode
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
        'INVALID_AGREEMENT_TYPE'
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
    switch (agreement.agreementType.code as AgreementTypeCode) {
      case 'HOUSE_RENTAL':
        return validateHouseRental(agreement.houseRentalDetails);
      case 'LEASE':
        return validateLease(agreement.leaseDetails);
      case 'SHOP_RENTAL':
        return validateShopRental(agreement.shopRentalDetails);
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
    expectedType: AgreementTypeCode
  ): Promise<AgreementFull> {
    const agreement = await this.loadOwned(agreementId, customerId, expectedType);

    if (agreement.status !== 'DRAFT') {
      throw new AppError('Only draft agreements can be submitted', 400, 'CANNOT_SUBMIT_NON_DRAFT');
    }

    if (expectedType === 'CUSTOMIZED_LEGAL' && !agreement.customizedDetails?.contactMobile)
      throw new AppError(
        'Provide a valid mobile number in Customer Contact Details before submitting.',
        400,
        'CONTACT_REQUIRED'
      );
    const errors = await this.validate(agreement);
    if (errors.length > 0) {
      throw new AppError(
        'Agreement is incomplete or invalid. Please correct the highlighted fields',
        400,
        'INCOMPLETE_AGREEMENT',
        { errors }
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
      const updated = await tx.agreement.updateMany({
        where: { id: agreementId, status: 'DRAFT' },
        data: { status: 'SUBMITTED', submittedAt: new Date(), templateId: template?.id ?? null },
      });
      if (updated.count !== 1) {
        throw new AppError(
          'Only draft agreements can be submitted',
          400,
          'CANNOT_SUBMIT_NON_DRAFT'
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
        tx
      );
    });

    return this.loadOwned(agreementId, customerId);
  }
}

export const agreementLifecycle = new AgreementLifecycleService();
