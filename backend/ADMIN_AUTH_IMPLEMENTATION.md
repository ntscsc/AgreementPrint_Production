# Admin Authentication Implementation Guide

## Overview
Complete implementation of admin authentication and authorization for NetTimeSystems backend using email+password authentication, bcrypt password hashing, and JWT tokens with explicit admin/customer role separation.

## Architecture

### Authentication Flow
```
1. Admin provides email + password
2. Email normalized (lowercase, trimmed)
3. Admin looked up by normalized email
4. Account status verified (isActive)
5. Password verified against bcrypt hash
6. JWT access token generated (15m, with role: 'admin')
7. Refresh token generated and stored (30d)
8. lastLoginAt updated
9. Tokens returned to client
```

### Token Strategy

**Access Token (Stateless JWT)**
- Lifetime: 15 minutes
- Stored: Client-side only
- Contains: adminId, email, type, role
- Role: 'admin' (explicit, cryptographically signed)

**Refresh Token (Database-backed)**
- Lifetime: 30 days
- Stored: Hashed in AdminRefreshToken table
- Tracked: IP address, user agent
- Revocable: Individual or bulk (logout-all)

## API Endpoints

### POST /api/v1/auth/admin/login
Admin login with email and password.

**Request:**
```json
{
  "email": "admin@example.com",
  "password": "SecurePass123!"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Admin login successful",
  "data": {
    "admin": {
      "id": "uuid",
      "email": "admin@example.com",
      "fullName": "Admin Name",
      "isActive": true,
      "lastLoginAt": "2024-01-01T12:00:00.000Z",
      "createdAt": "2024-01-01T10:00:00.000Z"
    },
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "a1b2c3d4e5f6..."
  }
}
```

**Error Responses:**
- 401: Invalid credentials (generic error for email/password mismatch)
- 403: Admin account disabled
- 400: Validation error (malformed email/password)

### GET /api/v1/auth/admin/me
Get current authenticated admin information.

**Headers:**
```
Authorization: Bearer <accessToken>
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Admin retrieved successfully",
  "data": {
    "admin": {
      "id": "uuid",
      "email": "admin@example.com",
      "fullName": "Admin Name",
      "isActive": true,
      "lastLoginAt": "2024-01-01T12:00:00.000Z",
      "createdAt": "2024-01-01T10:00:00.000Z",
      "updatedAt": "2024-01-01T12:00:00.000Z"
    }
  }
}
```

**Error Responses:**
- 401: No token, invalid token, or expired token
- 403: Admin account disabled

### POST /api/v1/auth/admin/refresh
Refresh access token using refresh token.

**Request:**
```json
{
  "refreshToken": "a1b2c3d4e5f6..."
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Token refreshed successfully",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "x9y8z7w6v5u4..."
  }
}
```

**Error Responses:**
- 401: Invalid, expired, or revoked refresh token
- 403: Admin account disabled
- 404: Admin not found

### POST /api/v1/auth/admin/logout
Logout from current device (revoke refresh token).

