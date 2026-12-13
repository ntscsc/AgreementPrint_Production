import prisma from '../config/database';
import { Admin, Prisma } from '@prisma/client';

/**
 * Admin Repository
 * Data access layer for admin operations
 */
export class AdminRepository {
  /**
   * Find admin by ID
   */
  async findById(id: string): Promise<Admin | null> {
    return prisma.admin.findUnique({
      where: { id },
    });
  }

  /**
   * Find admin by email
   */
  async findByEmail(email: string): Promise<Admin | null> {
    return prisma.admin.findUnique({
      where: { email },
    });
  }

  /**
   * Create admin
   */
  async create(data: Prisma.AdminCreateInput): Promise<Admin> {
    return prisma.admin.create({
      data,
    });
  }

  /**
   * Update admin
   */
  async update(id: string, data: Prisma.AdminUpdateInput): Promise<Admin> {
    return prisma.admin.update({
      where: { id },
      data,
    });
  }

  /**
   * Delete admin
   */
  async delete(id: string): Promise<Admin> {
    return prisma.admin.delete({
      where: { id },
    });
  }

  /**
   * List admins
   */
  async list(skip: number = 0, take: number = 10): Promise<Admin[]> {
    return prisma.admin.findMany({
      skip,
      take,
      orderBy: { createdAt: 'desc' },
    });
  }
}

export default new AdminRepository();
