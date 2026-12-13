import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { StorageProvider, isValidStorageKey } from './storage.provider';
import { AppError } from '../utils/AppError';

/**
 * Local filesystem storage. Files are written with owner-only permissions into a private
 * directory that is never served statically.
 */
export class LocalStorageProvider implements StorageProvider {
  constructor(private readonly baseDir: string) {}

  private resolve(key: string): string {
    if (!isValidStorageKey(key)) {
      throw new AppError('Invalid storage key', 400, 'INVALID_STORAGE_KEY');
    }
    const base = path.resolve(this.baseDir);
    const full = path.resolve(base, key);
    if (path.dirname(full) !== base) {
      throw new AppError('Invalid storage key', 400, 'INVALID_STORAGE_KEY');
    }
    return full;
  }

  private async ensureDir(): Promise<void> {
    await fs.promises.mkdir(this.baseDir, { recursive: true, mode: 0o700 });
  }

  async save(key: string, data: Buffer): Promise<void> {
    await this.ensureDir();
    // "wx" fails if the file already exists: never overwrite an existing document
    await fs.promises.writeFile(this.resolve(key), data, { flag: 'wx', mode: 0o600 });
  }

  async read(key: string): Promise<Readable> {
    const full = this.resolve(key);
    await fs.promises.access(full, fs.constants.R_OK);
    return fs.createReadStream(full);
  }

  async readBuffer(key: string): Promise<Buffer> {
    return fs.promises.readFile(this.resolve(key));
  }

  async delete(key: string): Promise<void> {
    try {
      await fs.promises.unlink(this.resolve(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.promises.access(this.resolve(key), fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  }
}
