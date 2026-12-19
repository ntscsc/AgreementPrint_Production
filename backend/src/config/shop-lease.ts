import { AppError } from '../utils/AppError';

const languages = ['TAMIL', 'ENGLISH'] as const;

export function shopLeaseLanguages() {
  if (['development', 'test'].includes(process.env.NODE_ENV ?? '') &&
      process.env.SHOP_LEASE_LOCAL_PREVIEW === 'true')
    return [...languages];
  const approved = process.env.SHOP_LEASE_APPROVED_LANGUAGES?.split(',').map((value) => value.trim());
  if (!approved?.includes('TAMIL')) return [];
  return languages.filter((language) => approved?.includes(language));
}

export function assertShopLeaseLanguage(language: string | null | undefined) {
  if (!shopLeaseLanguages().some((available) => available === language))
    throw new AppError('This Shop Lease language is pending approval.', 409, 'SHOP_LEASE_LANGUAGE_UNAVAILABLE');
}
