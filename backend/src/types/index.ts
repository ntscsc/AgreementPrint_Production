// Re-export Prisma generated types
export type {
  Customer,
  Admin,
  Broker,
  AgreementType,
  Agreement,
  HouseRentalAgreementDetails,
  LeaseAgreementDetails,
  ShopRentalAgreementDetails,
  CustomizedAgreementDetails,
  Document,
  Order,
  Payment,
  Commission,
} from '@prisma/client';

// Re-export Prisma enums
export {
  AgreementStatus,
  OrderStatus,
  PaymentStatus,
  CommissionStatus,
  DocumentType,
  DocumentStatus,
} from '@prisma/client';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  error: {
    code: string;
    details?: unknown;
  };
}

export interface HealthCheckData {
  timestamp: string;
  environment: string;
  database?: {
    connected: boolean;
  };
}

// JWT Payload for authentication (to be implemented in future objectives)
export interface JWTPayload {
  userId: string;
  email?: string;
  mobile?: string;
  role: 'CUSTOMER' | 'ADMIN';
}
