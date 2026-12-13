import prisma from '../config/database';
import { AgreementType, Prisma } from '@prisma/client';

/**
 * AgreementType Repository
 * Data access layer for agreement type operations
 */
export class AgreementTypeRepository {
  /**
   * Find agreement type by ID
   */
  async findById(id: string): Promise<AgreementType | null> {
    return prisma.agreementType.findUnique({
      where: { id },
      include: {
        templates: true,
      },
    });
  }

  /**
   * Find agreement type by code
   */
  async findByCode(code: string): Promise<AgreementType | null> {
    return prisma.agreementType.findUnique({
      where: { code },
    });
  }

  /**
   * Find all active agreement types (customer-facing)
   */
  async findAllActive(): Promise<AgreementType[]> {
    return prisma.agreementType.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
    });
  }

  /**
   * Find all agreement types (admin-facing)
   */
  async findAll(): Promise<AgreementType[]> {
    return prisma.agreementType.findMany({
      orderBy: { displayOrder: 'asc' },
      include: {
        templates: {
          where: { isActive: true },
        },
      },
    });
  }

  /**
   * Create agreement type
   */
  async create(data: Prisma.AgreementTypeCreateInput): Promise<AgreementType> {
    return prisma.agreementType.create({
      data,
    });
  }

  /**
   * Update agreement type
   */
  async update(id: string, data: Prisma.AgreementTypeUpdateInput): Promise<AgreementType> {
    return prisma.agreementType.update({
      where: { id },
      data,
    });
  }

  /**
   * Delete agreement type
   */
  async delete(id: string): Promise<AgreementType> {
    return prisma.agreementType.delete({
      where: { id },
    });
  }

  /**
   * Check if code exists (for duplicate prevention)
   */
  async codeExists(code: string, excludeId?: string): Promise<boolean> {
    const where: Prisma.AgreementTypeWhereInput = { code };
    if (excludeId) {
      where.id = { not: excludeId };
    }
    const count = await prisma.agreementType.count({ where });
    return count > 0;
  }
}

export default new AgreementTypeRepository();
