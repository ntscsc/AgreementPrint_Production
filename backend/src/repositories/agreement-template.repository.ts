import prisma from '../config/database';
import { AgreementTemplate, Prisma } from '@prisma/client';

/**
 * AgreementTemplate Repository
 * Data access layer for agreement template operations
 */
export class AgreementTemplateRepository {
  /**
   * Find template by ID
   */
  async findById(id: string): Promise<AgreementTemplate | null> {
    return prisma.agreementTemplate.findUnique({
      where: { id },
      include: {
        agreementType: true,
      },
    });
  }

  /**
   * Find templates by agreement type ID
   */
  async findByAgreementTypeId(agreementTypeId: string): Promise<AgreementTemplate[]> {
    return prisma.agreementTemplate.findMany({
      where: { agreementTypeId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Find active templates by agreement type ID
   */
  async findActiveByAgreementTypeId(agreementTypeId: string): Promise<AgreementTemplate[]> {
    return prisma.agreementTemplate.findMany({
      where: {
        agreementTypeId,
        isActive: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Find default template for agreement type
   */
  async findDefaultByAgreementTypeId(agreementTypeId: string): Promise<AgreementTemplate | null> {
    return prisma.agreementTemplate.findFirst({
      where: {
        agreementTypeId,
        isDefault: true,
        isActive: true,
      },
    });
  }

  /**
   * Create template
   */
  async create(data: Prisma.AgreementTemplateCreateInput): Promise<AgreementTemplate> {
    return prisma.agreementTemplate.create({
      data,
      include: {
        agreementType: true,
      },
    });
  }

  /**
   * Update template
   */
  async update(id: string, data: Prisma.AgreementTemplateUpdateInput): Promise<AgreementTemplate> {
    return prisma.agreementTemplate.update({
      where: { id },
      data,
    });
  }

  /**
   * Delete template
   */
  async delete(id: string): Promise<AgreementTemplate> {
    return prisma.agreementTemplate.delete({
      where: { id },
    });
  }

  /**
   * Check if version exists for agreement type
   */
  async versionExists(
    agreementTypeId: string,
    version: string,
    excludeId?: string,
  ): Promise<boolean> {
    const where: Prisma.AgreementTemplateWhereInput = {
      agreementTypeId,
      version,
    };
    if (excludeId) {
      where.id = { not: excludeId };
    }
    const count = await prisma.agreementTemplate.count({ where });
    return count > 0;
  }

  /**
   * Unset all default templates for an agreement type
   * Used when setting a new default template
   */
  async unsetAllDefaults(agreementTypeId: string): Promise<void> {
    await prisma.agreementTemplate.updateMany({
      where: { agreementTypeId, isDefault: true },
      data: { isDefault: false },
    });
  }

  /**
   * Check if any other template is default for the same agreement type
   */
  async hasOtherDefault(id: string, agreementTypeId: string): Promise<boolean> {
    const count = await prisma.agreementTemplate.count({
      where: {
        agreementTypeId,
        isDefault: true,
        id: { not: id },
      },
    });
    return count > 0;
  }
}

export default new AgreementTemplateRepository();