**Request:**
```json
{
  "refreshToken": "a1b2c3d4e5f6..."
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

### POST /api/v1/auth/admin/logout-all
Logout from all devices (revoke all refresh tokens).

**Headers:**
```
Authorization: Bearer <accessToken>
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Logged out from 3 device(s)",
  "data": {
    "revokedCount": 3
  }
}
```

**Error Response:**
- 401: Not authenticated

## Security Features

### Password Security
- **Hashing**: bcrypt with 12 salt rounds
- **Verification**: Timing-safe comparison via bcrypt.compare()
- **Storage**: Only hashed passwords in database, never plaintext
- **Transmission**: HTTPS required in production
- **Logging**: Passwords never logged

### Password Requirements
```typescript
- Minimum 8 characters
- Maximum 128 characters
- At least one lowercase letter (a-z)
- At least one uppercase letter (A-Z)
- At least one number (0-9)
- At least one special character (!@#$%^&*...)
```

### Email Security
- **Normalization**: Lowercase + trimmed before lookup/storage
- **Validation**: Basic email format validation
- **Enumeration Prevention**: Generic "Invalid credentials" error for both invalid email and wrong password

### Token Security
- **Access Token**: 
  - Short-lived (15 minutes)
  - Stateless JWT with signature verification
  - Explicit role field ('admin')
  - Cryptographically signed with JWT_SECRET
  
- **Refresh Token**:
  - Long-lived (30 days)
  - Stored as SHA-256 hash in database
  - Individually revocable
  - IP and user agent tracking
  - Automatically cleaned up on expiration

### Role Separation
**Critical Security Feature**: Admin and customer tokens are completely separated.

**Token Payload Differences:**
```typescript
// Admin Token
{
  adminId: string,
  email: string,
  type: 'access',
  role: 'admin'  // Explicit
}

// Customer Token
{
  customerId: string,
  mobile: string | null,
  type: 'access'
  // role: 'customer' or implicit
}
```

**Enforcement:**
1. Admin middleware (`requireAdminAuth`) explicitly validates `role === 'admin'`
2. AdminAuthService.verifyAccessToken() rejects tokens without admin role
3. Customer tokens cannot access admin endpoints
4. Admin tokens cannot be used for customer operations

## Code Structure

### Services
**AdminAuthService** (`src/services/admin-auth.service.ts`)
- login() - Email/password authentication
- generateTokenPair() - Create access + refresh tokens
- refreshAccessToken() - Token refresh with rotation
- logout() - Revoke single refresh token
- logoutAll() - Revoke all admin refresh tokens
- verifyAccessToken() - Validate JWT and check role
- getAdminById() - Retrieve admin by ID

### Controllers
**AdminAuthController** (`src/controllers/admin-auth.controller.ts`)
- login - POST /admin/login
- refreshToken - POST /admin/refresh
- logout - POST /admin/logout
- logoutAll - POST /admin/logout-all
- getMe - GET /admin/me

### Middleware
**requireAdminAuth** (`src/middleware/admin-auth.middleware.ts`)
- Extracts Bearer token from Authorization header
- Verifies JWT signature and expiration
- Validates role === 'admin'
- Checks admin.isActive
- Attaches admin object to request
- Used for all protected admin endpoints

**optionalAdminAuth**
- Same as requireAdminAuth but doesn't fail if token missing
- Used for public endpoints that behave differently for authenticated admins

### Repositories
**AdminRefreshTokenRepository** (`src/repositories/admin-refresh-token.repository.ts`)
- create() - Store new refresh token
- findByTokenHash() - Lookup by token hash
- findActiveByAdminId() - Get active sessions for admin
- revoke() - Mark token as revoked
- revokeAllForAdmin() - Revoke all admin tokens
- deleteExpired() - Cleanup expired tokens

**AdminRepository** (`src/repositories/admin.repository.ts`) - Already existed
- findById() - Lookup admin by ID
- findByEmail() - Lookup admin by normalized email
- update() - Update admin fields (e.g., lastLoginAt)

### Utilities
**password.util.ts**
- hashPassword() - Hash password with bcrypt
- verifyPassword() - Verify password against hash
- validatePasswordStrength() - Check password requirements

**email.util.ts**
- normalizeEmail() - Lowercase + trim
- isValidEmail() - Basic format validation

## Database Schema

### Admin Model
```prisma
model Admin {
  id            String   @id @default(uuid())
  email         String   @unique
  passwordHash  String
  fullName      String
  isActive      Boolean  @default(true)
  lastLoginAt   DateTime?
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  
  refreshTokens AdminRefreshToken[]

  @@index([email])
  @@map("admins")
}
```

### AdminRefreshToken Model
```prisma
model AdminRefreshToken {
  id           String   @id @default(uuid())
  adminId      String
  tokenHash    String   @unique
  expiresAt    DateTime
  createdAt    DateTime @default(now())
  revokedAt    DateTime?
  ipAddress    String?
  userAgent    String?
  
  admin        Admin @relation(fields: [adminId], references: [id], onDelete: Cascade)

  @@index([adminId])
  @@index([expiresAt])
  @@map("admin_refresh_tokens")
}
```

## Usage Examples

### Admin Login
```typescript
// Client-side
const response = await fetch('http://localhost:5000/api/v1/auth/admin/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: 'admin@example.com',
    password: 'SecurePass123!'
  })
});

const { data } = await response.json();
// Store tokens securely
localStorage.setItem('adminAccessToken', data.accessToken);
localStorage.setItem('adminRefreshToken', data.refreshToken);
```

### Accessing Protected Endpoint
```typescript
const response = await fetch('http://localhost:5000/api/v1/auth/admin/me', {
  headers: {
    'Authorization': `Bearer ${localStorage.getItem('adminAccessToken')}`
  }
});

const { data } = await response.json();
console.log('Current admin:', data.admin);
```

### Token Refresh
```typescript
const response = await fetch('http://localhost:5000/api/v1/auth/admin/refresh', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    refreshToken: localStorage.getItem('adminRefreshToken')
  })
});

const { data } = await response.json();
// Update stored tokens
localStorage.setItem('adminAccessToken', data.accessToken);
localStorage.setItem('adminRefreshToken', data.refreshToken);
```

### Logout
```typescript
await fetch('http://localhost:5000/api/v1/auth/admin/logout', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    refreshToken: localStorage.getItem('adminRefreshToken')
  })
});

