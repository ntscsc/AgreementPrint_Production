/**
 * Authentication Tests
 * Tests for customer authentication flows
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { generateOtp, hashOtp, getOtpExpiryTime } from '../src/utils/otp.util';
import { normalizeMobileNumber } from '../src/utils/mobile.util';

describe('Customer Authentication', () => {
  const testMobileNumber = '+919876543210';
  const testName = 'Test Customer';
  let customerId: string;
  let accessToken: string;
  let refreshToken: string;

  /**
   * Simulate expiry of the OTP resend cooldown by clearing earlier challenges for the test
   * mobile, instead of sleeping for the cooldown period (which exceeded the hook timeout).
   */
  const expireOtpCooldown = async (): Promise<void> => {
    await prisma.otpChallenge.deleteMany({
      where: { mobile: normalizeMobileNumber(testMobileNumber) },
    });
  };

  beforeAll(async () => {
    // Clean up any existing test data
    try {
      await prisma.otpChallenge.deleteMany({
        where: { mobile: normalizeMobileNumber(testMobileNumber) },
      });
      await prisma.customer.deleteMany({
        where: { mobile: normalizeMobileNumber(testMobileNumber) },
      });
    } catch (error) {
      // Skip if database not available
      console.log('Database cleanup skipped:', (error as Error).message);
    }
  });

  afterAll(async () => {
    // Clean up test data
    try {
      if (customerId) {
        await prisma.refreshToken.deleteMany({ where: { customerId } });
        await prisma.otpChallenge.deleteMany({ where: { customerId } });
        await prisma.customer.delete({ where: { id: customerId } });
      }
    } catch (error) {
      // Skip cleanup errors
    }
    await prisma.$disconnect();
  });

  describe('POST /api/v1/auth/customer/request-otp', () => {
    beforeEach(async () => {
      await expireOtpCooldown();
    });

    it('should request OTP for new customer registration', async () => {
      const response = await request(app)
        .post('/api/v1/auth/customer/request-otp')
        .send({
          mobileNumber: testMobileNumber,
          name: testName,
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: expect.stringContaining('OTP sent'),
        data: {
          customerId: expect.any(String),
          expiresAt: expect.any(String),
        },
      });

      customerId = response.body.data.customerId;
    });

    it('should request OTP for existing customer', async () => {
      const response = await request(app)
        .post('/api/v1/auth/customer/request-otp')
        .send({
          mobileNumber: testMobileNumber,
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: expect.stringContaining('OTP sent'),
      });
    });

    it('should fail with invalid mobile number', async () => {
      const response = await request(app)
        .post('/api/v1/auth/customer/request-otp')
        .send({
          mobileNumber: 'invalid',
          name: testName,
        })
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should fail without name for new registration', async () => {
      const newMobile = '+919999999999';
      const response = await request(app)
        .post('/api/v1/auth/customer/request-otp')
        .send({
          mobileNumber: newMobile,
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('NAME_REQUIRED');
    });

    it('should enforce OTP resend cooldown', async () => {
      // First request
      await request(app)
        .post('/api/v1/auth/customer/request-otp')
        .send({
          mobileNumber: testMobileNumber,
        })
        .expect(200);

      // Immediate second request should fail
      const response = await request(app)
        .post('/api/v1/auth/customer/request-otp')
        .send({
          mobileNumber: testMobileNumber,
        })
        .expect(429);

      expect(response.body.error.code).toBe('OTP_COOLDOWN');
    });
  });

  describe('POST /api/v1/auth/customer/verify-otp', () => {
    let testOtp: string;

    beforeEach(async () => {
      // Generate and store OTP for testing
      testOtp = generateOtp();
      const otpHash = hashOtp(testOtp);
      const expiresAt = getOtpExpiryTime();

      // Expire the resend cooldown left by earlier challenges
      await expireOtpCooldown();

      await prisma.otpChallenge.create({
        data: {
          customerId,
          mobile: normalizeMobileNumber(testMobileNumber),
          otpHash,
          expiresAt,
        },
      });
    });

    it('should verify OTP and return tokens', async () => {
      const response = await request(app)
        .post('/api/v1/auth/customer/verify-otp')
        .send({
          mobileNumber: testMobileNumber,
          otp: testOtp,
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Login successful',
        data: {
          customer: {
            id: customerId,
            name: testName,
            mobileNumber: normalizeMobileNumber(testMobileNumber),
            mobileVerified: true,
          },
          accessToken: expect.any(String),
          refreshToken: expect.any(String),
        },
      });

      accessToken = response.body.data.accessToken;
      refreshToken = response.body.data.refreshToken;
    });

    it('should fail with invalid OTP', async () => {
      const response = await request(app)
        .post('/api/v1/auth/customer/verify-otp')
        .send({
          mobileNumber: testMobileNumber,
          otp: '000000',
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_OTP');
    });

    it('should fail with expired OTP', async () => {
      // Create expired OTP
      const expiredOtp = generateOtp();
      const expiredOtpHash = hashOtp(expiredOtp);
      const expiredAt = new Date(Date.now() - 1000); // 1 second ago

      await prisma.otpChallenge.create({
        data: {
          customerId,
          mobile: normalizeMobileNumber(testMobileNumber),
          otpHash: expiredOtpHash,
          expiresAt: expiredAt,
        },
      });

      const response = await request(app)
        .post('/api/v1/auth/customer/verify-otp')
        .send({
          mobileNumber: testMobileNumber,
          otp: expiredOtp,
        })
        .expect(400);

      expect(response.body.error.code).toBe('OTP_EXPIRED');
    });

    it('should fail after max attempts', async () => {
      // Create OTP with max attempts
      const maxAttemptsOtp = generateOtp();
      const maxAttemptsOtpHash = hashOtp(maxAttemptsOtp);

      const challenge = await prisma.otpChallenge.create({
        data: {
          customerId,
          mobile: normalizeMobileNumber(testMobileNumber),
          otpHash: maxAttemptsOtpHash,
          expiresAt: getOtpExpiryTime(),
          attempts: 3, // Max attempts
        },
      });

      const response = await request(app)
        .post('/api/v1/auth/customer/verify-otp')
        .send({
          mobileNumber: testMobileNumber,
          otp: '000000',
        })
        .expect(400);

      expect(response.body.error.code).toBe('OTP_MAX_ATTEMPTS');

      // Cleanup
      await prisma.otpChallenge.delete({ where: { id: challenge.id } });
    });
  });

  describe('GET /api/v1/auth/customer/me', () => {
    it('should get authenticated customer info', async () => {
      const response = await request(app)
        .get('/api/v1/auth/customer/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: {
          customer: {
            id: customerId,
            name: testName,
            mobileNumber: normalizeMobileNumber(testMobileNumber),
            mobileVerified: true,
          },
        },
      });
    });

    it('should fail without authentication', async () => {
      const response = await request(app).get('/api/v1/auth/customer/me').expect(401);

      expect(response.body.success).toBe(false);
    });

    it('should fail with invalid token', async () => {
      const response = await request(app)
        .get('/api/v1/auth/customer/me')
        .set('Authorization', 'Bearer invalid_token')
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/customer/refresh', () => {
    it('should refresh access token', async () => {
      const response = await request(app)
        .post('/api/v1/auth/customer/refresh')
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
        .post('/api/v1/auth/customer/refresh')
        .send({
          refreshToken: '0000000000000000000000000000000000000000000000000000000000000000',
        })
        .expect(401);

      expect(response.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    });
  });

  describe('POST /api/v1/auth/customer/logout', () => {
    it('should logout and revoke refresh token', async () => {
      const response = await request(app)
        .post('/api/v1/auth/customer/logout')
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
        .post('/api/v1/auth/customer/refresh')
        .send({
          refreshToken,
        })
        .expect(401);

      expect(refreshResponse.body.error.code).toBe('TOKEN_REVOKED');
    });
  });

  describe('POST /api/v1/auth/customer/logout-all', () => {
    it('should logout from all devices', async () => {
      // First, login again to get new tokens
      const otp = generateOtp();
      const otpHash = hashOtp(otp);

      await expireOtpCooldown();

      await prisma.otpChallenge.create({
        data: {
          customerId,
          mobile: normalizeMobileNumber(testMobileNumber),
          otpHash,
          expiresAt: getOtpExpiryTime(),
        },
      });

      const loginResponse = await request(app)
        .post('/api/v1/auth/customer/verify-otp')
        .send({
          mobileNumber: testMobileNumber,
          otp,
        })
        .expect(200);

      const newAccessToken = loginResponse.body.data.accessToken;

      // Logout from all devices
      const response = await request(app)
        .post('/api/v1/auth/customer/logout-all')
        .set('Authorization', `Bearer ${newAccessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: expect.stringContaining('Logged out from'),
        data: {
          revokedCount: expect.any(Number),
        },
      });
    });

    it('should fail without authentication', async () => {
      const response = await request(app).post('/api/v1/auth/customer/logout-all').expect(401);

      expect(response.body.success).toBe(false);
    });
  });
});
