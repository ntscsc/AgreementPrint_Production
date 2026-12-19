import { resetDatabase } from './helpers/db';
/**
 * Agreement Type Tests (Objective 6)
 * Tests for agreement type management APIs
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { AdminAuthService } from '../src/services/admin-auth.service';
import { AuthService } from '../src/services/auth.service';
import { hashPassword } from '../src/utils/password.util';

describe('Agreement Type Management', () => {
  let adminToken: string;
  let customerToken: string;
  let testAgreementTypeId: string;

  beforeAll(async () => {
    // Clean up test data
    await resetDatabase();

    // Create test admin (admins are provisioned directly; there is no public registration)
    await prisma.admin.create({
      data: {
        email: 'admin@test.com',
        passwordHash: await hashPassword('Admin@123'),
        fullName: 'Test Admin',
      },
    });
    const adminAuthService = new AdminAuthService();
    const adminAuth = await adminAuthService.login('admin@test.com', 'Admin@123');
    adminToken = adminAuth.tokens.accessToken;

    // Create test customer
    const authService = new AuthService();
    const customer = await prisma.customer.create({
      data: { mobile: '+919876543210', fullName: 'Test Customer', mobileVerified: true },
    });
    customerToken = (await authService.generateTokenPair(customer)).accessToken;
  });

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  describe('GET /api/v1/agreement-types (Customer/Public)', () => {
    it('should get all active agreement types without authentication', async () => {
      // Create test agreement types
      await prisma.agreementType.createMany({
        data: [
          {
            name: 'House Rental Agreement',
            code: 'HOUSE_RENTAL',
            description: 'Agreement for house rentals',
            displayOrder: 1,
            isActive: true,
          },
          {
            name: 'Lease Agreement',
            code: 'LEASE',
            description: 'Long-term lease agreement',
            displayOrder: 2,
            isActive: true,
          },
          {
            name: 'Inactive Type',
            code: 'INACTIVE',
            description: 'Should not appear',
            displayOrder: 99,
            isActive: false,
          },
        ],
      });

      const response = await request(app).get('/api/v1/agreement-types');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreementTypes).toHaveLength(2);
      expect(response.body.data.agreementTypes[0].name).toBe('House Rental Agreement');
      expect(response.body.data.agreementTypes[0]).not.toHaveProperty('displayOrder');
      expect(response.body.data.agreementTypes[0]).not.toHaveProperty('isActive');
    });

    it('should not expose inactive agreement types to customers', async () => {
      const response = await request(app).get('/api/v1/agreement-types');

      expect(response.status).toBe(200);
      const inactiveType = response.body.data.agreementTypes.find(
        (type: { code: string }) => type.code === 'INACTIVE',
      );
      expect(inactiveType).toBeUndefined();
    });
  });

  describe('POST /api/v1/admin/agreement-types', () => {
    it('should create agreement type with valid admin token', async () => {
      const response = await request(app)
        .post('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Shop Rental Agreement',
          code: 'SHOP_RENTAL',
          description: 'Agreement for shop rentals',
          displayOrder: 3,
          isActive: true,
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreementType.code).toBe('SHOP_RENTAL');
      testAgreementTypeId = response.body.data.agreementType.id;
    });

    it('should reject creation without admin token', async () => {
      const response = await request(app).post('/api/v1/admin/agreement-types').send({
        name: 'Test Type',
        code: 'TEST',
      });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject creation with customer token', async () => {
      const response = await request(app)
        .post('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          name: 'Test Type',
          code: 'TEST',
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject duplicate agreement type code', async () => {
      const response = await request(app)
        .post('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Duplicate Shop Rental',
          code: 'SHOP_RENTAL',
          description: 'Duplicate code',
        });

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already exists');
    });

    it('should reject invalid code format (lowercase)', async () => {
      const response = await request(app)
        .post('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Invalid Code Type',
          code: 'invalid_code',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject invalid code format (special characters)', async () => {
      const response = await request(app)
        .post('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Invalid Code Type',
          code: 'INVALID-CODE',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/admin/agreement-types', () => {
    it('should get all agreement types including inactive for admin', async () => {
      const response = await request(app)
        .get('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreementTypes.length).toBeGreaterThanOrEqual(3);

      // Should include inactive types
      const hasInactive = response.body.data.agreementTypes.some(
        (type: { isActive: boolean }) => !type.isActive,
      );
      expect(hasInactive).toBe(true);
    });

    it('should reject access without admin token', async () => {
      const response = await request(app).get('/api/v1/admin/agreement-types');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject access with customer token', async () => {
      const response = await request(app)
        .get('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/admin/agreement-types/:id', () => {
    it('should get agreement type by ID', async () => {
      const response = await request(app)
        .get(`/api/v1/admin/agreement-types/${testAgreementTypeId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreementType.id).toBe(testAgreementTypeId);
      expect(response.body.data.agreementType.code).toBe('SHOP_RENTAL');
    });

    it('should return 404 for non-existent ID', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .get(`/api/v1/admin/agreement-types/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });
  });

  describe('PATCH /api/v1/admin/agreement-types/:id', () => {
    it('should update agreement type name', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/agreement-types/${testAgreementTypeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Updated Shop Rental Agreement',
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreementType.name).toBe('Updated Shop Rental Agreement');
      expect(response.body.data.agreementType.code).toBe('SHOP_RENTAL'); // Code unchanged
    });

    it('should update agreement type active status', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/agreement-types/${testAgreementTypeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          isActive: false,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreementType.isActive).toBe(false);
    });

    it('should reject update without at least one field', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/agreement-types/${testAgreementTypeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject update with customer token', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/agreement-types/${testAgreementTypeId}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          name: 'Should Not Update',
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('DELETE /api/v1/admin/agreement-types/:id', () => {
    it('should delete agreement type without agreements', async () => {
      // Create a test agreement type to delete
      const createResponse = await request(app)
        .post('/api/v1/admin/agreement-types')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Temporary Type',
          code: 'TEMPORARY',
        });

      const tempId = createResponse.body.data.agreementType.id;

      const response = await request(app)
        .delete(`/api/v1/admin/agreement-types/${tempId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('should return 404 for non-existent ID', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .delete(`/api/v1/admin/agreement-types/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it('should reject deletion with customer token', async () => {
      const response = await request(app)
        .delete(`/api/v1/admin/agreement-types/${testAgreementTypeId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });
});
