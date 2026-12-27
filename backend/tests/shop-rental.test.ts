import { resetDatabase } from './helpers/db';
/**
 * Shop Rental Agreement Tests (Objective 9)
 * Tests for shop rental agreement information collection
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import jwt from 'jsonwebtoken';
import config from '../src/config/env';

describe('Shop Rental Agreement Information Collection', () => {
  let customer1Token: string;
  let customer2Token: string;
  let testAgreementId: string;

  beforeAll(async () => {
    // Clean up test data in correct order (respecting foreign key constraints)
    await resetDatabase();

    // Create test customers directly in database
    const customer1 = await prisma.customer.create({
      data: {
        mobile: '9200000001',
        fullName: 'Customer One',
        mobileVerified: true,
        isActive: true,
      },
    });

    const customer2 = await prisma.customer.create({
      data: {
        mobile: '9200000002',
        fullName: 'Customer Two',
        mobileVerified: true,
        isActive: true,
      },
    });

    // Generate access tokens matching AuthService structure
    customer1Token = jwt.sign(
      {
        customerId: customer1.id,
        mobile: customer1.mobile,
        type: 'access',
      },
      config.jwtSecret,
      { expiresIn: '7d' },
    );

    customer2Token = jwt.sign(
      {
        customerId: customer2.id,
        mobile: customer2.mobile,
        type: 'access',
      },
      config.jwtSecret,
      { expiresIn: '7d' },
    );

    // Create SHOP_RENTAL agreement type
    await prisma.agreementType.create({
      data: {
        name: 'Shop Rental Agreement',
        code: 'SHOP_RENTAL',
        description: 'Agreement for shop rentals',
        displayOrder: 3,
        isActive: true,
      },
    });
  }, 30000); // 30 second timeout for setup

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  }, 30000); // 30 second timeout for cleanup

  describe('POST /api/v1/agreements/shop-rental', () => {
    it('should create shop rental agreement with authenticated customer', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          shopAddress: '789 Market St, City',
          shopArea: '500 sq ft',
          landlordName: 'John Doe',
          landlordContact: '9876543210',
          tenantName: 'Jane Business',
          tenantContact: '9876543211',
          monthlyRent: 25000,
          securityDeposit: 50000,
          leasePeriodMonths: 24,
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2025-12-31T00:00:00.000Z',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement).toHaveProperty('id');
      expect(response.body.data.agreement).toHaveProperty('referenceNumber');
      expect(response.body.data.agreement.status).toBe('DRAFT');
      expect(response.body.data.agreement.shopRentalDetails).toHaveProperty('shopAddress');
      expect(response.body.data.agreement.shopRentalDetails.shopAddress).toBe(
        '789 Market St, City',
      );
      expect(response.body.data.agreement.shopRentalDetails.shopArea).toBe('500 sq ft');

      testAgreementId = response.body.data.agreement.id;
    });

    it('should create shop rental agreement with minimal data (draft)', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          shopAddress: 'Partial Address',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.status).toBe('DRAFT');
      expect(response.body.data.agreement.shopRentalDetails.shopAddress).toBe('Partial Address');
    });

    it('should reject creation without authentication', async () => {
      const response = await request(app).post('/api/v1/agreements/shop-rental').send({
        shopAddress: '123 Shop St',
      });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject invalid lease period (negative)', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          shopAddress: '123 Shop St',
          leasePeriodMonths: -1,
        });

      expect(response.status).toBe(400);
    });

    it('should reject invalid monthly rent (negative)', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          shopAddress: '123 Shop St',
          monthlyRent: -100,
        });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /api/v1/agreements/shop-rental/:agreementId', () => {
    it('should retrieve own shop rental agreement', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/shop-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.id).toBe(testAgreementId);
      expect(response.body.data.agreement.shopRentalDetails).toBeDefined();
    });

    it('should reject access to another customers shop rental agreement (IDOR protection)', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/shop-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject retrieval without authentication', async () => {
      const response = await request(app).get(`/api/v1/agreements/shop-rental/${testAgreementId}`);

      expect(response.status).toBe(401);
    });

    it('should return 404 for non-existent shop rental agreement', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .get(`/api/v1/agreements/shop-rental/${fakeId}`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/agreements/shop-rental/:agreementId', () => {
    it('should update own shop rental agreement', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/shop-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          landlordName: 'Updated Landlord Name',
          monthlyRent: 27000,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.shopRentalDetails.landlordName).toBe(
        'Updated Landlord Name',
      );
    });

    it('should reject update of another customers shop rental agreement', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/shop-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`)
        .send({
          landlordName: 'Hacker Name',
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject update without authentication', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/shop-rental/${testAgreementId}`)
        .send({
          landlordName: 'No Auth Name',
        });

      expect(response.status).toBe(401);
    });

    it('should reject update with no fields', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/shop-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({});

      expect(response.status).toBe(400);
    });

    it('should reject update with invalid lease period', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/shop-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          leasePeriodMonths: -5,
        });

      expect(response.status).toBe(400);
    });
  });

  describe('POST /api/v1/agreements/shop-rental/:agreementId/complete', () => {
    let completeAgreementId: string;

    beforeEach(async () => {
      // Create a complete draft shop rental agreement
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          agreementLanguage: 'ENGLISH',
          doorNumber: '12',
          street: 'Test Street',
          locality: 'Test Area',
          city: 'Chennai',
          state: 'Tamil Nadu',
          pincode: '600001',
          ownerAddress: '12 Test Street',
          tenantAddress: '14 Test Street',
          electricityResponsibility: 'TENANT',
          noticePeriodMonths: 1,
          reviewConfirmed: true,
          wordParticulars: { ownerTitle: 'Ms', tenantTitle: 'Mr', paintingDeduction: 0 },
          rentDueDay: 5,
          shopName: 'Test Shop',
          shopAddress: '999 Business Plaza, City',
          shopArea: '750 sq ft',
          landlordName: 'Landlord Corp',
          landlordContact: '9876543210',
          tenantName: 'Tenant Inc',
          tenantContact: '9876543211',
          monthlyRent: 30000,
          securityDeposit: 60000,
          leasePeriodMonths: 36,
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2026-12-31T00:00:00.000Z',
        });

      completeAgreementId = response.body.data.agreement.id;
    });

    it('should complete shop rental agreement with all required fields', async () => {
      const response = await request(app)
        .post(`/api/v1/agreements/shop-rental/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.status).toBe('SUBMITTED');
    });

    it('should reject completion with missing required fields', async () => {
      // Create incomplete draft
      const incompleteResponse = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          shopAddress: 'Incomplete Address',
        });

      const incompleteId = incompleteResponse.body.data.agreement.id;

      const response = await request(app)
        .post(`/api/v1/agreements/shop-rental/${incompleteId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject completion by another customer', async () => {
      const response = await request(app)
        .post(`/api/v1/agreements/shop-rental/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject completion without authentication', async () => {
      const response = await request(app).post(
        `/api/v1/agreements/shop-rental/${completeAgreementId}/complete`,
      );

      expect(response.status).toBe(401);
    });

    it('should reject update after completion (status not DRAFT)', async () => {
      // Complete the agreement
      await request(app)
        .post(`/api/v1/agreements/shop-rental/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      // Try to update
      const response = await request(app)
        .patch(`/api/v1/agreements/shop-rental/${completeAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          landlordName: 'Should Not Update',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('Field Validation', () => {
    it('should validate monthly rent is non-negative', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          monthlyRent: -1000,
        });

      expect(response.status).toBe(400);
    });

    it('should validate security deposit is non-negative', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          securityDeposit: -1000,
        });

      expect(response.status).toBe(400);
    });

    it('should validate lease period is positive integer', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          leasePeriodMonths: 0,
        });

      expect(response.status).toBe(400);
    });

    it('should accept valid date formats', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/shop-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2029-01-01T00:00:00.000Z',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
    });
  });
});
