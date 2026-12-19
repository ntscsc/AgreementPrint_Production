/**
 * Authentication Service
 * Customer authentication: username/password, Google OAuth, legacy OTP, JWT access tokens and
 * rotating, revocable refresh tokens.
 */

import crypto from 'crypto';
import { hashPassword, verifyPassword } from '../utils/password.util';
import jwt from 'jsonwebtoken';
import { Customer } from '@prisma/client';
import prisma from '../config/database';
import { CustomerRepository } from '../repositories/customer.repository';
import { RefreshTokenRepository } from '../repositories/refresh-token.repository';
import { OtpChallengeRepository } from '../repositories/otp-challenge.repository';
import { IOtpProvider } from './providers/otp-provider.interface';
import { providers } from './providers';
import { normalizeMobileNumber } from '../utils/mobile.util';
import { generateOtp, hashOtp, verifyOtp, getOtpExpiryTime, isOtpExpired } from '../utils/otp.util';
import {
  signAccessToken,
  createOpaqueToken,
  hashOpaqueToken,
  refreshTokenExpiry,
} from '../utils/token.util';
import { config } from '../config/env';
import { AppError } from '../utils/app-error';
import { activityLog } from './activity-log.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface CustomerTokenPayload {
  customerId: string;
  mobile: string | null;
  type: 'access' | 'refresh';
  role?: string;
}

const OAUTH_STATE_TTL_SECONDS = 600;
const dummyPasswordHash = hashPassword(crypto.randomBytes(32).toString('hex'));

export class AuthService {
  private customerRepo: CustomerRepository;
  private refreshTokenRepo: RefreshTokenRepository;
  private otpChallengeRepo: OtpChallengeRepository;
  private otpProviderOverride?: IOtpProvider;

  constructor(
    customerRepo?: CustomerRepository,
    refreshTokenRepo?: RefreshTokenRepository,
    otpChallengeRepo?: OtpChallengeRepository,
    otpProvider?: IOtpProvider,
  ) {
    this.customerRepo = customerRepo || new CustomerRepository();
    this.refreshTokenRepo = refreshTokenRepo || new RefreshTokenRepository();
    this.otpChallengeRepo = otpChallengeRepo || new OtpChallengeRepository();
    this.otpProviderOverride = otpProvider;
  }

