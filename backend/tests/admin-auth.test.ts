/**
 * Admin Authentication Tests
 * Tests for admin authentication flows
 */

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { hashPassword } from '../src/utils/password.util';
import { normalizeEmail } from '../src/utils/email.util';
import { config } from '../src/config/env';

describe('Admin Authentication', () => {
  const testEmail = 'admin@test.com';
  const testPassword = 'Admin@Pass123';
  const testFullName = 'Test Admin';
  let adminId: string;
  let accessToken: string;
  let refreshToken: string;

  beforeAll(async () => {
    // Clean up any existing test data
    try {
      await prisma.adminRefreshToken.deleteMany({
        where: {
          admin: { email: normalizeEmail(testEmail) },
        },
      });
      await prisma.admin.deleteMany({
        where: { email: normalizeEmail(testEmail) },
      });

      // Create test admin
      const passwordHash = await hashPassword(testPassword);
      const admin = await prisma.admin.create({
        data: {
          email: normalizeEmail(testEmail),
          passwordHash,
          fullName: testFullName,
          isActive: true,
        },
      });
      adminId = admin.id;
    } catch (error) {
      // Skip if database not available
      console.log('Database setup skipped:', (error as Error).message);
    }
  });

  afterAll(async () => {
    // Clean up test data
    try {
      if (adminId) {
        await prisma.adminRefreshToken.deleteMany({ where: { adminId } });
        await prisma.admin.delete({ where: { id: adminId } });
      }
    } catch (error) {
      // Skip cleanup errors
    }
    await prisma.$disconnect();
  });

  describe('POST /api/v1/auth/admin/login', () => {
    it('should login with valid credentials', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Admin login successful',
        data: {
          admin: {
            id: adminId,
            email: normalizeEmail(testEmail),
            fullName: testFullName,
            isActive: true,
          },
          accessToken: expect.any(String),
          refreshToken: expect.any(String),
        },
      });

      // Store tokens for subsequent tests
      accessToken = response.body.data.accessToken;
      refreshToken = response.body.data.refreshToken;

      // Verify password hash is not returned
      expect(response.body.data.admin.passwordHash).toBeUndefined();
    });

    it('should normalize email during login', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: '  ADMIN@TEST.COM  ', // With spaces and uppercase
          password: testPassword,
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.admin.email).toBe(normalizeEmail(testEmail));
    });

    it('should fail with invalid email', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: 'nonexistent@test.com',
          password: testPassword,
        })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('ADMIN_AUTHENTICATION_FAILED');
    });

    it('should fail with invalid password', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: 'WrongPassword123!',
        })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('ADMIN_AUTHENTICATION_FAILED');
    });

    it('should fail with malformed email', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: 'not-an-email',
          password: testPassword,
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should fail with missing password', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should fail for inactive admin', async () => {
      // Create inactive admin
      const inactiveEmail = 'inactive@test.com';
      const inactivePasswordHash = await hashPassword(testPassword);
      const inactiveAdmin = await prisma.admin.create({
        data: {
          email: normalizeEmail(inactiveEmail),
          passwordHash: inactivePasswordHash,
          fullName: 'Inactive Admin',
          isActive: false,
        },
      });

      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: inactiveEmail,
          password: testPassword,
        })
        .expect(403);

      expect(response.body.error.code).toBe('ADMIN_ACCOUNT_DISABLED');

      // Cleanup
      await prisma.admin.delete({ where: { id: inactiveAdmin.id } });
    });

    it('should update lastLoginAt on successful login', async () => {
      const beforeLogin = new Date();

      await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      const admin = await prisma.admin.findUnique({ where: { id: adminId } });
      expect(admin?.lastLoginAt).toBeDefined();
      expect(admin?.lastLoginAt!.getTime()).toBeGreaterThanOrEqual(beforeLogin.getTime());
    });
  });

  describe('GET /api/v1/auth/admin/me', () => {
    it('should get authenticated admin info', async () => {
      const response = await request(app)
        .get('/api/v1/auth/admin/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: {
          admin: {
            id: adminId,
            email: normalizeEmail(testEmail),
            fullName: testFullName,
            isActive: true,
          },
        },
      });

      // Verify sensitive fields are not returned
      expect(response.body.data.admin.passwordHash).toBeUndefined();
    });

    it('should fail without authentication', async () => {
      const response = await request(app).get('/api/v1/auth/admin/me').expect(401);

      expect(response.body.success).toBe(false);
    });

    it('should fail with invalid token', async () => {
      const response = await request(app)
        .get('/api/v1/auth/admin/me')
        .set('Authorization', 'Bearer invalid_token')
        .expect(401);

      expect(response.body.success).toBe(false);
    });

    it('should reject customer token', async () => {
      // This test verifies that a customer token cannot access admin endpoints
      // Create a mock customer token (simulating what customer auth would generate)
      const customerToken = jwt.sign(
        {
          customerId: 'some-customer-id',
          mobile: '+919876543210',
          type: 'access',
          role: 'customer', // Different role
        },
        config.jwtSecret,
        { expiresIn: '15m' }
      );

      const response = await request(app)
        .get('/api/v1/auth/admin/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('ADMIN_UNAUTHORIZED');
    });
  });

  describe('POST /api/v1/auth/admin/refresh', () => {
    it('should refresh access token', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/refresh')
        .send({
          refreshToken,
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Token refreshed successfully',
        data: {
          accessToken: expect.any(String),
          refreshToken: expect.any(String),
        },
      });

      // Update tokens for subsequent tests
      accessToken = response.body.data.accessToken;
      refreshToken = response.body.data.refreshToken;
    });

    it('should fail with invalid refresh token', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/refresh')
        .send({
          refreshToken: '0000000000000000000000000000000000000000000000000000000000000000',
        })
        .expect(401);

      expect(response.body.error.code).toBe('ADMIN_REFRESH_TOKEN_INVALID');
    });

    it('should fail for inactive admin', async () => {
      // Deactivate admin
      await prisma.admin.update({
        where: { id: adminId },
        data: { isActive: false },
      });

      const response = await request(app)
        .post('/api/v1/auth/admin/refresh')
        .send({
          refreshToken,
        })
        .expect(403);

      expect(response.body.error.code).toBe('ADMIN_ACCOUNT_DISABLED');

      // Reactivate admin for other tests
      await prisma.admin.update({
        where: { id: adminId },
        data: { isActive: true },
      });

      // Get new tokens
      const loginResponse = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      accessToken = loginResponse.body.data.accessToken;
      refreshToken = loginResponse.body.data.refreshToken;
    });
  });

  describe('POST /api/v1/auth/admin/logout', () => {
    it('should logout and revoke refresh token', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/logout')
        .send({
          refreshToken,
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Logged out successfully',
      });

      // Try to use the same refresh token - should fail
      const refreshResponse = await request(app)
        .post('/api/v1/auth/admin/refresh')
        .send({
          refreshToken,
        })
        .expect(401);

      expect(refreshResponse.body.error.code).toBe('ADMIN_SESSION_REVOKED');

      // Get new tokens for remaining tests
      const loginResponse = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      accessToken = loginResponse.body.data.accessToken;
      refreshToken = loginResponse.body.data.refreshToken;
    });
  });

  describe('POST /api/v1/auth/admin/logout-all', () => {
    it('should logout from all devices', async () => {
      // Create multiple sessions by logging in multiple times
      const session2 = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      const session3 = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      // Logout from all devices
      const response = await request(app)
        .post('/api/v1/auth/admin/logout-all')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: expect.stringContaining('Logged out from'),
        data: {
          revokedCount: expect.any(Number),
        },
      });

      expect(response.body.data.revokedCount).toBeGreaterThan(0);

      // Try to refresh with any of the tokens - should all fail
      await request(app).post('/api/v1/auth/admin/refresh').send({ refreshToken }).expect(401);

      await request(app)
        .post('/api/v1/auth/admin/refresh')
        .send({ refreshToken: session2.body.data.refreshToken })
        .expect(401);

      await request(app)
        .post('/api/v1/auth/admin/refresh')
        .send({ refreshToken: session3.body.data.refreshToken })
        .expect(401);
    });

    it('should fail without authentication', async () => {
      const response = await request(app).post('/api/v1/auth/admin/logout-all').expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('Security Tests', () => {
    it('should not expose password hash in any response', async () => {
      // Login response
      const loginResponse = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      expect(loginResponse.body.data.admin.passwordHash).toBeUndefined();

      // Me endpoint response
      const meResponse = await request(app)
        .get('/api/v1/auth/admin/me')
        .set('Authorization', `Bearer ${loginResponse.body.data.accessToken}`)
        .expect(200);

      expect(meResponse.body.data.admin.passwordHash).toBeUndefined();
    });

    it('should not expose refresh token hash in responses', async () => {
      const response = await request(app)
        .post('/api/v1/auth/admin/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      // Refresh token value is returned, but not the hash stored in DB
      expect(response.body.data.refreshToken).toBeDefined();
      expect(response.body.data.refreshToken).toMatch(/^[a-f0-9]{64}$/);

      // tokenHash should not be in response
      expect(JSON.stringify(response.body)).not.toContain('tokenHash');
    });
  });
});
