import request from 'supertest';
import { spawnSync } from 'child_process';
import app from '../src/app';
import config from '../src/config/env';
import { AuthService } from '../src/services/auth.service';

describe('Disabled legacy OTP', () => {
  const previous = config.otpProvider;
  beforeEach(() => {
    config.otpProvider = 'disabled';
  });
  afterEach(() => {
    config.otpProvider = previous;
  });
  it.each(['request-otp', 'verify-otp'])(
    'rejects %s before validation or database access',
    async (endpoint) => {
      const response = await request(app).post(`/api/v1/auth/customer/${endpoint}`).send({});
      expect(response.status).toBe(410);
      expect(response.body.error.code).toBe('OTP_DISABLED');
      expect(response.body.data).toBeUndefined();
    },
  );
  it('blocks direct service calls, including existing challenge verification', async () => {
    const service = new AuthService();
    await expect(service.requestOtp('+919876543210')).rejects.toMatchObject({
      code: 'OTP_DISABLED',
    });
    await expect(service.verifyOtp('+919876543210', '123456')).rejects.toMatchObject({
      code: 'OTP_DISABLED',
    });
  });
  it('accepts production without MSG91 and rejects console OTP', () => {
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      STORAGE_PROVIDER: 'supabase',
      SUPABASE_URL: 'https://synthetic.example.test',
      SUPABASE_SECRET_KEY: 'synthetic-validation-only',
      OTP_PROVIDER: 'disabled',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      GOOGLE_REDIRECT_URI: '',
      JWT_SECRET: 'synthetic-access-secret-validation-only',
      JWT_REFRESH_SECRET: 'synthetic-refresh-secret-validation-only',
      ALLOWED_ORIGINS: 'https://frontend.example.test',
      MAX_FILE_SIZE: '5242880',
    };
    delete (env as NodeJS.ProcessEnv).MSG91_AUTH_KEY;
    delete (env as NodeJS.ProcessEnv).MSG91_OTP_TEMPLATE_ID;
    const run = (provider: string) =>
      spawnSync(process.execPath, ['-r', 'ts-node/register', '-e', "require('./src/config/env')"], {
        cwd: process.cwd(),
        env: { ...env, OTP_PROVIDER: provider },
        encoding: 'utf8',
      });
    expect(run('disabled').status).toBe(0);
    expect(run('console').status).not.toBe(0);
    expect(run('msg91').status).not.toBe(0);
  }, 60000);
});
