/**
 * Shop Rental Agreement Controller
 * Handles HTTP requests for shop rental agreement operations
 */

import { Request, Response, NextFunction } from 'express';
import { ShopRentalService } from '../services/shop-rental.service';

export class ShopRentalController {
  private shopRentalService: ShopRentalService;

  constructor(shopRentalService?: ShopRentalService) {
    this.shopRentalService = shopRentalService || new ShopRentalService();
  }

  /**
   * POST /api/v1/agreements/shop-rental
   * Create a new shop rental agreement draft
   */
  createShopRentalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      // Get customer ID from authenticated request (from middleware)
      const customerId = req.customer?.id;

      if (!customerId) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'UNAUTHORIZED' },
        });
        return;
      }

      const data = req.body;

      const agreement = await this.shopRentalService.createShopRentalAgreement(customerId, data);

      res.status(201).json({
        success: true,
        message: 'Shop rental agreement created successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            shopRentalDetails: agreement.shopRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/agreements/shop-rental/:agreementId
   * Get shop rental agreement by ID
   */
  getShopRentalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const customerId = req.customer?.id;

      if (!customerId) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'UNAUTHORIZED' },
        });
        return;
      }

      const { agreementId } = req.params;

      const agreement = await this.shopRentalService.getShopRentalAgreement(
        agreementId,
        customerId,
      );

      res.status(200).json({
        success: true,
        message: 'Shop rental agreement retrieved successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            shopRentalDetails: agreement.shopRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /api/v1/agreements/shop-rental/:agreementId
   * Update shop rental agreement details
   */
  updateShopRentalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const customerId = req.customer?.id;

      if (!customerId) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'UNAUTHORIZED' },
        });
        return;
      }

      const { agreementId } = req.params;
      const data = req.body;

      const agreement = await this.shopRentalService.updateShopRentalAgreement(
        agreementId,
        customerId,
        data,
      );

      res.status(200).json({
        success: true,
        message: 'Shop rental agreement updated successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            shopRentalDetails: agreement.shopRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/agreements/shop-rental/:agreementId/complete
   * Complete/submit shop rental agreement
   */
  completeShopRentalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const customerId = req.customer?.id;

      if (!customerId) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'UNAUTHORIZED' },
        });
        return;
      }

      const { agreementId } = req.params;

      const agreement = await this.shopRentalService.completeShopRentalAgreement(
        agreementId,
        customerId,
      );

      res.status(200).json({
        success: true,
        message: 'Shop rental agreement submitted successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            shopRentalDetails: agreement.shopRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };
}

export default new ShopRentalController();
