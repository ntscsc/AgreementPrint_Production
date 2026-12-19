/**
 * Admin Agreement Type Controller
 * Handles admin-only agreement type management
 */

import { Request, Response, NextFunction } from 'express';
import { AgreementTypeService } from '../services/agreement-type.service';

export class AdminAgreementTypeController {
  private agreementTypeService: AgreementTypeService;

  constructor(agreementTypeService?: AgreementTypeService) {
    this.agreementTypeService = agreementTypeService || new AgreementTypeService();
  }

  /**
   * GET /api/v1/admin/agreement-types
   * Get all agreement types (admin-facing)
   */
  getAllAgreementTypes = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const agreementTypes = await this.agreementTypeService.getAllAgreementTypes();

      res.status(200).json({
        success: true,
        message: 'Agreement types retrieved successfully',
        data: {
          agreementTypes,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/admin/agreement-types/:id
   * Get agreement type by ID
   */
  getAgreementTypeById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;

      const agreementType = await this.agreementTypeService.getAgreementTypeById(id);

      res.status(200).json({
        success: true,
        message: 'Agreement type retrieved successfully',
        data: {
          agreementType,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/admin/agreement-types
   * Create a new agreement type
   */
  createAgreementType = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { name, code, description, displayOrder, isActive, serviceFee } = req.body;

      const agreementType = await this.agreementTypeService.createAgreementType({
        name,
        code,
        description,
        displayOrder,
        isActive,
        serviceFee,
      });

      res.status(201).json({
        success: true,
        message: 'Agreement type created successfully',
        data: {
          agreementType,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /api/v1/admin/agreement-types/:id
   * Update agreement type
   */
  updateAgreementType = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { name, description, displayOrder, isActive, serviceFee } = req.body;

      const agreementType = await this.agreementTypeService.updateAgreementType(id, {
        name,
        description,
        displayOrder,
        isActive,
        serviceFee,
      });

      res.status(200).json({
        success: true,
        message: 'Agreement type updated successfully',
        data: {
          agreementType,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * DELETE /api/v1/admin/agreement-types/:id
   * Delete agreement type
   */
  deleteAgreementType = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;

      await this.agreementTypeService.deleteAgreementType(id);

      res.status(200).json({
        success: true,
        message: 'Agreement type deleted successfully',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  };
}

export default new AdminAgreementTypeController();
