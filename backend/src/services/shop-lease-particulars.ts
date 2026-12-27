import type { ShopLeaseAgreementDetails } from '@prisma/client';
import type { ValidationIssue } from './agreement-lifecycle.service';
import { shopLeaseLanguages } from '../config/shop-lease';
import { wordParticularsSchema } from '../validators/collection-fields';
import { isValidMobileNumber } from '../utils/mobile.util';

export function shopLeaseEndDate(start: Date | null, months: number): Date | null {
  if (!start || !Number.isInteger(months) || months < 1) return null;
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const last = new Date(end);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  end.setUTCDate(Math.min(day - 1, last.getUTCDate()));
  if (!Number.isFinite(+end) || end.getUTCFullYear() > 9999) return null;
  return end;
}

export function validateShopLease(details: ShopLeaseAgreementDetails | null): ValidationIssue[] {
  if (!details) return [{ field: 'shopLeaseDetails', message: 'Shop lease particulars are required.' }];
  const issues: ValidationIssue[] = [];
  for (const [field, label] of [
    ['lessorName', 'Owner name'], ['lesseeName', 'Tenant name'],
    ['ownerAddress', 'Owner residential address'], ['tenantAddress', 'Tenant residential address'],
    ['doorNumber', 'Door number'],
    ['street', 'Street'],
    ['locality', 'Area'], ['city', 'City / Town / District'], ['state', 'State'], ['pincode', 'PIN code'],
  ] as const) {
    if (!details[field]?.trim()) issues.push({ field, message: label + ' is required.' });
  }
  for (const [field, label] of [['lessorContact', 'Owner'], ['lesseeContact', 'Tenant']] as const) {
    if ((field === 'lessorContact' || details[field]) && !isValidMobileNumber(details[field] ?? ''))
      issues.push({ field, message: 'Enter a valid ' + label.toLowerCase() + ' mobile number.' });
  }
  if (!shopLeaseLanguages().some((language) => language === details.agreementLanguage))
    issues.push({ field: 'agreementLanguage', message: 'Select an available Shop Lease language.' });
  const particulars = wordParticularsSchema.safeParse(details.wordParticulars);
  for (const [age, title, party] of [
    ['ownerAge', 'ownerTitle', 'Owner'], ['tenantAge', 'tenantTitle', 'Tenant'],
  ] as const) {
    if (!details[age]) issues.push({ field: age, message: party + ' age is required.' });
    if (!particulars.success || !particulars.data[title])
      issues.push({ field: title, message: party + ' title is required.' });
  }
  if (!details.leaseAmount?.gt(0))
    issues.push({ field: 'leaseAmount', message: 'Enter a positive lease advance amount.' });
  const end = shopLeaseEndDate(details.startDate, details.durationMonths);
  if (!end || +end !== +(details.endDate ?? 0))
    issues.push({ field: 'endDate', message: 'Enter a valid start date and lease duration.' });
  if (!details.reviewConfirmed)
    issues.push({ field: 'reviewConfirmed', message: 'Confirm the Shop Lease particulars.' });
  return issues;
}
