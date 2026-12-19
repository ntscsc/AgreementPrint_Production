/**
 * Lease Agreement Controller
 * Handles HTTP requests for lease agreement operations
 */

import { Request, Response, NextFunction } from 'express';
import { LeaseService } from '../services/lease.service';

export class LeaseController {
  private leaseService: LeaseService;

  constructor(leaseService?: LeaseService) {
    this.leaseService = leaseService || new LeaseService();
  }

  /**
   * POST /api/v1/agreements/lease
   * Create a new lease agreement draft
   */
  createLeaseAgreement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

      const agreement = await this.leaseService.createLeaseAgreement(customerId, data);

      res.status(201).json({
        success: true,
        message: 'Lease agreement created successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            leaseDetails: agreement.leaseDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/agreements/lease/:agreementId
   * Get lease agreement by ID
   */
  getLeaseAgreement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

      const agreement = await this.leaseService.getLeaseAgreement(agreementId, customerId);

      res.status(200).json({
        success: true,
        message: 'Lease agreement retrieved successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            leaseDetails: agreement.leaseDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /api/v1/agreements/lease/:agreementId
   * Update lease agreement details
   */
  updateLeaseAgreement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

      const agreement = await this.leaseService.updateLeaseAgreement(agreementId, customerId, data);

      res.status(200).json({
        success: true,
        message: 'Lease agreement updated successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            leaseDetails: agreement.leaseDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/agreements/lease/:agreementId/complete
   * Complete/submit lease agreement
   */
  completeLeaseAgreement = async (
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

      const agreement = await this.leaseService.completeLeaseAgreement(agreementId, customerId);

      res.status(200).json({
        success: true,
        message: 'Lease agreement submitted successfully',
        data: {
          agreement: {
            id: agreement.id,
            referenceNumber: agreement.referenceNumber,
            status: agreement.status,
            createdAt: agreement.createdAt,
            updatedAt: agreement.updatedAt,
            leaseDetails: agreement.leaseDetails,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };
}

export default new LeaseController();
