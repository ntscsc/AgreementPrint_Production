/**
 * Customer Profile & Account Management Tests
 * Tests for customer profile operations and account management
 */

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { hashPassword } from '../src/utils/password.util';
import { normalizeMobileNumber } from '../src/utils/mobile.util';
import { config } from '../src/config/env';

describe('Customer Profile & Account Management', () => {
  const testMobile1 = '+919876543210';
  const testMobile2 = '+919876543211';
  const testName1 = 'Test Customer One';
  const testName2 = 'Test Customer Two';
  const testEmail1 = 'customer1@test.com';
  const testEmail2 = 'customer2@test.com';

  let customer1Id: string;
  let customer2Id: string;
  let customer1Token: string;

  beforeAll(async () => {
    try {
      // Clean up existing test data
      await prisma.refreshToken.deleteMany({
        where: {
          customer: {
            mobile: {
              in: [normalizeMobileNumber(testMobile1), normalizeMobileNumber(testMobile2)],
            },
          },
        },
      });
      await prisma.otpChallenge.deleteMany({
        where: {
          mobile: {
            in: [normalizeMobileNumber(testMobile1), normalizeMobileNumber(testMobile2)],
          },
        },
      });
      await prisma.customer.deleteMany({
        where: {
          mobile: {
            in: [normalizeMobileNumber(testMobile1), normalizeMobileNumber(testMobile2)],
          },
        },
      });

      // Create test customers
      const customer1 = await prisma.customer.create({
        data: {
          mobile: normalizeMobileNumber(testMobile1),
          fullName: testName1,
          email: testEmail1,
          mobileVerified: true,
          isActive: true,
        },
      });
      customer1Id = customer1.id;

      const customer2 = await prisma.customer.create({
        data: {
          mobile: normalizeMobileNumber(testMobile2),
          fullName: testName2,
          email: testEmail2,
          mobileVerified: true,
          isActive: true,
        },
      });
      customer2Id = customer2.id;

      // Generate tokens for test customers
      customer1Token = jwt.sign(
        {
          customerId: customer1Id,
          mobile: customer1.mobile,
          type: 'access',
        },
        config.jwtSecret,
        { expiresIn: '1h' }
      );
    } catch (error) {
      console.log('Database setup skipped:', (error as Error).message);
    }
  });

  afterAll(async () => {
    // Clean up test data
    try {
      if (customer1Id) {
        await prisma.refreshToken.deleteMany({ where: { customerId: customer1Id } });
        await prisma.otpChallenge.deleteMany({ where: { customerId: customer1Id } });
        await prisma.customer.delete({ where: { id: customer1Id } });
      }
      if (customer2Id) {
        await prisma.refreshToken.deleteMany({ where: { customerId: customer2Id } });
        await prisma.otpChallenge.deleteMany({ where: { customerId: customer2Id } });
        await prisma.customer.delete({ where: { id: customer2Id } });
      }
    } catch (error) {
      // Skip cleanup errors
    }
    await prisma.$disconnect();
  });

  describe('GET /api/v1/customer/profile', () => {
    it('should get authenticated customer profile', async () => {
      const response = await request(app)
        .get('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Customer profile retrieved successfully',
        data: {
          customer: {
            id: customer1Id,
            fullName: testName1,
            mobile: normalizeMobileNumber(testMobile1),
            email: testEmail1,
            mobileVerified: true,
            isActive: true,
          },
        },
      });

      // Verify sensitive fields are not exposed
      expect(response.body.data.customer.googleId).toBeUndefined();
    });

    it('should fail without authentication', async () => {
      const response = await request(app).get('/api/v1/customer/profile').expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('NO_TOKEN');
    });

    it('should fail with invalid token', async () => {
      const response = await request(app)
        .get('/api/v1/customer/profile')
        .set('Authorization', 'Bearer invalid_token')
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    it('should fail for inactive customer', async () => {
      // Deactivate customer
      await prisma.customer.update({
        where: { id: customer1Id },
        data: { isActive: false },
      });

      const response = await request(app)
        .get('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .expect(403);

      expect(response.body.error.code).toBe('CUSTOMER_ACCOUNT_DISABLED');

      // Reactivate for other tests
      await prisma.customer.update({
        where: { id: customer1Id },
        data: { isActive: true },
      });
    });
  });

  describe('PATCH /api/v1/customer/profile', () => {
    it('should update customer full name', async () => {
      const newName = 'Updated Customer Name';

      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          fullName: newName,
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Customer profile updated successfully',
        data: {
          customer: {
            id: customer1Id,
            fullName: newName,
          },
        },
      });

      // Verify in database
      const customer = await prisma.customer.findUnique({ where: { id: customer1Id } });
      expect(customer?.fullName).toBe(newName);
    });

    it('should update customer email', async () => {
      const newEmail = 'newemail@test.com';

      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          email: newEmail,
        })
        .expect(200);

      expect(response.body.data.customer.email).toBe(newEmail);

      // Verify in database
      const customer = await prisma.customer.findUnique({ where: { id: customer1Id } });
      expect(customer?.email).toBe(newEmail);

      // Restore original email
      await prisma.customer.update({
        where: { id: customer1Id },
        data: { email: testEmail1 },
      });
    });

    it('should update multiple fields at once', async () => {
      const newName = 'Multi Update Name';
      const newEmail = 'multiupdate@test.com';

      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          fullName: newName,
          email: newEmail,
        })
        .expect(200);

      expect(response.body.data.customer.fullName).toBe(newName);
      expect(response.body.data.customer.email).toBe(newEmail);

      // Restore original values
      await prisma.customer.update({
        where: { id: customer1Id },
        data: { fullName: testName1, email: testEmail1 },
      });
    });

    it('should fail without authentication', async () => {
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .send({
          fullName: 'New Name',
        })
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    it('should fail with invalid full name (too short)', async () => {
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          fullName: 'A',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should fail with invalid full name (too long)', async () => {
      const longName = 'A'.repeat(101);

      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          fullName: longName,
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should fail with invalid email format', async () => {
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          email: 'not-an-email',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should fail if email is already in use by another customer', async () => {
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          email: testEmail2, // Email belonging to customer2
        })
        .expect(409);

      expect(response.body.error.code).toBe('EMAIL_IN_USE');
    });

    it('should fail with empty update (no fields provided)', async () => {
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should reject forbidden fields (security test)', async () => {
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          fullName: 'New Name',
          isActive: false, // Forbidden field
        })
        .expect(400);

      expect(response.body.success).toBe(false);

      // Verify isActive was not changed
      const customer = await prisma.customer.findUnique({ where: { id: customer1Id } });
      expect(customer?.isActive).toBe(true);
    });

    it('should reject mobile number change (security test)', async () => {
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          fullName: 'New Name',
          mobile: '+919999999999', // Attempting to change mobile
        })
        .expect(400);

      expect(response.body.success).toBe(false);

      // Verify mobile was not changed
      const customer = await prisma.customer.findUnique({ where: { id: customer1Id } });
      expect(customer?.mobile).toBe(normalizeMobileNumber(testMobile1));
    });

    it('should not allow accessing another customer profile (IDOR test)', async () => {
      // Customer 1 tries to update with Customer 2's ID in body
      const response = await request(app)
        .patch('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({
          customerId: customer2Id, // Attempting IDOR
          fullName: 'Hacked Name',
        })
        .expect(400);

      // Should fail validation (customerId not allowed)
      expect(response.body.success).toBe(false);

      // Verify customer2 was not affected
      const customer2 = await prisma.customer.findUnique({ where: { id: customer2Id } });
      expect(customer2?.fullName).toBe(testName2);
    });
  });

  describe('POST /api/v1/customer/account/deactivate', () => {
    it('should deactivate customer account', async () => {
      // Create a temporary customer for this test
      const tempCustomer = await prisma.customer.create({
        data: {
          mobile: '+919999988888',
          fullName: 'Temp Customer',
          mobileVerified: true,
          isActive: true,
        },
      });

      const tempToken = jwt.sign(
        {
          customerId: tempCustomer.id,
          mobile: tempCustomer.mobile,
          type: 'access',
        },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      // Create a refresh token to verify revocation
      await prisma.refreshToken.create({
        data: {
          customerId: tempCustomer.id,
          tokenHash: 'test_hash_' + Date.now(),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      const response = await request(app)
        .post('/api/v1/customer/account/deactivate')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Customer account deactivated successfully',
      });

      // Verify account is inactive
      const deactivatedCustomer = await prisma.customer.findUnique({
        where: { id: tempCustomer.id },
      });
      expect(deactivatedCustomer?.isActive).toBe(false);

      // Verify refresh tokens are revoked
      const tokens = await prisma.refreshToken.findMany({
        where: { customerId: tempCustomer.id, revokedAt: null },
      });
      expect(tokens.length).toBe(0);

      // Verify profile access is now denied
      await request(app)
        .get('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(403);

      // Cleanup
      await prisma.refreshToken.deleteMany({ where: { customerId: tempCustomer.id } });
      await prisma.customer.delete({ where: { id: tempCustomer.id } });
    });

    it('should fail without authentication', async () => {
      const response = await request(app).post('/api/v1/customer/account/deactivate').expect(401);

      expect(response.body.success).toBe(false);
    });

    it('should fail if already deactivated', async () => {
      // Create inactive customer
      const inactiveCustomer = await prisma.customer.create({
        data: {
          mobile: '+919999977777',
          fullName: 'Inactive Customer',
          mobileVerified: true,
          isActive: false,
        },
      });

      const inactiveToken = jwt.sign(
        {
          customerId: inactiveCustomer.id,
          mobile: inactiveCustomer.mobile,
          type: 'access',
        },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      const response = await request(app)
        .post('/api/v1/customer/account/deactivate')
        .set('Authorization', `Bearer ${inactiveToken}`)
        .expect(403);

      expect(response.body.error.code).toBe('CUSTOMER_ACCOUNT_DISABLED');

      // Cleanup
      await prisma.customer.delete({ where: { id: inactiveCustomer.id } });
    });

    it('should not affect admin accounts (isolation test)', async () => {
      // Get an admin if exists, or create one
      let admin = await prisma.admin.findFirst();
      let createdAdmin = false;

      if (!admin) {
        admin = await prisma.admin.create({
          data: {
            email: 'test.admin@test.com',
            passwordHash: await hashPassword('TestPass123!'),
            fullName: 'Test Admin',
            isActive: true,
          },
        });
        createdAdmin = true;
      }

      const adminCountBefore = await prisma.admin.count({ where: { isActive: true } });

      // Deactivate customer account
      const tempCustomer = await prisma.customer.create({
        data: {
          mobile: '+919999966666',
          fullName: 'Isolation Test Customer',
          mobileVerified: true,
          isActive: true,
        },
      });

      const tempToken = jwt.sign(
        {
          customerId: tempCustomer.id,
          mobile: tempCustomer.mobile,
          type: 'access',
        },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      await request(app)
        .post('/api/v1/customer/account/deactivate')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(200);

      // Verify admin count unchanged
      const adminCountAfter = await prisma.admin.count({ where: { isActive: true } });
      expect(adminCountAfter).toBe(adminCountBefore);

      // Cleanup
      await prisma.customer.delete({ where: { id: tempCustomer.id } });
      if (createdAdmin) {
        await prisma.admin.delete({ where: { id: admin.id } });
      }
    });
  });

  describe('Security Tests', () => {
    it('should not expose sensitive fields in profile response', async () => {
      const response = await request(app)
        .get('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .expect(200);

      // Verify sensitive fields are not in response
      const responseStr = JSON.stringify(response.body);
      expect(responseStr).not.toContain('googleId');
      expect(responseStr).not.toContain('otpHash');
      expect(responseStr).not.toContain('tokenHash');
      expect(responseStr).not.toContain('passwordHash');
    });

    it('should use token identity, not request body for authorization', async () => {
      // Customer 1's token
      // Attempting to access customer 2's data via request body manipulation
      const response = await request(app)
        .get('/api/v1/customer/profile')
        .set('Authorization', `Bearer ${customer1Token}`)
        .query({ customerId: customer2Id }) // Should be ignored
        .expect(200);

      // Should return customer1's data, not customer2's
      expect(response.body.data.customer.id).toBe(customer1Id);
      expect(response.body.data.customer.fullName).toBe(testName1);
      expect(response.body.data.customer.id).not.toBe(customer2Id);
    });
  });
});
