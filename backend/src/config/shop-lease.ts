import { AppError } from '../utils/AppError';

const languages = ['TAMIL', 'ENGLISH'] as const;

export function shopLeaseLanguages() { return [...languages]; }

export function approvedShopLeaseLanguages() {
  const approved = process.env.SHOP_LEASE_APPROVED_LANGUAGES?.split(',').map((value) => value.trim());
  return languages.filter((language) => approved?.includes(language));
}

export function assertShopLeaseLanguage(language: string | null | undefined) {
  if (!shopLeaseLanguages().some((available) => available === language))
    throw new AppError("Online ordering for this agreement is currently unavailable. Please contact our team for assistance.", 409, 'SHOP_LEASE_LANGUAGE_UNAVAILABLE');
}
