/**
 * AgreementType Service
 * Business logic for agreement type management
 */

import { AgreementType } from '@prisma/client';
import { AgreementTypeRepository } from '../repositories/agreement-type.repository';
import { AppError, ConflictError, NotFoundError } from '../utils/AppError';

export class AgreementTypeService {
  private agreementTypeRepo: AgreementTypeRepository;

  constructor(agreementTypeRepo?: AgreementTypeRepository) {
    this.agreementTypeRepo = agreementTypeRepo || new AgreementTypeRepository();
  }

  /**
   * Get all active agreement types (customer-facing)
   * Only returns active types in display order
   */
  async getActiveAgreementTypes(): Promise<AgreementType[]> {
    return this.agreementTypeRepo.findAllActive();
  }

  /**
   * Get all agreement types (admin-facing)
   * Returns all types including inactive
   */
  async getAllAgreementTypes(): Promise<AgreementType[]> {
    return this.agreementTypeRepo.findAll();
  }

  /**
   * Get agreement type by ID
   */
  async getAgreementTypeById(id: string): Promise<AgreementType> {
    const agreementType = await this.agreementTypeRepo.findById(id);

    if (!agreementType) {
      throw new NotFoundError('Agreement type not found');
    }

    return agreementType;
  }

  /**
   * Get agreement type by code
   */
  async getAgreementTypeByCode(code: string): Promise<AgreementType | null> {
    return this.agreementTypeRepo.findByCode(code);
  }

  /**
   * Create a new agreement type (admin-only)
   */
  async createAgreementType(data: {
    name: string;
    code: string;
    description?: string;
    displayOrder?: number;
    isActive?: boolean;
    serviceFee?: number;
  }): Promise<AgreementType> {
    // Validate code format: uppercase with underscores only
    const codeRegex = /^[A-Z_]+$/;
    if (!codeRegex.test(data.code)) {
      throw new AppError(
        'Agreement type code must be uppercase letters and underscores only',
        400,
        'INVALID_CODE',
      );
    }

    // Check for duplicate code
    const existsCode = await this.agreementTypeRepo.codeExists(data.code);
    if (existsCode) {
      throw new ConflictError('Agreement type code already exists');
    }

    return this.agreementTypeRepo.create({
      name: data.name,
      code: data.code,
      description: data.description,
      displayOrder: data.displayOrder ?? 0,
      isActive: data.isActive ?? true,
      serviceFee: data.serviceFee ?? 0,
    });
  }

  /**
   * Update agreement type (admin-only)
   * Cannot change code if agreements exist
   */
  async updateAgreementType(
    id: string,
    data: {
      name?: string;
      description?: string;
      displayOrder?: number;
      isActive?: boolean;
      serviceFee?: number;
    },
  ): Promise<AgreementType> {
    // Verify agreement type exists
    await this.getAgreementTypeById(id);

    // Prepare update data
    const updateData: {
      name?: string;
      description?: string;
      displayOrder?: number;
      isActive?: boolean;
      serviceFee?: number;
    } = {};

    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.displayOrder !== undefined) updateData.displayOrder = data.displayOrder;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.serviceFee !== undefined) updateData.serviceFee = data.serviceFee;

    return this.agreementTypeRepo.update(id, updateData);
  }

  /**
   * Delete agreement type (admin-only)
   * Only allowed if no agreements exist
   */
  async deleteAgreementType(id: string): Promise<void> {
    // Verify agreement type exists
    await this.getAgreementTypeById(id);

    // The database will prevent deletion if agreements exist
    // due to the foreign key constraint
    try {
      await this.agreementTypeRepo.delete(id);
    } catch (error) {
      // Check if it's a foreign key constraint error
      if (error instanceof Error && error.message.includes('Foreign key constraint')) {
        throw new ConflictError('Cannot delete agreement type with existing agreements');
      }
      throw error;
    }
  }
}

export default new AgreementTypeService();