// Clear local storage
localStorage.removeItem('adminAccessToken');
localStorage.removeItem('adminRefreshToken');
```

## Error Codes

| Code | Meaning | HTTP Status |
|------|---------|-------------|
| ADMIN_AUTHENTICATION_FAILED | Invalid email or password | 401 |
| ADMIN_ACCOUNT_DISABLED | Admin account is inactive | 403 |
| ADMIN_UNAUTHORIZED | Not authenticated or invalid role | 401 |
| ADMIN_TOKEN_INVALID | Invalid JWT token | 401 |
| ADMIN_TOKEN_EXPIRED | JWT token has expired | 401 |
| ADMIN_SESSION_REVOKED | Refresh token was revoked | 401 |
| ADMIN_REFRESH_TOKEN_INVALID | Invalid refresh token | 401 |
| ADMIN_REFRESH_TOKEN_EXPIRED | Refresh token has expired | 401 |
| ADMIN_NOT_FOUND | Admin not found | 404 |
| VALIDATION_ERROR | Request validation failed | 400 |

## Production Deployment

### Environment Setup
```env
# Required (from Objective 3)
JWT_SECRET=<strong-secret-min-32-chars>
JWT_REFRESH_SECRET=<strong-secret-min-32-chars>
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=30d

# Database
DATABASE_URL=postgresql://user:pass@host:5432/dbname
```

### Database Migration
```bash
npx prisma migrate deploy
```

### Create Initial Admin
```typescript
// seed-admin.ts (run once)
import { PrismaClient } from '@prisma/client';
import { hashPassword } from './src/utils/password.util';
import { normalizeEmail } from './src/utils/email.util';

const prisma = new PrismaClient();

async function createAdmin() {
  const email = 'admin@yourdomain.com';
  const password = 'ChangeThisSecurePassword123!';
  
  const admin = await prisma.admin.create({
    data: {
      email: normalizeEmail(email),
      passwordHash: await hashPassword(password),
      fullName: 'System Administrator',
      isActive: true,
    },
  });
  
  console.log('Admin created:', admin.email);
}

createAdmin();
```

### Security Checklist
- [ ] Strong JWT secrets (min 32 characters, cryptographically random)
- [ ] HTTPS enabled
- [ ] Rate limiting on login endpoint
- [ ] Admin IP whitelist (if applicable)
- [ ] Regular token cleanup (expired tokens)
- [ ] Session monitoring and alerting
- [ ] Secure password policy enforced
- [ ] Admin audit logging
- [ ] No public admin registration endpoint
- [ ] Database connection secured

### Monitoring
- Track failed login attempts per IP
- Alert on multiple failed logins
- Monitor active admin sessions
- Log all admin authentication events
- Track token refresh patterns

## Testing

Comprehensive test suite covers:
- Admin login with valid/invalid credentials
- Email normalization
- Inactive admin rejection
- Token generation and verification
- **Customer token rejection by admin middleware**
- Protected endpoint access control
- Token refresh flow
- Logout scenarios
- Security (no password hashes exposed)

Run tests:
```bash
npm test -- admin-auth.test.ts
```

## Maintenance

### Regular Tasks
1. **Cleanup expired tokens**:
   ```typescript
   await adminRefreshTokenRepo.deleteExpired();
   ```

2. **Review active sessions**:
   ```typescript
   const activeSessions = await adminRefreshTokenRepo.findActiveByAdminId(adminId);
   ```

3. **Audit admin accounts**:
   - Disable inactive admins
   - Review permissions
   - Check last login dates

### Troubleshooting

**Admin can't login with correct credentials:**
- Verify email normalization (check database value)
- Confirm admin.isActive === true
- Check password hash was generated correctly

**Token validation failing:**
- Verify JWT_SECRET matches between sessions
- Check token expiration
- Confirm role field in token payload

**Customer token accepted by admin endpoint:**
- This should never happen - file a bug report
- Verify admin middleware is using AdminAuthService
- Check role validation in AdminAuthService.verifyAccessToken()

## Future Enhancements

### Not in Objective 4 Scope
- Admin RBAC (role-based access control)
- Admin management endpoints (CRUD operations)
- Password reset flow
- Email verification
- Two-factor authentication (2FA)
- Admin audit log
- IP-based access control
- Session management UI
- Password expiration policy
- Account lockout after failed attempts

---

**Version**: 1.0.0  
**Last Updated**: December 4, 2026  
**Status**: Production Ready (after database migration)
