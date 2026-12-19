/**
 * AgreementTemplate Service
 * Business logic for agreement template management
 */

import { AgreementTemplate } from '@prisma/client';
import { AgreementTemplateRepository } from '../repositories/agreement-template.repository';
import { AgreementTypeRepository } from '../repositories/agreement-type.repository';
import { ConflictError, NotFoundError, AppError } from '../utils/AppError';
import prisma from '../config/database';

export class AgreementTemplateService {
  private templateRepo: AgreementTemplateRepository;
  private agreementTypeRepo: AgreementTypeRepository;

  constructor(
    templateRepo?: AgreementTemplateRepository,
    agreementTypeRepo?: AgreementTypeRepository,
  ) {
    this.templateRepo = templateRepo || new AgreementTemplateRepository();
    this.agreementTypeRepo = agreementTypeRepo || new AgreementTypeRepository();
  }

  /**
   * Get all templates for an agreement type
   */
  async getTemplatesByAgreementType(agreementTypeId: string): Promise<AgreementTemplate[]> {
    // Verify agreement type exists
    const agreementType = await this.agreementTypeRepo.findById(agreementTypeId);
    if (!agreementType) {
      throw new NotFoundError('Agreement type not found');
    }

    return this.templateRepo.findByAgreementTypeId(agreementTypeId);
  }

  /**
   * Get template by ID
   */
  async getTemplateById(id: string): Promise<AgreementTemplate> {
    const template = await this.templateRepo.findById(id);

    if (!template) {
      throw new NotFoundError('Template not found');
    }

    return template;
  }

  /**
   * Get default template for an agreement type
   */
  async getDefaultTemplate(agreementTypeId: string): Promise<AgreementTemplate | null> {
    return this.templateRepo.findDefaultByAgreementTypeId(agreementTypeId);
  }

  /**
   * Create a new template
   */
  async createTemplate(data: {
    agreementTypeId: string;
    name: string;
    version: string;
    description?: string;
    isActive?: boolean;
    isDefault?: boolean;
    content?: string;
  }): Promise<AgreementTemplate> {
    // Verify agreement type exists
    const agreementType = await this.agreementTypeRepo.findById(data.agreementTypeId);
    if (!agreementType) {
      throw new NotFoundError('Agreement type not found');
    }

    // Validate version format (e.g., "1.0", "1.1", "2.0")
    const versionRegex = /^\d+\.\d+$/;
    if (!versionRegex.test(data.version)) {
      throw new AppError(
        'Template version must be in format X.Y (e.g., 1.0, 1.1)',
        400,
        'INVALID_VERSION',
      );
    }

    // Check for duplicate version
    const versionExists = await this.templateRepo.versionExists(data.agreementTypeId, data.version);
    if (versionExists) {
      throw new ConflictError('Template version already exists for this agreement type');
    }

    // If setting as default, unset other defaults first
    if (data.isDefault) {
      await this.templateRepo.unsetAllDefaults(data.agreementTypeId);
    }

    return this.templateRepo.create({
      name: data.name,
      version: data.version,
      description: data.description,
      isActive: data.isActive ?? false,
      isDefault: data.isDefault ?? false,
      content: data.content,
      agreementType: {
        connect: { id: data.agreementTypeId },
      },
    });
  }

  /**
   * Update template
   */
  async updateTemplate(
    id: string,
    data: {
      name?: string;
      description?: string;
      isActive?: boolean;
      isDefault?: boolean;
      content?: string;
    },
  ): Promise<AgreementTemplate> {
    const template = await this.getTemplateById(id);

    // Historical agreements must never change: content of a template version that has been
    // used by any agreement is immutable. Create a new version instead.
    if (data.content !== undefined && data.content !== template.content) {
      const usage = await prisma.agreement.count({ where: { templateId: id } });
      if (usage > 0) {
        throw new AppError(
          'Template content cannot be changed after it has been used by agreements. Create a new version instead',
          409,
          'TEMPLATE_IN_USE',
        );
      }
    }

    // If setting as default, unset other defaults first
    if (data.isDefault && !template.isDefault) {
      await this.templateRepo.unsetAllDefaults(template.agreementTypeId);
    }

    // If unsetting default, ensure at least one other active template is default
    if (data.isDefault === false && template.isDefault) {
      const hasOtherDefault = await this.templateRepo.hasOtherDefault(id, template.agreementTypeId);
      if (!hasOtherDefault) {
        throw new AppError(
          'Cannot unset default template without setting another as default',
          400,
          'CANNOT_UNSET_DEFAULT',
        );
      }
    }

    // Prepare update data
    const updateData: {
      name?: string;
      description?: string;
      isActive?: boolean;
      isDefault?: boolean;
      content?: string;
    } = {};

    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.isDefault !== undefined) updateData.isDefault = data.isDefault;
    if (data.content !== undefined) updateData.content = data.content;

    return this.templateRepo.update(id, updateData);
  }

  /**
   * Delete template
   */
  async deleteTemplate(id: string): Promise<void> {
    const template = await this.getTemplateById(id);

    // Prevent deletion of default template
    if (template.isDefault) {
      throw new AppError(
        'Cannot delete default template. Set another template as default first',
        400,
        'CANNOT_DELETE_DEFAULT',
      );
    }

    const usage = await prisma.agreement.count({ where: { templateId: id } });
    if (usage > 0) {
      throw new AppError(
        'Template cannot be deleted because agreements use it. Deactivate it instead',
        409,
        'TEMPLATE_IN_USE',
      );
    }

    await this.templateRepo.delete(id);
  }
}

export default new AgreementTemplateService();
