import { resetDatabase } from './helpers/db';
/**
 * House Rental Agreement Tests (Objective 7)
 * Tests for house rental agreement information collection
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import jwt from 'jsonwebtoken';
import config from '../src/config/env';

describe('House Rental Agreement Information Collection', () => {
  let customer1Token: string;
  let customer2Token: string;
  let testAgreementId: string;

  beforeAll(async () => {
    // Clean up test data in correct order (respecting foreign key constraints)
    await resetDatabase();

    // Create test customers directly in database
    const customer1 = await prisma.customer.create({
      data: {
        mobile: '9000000001',
        fullName: 'Customer One',
        mobileVerified: true,
        isActive: true,
      },
    });

    const customer2 = await prisma.customer.create({
      data: {
        mobile: '9000000002',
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

    // Create HOUSE_RENTAL agreement type
    await prisma.agreementType.create({
      data: {
        name: 'House Rental Agreement',
        code: 'HOUSE_RENTAL',
        description: 'Agreement for house rentals',
        displayOrder: 1,
        isActive: true,
      },
    });
  }, 30000); // 30 second timeout for setup

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  }, 30000); // 30 second timeout for cleanup

  describe('POST /api/v1/agreements/house-rental', () => {
    it('should create house rental agreement with authenticated customer', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: '123 Main St, City',
          propertyType: 'apartment',
          landlordName: 'John Doe',
          landlordContact: '9876543210',
          tenantName: 'Jane Smith',
          tenantContact: '9876543211',
          monthlyRent: 15000,
          securityDeposit: 30000,
          leasePeriodMonths: 11,
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2024-11-30T00:00:00.000Z',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement).toHaveProperty('id');
      expect(response.body.data.agreement).toHaveProperty('referenceNumber');
      expect(response.body.data.agreement.status).toBe('DRAFT');
      expect(response.body.data.agreement.houseRentalDetails).toHaveProperty('propertyAddress');
      expect(response.body.data.agreement.houseRentalDetails.propertyAddress).toBe(
        '123 Main St, City',
      );

      testAgreementId = response.body.data.agreement.id;
    });

    it('should create house rental agreement with minimal data (draft)', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: 'Partial Address',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.status).toBe('DRAFT');
      expect(response.body.data.agreement.houseRentalDetails.propertyAddress).toBe(
        'Partial Address',
      );
    });

    it('should reject creation without authentication', async () => {
      const response = await request(app).post('/api/v1/agreements/house-rental').send({
        propertyAddress: '123 Main St',
      });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject invalid property type', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyType: 'invalid_type',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject negative monthly rent', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          monthlyRent: -1000,
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/agreements/house-rental/:agreementId', () => {
    it('should retrieve own house rental agreement', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/house-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.id).toBe(testAgreementId);
      expect(response.body.data.agreement.houseRentalDetails).toHaveProperty('propertyAddress');
    });

    it('should not retrieve another customer agreement (IDOR protection)', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/house-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('permission');
    });

    it('should return 404 for non-existent agreement', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const response = await request(app)
        .get(`/api/v1/agreements/house-rental/${fakeId}`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it('should reject access without authentication', async () => {
      const response = await request(app).get(`/api/v1/agreements/house-rental/${testAgreementId}`);

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });
  });

  describe('PATCH /api/v1/agreements/house-rental/:agreementId', () => {
    it('should update own house rental agreement', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/house-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: 'Updated Address',
          monthlyRent: 20000,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.houseRentalDetails.propertyAddress).toBe(
        'Updated Address',
      );
      expect(parseFloat(response.body.data.agreement.houseRentalDetails.monthlyRent)).toBe(20000);
    });

    it('should not update another customer agreement (IDOR protection)', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/house-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`)
        .send({
          propertyAddress: 'Hacked Address',
        });

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should reject update without at least one field', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/house-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should reject invalid data types', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/house-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          leasePeriodMonths: 'not a number',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/agreements/house-rental/:agreementId/complete', () => {
    let completeAgreementId: string;

    beforeAll(async () => {
      // Create a complete agreement for testing
      const response = await request(app)
        .post('/api/v1/agreements/house-rental')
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
          propertyAddress: '456 Complete St',
          propertyType: 'house',
          landlordName: 'Complete Landlord',
          landlordContact: '9999999999',
          tenantName: 'Complete Tenant',
          tenantContact: '9999999998',
          monthlyRent: 25000,
          securityDeposit: 50000,
          leasePeriodMonths: 11,
          startDate: '2024-02-01T00:00:00.000Z',
          endDate: '2024-12-31T00:00:00.000Z',
        });

      completeAgreementId = response.body.data.agreement.id;
    });

    it('should complete valid house rental agreement', async () => {
      const response = await request(app)
        .post(`/api/v1/agreements/house-rental/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.status).toBe('SUBMITTED');
    });

    it('should not complete agreement with missing required fields', async () => {
      // Create incomplete agreement
      const createResponse = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: 'Incomplete Address',
        });

      const incompleteId = createResponse.body.data.agreement.id;

      const response = await request(app)
        .post(`/api/v1/agreements/house-rental/${incompleteId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INCOMPLETE_AGREEMENT');
    });

    it('should not complete another customer agreement (IDOR protection)', async () => {
      const response = await request(app)
        .post(`/api/v1/agreements/house-rental/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
      expect(response.body.success).toBe(false);
    });

    it('should not modify already submitted agreement', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/house-rental/${completeAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: 'Should not update',
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('CANNOT_MODIFY_SUBMITTED');
    });
  });

  describe('Field Validation', () => {
    it.each([1, 6, 11, 12, 24])('saves a %i-month house rental draft', async (months) => {
      const response = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({ durationMonths: months, leasePeriodMonths: months })
        .expect(201);
      expect(response.body.data.agreement.houseRentalDetails.durationMonths).toBe(months);
    });

    it('rejects changing only the end date to a contradictory term', async () => {
      await request(app)
        .patch(`/api/v1/agreements/house-rental/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({ endDate: '2026-01-01T00:00:00.000Z' })
        .expect(400);
    });

    it('rejects a house rental end date before its start date', async () => {
      await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({ startDate: '2024-12-31T00:00:00.000Z', endDate: '2024-01-01T00:00:00.000Z' })
        .expect(400);
    });

    it('should validate positive monthly rent', async () => {
      const createResponse = await request(app)
        .post('/api/v1/agreements/house-rental')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          propertyAddress: '789 Rent Test St',
          propertyType: 'apartment',
          landlordName: 'Rent Landlord',
          landlordContact: '9999999995',
          tenantName: 'Rent Tenant',
          tenantContact: '9999999994',
          monthlyRent: 0,
          securityDeposit: 30000,
          leasePeriodMonths: 11,
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2024-11-30T00:00:00.000Z',
        });

      const agreementId = createResponse.body.data.agreement.id;

      const response = await request(app)
        .post(`/api/v1/agreements/house-rental/${agreementId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });
});
