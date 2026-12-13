# Customer Authentication Implementation

## Overview
Objective 3: Customer Authentication & Authorization has been successfully implemented for NetTimeSystems backend.

## Features Implemented

### 1. Mobile + OTP Authentication (Primary)
- **Request OTP**: POST `/api/v1/auth/customer/request-otp`
  - Creates new customer or finds existing by mobile number
  - Generates 6-digit OTP, hashes with SHA-256+salt
  - Sends OTP via provider (console logger in dev mode)
  - Enforces 60-second resend cooldown
  - Returns customerId and expiration time

- **Verify OTP**: POST `/api/v1/auth/customer/verify-otp`
  - Validates OTP against hashed stored value
  - Maximum 3 attempts per OTP
  - 5-minute expiration window
  - Marks customer mobile as verified
  - Returns JWT access + refresh tokens

### 2. JWT Token Management
- **Access Token**: 15-minute lifetime, stateless JWT
- **Refresh Token**: 30-day lifetime, stored hashed in database
  - Tracked with IP address and user agent
  - Can be revoked individually or all at once

- **Refresh Endpoint**: POST `/api/v1/auth/customer/refresh`
  - Exchanges refresh token for new token pair
  - Revokes old refresh token (rotation)
  
- **Logout**: POST `/api/v1/auth/customer/logout`
  - Revokes specific refresh token
  
- **Logout All**: POST `/api/v1/auth/customer/logout-all` (requires auth)
  - Revokes all refresh tokens for customer

### 3. Protected Endpoints
- **Get Current User**: GET `/api/v1/auth/customer/me` (requires auth)
  - Returns authenticated customer information

### 4. Security Features
- **OTP Security**:
  - Never stored in plaintext
  - SHA-256 hashing with unique salt per OTP
  - Expiration enforcement (5 minutes)
  - Attempt limiting (max 3 tries)
  - Resend cooldown (60 seconds)
  
- **Token Security**:
  - Refresh tokens stored as SHA-256 hashes
  - Short-lived access tokens
  - Token rotation on refresh
  - IP and user agent tracking

- **Mobile Number**:
  - E.164 normalization (+91XXXXXXXXXX)
  - Validation for Indian numbers
  - Masking in responses for privacy

## Architecture

### Database Models (Prisma)
1. **Customer**
   - `id`, `mobile`, `fullName`, `email`, `googleId`
   - `mobileVerified`, `mobileVerifiedAt`
   - `isActive`, `isEmailVerified`

2. **RefreshToken**
   - `id`, `customerId`, `tokenHash`
   - `expiresAt`, `revokedAt`, `createdAt`
   - `ipAddress`, `userAgent`

3. **OtpChallenge**
   - `id`, `customerId`, `mobile`, `otpHash`
   - `expiresAt`, `attempts`, `verifiedAt`

### Code Structure
```
backend/src/
├── controllers/auth.controller.ts       # HTTP request handlers
├── services/auth.service.ts             # Business logic
├── services/providers/
│   ├── otp-provider.interface.ts        # OTP provider abstraction
│   └── console-otp.provider.ts          # Dev mode OTP logger
├── repositories/
│   ├── customer.repository.ts
│   ├── refresh-token.repository.ts
│   └── otp-challenge.repository.ts
├── middleware/
│   ├── auth.middleware.ts               # requireCustomerAuth, optionalCustomerAuth
│   └── validate.middleware.ts           # Zod schema validation
├── validators/auth.validator.ts         # Request schemas
├── routes/auth.routes.ts                # Route definitions
└── utils/
    ├── mobile.util.ts                   # Mobile number operations
    ├── otp.util.ts                      # OTP generation/hashing
    └── app-error.ts                     # Error handling
```

## Environment Variables

Required in `.env`:
```env
# JWT Configuration
JWT_SECRET=your_super_secret_jwt_key_at_least_32_characters_long
JWT_REFRESH_SECRET=your_super_secret_refresh_key_at_least_32_characters_long
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=30d

# OTP Configuration
OTP_LENGTH=6
OTP_EXPIRY_SECONDS=300
OTP_MAX_ATTEMPTS=3
OTP_RESEND_COOLDOWN_SECONDS=60

# Google OAuth (optional for future)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

## API Response Format

### Success Response
```json
{
  "success": true,
  "message": "Operation successful",
  "data": { /* response data */ }
}
```

### Error Response
```json
{
  "success": false,
  "message": "Error description",
  "error": {
    "code": "ERROR_CODE"
  }
}
```

## Error Codes
- `INVALID_MOBILE_NUMBER`: Invalid mobile number format
- `NAME_REQUIRED`: Name required for new registration
- `OTP_COOLDOWN`: Must wait before requesting new OTP
- `OTP_NOT_FOUND`: No OTP found for mobile number
- `OTP_ALREADY_USED`: OTP has been used
- `OTP_EXPIRED`: OTP has expired
- `OTP_MAX_ATTEMPTS`: Maximum attempts exceeded
- `INVALID_OTP`: Wrong OTP code
- `NO_TOKEN`: No authentication token provided
- `INVALID_TOKEN`: Invalid JWT token
- `TOKEN_EXPIRED`: Token has expired
- `TOKEN_REVOKED`: Refresh token revoked
- `INVALID_REFRESH_TOKEN`: Invalid refresh token
- `CUSTOMER_NOT_FOUND`: Customer not found
- `UNAUTHORIZED`: Authentication required

## Usage Examples

### 1. Register/Login Flow
```typescript
// Step 1: Request OTP
POST /api/v1/auth/customer/request-otp
{
  "mobileNumber": "+919876543210",
  "name": "John Doe"  // Required for new customers only
}

