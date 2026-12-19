/**
 * Admin Agreement Template Controller
 * Handles admin-only agreement template management
 */

import { Request, Response, NextFunction } from 'express';
import { AgreementTemplateService } from '../services/agreement-template.service';

export class AdminAgreementTemplateController {
  private templateService: AgreementTemplateService;

  constructor(templateService?: AgreementTemplateService) {
    this.templateService = templateService || new AgreementTemplateService();
  }

  /**
   * GET /api/v1/admin/agreement-types/:agreementTypeId/templates
   * Get all templates for an agreement type
   */
  getTemplatesByAgreementType = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { agreementTypeId } = req.params;

      const templates = await this.templateService.getTemplatesByAgreementType(agreementTypeId);

      res.status(200).json({
        success: true,
        message: 'Templates retrieved successfully',
        data: {
          templates,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/admin/templates/:id
   * Get template by ID
   */
  getTemplateById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;

      const template = await this.templateService.getTemplateById(id);

      res.status(200).json({
        success: true,
        message: 'Template retrieved successfully',
        data: {
          template,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/admin/agreement-types/:agreementTypeId/templates
   * Create a new template
   */
  createTemplate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { agreementTypeId } = req.params;
      const { name, version, description, isActive, isDefault, content } = req.body;

      const template = await this.templateService.createTemplate({
        agreementTypeId,
        name,
        version,
        description,
        isActive,
        isDefault,
        content,
      });

      res.status(201).json({
        success: true,
        message: 'Template created successfully',
        data: {
          template,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /api/v1/admin/templates/:id
   * Update template
   */
  updateTemplate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { name, description, isActive, isDefault, content } = req.body;

      const template = await this.templateService.updateTemplate(id, {
        name,
        description,
        isActive,
        isDefault,
        content,
      });

      res.status(200).json({
        success: true,
        message: 'Template updated successfully',
        data: {
          template,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * DELETE /api/v1/admin/templates/:id
   * Delete template
   */
  deleteTemplate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;

      await this.templateService.deleteTemplate(id);

      res.status(200).json({
        success: true,
        message: 'Template deleted successfully',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  };
}

export default new AdminAgreementTemplateController();
