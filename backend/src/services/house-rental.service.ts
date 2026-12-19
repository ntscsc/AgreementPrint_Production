/**
 * House Rental Agreement Service
 */

import { Agreement, HouseRentalAgreementDetails, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { AppError, NotFoundError } from '../utils/AppError';
import { agreementLifecycle, monthsBetween } from './agreement-lifecycle.service';
import {
  createDraftAgreement,
  toDate,
  toDecimal,
  toJson,
  JsonInput,
} from './structured-agreement.helper';

export interface HouseRentalInput {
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
  landlordName?: string;
  landlordContact?: string;
  tenantName?: string;
  tenantContact?: string;
  monthlyRent?: number | Prisma.Decimal;
  securityDeposit?: number | Prisma.Decimal;
  leasePeriodMonths?: number | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  additionalTerms?: JsonInput;
  wordParticulars?: JsonInput;
}

export interface AgreementWithDetails extends Agreement {
  houseRentalDetails: HouseRentalAgreementDetails | null;
}

function assertHouseDates(data: Pick<HouseRentalInput, 'startDate' | 'endDate' | 'durationMonths' | 'leasePeriodMonths'>) {
  const start = toDate(data.startDate);
  const end = toDate(data.endDate);
  const months = data.durationMonths ?? data.leasePeriodMonths;
  if (start && end && (end <= start || (months != null && monthsBetween(start, end) !== months))) {
    throw new AppError('Start and end dates must match the selected term', 400, 'INVALID_HOUSE_TERM');
  }
}

const toDetailsData = (data: HouseRentalInput) => ({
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
  landlordName: data.landlordName,
  landlordContact: data.landlordContact,
  tenantName: data.tenantName,
  tenantContact: data.tenantContact,
  monthlyRent: toDecimal(data.monthlyRent),
  securityDeposit: toDecimal(data.securityDeposit),
  leasePeriodMonths: data.leasePeriodMonths,
  startDate: toDate(data.startDate),
  endDate: toDate(data.endDate),
  additionalTerms: toJson(data.additionalTerms),
  wordParticulars: toJson(data.wordParticulars),
});

export class HouseRentalService {
  async createHouseRentalAgreement(
    customerId: string,
    data: HouseRentalInput = {},
  ): Promise<AgreementWithDetails> {
    assertHouseDates(data);
    const { agreement, details } = await createDraftAgreement(
      customerId,
      'HOUSE_RENTAL',
      'HR',
      (tx, agreementId) =>
        tx.houseRentalAgreementDetails.create({ data: { agreementId, ...toDetailsData(data), wordParticulars: toJson(data.wordParticulars ?? {}) } }),
    );
    return { ...agreement, houseRentalDetails: details };
  }

  async getHouseRentalAgreement(
    agreementId: string,
    customerId: string,
  ): Promise<AgreementWithDetails> {
    return agreementLifecycle.loadOwned(agreementId, customerId, 'HOUSE_RENTAL');
  }

  async updateHouseRentalAgreement(
    agreementId: string,
    customerId: string,
    data: HouseRentalInput,
  ): Promise<AgreementWithDetails> {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId, 'HOUSE_RENTAL');
    agreementLifecycle.assertEditable(agreement);
    if (!agreement.houseRentalDetails) {
      throw new NotFoundError('House rental details not found');
    }
    const current = agreement.houseRentalDetails;
    const dateChanged = (value: Date | string | null | undefined, stored: Date | null) =>
      value !== undefined && toDate(value)?.getTime() !== stored?.getTime();
    if (
      dateChanged(data.startDate, current.startDate) ||
      dateChanged(data.endDate, current.endDate) ||
      (data.durationMonths ?? data.leasePeriodMonths ?? current.durationMonths ?? current.leasePeriodMonths) !==
        (current.durationMonths ?? current.leasePeriodMonths)
    ) {
      assertHouseDates({ ...current, ...data });
    }
    // Conditional on DRAFT so a concurrent completion cannot be overwritten
    const houseRentalDetails = await prisma.$transaction(async (tx) => {
      const still = await tx.agreement.updateMany({
        where: { id: agreementId, status: 'DRAFT' },
        data: { updatedAt: new Date() },
      });
      if (still.count !== 1) agreementLifecycle.assertEditable({ status: 'SUBMITTED' });
      return tx.houseRentalAgreementDetails.update({
        where: { agreementId },
        data: toDetailsData(data),
      });
    });
    return { ...agreement, houseRentalDetails };
  }

  async completeHouseRentalAgreement(
    agreementId: string,
    customerId: string,
  ): Promise<AgreementWithDetails> {
    return agreementLifecycle.submit(agreementId, customerId, 'HOUSE_RENTAL');
  }
}

export default new HouseRentalService();