  async signupWithPassword(
    input: { username: string; password: string; fullName: string },
    ipAddress?: string,
    userAgent?: string,
  ) {
    const passwordHash = await hashPassword(input.password);
    let customer: Customer;
    try {
      customer = await this.customerRepo.create({
        username: input.username.trim().toLowerCase(),
        passwordHash,
        fullName: input.fullName,
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new AppError(
          'USERNAME_UNAVAILABLE',
          'This username is unavailable. Choose another.',
          409,
        );
      throw error;
    }
    return { customer, tokens: await this.generateTokenPair(customer, ipAddress, userAgent) };
  }

  async loginWithPassword(
    username: string,
    password: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const customer = await prisma.customer.findUnique({
      where: { username: username.trim().toLowerCase() },
    });
    // Run bcrypt even for unknown or Google-only accounts.
    const hash = customer?.passwordHash || (await dummyPasswordHash);
    const valid = await verifyPassword(password, hash);
    if (!customer?.passwordHash || !valid)
      throw new AppError('INVALID_CREDENTIALS', 'Invalid username or password', 401);
    this.assertActive(customer);
    return { customer, tokens: await this.generateTokenPair(customer, ipAddress, userAgent) };
  }

  private get otpProvider(): IOtpProvider {
    return this.otpProviderOverride || providers.getOtpProvider();
  }

  private normalizeMobile(mobileNumber: string): string {
    try {
      return normalizeMobileNumber(mobileNumber);
    } catch {
      throw new AppError('INVALID_MOBILE_NUMBER', 'Invalid mobile number', 400);
    }
  }

  private assertActive(customer: Customer): void {
    if (!customer.isActive) {
      throw new AppError('CUSTOMER_ACCOUNT_DISABLED', 'Customer account is disabled', 403);
    }
  }

  /**
   * Request OTP for mobile number. Creates the customer on first registration.
   */
  async requestOtp(
    mobileNumber: string,
    name?: string,
  ): Promise<{ customerId: string; expiresAt: Date }> {
    if (config.otpProvider === 'disabled') {
      throw new AppError('OTP_DISABLED', 'Legacy OTP authentication is disabled', 410);
    }
    const normalizedMobile = this.normalizeMobile(mobileNumber);

    let customer = await this.customerRepo.findByMobile(normalizedMobile);
    if (!customer) {
      if (!name) {
        throw new AppError('NAME_REQUIRED', 'Name is required for new registrations', 400);
      }
      customer = await this.customerRepo.create({
        fullName: name,
        mobile: normalizedMobile,
        mobileVerified: false,
      });
    }

    this.assertActive(customer);

    // Resend cooldown
    const latestChallenge = await this.otpChallengeRepo.findLatestByCustomerId(customer.id);
    if (latestChallenge && !latestChallenge.verifiedAt) {
      const cooldownEnds = new Date(
        latestChallenge.createdAt.getTime() + config.OTP_RESEND_COOLDOWN_SECONDS * 1000,
      );
      if (new Date() < cooldownEnds) {
        const secondsRemaining = Math.ceil((cooldownEnds.getTime() - Date.now()) / 1000);
        throw new AppError(
          'OTP_COOLDOWN',
          `Please wait ${secondsRemaining} seconds before requesting a new OTP`,
          429,
        );
      }
    }

    const otp = generateOtp(config.OTP_LENGTH);
    const expiresAt = getOtpExpiryTime();

    await this.otpChallengeRepo.create({
      customerId: customer.id,
      mobile: normalizedMobile,
      otpHash: hashOtp(otp),
      expiresAt,
    });

    await this.otpProvider.sendOtp(normalizedMobile, otp);

    return { customerId: customer.id, expiresAt };
  }

  /**
   * Verify OTP and issue tokens. The challenge is consumed atomically, so concurrent or
   * retried verifications of the same OTP cannot produce two sessions.
   */
  async verifyOtp(
    mobileNumber: string,
    otp: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ customer: Customer; tokens: TokenPair }> {
    if (config.otpProvider === 'disabled') {
      throw new AppError('OTP_DISABLED', 'Legacy OTP authentication is disabled', 410);
    }
    const normalizedMobile = this.normalizeMobile(mobileNumber);

    const challenge = await this.otpChallengeRepo.findLatestByMobile(normalizedMobile);
    if (!challenge) {
      throw new AppError('OTP_NOT_FOUND', 'No OTP found for this number', 400);
    }
    if (challenge.verifiedAt) {
      throw new AppError('OTP_ALREADY_USED', 'OTP has already been used', 400);
    }
    if (isOtpExpired(challenge.expiresAt)) {
      throw new AppError('OTP_EXPIRED', 'OTP has expired', 400);
    }
    if (challenge.attempts >= config.OTP_MAX_ATTEMPTS) {
      throw new AppError('OTP_MAX_ATTEMPTS', 'Maximum OTP attempts exceeded', 400);
    }

    if (!verifyOtp(otp, challenge.otpHash)) {
      await this.otpChallengeRepo.incrementAttempts(challenge.id);
      const remainingAttempts = Math.max(0, config.OTP_MAX_ATTEMPTS - (challenge.attempts + 1));
      throw new AppError(
        'INVALID_OTP',
        `Invalid OTP. ${remainingAttempts} attempts remaining`,
        400,
      );
    }

    // Atomic consume: only one request can flip verifiedAt from null
    const consumed = await prisma.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        verifiedAt: null,
        attempts: { lt: config.OTP_MAX_ATTEMPTS },
        expiresAt: { gt: new Date() },
      },
      data: { verifiedAt: new Date(), verified: true },
    });
    if (consumed.count !== 1) {
      throw new AppError('OTP_ALREADY_USED', 'OTP has already been used', 400);
    }

