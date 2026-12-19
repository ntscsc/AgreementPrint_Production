import request from 'supertest';
import app from '../src/app';
import { Customer } from '@prisma/client';
import { AuthService } from '../src/services/auth.service';
import { CustomerRepository } from '../src/repositories/customer.repository';
import prisma from '../src/config/database';
import { hashPassword, verifyPassword } from '../src/utils/password.util';
import { customerSignupSchema } from '../src/validators/auth.validator';

describe('Customer password authentication', () => {
  afterEach(() => jest.restoreAllMocks());
  const input = {
    username: ' New.User ',
    password: 'simple-password',
    confirmPassword: 'simple-password',
    fullName: 'New Customer',
  };
  it('validates API inputs and never returns hashes', async () => {
    const bad = await request(app)
      .post('/api/v1/auth/customer/signup')
      .send({ ...input, confirmPassword: 'wrong' });
    expect(bad.status).toBe(400);
    jest.spyOn(AuthService.prototype, 'loginWithPassword').mockResolvedValue({
      customer: { id: 'customer', username: 'new.user', passwordHash: 'secret-hash' } as Customer,
      tokens: { accessToken: 'access', refreshToken: 'refresh' },
    });
    const response = await request(app).post('/api/v1/auth/customer/login').send(input);
    expect(response.status).toBe(200);
    expect(response.body.data.accessToken).toBe('access');
    expect(JSON.stringify(response.body)).not.toContain('secret-hash');
    expect(response.body.data.customer).not.toHaveProperty('passwordHash');
  });
  it('normalizes usernames and validates passwords', () => {
    expect(customerSignupSchema.parse({ body: input }).body.username).toBe('new.user');
    for (const body of [
      { ...input, username: 'bad name' },
      { ...input, password: 'short' },
      { ...input, confirmPassword: 'different' },
      { ...input, password: '\u00e9'.repeat(40) },
    ])
      expect(customerSignupSchema.safeParse({ body }).success).toBe(false);
  });
  it('hashes signup passwords and creates the existing session type', async () => {
    const repo = new CustomerRepository();
    const customer = { id: 'customer' } as Customer;
    const create = jest.spyOn(repo, 'create').mockResolvedValue(customer);
    const service = new AuthService(repo);
    jest
      .spyOn(service, 'generateTokenPair')
      .mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' });
    expect((await service.signupWithPassword(input)).tokens.accessToken).toBe('access');
    expect(
      await verifyPassword(input.password, create.mock.calls[0][0].passwordHash as string),
    ).toBe(true);
    expect(create.mock.calls[0][0]).not.toHaveProperty('password');
    create.mockRejectedValue({ code: 'P2002' });
    await expect(service.signupWithPassword(input)).rejects.toMatchObject({
      code: 'USERNAME_UNAVAILABLE',
    });
  });
  it('checks credentials and rejects Google-only and disabled accounts', async () => {
    const customer = {
      id: 'customer',
      isActive: true,
      passwordHash: await hashPassword(input.password),
    } as Customer;
    const find = jest.spyOn(prisma.customer, 'findUnique').mockResolvedValue(customer);
    const service = new AuthService();
    jest
      .spyOn(service, 'generateTokenPair')
      .mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' });
    expect((await service.loginWithPassword(' NEW.USER ', input.password)).tokens.accessToken).toBe(
      'access',
    );
    expect(find).toHaveBeenCalledWith({ where: { username: 'new.user' } });
    await expect(service.loginWithPassword('new.user', 'incorrect')).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    for (const record of [null, { ...customer, passwordHash: null }]) {
      find.mockResolvedValue(record);
      await expect(service.loginWithPassword('unknown', input.password)).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      });
    }
    find.mockResolvedValue({ ...customer, isActive: false });
    await expect(service.loginWithPassword('disabled', input.password)).rejects.toMatchObject({
      code: 'CUSTOMER_ACCOUNT_DISABLED',
    });
  });
});
