import prisma from '../config/database';
import { Customer, Prisma } from '@prisma/client';

/**
 * Customer Repository
 * Data access layer for customer operations
 */
export class CustomerRepository {
  /**
   * Find customer by ID
   */
  async findById(id: string): Promise<Customer | null> {
    return prisma.customer.findUnique({
      where: { id },
    });
  }

  /**
   * Find customer by mobile
   */
  async findByMobile(mobile: string): Promise<Customer | null> {
    return prisma.customer.findUnique({
      where: { mobile },
    });
  }

  /**
   * Find customer by Google ID
   */
  async findByGoogleId(googleId: string): Promise<Customer | null> {
    return prisma.customer.findUnique({
      where: { googleId },
    });
  }

  /**
   * Find customer by email
   */
  async findByEmail(email: string): Promise<Customer | null> {
    return prisma.customer.findFirst({
      where: { email },
    });
  }

  /**
   * Create customer
   */
  async create(data: Prisma.CustomerCreateInput): Promise<Customer> {
    return prisma.customer.create({
      data,
    });
  }

  /**
   * Update customer
   */
  async update(id: string, data: Prisma.CustomerUpdateInput): Promise<Customer> {
    return prisma.customer.update({
      where: { id },
      data,
    });
  }

  /**
   * Delete customer
   */
  async delete(id: string): Promise<Customer> {
    return prisma.customer.delete({
      where: { id },
    });
  }

  /**
   * List customers with pagination
   */
  async list(skip: number = 0, take: number = 10): Promise<Customer[]> {
    return prisma.customer.findMany({
      skip,
      take,
      orderBy: { createdAt: 'desc' },
    });
  }
}

export default new CustomerRepository();
