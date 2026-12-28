/**
 * Agreement Type Controller (Customer-facing)
 * Handles public/customer agreement type retrieval
 */

import { Request, Response, NextFunction } from 'express';
import { pricingService } from '../services/pricing.service';
import { AppError } from '../utils/AppError';
import { activePricing } from '../services/pricing-configuration.service';
import { approvedShopLeaseLanguages, shopLeaseLanguages } from '../config/shop-lease';
import { AgreementTypeService } from '../services/agreement-type.service';

export class AgreementTypeController {
  private agreementTypeService: AgreementTypeService;

  constructor(agreementTypeService?: AgreementTypeService) {
    this.agreementTypeService = agreementTypeService || new AgreementTypeService();
  }

  /**
   * GET /api/v1/agreement-types
   * Get all active agreement types (customer-facing)
   */
  getActiveAgreementTypes = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const agreementTypes = await this.agreementTypeService.getActiveAgreementTypes();

      // Return only customer-safe fields
      const languages = shopLeaseLanguages();
      // Draft languages remain visible even when checkout is unavailable.
      let purchasableLanguages: string[] = [];
      if (agreementTypes.some((type) => type.code === 'SHOP_LEASE')) {
        const [revision, stamps] = await Promise.all([
          activePricing().catch((error: unknown) => {
            if (error instanceof AppError && error.code === 'PRICING_NOT_CONFIGURED') return null;
            throw error;
          }),
          pricingService.listOptionsForType('SHOP_LEASE'),
        ]);
        const config = revision?.configuration;
        if (
          config?.shopLeasePricingApproved &&
          config.standard.SHOP_LEASE &&
          [100, 200].every((value) => stamps.some((stamp) => stamp.stampValue === value))
        ) {
          purchasableLanguages = approvedShopLeaseLanguages();
        }
      }
      const safeAgreementTypes = agreementTypes
        .sort((a, b) => {
          const order = ['HOUSE_RENTAL', 'LEASE', 'SHOP_RENTAL', 'SHOP_LEASE', 'CUSTOMIZED_LEGAL'];
          return order.indexOf(a.code) - order.indexOf(b.code);
        })
        .map((type) => ({
        id: type.id,
        name: type.name,
        code: type.code,
        description: type.description,
        ...(type.code === 'SHOP_LEASE' ? { languages, purchasableLanguages } : {}),
      }));

      res.status(200).json({
        success: true,
        message: 'Active agreement types retrieved successfully',
        data: {
          agreementTypes: safeAgreementTypes,
        },
      });
    } catch (error) {
      next(error);
    }
  };
}

export default new AgreementTypeController();
