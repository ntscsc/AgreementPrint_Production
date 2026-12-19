import { HttpGoogleOAuthProvider } from '../src/services/providers/google-oauth.provider';

describe('Google provider HTTP boundaries', () => {
  it('bounds both requests and refuses redirects carrying credentials', async () => {
    const deadline = jest.spyOn(AbortSignal, 'timeout');
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id_token: 'isolated-token' }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          aud: 'isolated-client',
          iss: 'https://accounts.google.com',
          sub: 'subject',
          exp: String(Math.floor(Date.now() / 1000) + 60),
          nonce: 'nonce',
          email: 'test@example.com',
          email_verified: true,
        }),
      });
    const provider = new HttpGoogleOAuthProvider(
      {
        clientId: 'isolated-client',
        clientSecret: 'isolated-secret',
        redirectUri: 'http://localhost/callback',
      },
      fetchMock as typeof fetch,
    );
    await expect(provider.exchangeCode('code', 'nonce')).resolves.toMatchObject({
      googleId: 'subject',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(deadline).toHaveBeenCalledTimes(2);
    expect(deadline).toHaveBeenNthCalledWith(1, 10000);
    expect(deadline).toHaveBeenNthCalledWith(2, 10000);
    deadline.mockRestore();
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.redirect).toBe('error');
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('fails closed when the HTTP deadline aborts', async () => {
    const fetchMock = jest.fn().mockRejectedValue(new DOMException('Timed out', 'TimeoutError'));
    const provider = new HttpGoogleOAuthProvider(
      {
        clientId: 'isolated-client',
        clientSecret: 'isolated-secret',
        redirectUri: 'http://localhost/callback',
      },
      fetchMock as typeof fetch,
    );
    await expect(provider.exchangeCode('code', 'nonce')).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
