import config from '../config/env';
import { StorageProvider } from './storage.provider';
import { LocalStorageProvider } from './local-storage.provider';

let provider: StorageProvider = new LocalStorageProvider(config.upload.dir);

export const getStorage = (): StorageProvider => provider;

/** Replace the storage backend (object storage in production, fakes in tests). */
export const setStorage = (next: StorageProvider): void => {
  provider = next;
};

export * from './storage.provider';
