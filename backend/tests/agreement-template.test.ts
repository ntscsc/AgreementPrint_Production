import { resetDatabase } from './helpers/db';
/**
 * Agreement Template Tests (Objective 6)
 * Tests for agreement template management APIs
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { AdminAuthService } from '../src/services/admin-auth.service';
import { AuthService } from '../src/services/auth.service';
import { hashPassword } from '../src/utils/password.util';

describe('Agreement Template Management', () => {
  let adminToken: string;
  let customerToken: string;
  let testAgreementTypeId: string;
  let testTemplateId: string;

  beforeAll(async () => {
    // Clean up test data
    await resetDatabase();

    // Create test admin (admins are provisioned directly; there is no public registration)
    await prisma.admin.create({
      data: {
        email: 'admin@template-test.com',
        passwordHash: await hashPassword('Admin@123'),
        fullName: 'Template Test Admin',
      },
    });
    const adminAuthService = new AdminAuthService();
    const adminAuth = await adminAuthService.login('admin@template-test.com', 'Admin@123');
    adminToken = adminAuth.tokens.accessToken;

    // Create test customer
    const authService = new AuthService();
    const customer = await prisma.customer.create({
      data: { mobile: '+919876543211', fullName: 'Template Test Customer', mobileVerified: true },
    });
    customerToken = (await authService.generateTokenPair(customer)).accessToken;

    // Create test agreement type
    const agreementType = await prisma.agreementType.create({
      data: {
        name: 'House Rental Agreement',
        code: 'HOUSE_RENTAL',
        description: 'Agreement for house rentals',
        displayOrder: 1,
        isActive: true,
      },
    });
    testAgreementTypeId = agreementType.id;
  });

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  describe('POST /api/v1/admin/agreement-types/:agreementTypeId/templates', () => {
    it('should create template with valid admin token', async () => {
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'House Rental Template v1.0',
          version: '1.0',
          description: 'Initial template version',
          isActive: true,
          isDefault: true,
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.template.version).toBe('1.0');
      expect(response.body.data.template.isDefault).toBe(true);
      testTemplateId = response.body.data.template.id;
    });

    it('should reject creation without admin token', async () => {
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .send({
          name: 'Unauthorized Template',
          version: '2.0',
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject creation with customer token', async () => {
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          name: 'Customer Template',
          version: '2.0',
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject duplicate version for same agreement type', async () => {
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Duplicate Version',
          version: '1.0',
        });

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already exists');
    });

    it('should reject invalid version format (non-numeric)', async () => {
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Invalid Version',
          version: 'v1.0',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject invalid version format (single number)', async () => {
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Invalid Version',
          version: '1',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should create second template and unset previous default', async () => {
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'House Rental Template v1.1',
          version: '1.1',
          description: 'Updated template version',
          isActive: true,
          isDefault: true, // Should unset previous default
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.template.isDefault).toBe(true);

      // Verify previous default is now false
      const previousTemplate = await prisma.agreementTemplate.findUnique({
        where: { id: testTemplateId },
      });
      expect(previousTemplate?.isDefault).toBe(false);
    });

    it('should return 404 for non-existent agreement type', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .post(`/api/v1/admin/agreement-types/${fakeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Template',
          version: '1.0',
        });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/admin/agreement-types/:agreementTypeId/templates', () => {
    it('should get all templates for agreement type', async () => {
      const response = await request(app)
        .get(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.templates.length).toBeGreaterThanOrEqual(2);
    });

    it('should reject access without admin token', async () => {
      const response = await request(app).get(
        `/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`,
      );

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject access with customer token', async () => {
      const response = await request(app)
        .get(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/admin/templates/:id', () => {
    it('should get template by ID', async () => {
      const response = await request(app)
        .get(`/api/v1/admin/templates/${testTemplateId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.template.id).toBe(testTemplateId);
      expect(response.body.data.template.version).toBe('1.0');
    });

    it('should return 404 for non-existent template', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .get(`/api/v1/admin/templates/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });
  });

  describe('PATCH /api/v1/admin/templates/:id', () => {
    it('should update template name', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/templates/${testTemplateId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Updated House Rental Template v1.0',
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.template.name).toBe('Updated House Rental Template v1.0');
    });

    it('should update template active status', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/templates/${testTemplateId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          isActive: false,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.template.isActive).toBe(false);
    });

    it('should reject update without at least one field', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/templates/${testTemplateId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject update with customer token', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/templates/${testTemplateId}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          name: 'Should Not Update',
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });

  describe('DELETE /api/v1/admin/templates/:id', () => {
    it('should not delete default template', async () => {
      // Get current default template
      const templates = await prisma.agreementTemplate.findMany({
        where: { agreementTypeId: testAgreementTypeId, isDefault: true },
      });
      const defaultTemplateId = templates[0].id;

      const response = await request(app)
        .delete(`/api/v1/admin/templates/${defaultTemplateId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Cannot delete default template');
    });

    it('should delete non-default template', async () => {
      // The first template we created is now non-default
      const response = await request(app)
        .delete(`/api/v1/admin/templates/${testTemplateId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('should return 404 for non-existent template', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .delete(`/api/v1/admin/templates/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it('should reject deletion with customer token', async () => {
      // Create a temporary template to test deletion
      const createResponse = await request(app)
        .post(`/api/v1/admin/agreement-types/${testAgreementTypeId}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Temporary Template',
          version: '2.0',
          isActive: false,
          isDefault: false,
        });

      const tempId = createResponse.body.data.template.id;

      const response = await request(app)
        .delete(`/api/v1/admin/templates/${tempId}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });
  });
});
