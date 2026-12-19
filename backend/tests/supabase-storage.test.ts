import { randomUUID } from 'crypto';
import { SupabaseStorageProvider } from '../src/storage/supabase-storage.provider';

describe('private Supabase storage adapter', () => {
  const provider = new SupabaseStorageProvider(
    'https://storage.example',
    'sb_secret_synthetic',
    'agreementprint-files',
  );
  const key = `${randomUUID()}.pdf`;
  const fetchMock = jest.spyOn(global, 'fetch');
  afterEach(() => fetchMock.mockReset());
  afterAll(() => fetchMock.mockRestore());
  it('writes generated Word files to the private object endpoint with the Word MIME type', async () => {
    const wordKey = `${randomUUID()}.docx`;
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await provider.save(wordKey, Buffer.from('PK-test'));
    expect(fetchMock).toHaveBeenCalledWith(
      `https://storage.example/storage/v1/object/agreementprint-files/${wordKey}`,
      expect.objectContaining({
        headers: {
          apikey: 'sb_secret_synthetic',
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'x-upsert': 'false',
        },
        method: 'POST',
        redirect: 'error',
      }),
    );
  });
  it('uploads immutable objects with canonical MIME and server-only API key', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await provider.save(key, Buffer.from('%PDF-test'));
    expect(fetchMock).toHaveBeenCalledWith(
      `https://storage.example/storage/v1/object/agreementprint-files/${key}`,
      expect.objectContaining({
        method: 'POST',
        headers: {
          apikey: 'sb_secret_synthetic',
          'Content-Type': 'application/pdf',
          'x-upsert': 'false',
        },
        redirect: 'error',
      }),
    );
  });
  it('reads private bytes through the backend', async () => {
    fetchMock.mockResolvedValue(new Response('%PDF-test'));
    expect((await provider.readBuffer(key)).toString()).toBe('%PDF-test');
  });
  it('uses documented bucket deletion with an exact key and handles missing HEAD objects', async () => {
    fetchMock.mockResolvedValueOnce(new Response('[]'));
    await provider.delete(key);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://storage.example/storage/v1/object/agreementprint-files',
      expect.objectContaining({ method: 'DELETE', body: JSON.stringify({ prefixes: [key] }) }),
    );
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 400 }));
    expect(await provider.exists(key)).toBe(false);
  });
  it('distinguishes missing objects from provider outages', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await provider.exists(key)).toBe(false);
    fetchMock.mockResolvedValueOnce(new Response('private upstream error', { status: 500 }));
    await expect(provider.exists(key)).rejects.toThrow('Document storage is unavailable');
  });
  it('rejects traversal, oversize files and overwrites', async () => {
    await expect(provider.readBuffer('../secret.pdf')).rejects.toThrow();
    await expect(provider.save(key, Buffer.alloc(10485761))).rejects.toThrow();
    fetchMock.mockResolvedValueOnce(new Response('duplicate', { status: 409 }));
    await expect(provider.save(key, Buffer.from('%PDF-test'))).rejects.toThrow();
  });
});
