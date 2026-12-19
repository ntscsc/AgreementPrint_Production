/**
 * Google OAuth (customer only) with a mocked Google provider. Also covers OTP flow
 * through the provider abstraction and atomic OTP consumption.
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { providers } from '../src/services/providers';
import { resetDatabase } from './helpers/db';
import { CapturingOtpProvider, FakeGoogleProvider } from './helpers/fakes';

const identity = {
  googleId: 'google-sub-1',
  email: 'person@example.com',
  emailVerified: true,
  name: 'Google Person',
};

const start = async () => {
  const res = await request(app).get('/api/v1/auth/customer/google');
  const cookie =
    (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0]?.split(';')[0] ?? '';
  const url = new URL(res.body.data.authorizationUrl);
  return { res, cookie, state: url.searchParams.get('state') as string };
};

describe('Customer Google OAuth', () => {
  const google = new FakeGoogleProvider(identity);

  beforeAll(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  it('returns 503 when Google OAuth is not configured', async () => {
    providers.setGoogleProvider(new FakeGoogleProvider(identity, false));
    const res = await request(app).get('/api/v1/auth/customer/google');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GOOGLE_OAUTH_NOT_CONFIGURED');
    providers.setGoogleProvider(google);
  });

  it('starts the flow with an HttpOnly state cookie', async () => {
    const { res, cookie } = await start();
    expect(res.status).toBe(200);
    expect(res.body.data.authorizationUrl).toContain('accounts.google.com');
    expect(cookie).toMatch(/^nts_google_oauth=/);
    expect(String(res.headers['set-cookie'])).toContain('HttpOnly');
  });

  it('rejects a callback without the browser-bound state cookie (CSRF)', async () => {
    const { state } = await start();
    const res = await request(app).get(
      `/api/v1/auth/customer/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_OAUTH_STATE');
  });

  it('rejects a forged state', async () => {
    const { cookie } = await start();
    const res = await request(app)
      .get('/api/v1/auth/customer/google/callback?code=valid-code&state=forged')
      .set('Cookie', cookie);
    expect(res.body.error.code).toBe('INVALID_OAUTH_STATE');
  });

  it('registers a new customer and issues customer tokens', async () => {
    const { cookie, state } = await start();
    const res = await request(app)
      .get(
        `/api/v1/auth/customer/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
      )
      .set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.isNewCustomer).toBe(true);
    expect(res.body.data.customer.email).toBe('person@example.com');
    const me = await request(app)
      .get('/api/v1/auth/customer/me')
      .set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(me.status).toBe(200);
    // customer token cannot access admin
    const admin = await request(app)
      .get('/api/v1/auth/admin/me')
      .set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(admin.status).toBe(401);
  });

  it('rejects an unverified email collision without issuing a session or linking accounts', async () => {
    const existing = await prisma.customer.create({
      data: { email: 'unverified-collision@example.test', fullName: 'Synthetic Account' },
    });
    google.identity = {
      googleId: 'synthetic-collision-google',
      email: existing.email,
      emailVerified: true,
      name: 'Synthetic Google Owner',
    };
    const tokensBefore = await prisma.refreshToken.count();
    const { cookie, state } = await start();
    const response = await request(app)
      .get(
        `/api/v1/auth/customer/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
      )
      .set('Cookie', cookie);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('GOOGLE_ACCOUNT_LINK_REQUIRED');
    expect(await prisma.refreshToken.count()).toBe(tokensBefore);
    expect(
      (await prisma.customer.findUniqueOrThrow({ where: { id: existing.id } })).googleId,
    ).toBeNull();
  });

  it('links an existing customer by verified email and blocks disabled accounts', async () => {
    await prisma.customer.create({
      data: {
        mobile: '+919000000777',
        email: 'linked@example.com',
        fullName: 'Existing',
        isEmailVerified: true,
      },
    });
    google.identity = {
      googleId: 'google-sub-2',
      email: 'linked@example.com',
      emailVerified: true,
      name: 'Existing',
    };
    let { cookie, state } = await start();
    const linked = await request(app)
      .get(
        `/api/v1/auth/customer/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
      )
      .set('Cookie', cookie);
    expect(linked.status).toBe(200);
    expect(linked.body.data.isNewCustomer).toBe(false);
    expect(linked.body.data.customer.mobileNumber).toBe('+919000000777');

    await prisma.customer.update({
      where: { googleId: 'google-sub-2' },
      data: { isActive: false },
    });
    ({ cookie, state } = await start());
    const blocked = await request(app)
      .get(
        `/api/v1/auth/customer/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
      )
      .set('Cookie', cookie);
    expect(blocked.status).toBe(403);
  });

  it('refuses unverified Google emails for new accounts', async () => {
    google.identity = {
      googleId: 'google-sub-3',
      email: 'new@example.com',
      emailVerified: false,
      name: null,
    };
    const { cookie, state } = await start();
    const res = await request(app)
      .get(
        `/api/v1/auth/customer/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
      )
      .set('Cookie', cookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('GOOGLE_EMAIL_NOT_VERIFIED');
  });
});

describe('Customer OTP through the provider abstraction', () => {
  const otp = new CapturingOtpProvider();

  beforeAll(async () => {
    await resetDatabase();
    providers.setOtpProvider(otp);
  });

  afterAll(async () => {
    await resetDatabase();
  });

  it('sends a hashed, single-use OTP and consumes it atomically', async () => {
    await request(app)
      .post('/api/v1/auth/customer/request-otp')
      .send({ mobileNumber: '9123456780', name: 'Otp User' })
      .expect(200);
    const code = otp.last();
    const stored = await prisma.otpChallenge.findFirstOrThrow({
      where: { mobile: '+919123456780' },
    });
    expect(stored.otpHash).not.toContain(code);

    const [a, b] = await Promise.all([
      request(app)
        .post('/api/v1/auth/customer/verify-otp')
        .send({ mobileNumber: '9123456780', otp: code }),
      request(app)
        .post('/api/v1/auth/customer/verify-otp')
        .send({ mobileNumber: '9123456780', otp: code }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 400]);
    expect(await prisma.refreshToken.count()).toBe(1);
  });

  it('rotates refresh tokens and rejects replay', async () => {
    await prisma.otpChallenge.deleteMany({});
    await request(app)
      .post('/api/v1/auth/customer/request-otp')
      .send({ mobileNumber: '9123456781', name: 'Rotate User' })
      .expect(200);
    const login = await request(app)
      .post('/api/v1/auth/customer/verify-otp')
      .send({ mobileNumber: '9123456781', otp: otp.last() });
    const refreshToken = login.body.data.refreshToken;
    const first = await request(app).post('/api/v1/auth/customer/refresh').send({ refreshToken });
    expect(first.status).toBe(200);
    const replay = await request(app).post('/api/v1/auth/customer/refresh').send({ refreshToken });
    expect(replay.status).toBe(401);
  });

  it('refuses OTP for a disabled customer', async () => {
    await prisma.customer.update({ where: { mobile: '+919123456781' }, data: { isActive: false } });
    await prisma.otpChallenge.deleteMany({});
    const res = await request(app)
      .post('/api/v1/auth/customer/request-otp')
      .send({ mobileNumber: '9123456781' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CUSTOMER_ACCOUNT_DISABLED');
  });
});