// Response
{
  "success": true,
  "message": "OTP sent to +91 98765 xxxxx",
  "data": {
    "customerId": "uuid",
    "expiresAt": "2024-01-01T12:05:00.000Z"
  }
}

// Step 2: Verify OTP
POST /api/v1/auth/customer/verify-otp
{
  "mobileNumber": "+919876543210",
  "otp": "123456"
}

// Response
{
  "success": true,
  "message": "Login successful",
  "data": {
    "customer": {
      "id": "uuid",
      "name": "John Doe",
      "mobileNumber": "+919876543210",
      "mobileVerified": true,
      "createdAt": "2024-01-01T12:00:00.000Z"
    },
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "a1b2c3d4e5f6..."
  }
}
```

### 2. Accessing Protected Endpoints
```typescript
GET /api/v1/auth/customer/me
Headers: {
  "Authorization": "Bearer <accessToken>"
}

// Response
{
  "success": true,
  "message": "Customer retrieved successfully",
  "data": {
    "customer": {
      "id": "uuid",
      "name": "John Doe",
      "mobileNumber": "+919876543210",
      "mobileVerified": true,
      "mobileVerifiedAt": "2024-01-01T12:00:00.000Z",
      "createdAt": "2024-01-01T12:00:00.000Z",
      "updatedAt": "2024-01-01T12:00:00.000Z"
    }
  }
}
```

### 3. Token Refresh
```typescript
POST /api/v1/auth/customer/refresh
{
  "refreshToken": "a1b2c3d4e5f6..."
}

// Response
{
  "success": true,
  "message": "Token refreshed successfully",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "x9y8z7w6v5u4..."  // New refresh token
  }
}
```

## Testing

Comprehensive test suite in `tests/auth.test.ts` covers:
- OTP request for new and existing customers
- OTP validation and mobile number validation
- Name requirement for new registrations
- OTP resend cooldown enforcement
- OTP verification success and failure cases
- Token expiration handling
- Maximum attempt limits
- Protected endpoint access control
- Refresh token flow
- Logout scenarios

**Note**: Tests require PostgreSQL database connection and have timing dependencies (cooldowns).

## Production Considerations

### Before Deployment:
1. **Replace Console OTP Provider**:
   - Implement production SMS provider (Twilio, AWS SNS, etc.)
   - Create class implementing `IOtpProvider` interface
   - Inject in `AuthService` constructor

2. **Environment Variables**:
   - Generate strong secrets (at least 32 characters)
   - Configure OTP settings for production needs
   - Set up Google OAuth credentials if needed

3. **Rate Limiting**:
   - Add rate limiting on OTP request endpoint
   - Prevent abuse and SMS cost escalation

4. **Monitoring**:
   - Track OTP success/failure rates
   - Monitor token refresh patterns
   - Alert on suspicious activity

5. **Cleanup Jobs**:
   - Schedule periodic cleanup of expired tokens
   - Remove old OTP challenges

## Future Enhancements (Out of Scope for Objective 3)
- Google OAuth implementation
- Email verification flow
- Password reset flow  
- Two-factor authentication
- Session management UI
- Device management
- Login history

## Verification Checklist
- ✅ Mobile + OTP authentication implemented
- ✅ JWT access and refresh tokens working
- ✅ OTP securely hashed (SHA-256 + salt)
- ✅ Token refresh and rotation implemented
- ✅ Logout and logout-all endpoints
- ✅ Protected /me endpoint
- ✅ Request validation with Zod
- ✅ Error handling with consistent format
- ✅ Mobile number normalization (E.164)
- ✅ Repositories for database operations
- ✅ TypeScript build successful
- ✅ ESLint passing (warnings acceptable)
- ✅ Prisma schema updated and generated
- ✅ Environment variables documented
- ✅ .env.example updated

## Completion Status
✅ **Objective 3: Customer Authentication & Authorization - COMPLETE**

Next objective (Objective 4: Admin Authentication) is NOT implemented and should not be started without explicit user approval.
