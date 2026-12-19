/**
 * House Rental Agreement Controller
 * Handles HTTP requests for house rental agreement operations
 */

import { Request, Response, NextFunction } from 'express';
import { HouseRentalService } from '../services/house-rental.service';

export class HouseRentalController {
  private houseRentalService: HouseRentalService;

  constructor(houseRentalService?: HouseRentalService) {
    this.houseRentalService = houseRentalService || new HouseRentalService();
  }

  /**
   * POST /api/v1/agreements/house-rental
   * Create a new house rental agreement draft
   */
  createHouseRentalAgreement = async (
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

      const agreement = await this.houseRentalService.createHouseRentalAgreement(customerId, data);

      res.status(201).json({
        success: true,
        message: 'House rental agreement created successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            houseRentalDetails: agreement.houseRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/agreements/house-rental/:agreementId
   * Get house rental agreement by ID
   */
  getHouseRentalAgreement = async (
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

      const agreement = await this.houseRentalService.getHouseRentalAgreement(
        agreementId,
        customerId,
      );

      res.status(200).json({
        success: true,
        message: 'House rental agreement retrieved successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            houseRentalDetails: agreement.houseRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /api/v1/agreements/house-rental/:agreementId
   * Update house rental agreement details
   */
  updateHouseRentalAgreement = async (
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

      const agreement = await this.houseRentalService.updateHouseRentalAgreement(
        agreementId,
        customerId,
        data,
      );

      res.status(200).json({
        success: true,
        message: 'House rental agreement updated successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            houseRentalDetails: agreement.houseRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/agreements/house-rental/:agreementId/complete
   * Complete/submit house rental agreement
   */
  completeHouseRentalAgreement = async (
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

      const agreement = await this.houseRentalService.completeHouseRentalAgreement(
        agreementId,
        customerId,
      );

      res.status(200).json({
        success: true,
        message: 'House rental agreement submitted successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            houseRentalDetails: agreement.houseRentalDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };
}

export default new HouseRentalController();
