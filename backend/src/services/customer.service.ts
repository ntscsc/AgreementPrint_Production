/**
 * Customer Service
 * Handles customer profile and account management logic
 */

import { Customer } from '@prisma/client';
import { CustomerRepository } from '../repositories/customer.repository';
import { RefreshTokenRepository } from '../repositories/refresh-token.repository';
import { AppError } from '../utils/app-error';

export interface UpdateProfileData {
  fullName?: string;
  email?: string;
}

export class CustomerService {
  private customerRepo: CustomerRepository;
  private refreshTokenRepo: RefreshTokenRepository;

  constructor(customerRepo?: CustomerRepository, refreshTokenRepo?: RefreshTokenRepository) {
    this.customerRepo = customerRepo || new CustomerRepository();
    this.refreshTokenRepo = refreshTokenRepo || new RefreshTokenRepository();
  }

  /**
   * Get customer profile by ID
   */
  async getProfile(customerId: string): Promise<Customer> {
    const customer = await this.customerRepo.findById(customerId);

    if (!customer) {
      throw new AppError('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    }

    if (!customer.isActive) {
      throw new AppError('CUSTOMER_ACCOUNT_DISABLED', 'Customer account is disabled', 403);
    }

    return customer;
  }

  /**
   * Update customer profile
   * Only allows updating safe, non-authentication fields
   */
  async updateProfile(customerId: string, data: UpdateProfileData): Promise<Customer> {
    // Verify customer exists and is active
    const customer = await this.getProfile(customerId);

    // Validate email if provided
    if (data.email !== undefined) {
      // Basic email validation
      if (data.email && !this.isValidEmail(data.email)) {
        throw new AppError('INVALID_EMAIL', 'Invalid email format', 400);
      }

      // Check if email is already in use by another customer
      if (data.email) {
        const emailInUse = await this.customerRepo.findByEmail(data.email);
        if (emailInUse && emailInUse.id !== customerId) {
          throw new AppError('EMAIL_IN_USE', 'Email is already in use', 409);
        }
      }
    }

    // Validate full name if provided
    if (data.fullName !== undefined) {
      if (data.fullName && (data.fullName.length < 2 || data.fullName.length > 100)) {
        throw new AppError('INVALID_NAME', 'Full name must be between 2 and 100 characters', 400);
      }
    }

    // Update only allowed fields
    const updateData: { fullName?: string; email?: string; isEmailVerified?: boolean } = {};
    if (data.fullName !== undefined) {
      updateData.fullName = data.fullName;
    }
    if (data.email !== undefined) {
      updateData.email = data.email;
      if (data.email !== customer.email) updateData.isEmailVerified = false;
    }

    const updatedCustomer = await this.customerRepo.update(customerId, updateData);

    if (!updatedCustomer) {
      throw new AppError('UPDATE_FAILED', 'Failed to update customer profile', 500);
    }

    return updatedCustomer;
  }

  /**
   * Deactivate customer account
   * - Marks account as inactive
   * - Revokes all refresh tokens (logs out from all devices)
   * - Does NOT delete customer data or related records
   */
  async deactivateAccount(customerId: string): Promise<void> {
    // Verify customer exists
    const customer = await this.customerRepo.findById(customerId);
    if (!customer) {
      throw new AppError('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    }

    // Check if already deactivated
    if (!customer.isActive) {
      throw new AppError(
        'CUSTOMER_ALREADY_DEACTIVATED',
        'Customer account is already deactivated',
        400,
      );
    }

    // Mark account as inactive
    await this.customerRepo.update(customerId, {
      isActive: false,
    });

    // Revoke all refresh tokens (logout from all devices)
    await this.refreshTokenRepo.revokeAllForCustomer(customerId);
  }

  /**
   * Basic email validation
   */
  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}
