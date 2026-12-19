import { Readable } from 'stream';
import { StorageProvider, isValidStorageKey } from './storage.provider';
import { AppError } from '../utils/AppError';

const types: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** Private server-side Storage REST requests; never returns credentials or public URLs. */
export class SupabaseStorageProvider implements StorageProvider {
  constructor(
    private readonly url: string,
    private readonly secret: string,
    private readonly bucket: string,
  ) {}

  private objectUrl(key: string): string {
    if (!isValidStorageKey(key))
      throw new AppError('Invalid storage key', 400, 'INVALID_STORAGE_KEY');
    return `${this.url.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(this.bucket)}/${encodeURIComponent(key)}`;
  }

  private async request(key: string, method: string, data?: Buffer): Promise<Response> {
    const objectUrl = this.objectUrl(key);
    try {
      const response = await fetch(
        method === 'DELETE' ? objectUrl.slice(0, objectUrl.lastIndexOf('/')) : objectUrl,
        {
          method,
          headers: {
            apikey: this.secret,
            // New sb_secret keys are API keys, not JWT bearer tokens.
            ...(this.secret.startsWith('sb_secret_')
              ? {}
              : { Authorization: `Bearer ${this.secret}` }),
            ...(data
              ? {
                  'Content-Type': types[key.split('.').pop()!],
                  'x-upsert': 'false',
                }
              : {}),
            ...(method === 'DELETE' ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(data ? { body: new Uint8Array(data) } : {}),
          ...(method === 'DELETE' ? { body: JSON.stringify({ prefixes: [key] }) } : {}),
          signal: AbortSignal.timeout(30000),
          redirect: 'error',
        },
      );
      if (response.ok || response.status === 404 || (method === 'HEAD' && response.status === 400))
        return response;
      await response.body?.cancel();
      throw new Error('Storage request rejected');
    } catch {
      // Provider error bodies can include infrastructure information; never propagate them.
      throw new AppError('Document storage is unavailable', 503, 'STORAGE_UNAVAILABLE');
    }
  }

  async save(key: string, data: Buffer): Promise<void> {
    if (!data.length || data.length > 10 * 1024 * 1024)
      throw new AppError('Document exceeds storage limit or is empty', 413, 'STORAGE_SIZE_LIMIT');
    const response = await this.request(key, 'POST', data);
    await response.body?.cancel();
    if (!response.ok) throw new AppError('Document could not be saved', 503, 'STORAGE_UNAVAILABLE');
  }

  async readBuffer(key: string): Promise<Buffer> {
    const response = await this.request(key, 'GET');
    if (!response.ok) throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
    return Buffer.from(await response.arrayBuffer());
  }

  async read(key: string): Promise<Readable> {
    const response = await this.request(key, 'GET');
    if (!response.ok || !response.body)
      throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
    return Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  }

  async delete(key: string): Promise<void> {
    const response = await this.request(key, 'DELETE');
    await response.body?.cancel();
  }

  async exists(key: string): Promise<boolean> {
    const response = await this.request(key, 'HEAD');
    await response.body?.cancel();
    return response.ok;
  }
}
