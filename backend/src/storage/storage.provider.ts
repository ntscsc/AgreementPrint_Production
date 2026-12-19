import { Readable } from 'stream';

/**
 * Storage abstraction for agreement documents.
 *
 * Keys are opaque, server-generated identifiers (never user-supplied paths). The local
 * filesystem implementation is used for development and single-server deployments; an
 * object-storage implementation (S3, Supabase Storage, GCS) can be added behind this
 * interface without touching services.
 */
export interface StorageProvider {
  save(key: string, data: Buffer): Promise<void>;
  read(key: string): Promise<Readable>;
  readBuffer(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

/** Storage keys: UUID + whitelisted extension only. Prevents path traversal by construction. */
export const STORAGE_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|jpeg|docx)$/;

export const isValidStorageKey = (key: string): boolean => STORAGE_KEY_PATTERN.test(key);
