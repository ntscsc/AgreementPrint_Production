/**
 * Authentication Controller
 * Handles customer authentication HTTP requests
 */

import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { maskMobileNumber } from '../utils/mobile.util';
import config from '../config/env';
import { AppError } from '../utils/AppError';

const OAUTH_COOKIE = 'nts_google_oauth';
const OAUTH_COOKIE_PATH = `/api/${config.apiVersion}/auth/customer/google`;

const readCookie = (req: Request, name: string): string | undefined => {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
};

export class AuthController {
  private authService: AuthService;

  constructor(authService?: AuthService) {
    this.authService = authService || new AuthService();
  }

  private passwordAuth =
    (signup: boolean) =>
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = signup
          ? await this.authService.signupWithPassword(req.body, req.ip, req.get('user-agent'))
          : await this.authService.loginWithPassword(
              req.body.username,
              req.body.password,
              req.ip,
              req.get('user-agent')
            );
        const { customer, tokens } = result;
        res
          .status(signup ? 201 : 200)
          .set('Cache-Control', 'no-store')
          .json({
            success: true,
            data: {
              customer: {
                id: customer.id,
                username: customer.username,
                fullName: customer.fullName,
                mobile: customer.mobile,
                email: customer.email,
              },
              ...tokens,
            },
          });
      } catch (error) {
        next(error);
      }
    };
  signup = this.passwordAuth(true);
  login = this.passwordAuth(false);

  /**
   * POST /api/v1/auth/customer/request-otp
   * Request OTP for mobile number
   */
  requestOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { mobileNumber, name } = req.body;

      const result = await this.authService.requestOtp(mobileNumber, name);

      res.status(200).json({
        success: true,
        message: `OTP sent to ${maskMobileNumber(mobileNumber)}`,
        data: {
          customerId: result.customerId,
          expiresAt: result.expiresAt,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/customer/verify-otp
   * Verify OTP and return tokens
   */
  verifyOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { mobileNumber, otp } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.get('user-agent');

      const result = await this.authService.verifyOtp(mobileNumber, otp, ipAddress, userAgent);

      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: {
          customer: {
            id: result.customer.id,
            name: result.customer.fullName,
            mobileNumber: result.customer.mobile,
            mobileVerified: result.customer.mobileVerified,
            createdAt: result.customer.createdAt,
          },
          accessToken: result.tokens.accessToken,
          refreshToken: result.tokens.refreshToken,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/customer/refresh
   * Refresh access token
   */
  refreshToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { refreshToken } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.get('user-agent');

      const tokens = await this.authService.refreshAccessToken(refreshToken, ipAddress, userAgent);

      res.status(200).json({
        success: true,
        message: 'Token refreshed successfully',
        data: tokens,
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/customer/logout
   * Logout from current device
   */
  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { refreshToken } = req.body;

      await this.authService.logout(refreshToken);

      res.status(200).json({
        success: true,
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/customer/logout-all
   * Logout from all devices
   */
  logoutAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Get customer from authenticated request
      const customerId = req.customer?.id;
      if (!customerId) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'UNAUTHORIZED' },
        });
        return;
      }

      const revokedCount = await this.authService.logoutAll(customerId);

      res.status(200).json({
        success: true,
        message: `Logged out from ${revokedCount} device(s)`,
        data: { revokedCount },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/auth/customer/me
   * Get current authenticated customer
   */
  getMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Get customer from authenticated request
      const customer = req.customer;
      if (!customer) {
        res.status(401).json({
          success: false,
          message: 'Unauthorized',
          error: { code: 'UNAUTHORIZED' },
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: 'Customer retrieved successfully',
        data: {
          customer: {
            id: customer.id,
            name: customer.fullName,
            mobileNumber: customer.mobile,
            mobileVerified: customer.mobileVerified,
            mobileVerifiedAt: customer.mobileVerifiedAt,
            createdAt: customer.createdAt,
            updatedAt: customer.updatedAt,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/auth/customer/google
   * Start Google OAuth. Returns the Google authorization URL (or redirects with ?redirect=true)
   * and binds the OAuth state to this browser with an HttpOnly cookie.
   */
  googleStart = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { authorizationUrl, nonce } = this.authService.startGoogleOAuth();
      res.cookie(OAUTH_COOKIE, nonce, {
        httpOnly: true,
        secure: config.nodeEnv === 'production',
        sameSite: 'lax',
        maxAge: 10 * 60 * 1000,
        path: OAUTH_COOKIE_PATH,
      });
      if (req.query.redirect === 'true') {
        // Keep the cross-origin popup's opener; global Helmet policy stays intact.
        res.set({ 'Cross-Origin-Opener-Policy': 'unsafe-none', 'Cache-Control': 'no-store' });
        res.redirect(302, authorizationUrl);
        return;
      }
      res.status(200).json({
        success: true,
        message: 'Google authorization URL created',
        data: { authorizationUrl },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/auth/customer/google/callback?code=...&state=...
   * Complete Google OAuth (customer only) and issue tokens.
   */
  googleCallback = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { code, state, error } = req.query as { code?: string; state?: string; error?: string };
      const cookieNonce = readCookie(req, OAUTH_COOKIE);
      res.clearCookie(OAUTH_COOKIE, {
        path: OAUTH_COOKIE_PATH, httpOnly: true,
        secure: config.nodeEnv === 'production', sameSite: 'lax',
      });
      if (error) {
        throw new AppError('Google sign-in was cancelled or denied', 400, 'GOOGLE_AUTH_DENIED');
      }
      if (!code || !state) {
        throw new AppError('Missing authorization code or state', 400, 'INVALID_OAUTH_CALLBACK');
      }
      const result = await this.authService.loginWithGoogle(
        code,
        state,
        cookieNonce,
        req.ip,
        req.get('user-agent')
      );
      const payload = {
        customer: {
          id: result.customer.id,
          name: result.customer.fullName,
          email: result.customer.email,
          mobileNumber: result.customer.mobile,
          mobileVerified: result.customer.mobileVerified,
          createdAt: result.customer.createdAt,
        },
        isNewCustomer: result.isNewCustomer,
        accessToken: result.tokens.accessToken,
        refreshToken: result.tokens.refreshToken,
      };
      // Google navigates the popup directly to this backend callback. Preserve the JSON
      // API response for fetch clients, but bridge browser navigations back to the opener.
      const accept = req.get('accept') || '';
      if (/(?:^|,)\s*text\/html(?:\s*;[^,]*)?(?:,|$)/i.test(accept)) {
        const targetOrigin = new URL(config.frontendUrl).origin;
        const message = JSON.stringify({
          type: 'nts:google-complete',
          session: {
            accessToken: result.tokens.accessToken,
            refreshToken: result.tokens.refreshToken,
          },
        }).replace(
          /[<>&\u2028\u2029]/g,
          (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
        );
        res
          .status(200)
          .set({
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            'Cross-Origin-Opener-Policy': 'unsafe-none',
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
          })
          .type('html')
          .send(
            `<!doctype html><html><head><meta charset="utf-8"><title>Google sign-in</title></head><body><p id="status">Completing sign-in?</p><script>const message=${message};if(window.opener){window.opener.postMessage(message,${JSON.stringify(targetOrigin)});window.close()}else{document.getElementById('status').textContent='Sign-in complete. You may close this window.'}</script></body></html>`
          );
        return;
      }
      res.status(200).json({ success: true, message: 'Login successful', data: payload });
    } catch (err) {
      next(err);
    }
  };
}
