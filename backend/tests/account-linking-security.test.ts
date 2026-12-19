import { Customer } from '@prisma/client';
import { AuthService } from '../src/services/auth.service';
import { CustomerService } from '../src/services/customer.service';
import { CustomerRepository } from '../src/repositories/customer.repository';
import { providers } from '../src/services/providers';

describe('Verified email account linking boundaries', () => {
  const customer = {
    id: 'synthetic-account',
    email: 'owner@example.test',
    isEmailVerified: false,
    isActive: true,
    googleId: null,
    passwordHash: 'synthetic-password-hash',
  } as Customer;

  afterEach(() => jest.restoreAllMocks());

  it('refuses to link a verified Google identity to an unverified local email', async () => {
    providers.setGoogleProvider({
      isConfigured: () => true,
      getAuthorizationUrl: () => 'https://accounts.google.com/mock',
      exchangeCode: async () => ({
        googleId: 'synthetic-google',
        email: customer.email,
        emailVerified: true,
        name: 'Synthetic Owner',
      }),
    });
    const repo = new CustomerRepository();
    jest.spyOn(repo, 'findByGoogleId').mockResolvedValue(null);
    jest.spyOn(repo, 'findByEmail').mockResolvedValue(customer);
    const update = jest.spyOn(repo, 'update').mockResolvedValue(customer);
    const service = new AuthService(repo);
    const tokens = jest.spyOn(service, 'generateTokenPair').mockResolvedValue({
      accessToken: 'synthetic-access',
      refreshToken: 'synthetic-refresh',
    });
    const start = service.startGoogleOAuth();
    await expect(service.loginWithGoogle('code', start.state, start.nonce)).rejects.toMatchObject({
      code: 'GOOGLE_ACCOUNT_LINK_REQUIRED',
      statusCode: 409,
    });
    expect(update).not.toHaveBeenCalled();
    expect(tokens).not.toHaveBeenCalled();
  });

  it('clears verification when a previously verified profile email changes', async () => {
    const repo = new CustomerRepository();
    jest.spyOn(repo, 'findById').mockResolvedValue({ ...customer, isEmailVerified: true });
    jest.spyOn(repo, 'findByEmail').mockResolvedValue(null);
    const update = jest.spyOn(repo, 'update').mockResolvedValue(customer);
    await new CustomerService(repo).updateProfile(customer.id, { email: 'new@example.test' });
    expect(update).toHaveBeenCalledWith(customer.id, {
      email: 'new@example.test',
      isEmailVerified: false,
    });
  });

  it('preserves email verification for an unchanged address', async () => {
    const repo = new CustomerRepository();
    jest.spyOn(repo, 'findById').mockResolvedValue({ ...customer, isEmailVerified: true });
    jest.spyOn(repo, 'findByEmail').mockResolvedValue(customer);
    const update = jest.spyOn(repo, 'update').mockResolvedValue(customer);
    await new CustomerService(repo).updateProfile(customer.id, { email: customer.email! });
    expect(update).toHaveBeenCalledWith(customer.id, { email: customer.email });
  });
});
