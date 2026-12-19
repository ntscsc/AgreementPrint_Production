import { AppError } from '../../utils/AppError';

export interface GoogleIdentity {
  googleId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

export interface GoogleOAuthProvider {
  isConfigured(): boolean;
  getAuthorizationUrl(state: string, nonce: string): string;
  /** Exchange an authorization code for a verified Google identity. */
  exchangeCode(code: string, expectedNonce: string): Promise<GoogleIdentity>;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

interface TokenResponse {
  id_token?: string;
}

interface TokenInfo {
  aud?: string;
  iss?: string;
  sub?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  exp?: string;
  nonce?: string;
}

/**
 * Google OAuth 2.0 / OpenID Connect authorization-code flow over HTTPS.
 * The ID token is validated through Google's tokeninfo endpoint (signature, expiry), and
 * audience, issuer and nonce are checked locally.
 */
export class HttpGoogleOAuthProvider implements GoogleOAuthProvider {
  constructor(
    private readonly cfg: GoogleOAuthConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.cfg.clientId && this.cfg.clientSecret && this.cfg.redirectUri);
  }

  getAuthorizationUrl(state: string, nonce: string): string {
    const params = new URLSearchParams({
      client_id: this.cfg.clientId,
      redirect_uri: this.cfg.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      prompt: 'select_account',
      access_type: 'online',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(code: string, expectedNonce: string): Promise<GoogleIdentity> {
    const tokenRes = await this.fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.cfg.clientId,
        client_secret: this.cfg.clientSecret,
        redirect_uri: this.cfg.redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });
    if (!tokenRes.ok) {
      throw new AppError('Google authorization failed', 401, 'GOOGLE_AUTH_FAILED');
    }
    const tokens = (await tokenRes.json()) as TokenResponse;
    if (!tokens.id_token) {
      throw new AppError('Google authorization failed', 401, 'GOOGLE_AUTH_FAILED');
    }

    const infoRes = await this.fetchImpl(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`,
      { signal: AbortSignal.timeout(10000), redirect: 'error' },
    );
    if (!infoRes.ok) {
      throw new AppError('Invalid Google identity token', 401, 'GOOGLE_TOKEN_INVALID');
    }
    const info = (await infoRes.json()) as TokenInfo;

    const validIssuer =
      info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com';
    const notExpired = info.exp !== undefined && Number(info.exp) * 1000 > Date.now();
    if (info.aud !== this.cfg.clientId || !validIssuer || !notExpired || !info.sub) {
      throw new AppError('Invalid Google identity token', 401, 'GOOGLE_TOKEN_INVALID');
    }
    if (info.nonce !== expectedNonce) {
      throw new AppError('Invalid Google identity token', 401, 'GOOGLE_TOKEN_INVALID');
    }

    return {
      googleId: info.sub,
      email: info.email ? info.email.toLowerCase() : null,
      emailVerified: info.email_verified === true || info.email_verified === 'true',
      name: info.name ?? null,
    };
  }
}
