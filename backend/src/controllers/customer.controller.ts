/**
 * Customer Controller
 * Handles customer profile and account management HTTP requests
 */

import { Request, Response, NextFunction } from 'express';
import { CustomerService } from '../services/customer.service';

export class CustomerController {
  private customerService: CustomerService;

  constructor(customerService?: CustomerService) {
    this.customerService = customerService || new CustomerService();
  }

  /**
   * GET /api/v1/customer/profile
   * Get authenticated customer's profile
   */
  getProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

      const customer = await this.customerService.getProfile(customerId);

      // Return only safe fields
      res.status(200).json({
        success: true,
        message: 'Customer profile retrieved successfully',
        data: {
          customer: {
            id: customer.id,
            fullName: customer.fullName,
            mobile: customer.mobile,
            email: customer.email,
            mobileVerified: customer.mobileVerified,
            mobileVerifiedAt: customer.mobileVerifiedAt,
            isEmailVerified: customer.isEmailVerified,
            isActive: customer.isActive,
            createdAt: customer.createdAt,
            updatedAt: customer.updatedAt,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * PATCH /api/v1/customer/profile
   * Update authenticated customer's profile
   */
  updateProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Get customer ID from authenticated request (from middleware)
      // CRITICAL: Never trust customer ID from request body
      const customerId = req.customer?.id;

      if (!customerId) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'UNAUTHORIZED' },
        });
        return;
      }

      const { fullName, email } = req.body;

      const updatedCustomer = await this.customerService.updateProfile(customerId, {
        fullName,
        email,
      });

      // Return only safe fields
      res.status(200).json({
        success: true,
        message: 'Customer profile updated successfully',
        data: {
          customer: {
            id: updatedCustomer.id,
            fullName: updatedCustomer.fullName,
            mobile: updatedCustomer.mobile,
            email: updatedCustomer.email,
            mobileVerified: updatedCustomer.mobileVerified,
            mobileVerifiedAt: updatedCustomer.mobileVerifiedAt,
            isEmailVerified: updatedCustomer.isEmailVerified,
            isActive: updatedCustomer.isActive,
            createdAt: updatedCustomer.createdAt,
            updatedAt: updatedCustomer.updatedAt,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/customer/account/deactivate
   * Deactivate authenticated customer's account
   */
  deactivateAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

      await this.customerService.deactivateAccount(customerId);

      res.status(200).json({
        success: true,
        message: 'Customer account deactivated successfully',
      });
    } catch (error) {
      next(error);
    }
  };
}
