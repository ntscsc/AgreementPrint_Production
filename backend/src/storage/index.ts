import config from '../config/env';
import { StorageProvider } from './storage.provider';
import { LocalStorageProvider } from './local-storage.provider';
import { SupabaseStorageProvider } from './supabase-storage.provider';

let provider: StorageProvider =
  config.storage.provider === 'supabase'
    ? new SupabaseStorageProvider(config.storage.url, config.storage.secret, config.storage.bucket)
    : new LocalStorageProvider(config.upload.dir);

export const getStorage = (): StorageProvider => provider;

/** Replace the storage backend (object storage in production, fakes in tests). */
export const setStorage = (next: StorageProvider): void => {
  provider = next;
};

export * from './storage.provider';