    if (!challenge.customerId) {
      throw new AppError('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    }
    const existing = await this.customerRepo.findById(challenge.customerId);
    if (!existing) {
      throw new AppError('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    }
    this.assertActive(existing);

    const customer = await this.customerRepo.update(existing.id, {
      mobileVerified: true,
      mobileVerifiedAt: existing.mobileVerifiedAt ?? new Date(),
    });

    const tokens = await this.generateTokenPair(customer, ipAddress, userAgent);
    await activityLog.record({
      actorType: 'CUSTOMER',
      actorId: customer.id,
      action: 'CUSTOMER_LOGIN_OTP',
      entityType: 'CUSTOMER',
      entityId: customer.id,
      ipAddress,
    });

    return { customer, tokens };
  }

  // ---------------------------------------------------------------------------
  // Google OAuth (customer only)
  // ---------------------------------------------------------------------------

  /**
   * Start Google OAuth: returns the Google authorization URL and a signed, short-lived
   * state. The state carries a random nonce that must round-trip through Google and is
   * bound to the browser through an HttpOnly cookie (CSRF protection).
   */
  startGoogleOAuth(): { authorizationUrl: string; state: string; nonce: string } {
    const google = providers.getGoogleProvider();
    if (!google.isConfigured()) {
      throw new AppError('GOOGLE_OAUTH_NOT_CONFIGURED', 'Google login is not configured', 503);
    }
    const nonce = crypto.randomBytes(16).toString('hex');
    const state = jwt.sign({ purpose: 'google_oauth_state', nonce }, config.jwtSecret, {
      expiresIn: OAUTH_STATE_TTL_SECONDS,
    });
    return { authorizationUrl: google.getAuthorizationUrl(state, nonce), state, nonce };
  }

  private verifyOAuthState(state: string, cookieNonce?: string): string {
    let payload: { purpose?: string; nonce?: string };
    try {
      payload = jwt.verify(state, config.jwtSecret) as { purpose?: string; nonce?: string };
    } catch {
      throw new AppError('INVALID_OAUTH_STATE', 'Invalid or expired OAuth state', 400);
    }
    if (payload.purpose !== 'google_oauth_state' || !payload.nonce) {
      throw new AppError('INVALID_OAUTH_STATE', 'Invalid or expired OAuth state', 400);
    }
    const expected = Buffer.from(payload.nonce);
    const actual = Buffer.from(cookieNonce ?? '');
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      throw new AppError(
        'INVALID_OAUTH_STATE',
        'OAuth state does not match this browser session',
        400,
      );
    }
    return payload.nonce;
  }

  /**
   * Complete Google OAuth. Looks up the customer by Google ID, links an existing customer
   * by verified email, or registers a new customer.
   */
  async loginWithGoogle(
    code: string,
    state: string,
    cookieNonce: string | undefined,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ customer: Customer; tokens: TokenPair; isNewCustomer: boolean }> {
    const google = providers.getGoogleProvider();
    if (!google.isConfigured()) {
      throw new AppError('GOOGLE_OAUTH_NOT_CONFIGURED', 'Google login is not configured', 503);
    }
    const nonce = this.verifyOAuthState(state, cookieNonce);
    const identity = await google.exchangeCode(code, nonce);

    let isNewCustomer = false;
    let customer = await this.customerRepo.findByGoogleId(identity.googleId);

    if (!customer && identity.email && identity.emailVerified) {
      const byEmail = await this.customerRepo.findByEmail(identity.email);
      if (byEmail) {
        // A profile email is user-supplied until independently verified. Linking it
        // would let a pre-created password account retain access to a Google user.
        if (!byEmail.isEmailVerified) {
          throw new AppError(
            'GOOGLE_ACCOUNT_LINK_REQUIRED',
            'This email requires secure account linking. Contact support before continuing.',
            409,
          );
        }
        this.assertActive(byEmail);
        if (byEmail.googleId && byEmail.googleId !== identity.googleId) {
          throw new AppError(
            'GOOGLE_ACCOUNT_CONFLICT',
            'This email is linked to a different Google account',
            409,
          );
        }
        customer = await this.customerRepo.update(byEmail.id, {
          googleId: identity.googleId,
          isEmailVerified: true,
        });
      }
    }

    if (!customer) {
      if (!identity.email || !identity.emailVerified) {
        throw new AppError(
          'GOOGLE_EMAIL_NOT_VERIFIED',
          'Your Google account email must be verified',
          401,
        );
      }
      customer = await this.customerRepo.create({
        googleId: identity.googleId,
        email: identity.email,
        isEmailVerified: true,
        fullName: identity.name,
      });
      isNewCustomer = true;
    }

    this.assertActive(customer);

    const tokens = await this.generateTokenPair(customer, ipAddress, userAgent);
    await activityLog.record({
      actorType: 'CUSTOMER',
      actorId: customer.id,
      action: isNewCustomer ? 'CUSTOMER_REGISTERED_GOOGLE' : 'CUSTOMER_LOGIN_GOOGLE',
      entityType: 'CUSTOMER',
      entityId: customer.id,
      ipAddress,
    });
    return { customer, tokens, isNewCustomer };
  }

  // ---------------------------------------------------------------------------
  // Tokens
  // ---------------------------------------------------------------------------

  async generateTokenPair(
    customer: Customer,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<TokenPair> {
    const accessToken = signAccessToken({
      customerId: customer.id,
      mobile: customer.mobile,
      type: 'access',
      role: 'customer',
    });

    const refresh = createOpaqueToken();
    await this.refreshTokenRepo.create({
      tokenHash: refresh.hash,
      customerId: customer.id,
      expiresAt: refreshTokenExpiry(),
      ipAddress,
      userAgent: userAgent?.slice(0, 500),
    });

    return { accessToken, refreshToken: refresh.value };
  }

  /**
   * Rotate refresh token. The old token is revoked atomically, so a replayed refresh token
   * cannot mint a second session.
   */
  async refreshAccessToken(
    refreshToken: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<TokenPair> {
    const tokenHash = hashOpaqueToken(refreshToken);
    const storedToken = await this.refreshTokenRepo.findByTokenHash(tokenHash);

    if (!storedToken) {
      throw new AppError('INVALID_REFRESH_TOKEN', 'Invalid refresh token', 401);
    }
    if (storedToken.revokedAt) {
      throw new AppError('TOKEN_REVOKED', 'Token has been revoked', 401);
    }
    if (storedToken.expiresAt < new Date()) {
      throw new AppError('TOKEN_EXPIRED', 'Refresh token has expired', 401);
    }

    const customer = await this.customerRepo.findById(storedToken.customerId);
    if (!customer) {
      throw new AppError('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    }
    this.assertActive(customer);

    const revoked = await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) {
      throw new AppError('TOKEN_REVOKED', 'Token has been revoked', 401);
    }

    return this.generateTokenPair(customer, ipAddress, userAgent);
  }

  async logout(refreshToken: string): Promise<void> {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashOpaqueToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(customerId: string): Promise<number> {
    return this.refreshTokenRepo.revokeAllForCustomer(customerId);
  }

  /**
   * Verify access token and return the (active) customer.
   * Admin tokens are rejected: they carry no customerId and role "admin".
   */
  async verifyAccessToken(token: string): Promise<Customer> {
    let payload: CustomerTokenPayload;
    try {
      payload = jwt.verify(token, config.jwtSecret) as CustomerTokenPayload;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError('TOKEN_EXPIRED', 'Access token has expired', 401);
      }
      throw new AppError('INVALID_TOKEN', 'Invalid access token', 401);
    }

    if (payload.type !== 'access') {
      throw new AppError('INVALID_TOKEN_TYPE', 'Invalid token type', 401);
    }
    if (typeof payload.customerId !== 'string' || (payload.role && payload.role !== 'customer')) {
      throw new AppError('INVALID_TOKEN', 'Invalid access token', 401);
    }

    const customer = await this.customerRepo.findById(payload.customerId);
    if (!customer) {
      throw new AppError('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    }
    this.assertActive(customer);

    return customer;
  }

  async getCustomerById(customerId: string): Promise<Customer | null> {
    return this.customerRepo.findById(customerId);
  }
}
