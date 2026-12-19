import { Request } from 'express';
import type { Admin, Customer } from '@prisma/client';
import { AppError } from './AppError';

/**
 * Returns the authenticated customer. Identity is always derived from the JWT,
 * never from request parameters.
 */
export const getAuthCustomer = (req: Request): Customer => {
  if (!req.customer) {
    throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
  }
  return req.customer;
};

export const getAuthCustomerId = (req: Request): string => getAuthCustomer(req).id;

export const getAuthAdmin = (req: Request): Admin => {
  if (!req.admin) {
    throw new AppError('Unauthorized', 401, 'ADMIN_UNAUTHORIZED');
  }
  return req.admin;
};

/** Parse pagination query parameters with sane bounds. */
export const getPagination = (
  query: Request['query'],
  defaultLimit = 20,
  maxLimit = 100,
): { page: number; limit: number; skip: number } => {
  const page = Math.max(1, parseInt(String(query.page ?? '1'), 10) || 1);
  const rawLimit = parseInt(String(query.limit ?? defaultLimit), 10) || defaultLimit;
  const limit = Math.min(Math.max(1, rawLimit), maxLimit);
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger((page - 1) * limit)) {
    throw new AppError('Page number is too large', 400, 'INVALID_PAGINATION');
  }
  return { page, limit, skip: (page - 1) * limit };
};

export const paginationMeta = (
  page: number,
  limit: number,
  total: number,
): { page: number; limit: number; total: number; totalPages: number } => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

export const getQueryString = (query: Request['query'], key: string): string | undefined => {
  const value = query[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
};
