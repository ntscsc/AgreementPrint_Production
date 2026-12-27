import { resetDatabase } from './helpers/db';
/**
 * Lease Agreement Tests (Objective 8)
 * Tests for lease agreement information collection
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import jwt from 'jsonwebtoken';
import config from '../src/config/env';

describe('Lease Agreement Information Collection', () => {
  let customer1Token: string;
  let customer2Token: string;
  let testAgreementId: string;

  beforeAll(async () => {
    // Clean up test data in correct order (respecting foreign key constraints)
    await resetDatabase();

    // Create test customers directly in database
    const customer1 = await prisma.customer.create({
      data: {
        mobile: '9100000001',
        fullName: 'Customer One',
        mobileVerified: true,
        isActive: true,
      },
    });

    const customer2 = await prisma.customer.create({
      data: {
        mobile: '9100000002',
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

    // Create LEASE agreement type
    await prisma.agreementType.create({
      data: {
        name: 'Lease Agreement',
        code: 'LEASE',
        description: 'Agreement for property leases',
        displayOrder: 2,
        isActive: true,
      },
    });
  }, 30000); // 30 second timeout for setup

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  }, 30000); // 30 second timeout for cleanup

  describe('POST /api/v1/agreements/lease', () => {
    it('should create lease agreement with authenticated customer', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: '456 Commercial St, City',
          propertyType: 'commercial building',
          lessorName: 'ABC Properties Ltd',
          lessorContact: '9876543210',
          lesseeName: 'XYZ Business Inc',
          lesseeContact: '9876543211',
          leaseAmount: 500000,
          securityDeposit: 1000000,
          leasePeriodYears: 5,
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2028-12-31T00:00:00.000Z',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement).toHaveProperty('id');
      expect(response.body.data.agreement).toHaveProperty('referenceNumber');
      expect(response.body.data.agreement.status).toBe('DRAFT');
      expect(response.body.data.agreement.leaseDetails).toHaveProperty('propertyAddress');
      expect(response.body.data.agreement.leaseDetails.propertyAddress).toBe(
        '456 Commercial St, City',
      );
      expect(response.body.data.agreement.leaseDetails.leasePeriodYears).toBe(5);

      testAgreementId = response.body.data.agreement.id;
    });

    it('should create lease agreement with minimal data (draft)', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: 'Partial Address',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.status).toBe('DRAFT');
      expect(response.body.data.agreement.leaseDetails.propertyAddress).toBe('Partial Address');
    });

    it('should reject creation without authentication', async () => {
      const response = await request(app).post('/api/v1/agreements/lease').send({
        propertyAddress: '123 Main St',
      });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject invalid lease period (negative)', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: '123 Main St',
          leasePeriodYears: -1,
        });

      expect(response.status).toBe(400);
    });

    it('should reject invalid lease amount (negative)', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: '123 Main St',
          leaseAmount: -100,
        });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /api/v1/agreements/lease/:agreementId', () => {
    it('should retrieve own lease agreement', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/lease/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.id).toBe(testAgreementId);
      expect(response.body.data.agreement.leaseDetails).toBeDefined();
    });

    it('should reject access to another customers lease agreement (IDOR protection)', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/lease/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject retrieval without authentication', async () => {
      const response = await request(app).get(`/api/v1/agreements/lease/${testAgreementId}`);

      expect(response.status).toBe(401);
    });

    it('should return 404 for non-existent lease agreement', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .get(`/api/v1/agreements/lease/${fakeId}`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/agreements/lease/:agreementId', () => {
    it('should update own lease agreement', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/lease/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          lessorName: 'Updated Lessor Name',
          leaseAmount: 550000,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.leaseDetails.lessorName).toBe('Updated Lessor Name');
    });

    it('should reject update of another customers lease agreement', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/lease/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`)
        .send({
          lessorName: 'Hacker Name',
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject update without authentication', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/lease/${testAgreementId}`)
        .send({
          lessorName: 'No Auth Name',
        });

      expect(response.status).toBe(401);
    });

    it('should reject update with no fields', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/lease/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({});

      expect(response.status).toBe(400);
    });

    it('should reject update with invalid lease period', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/lease/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          leasePeriodYears: -5,
        });

      expect(response.status).toBe(400);
    });
  });

  describe('POST /api/v1/agreements/lease/:agreementId/complete', () => {
    let completeAgreementId: string;

    beforeEach(async () => {
      // Create a complete draft lease agreement
      const response = await request(app)
        .post('/api/v1/agreements/lease')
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
          propertyAddress: '789 Business Park, City',
          propertyType: 'office space',
          lessorName: 'Lessor Corp',
          lessorContact: '9876543210',
          lesseeName: 'Lessee Inc',
          lesseeContact: '9876543211',
          leaseAmount: 300000,
          securityDeposit: 600000,
          leasePeriodYears: 3,
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2026-12-31T00:00:00.000Z',
        });

      completeAgreementId = response.body.data.agreement.id;
    });

    it('should complete lease agreement with all required fields', async () => {
      const response = await request(app)
        .post(`/api/v1/agreements/lease/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.status).toBe('SUBMITTED');
    });

    it('should reject completion with missing required fields', async () => {
      // Create incomplete draft
      const incompleteResponse = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: 'Incomplete Address',
        });

      const incompleteId = incompleteResponse.body.data.agreement.id;

      const response = await request(app)
        .post(`/api/v1/agreements/lease/${incompleteId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject completion by another customer', async () => {
      const response = await request(app)
        .post(`/api/v1/agreements/lease/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject completion without authentication', async () => {
      const response = await request(app).post(
        `/api/v1/agreements/lease/${completeAgreementId}/complete`,
      );

      expect(response.status).toBe(401);
    });

    it('should reject update after completion (status not DRAFT)', async () => {
      // Complete the agreement
      await request(app)
        .post(`/api/v1/agreements/lease/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      // Try to update
      const response = await request(app)
        .patch(`/api/v1/agreements/lease/${completeAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          lessorName: 'Should Not Update',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('Field Validation', () => {
    it('should validate lease amount is non-negative', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          leaseAmount: -1000,
        });

      expect(response.status).toBe(400);
    });

    it('should validate security deposit is non-negative', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          securityDeposit: -1000,
        });

      expect(response.status).toBe(400);
    });

    it('should validate lease period is positive integer', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          leasePeriodYears: 0,
        });

      expect(response.status).toBe(400);
    });

    it('should accept valid date formats', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/lease')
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
