import { resetDatabase } from './helpers/db';
/**
 * Customized Legal Agreement Tests (Objective 10)
 * Tests for customized legal agreement with document upload
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import jwt from 'jsonwebtoken';
import config from '../src/config/env';
import path from 'path';
import fs from 'fs';

describe('Customized Legal Agreement Upload & Processing', () => {
  let customer1Token: string;
  let customer2Token: string;
  let testAgreementId: string;

  // Create test PDF file
  const testPdfPath = path.join(__dirname, 'test-document.pdf');
  const testJpgPath = path.join(__dirname, 'test-image.jpg');

  beforeAll(async () => {
    // Create test files
    fs.writeFileSync(testPdfPath, Buffer.from('%PDF-1.4 test document'));
    fs.writeFileSync(testJpgPath, Buffer.from('fake jpg content'));

    // Clean up test data
    await resetDatabase();

    // Create test customers
    const customer1 = await prisma.customer.create({
      data: {
        mobile: '9300000001',
        fullName: 'Customer One',
        mobileVerified: true,
        isActive: true,
      },
    });

    const customer2 = await prisma.customer.create({
      data: {
        mobile: '9300000002',
        fullName: 'Customer Two',
        mobileVerified: true,
        isActive: true,
      },
    });

    // Generate access tokens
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

    // Create CUSTOMIZED_LEGAL agreement type
    await prisma.agreementType.create({
      data: {
        name: 'Customized Legal Agreement',
        code: 'CUSTOMIZED_LEGAL',
        description: 'Customer uploaded legal documents',
        displayOrder: 4,
        isActive: true,
      },
    });
  }, 30000);

  afterAll(async () => {
    // Clean up test files
    if (fs.existsSync(testPdfPath)) fs.unlinkSync(testPdfPath);
    if (fs.existsSync(testJpgPath)) fs.unlinkSync(testJpgPath);

    // Clean up database
    await resetDatabase();
    await prisma.$disconnect();
  }, 30000);

  describe('POST /api/v1/agreements/customized-legal', () => {
    it('should create customized legal agreement with PDF upload', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set('Authorization', `Bearer ${customer1Token}`)
        .field('description', 'Test custom legal document')
        .attach('document', testPdfPath);

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement).toHaveProperty('id');
      expect(response.body.data.agreement).toHaveProperty('referenceNumber');
      expect(response.body.data.agreement.status).toBe('DRAFT');
      expect(response.body.data.agreement.customizedDetails).toHaveProperty('sourceDocument');
      expect(response.body.data.agreement.customizedDetails.sourceDocument.originalFilename).toBe(
        'test-document.pdf',
      );

      testAgreementId = response.body.data.agreement.id;
    });

    it('should reject creation without file', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set('Authorization', `Bearer ${customer1Token}`)
        .field('description', 'No file');

      expect(response.status).toBe(400);
    });

    it('should reject creation without authentication', async () => {
      const response = await request(app)
        .post('/api/v1/agreements/customized-legal')
        .attach('document', testPdfPath);

      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/v1/agreements/customized-legal/:agreementId', () => {
    it('should retrieve own customized legal agreement', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/customized-legal/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.id).toBe(testAgreementId);
    });

    it('should reject access to another customers agreement (IDOR protection)', async () => {
      const response = await request(app)
        .get(`/api/v1/agreements/customized-legal/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('PATCH /api/v1/agreements/customized-legal/:agreementId', () => {
    it('should update description only', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/customized-legal/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .field('description', 'Updated description');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('should reject update by another customer', async () => {
      const response = await request(app)
        .patch(`/api/v1/agreements/customized-legal/${testAgreementId}`)
        .set('Authorization', `Bearer ${customer2Token}`)
        .field('description', 'Hacker description');

      expect(response.status).toBe(403);
    });
  });

  describe('POST /api/v1/agreements/customized-legal/:agreementId/complete', () => {
    let completeAgreementId: string;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/v1/agreements/customized-legal')
        .set('Authorization', `Bearer ${customer1Token}`)
        .attach('document', testPdfPath);

      completeAgreementId = response.body.data.agreement.id;
    });

    it('should complete customized legal agreement with document', async () => {
      await request(app)
        .patch(`/api/v1/agreements/customized-legal/${completeAgreementId}`)
        .set('Authorization', `Bearer ${customer1Token}`)
        .send({ contactMobile: '9876543210' })
        .expect(200);
      const response = await request(app)
        .post(`/api/v1/agreements/customized-legal/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer1Token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.agreement.status).toBe('SUBMITTED');
    });

    it('should reject completion by another customer', async () => {
      const response = await request(app)
        .post(`/api/v1/agreements/customized-legal/${completeAgreementId}/complete`)
        .set('Authorization', `Bearer ${customer2Token}`);

      expect(response.status).toBe(403);
    });
  });
});
