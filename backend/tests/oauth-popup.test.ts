import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import config from '../src/config/env';
import { AuthService } from '../src/services/auth.service';
import { providers } from '../src/services/providers';
import { FakeGoogleProvider } from './helpers/fakes';

describe('First-party Google popup initiation and callback protections', () => {
  const previousProvider = providers.getGoogleProvider();
  const previousEnvironment = config.nodeEnv;
  beforeEach(() => {
    config.nodeEnv = 'production';
    providers.setGoogleProvider(
      new FakeGoogleProvider({
        googleId: 'synthetic',
        email: 'test@example.test',
        emailVerified: true,
        name: 'Synthetic',
      }),
    );
  });
  afterEach(() => {
    jest.restoreAllMocks();
    config.nodeEnv = previousEnvironment;
    providers.setGoogleProvider(previousProvider);
  });
  it('redirects a popup with a signed nonce and secure first-party cookie', async () => {
    const response = await request(app).get('/api/v1/auth/customer/google?redirect=true');
    expect(response.status).toBe(302);
    const url = new URL(response.headers.location);
    expect(url.origin).toBe('https://accounts.google.com');
    const state = jwt.verify(url.searchParams.get('state')!, config.jwtSecret) as { nonce: string };
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toContain(`nts_google_oauth=${state.nonce}`);
    for (const property of [
      'HttpOnly',
      'Secure',
      'SameSite=Lax',
      'Max-Age=600',
      'Path=/api/v1/auth/customer/google',
    ])
      expect(cookie).toContain(property);
    expect(response.headers['cross-origin-opener-policy']).toBe('unsafe-none');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers.location).not.toContain('accessToken');
  });
  it('rejects missing, mismatched and expired state and clears its cookie', async () => {
    const response = await request(app).get('/api/v1/auth/customer/google?redirect=true');
    const state = new URL(response.headers.location).searchParams.get('state')!;
    const expired = jwt.sign(
      { purpose: 'google_oauth_state', nonce: 'synthetic' },
      config.jwtSecret,
      { expiresIn: -1 },
    );
    for (const [value, cookie] of [
      [state, ''],
      [state, 'nts_google_oauth=wrong'],
      [expired, 'nts_google_oauth=synthetic'],
    ]) {
      const callback = await request(app)
        .get(
          `/api/v1/auth/customer/google/callback?code=synthetic&state=${encodeURIComponent(value)}`,
        )
        .set('Cookie', cookie);
      expect(callback.status).toBe(400);
      expect(callback.headers['cross-origin-opener-policy']).toBe('unsafe-none');
      expect(callback.headers['cache-control']).toBe('no-store');
      expect(callback.body.error.code).toBe('INVALID_OAUTH_STATE');
      expect(String(callback.headers['set-cookie'])).toContain('Expires=Thu, 01 Jan 1970');
      expect(String(callback.headers['set-cookie'])).toContain('Path=/api/v1/auth/customer/google');
    }
  });
  it('keeps the popup policy on validation and provider errors only within OAuth', async () => {
    for (const path of [
      '/api/v1/auth/customer/google/callback',
      '/api/v1/auth/customer/google/callback?error=access_denied',
    ]) {
      const response = await request(app).get(path);
      expect(response.status).toBe(400);
      expect(response.headers['cross-origin-opener-policy']).toBe('unsafe-none');
      expect(response.headers['cache-control']).toBe('no-store');
    }
    expect(
      (await request(app).get('/api/v1/auth/customer/me')).headers['cross-origin-opener-policy'],
    ).toBe('same-origin');
  });
  it('bridges completion only to the configured frontend, without token redirects or global COOP changes', async () => {
    jest.spyOn(AuthService.prototype, 'loginWithGoogle').mockResolvedValue({
      customer: { id: 'synthetic' },
      tokens: { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' },
      isNewCustomer: false,
    } as never);
    const response = await request(app)
      .get('/api/v1/auth/customer/google/callback?code=synthetic&state=synthetic')
      .set('Accept', 'text/html');
    expect(response.status).toBe(200);
    expect(response.text).toContain(
      `postMessage(message,${JSON.stringify(new URL(config.frontendUrl).origin)})`,
    );
    expect(response.headers.location).toBeUndefined();
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['cross-origin-opener-policy']).toBe('unsafe-none');
    expect((await request(app).get('/api/v1/health')).headers['cross-origin-opener-policy']).toBe(
      'same-origin',
    );
  });
});
