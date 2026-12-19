/**
 * Lease Agreement Service
 */

import { Agreement, LeaseAgreementDetails, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { NotFoundError } from '../utils/AppError';
import { agreementLifecycle } from './agreement-lifecycle.service';
import {
  createDraftAgreement,
  toDate,
  toDecimal,
  toJson,
  JsonInput,
} from './structured-agreement.helper';

export interface LeaseInput {
  executionPlace?: string | null;
  executionDate?: Date | null;
  ownerRelationship?: string | null;
  ownerAge?: number | null;
  tenantRelationship?: string | null;
  tenantAge?: number | null;
  shopName?: string | null;

  agreementLanguage?: string | null;
  premisesUsage?: string | null;
  doorNumber?: string | null;
  street?: string | null;
  locality?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  ownerParentName?: string | null;
  ownerAddress?: string | null;
  ownerEmail?: string | null;
  tenantParentName?: string | null;
  tenantAddress?: string | null;
  tenantEmail?: string | null;
  rentDueDay?: number | null;
  durationMonths?: number | null;
  electricityResponsibility?: string | null;
  electricityDepositResponsibility?: string | null;
  propertyTaxResponsibility?: string | null;
  noticePeriodMonths?: number | null;
  renewal?: string | null;
  permittedUse?: string | null;
  witness1Name?: string | null;
  witness1Address?: string | null;
  witness2Name?: string | null;
  witness2Address?: string | null;
  reviewConfirmed?: boolean | null;
  propertyAddress?: string;
  propertyType?: string;
  lessorName?: string;
  lessorContact?: string;
  lesseeName?: string;
  lesseeContact?: string;
  leaseAmount?: number | Prisma.Decimal;
  securityDeposit?: number | Prisma.Decimal;
  leasePeriodYears?: number;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  additionalTerms?: JsonInput;
  wordParticulars?: JsonInput;
}

export interface AgreementWithDetails extends Agreement {
  leaseDetails: LeaseAgreementDetails | null;
}

const toDetailsData = (data: LeaseInput) => ({
  executionPlace: data.executionPlace,
  executionDate: data.executionDate,
  ownerRelationship: data.ownerRelationship,
  ownerAge: data.ownerAge,
  tenantRelationship: data.tenantRelationship,
  tenantAge: data.tenantAge,
  shopName: data.shopName,
  agreementLanguage: data.agreementLanguage,
  premisesUsage: data.premisesUsage,
  doorNumber: data.doorNumber,
  street: data.street,
  locality: data.locality,
  city: data.city,
  district: data.district,
  state: data.state,
  pincode: data.pincode,
  ownerParentName: data.ownerParentName,
  ownerAddress: data.ownerAddress,
  ownerEmail: data.ownerEmail,
  tenantParentName: data.tenantParentName,
  tenantAddress: data.tenantAddress,
  tenantEmail: data.tenantEmail,
  rentDueDay: data.rentDueDay,
  durationMonths: data.durationMonths,
  electricityResponsibility: data.electricityResponsibility,
  electricityDepositResponsibility: data.electricityDepositResponsibility,
  propertyTaxResponsibility: data.propertyTaxResponsibility,
  noticePeriodMonths: data.noticePeriodMonths,
  renewal: data.renewal,
  permittedUse: data.permittedUse,
  witness1Name: data.witness1Name,
  witness1Address: data.witness1Address,
  witness2Name: data.witness2Name,
  witness2Address: data.witness2Address,
  reviewConfirmed: data.reviewConfirmed,
  propertyAddress: data.propertyAddress,
  propertyType: data.propertyType,
  lessorName: data.lessorName,
  lessorContact: data.lessorContact,
  lesseeName: data.lesseeName,
  lesseeContact: data.lesseeContact,
  leaseAmount: toDecimal(data.leaseAmount),
  securityDeposit: toDecimal(data.securityDeposit),
  leasePeriodYears: data.leasePeriodYears,
  startDate: toDate(data.startDate),
  endDate: toDate(data.endDate),
  additionalTerms: toJson(data.additionalTerms),
  wordParticulars: toJson(data.wordParticulars),
});

export class LeaseService {
  async createLeaseAgreement(
    customerId: string,
    data: LeaseInput = {},
  ): Promise<AgreementWithDetails> {
    const { agreement, details } = await createDraftAgreement(
      customerId,
      'LEASE',
      'LS',
      (tx, agreementId) =>
        tx.leaseAgreementDetails.create({ data: { agreementId, ...toDetailsData(data), wordParticulars: toJson(data.wordParticulars ?? {}) } }),
    );
    return { ...agreement, leaseDetails: details };
  }

  async getLeaseAgreement(agreementId: string, customerId: string): Promise<AgreementWithDetails> {
    return agreementLifecycle.loadOwned(agreementId, customerId, 'LEASE');
  }

  async updateLeaseAgreement(
    agreementId: string,
    customerId: string,
    data: LeaseInput,
  ): Promise<AgreementWithDetails> {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId, 'LEASE');
    agreementLifecycle.assertEditable(agreement);
    if (!agreement.leaseDetails) {
      throw new NotFoundError('Lease details not found');
    }
    // Conditional on DRAFT so a concurrent completion cannot be overwritten
    const leaseDetails = await prisma.$transaction(async (tx) => {
      const still = await tx.agreement.updateMany({
        where: { id: agreementId, status: 'DRAFT' },
        data: { updatedAt: new Date() },
      });
      if (still.count !== 1) agreementLifecycle.assertEditable({ status: 'SUBMITTED' });
      return tx.leaseAgreementDetails.update({
        where: { agreementId },
        data: toDetailsData(data),
      });
    });
    return { ...agreement, leaseDetails };
  }

  async completeLeaseAgreement(
    agreementId: string,
    customerId: string,
  ): Promise<AgreementWithDetails> {
    return agreementLifecycle.submit(agreementId, customerId, 'LEASE');
  }
}

export default new LeaseService();
