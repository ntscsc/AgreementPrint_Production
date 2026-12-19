/**
 * Agreement Type Controller (Customer-facing)
 * Handles public/customer agreement type retrieval
 */

import { Request, Response, NextFunction } from 'express';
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
      const safeAgreementTypes = agreementTypes.map((type) => ({
        id: type.id,
        name: type.name,
        code: type.code,
        description: type.description,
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
