/**
 * Shop Rental Agreement Service
 */

import { Agreement, ShopRentalAgreementDetails, Prisma } from '@prisma/client';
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

export interface ShopRentalInput {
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
  shopAddress?: string;
  shopArea?: string;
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
  shopRentalDetails: ShopRentalAgreementDetails | null;
}

const toDetailsData = (data: ShopRentalInput) => ({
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
  shopAddress: data.shopAddress,
  shopArea: data.shopArea,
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

export class ShopRentalService {
  async createShopRentalAgreement(
    customerId: string,
    data: ShopRentalInput = {},
  ): Promise<AgreementWithDetails> {
    const { agreement, details } = await createDraftAgreement(
      customerId,
      'SHOP_RENTAL',
      'SR',
      (tx, agreementId) =>
        tx.shopRentalAgreementDetails.create({ data: { agreementId, ...toDetailsData(data), wordParticulars: toJson(data.wordParticulars ?? {}) } }),
    );
    return { ...agreement, shopRentalDetails: details };
  }

  async getShopRentalAgreement(
    agreementId: string,
    customerId: string,
  ): Promise<AgreementWithDetails> {
    return agreementLifecycle.loadOwned(agreementId, customerId, 'SHOP_RENTAL');
  }

  async updateShopRentalAgreement(
    agreementId: string,
    customerId: string,
    data: ShopRentalInput,
  ): Promise<AgreementWithDetails> {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId, 'SHOP_RENTAL');
    agreementLifecycle.assertEditable(agreement);
    if (!agreement.shopRentalDetails) {
      throw new NotFoundError('Shop rental details not found');
    }
    // Conditional on DRAFT so a concurrent completion cannot be overwritten
    const shopRentalDetails = await prisma.$transaction(async (tx) => {
      const still = await tx.agreement.updateMany({
        where: { id: agreementId, status: 'DRAFT' },
        data: { updatedAt: new Date() },
      });
      if (still.count !== 1) agreementLifecycle.assertEditable({ status: 'SUBMITTED' });
      return tx.shopRentalAgreementDetails.update({
        where: { agreementId },
        data: toDetailsData(data),
      });
    });
    return { ...agreement, shopRentalDetails };
  }

  async completeShopRentalAgreement(
    agreementId: string,
    customerId: string,
  ): Promise<AgreementWithDetails> {
    return agreementLifecycle.submit(agreementId, customerId, 'SHOP_RENTAL');
  }
}

export default new ShopRentalService();
