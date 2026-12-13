import type { Admin, Customer } from '@prisma/client';
import { JWTPayload } from './index';

declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload;
      /** Authenticated customer (set by requireCustomerAuth) */
      customer?: Customer;
      /** Authenticated admin (set by requireAdminAuth) */
      admin?: Admin;
      /** Raw request body (set only for webhook routes that need signature verification) */
      rawBody?: Buffer;
    }
  }
}

export {};
