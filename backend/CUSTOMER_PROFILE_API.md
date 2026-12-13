# Customer Profile & Account Management API

## Overview
API endpoints for authenticated customers to manage their profiles and accounts.

## Authentication
All endpoints require customer authentication via JWT access token.

**Header:**
```
Authorization: Bearer <access_token>
```

## Endpoints

### GET /api/v1/customer/profile
Get authenticated customer's profile information.

**Request:**
```http
GET /api/v1/customer/profile
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Customer profile retrieved successfully",
  "data": {
    "customer": {
      "id": "uuid",
      "fullName": "John Doe",
      "mobile": "+919876543210",
      "email": "john@example.com",
      "mobileVerified": true,
      "mobileVerifiedAt": "2024-01-01T12:00:00.000Z",
      "isEmailVerified": false,
      "isActive": true,
      "createdAt": "2024-01-01T10:00:00.000Z",
      "updatedAt": "2024-01-01T12:00:00.000Z"
    }
  }
}
```

**Error Responses:**
- `401 UNAUTHORIZED` - No token or invalid token
- `403 CUSTOMER_ACCOUNT_DISABLED` - Account is inactive

---

### PATCH /api/v1/customer/profile
Update authenticated customer's profile.

**Editable Fields:**
- `fullName` (string, 2-100 characters)
- `email` (string, valid email format, unique)

**Immutable Fields:**
Cannot be changed via this endpoint:
- `mobile` - Authentication identifier (requires separate OTP flow)
- `id`, `isActive`, `mobileVerified` - System controlled

**Request:**
```http
PATCH /api/v1/customer/profile
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "fullName": "John Updated Doe",
  "email": "john.updated@example.com"
}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Customer profile updated successfully",
  "data": {
    "customer": {
      "id": "uuid",
      "fullName": "John Updated Doe",
      "mobile": "+919876543210",
      "email": "john.updated@example.com",
      "mobileVerified": true,
      "mobileVerifiedAt": "2024-01-01T12:00:00.000Z",
      "isEmailVerified": false,
      "isActive": true,
      "createdAt": "2024-01-01T10:00:00.000Z",
      "updatedAt": "2024-01-01T12:30:00.000Z"
    }
  }
}
```

**Error Responses:**
- `400 VALIDATION_ERROR` - Invalid input format
  - Full name too short/long
  - Invalid email format
  - No fields provided
  - Forbidden fields included
- `401 UNAUTHORIZED` - No token or invalid token
- `403 CUSTOMER_ACCOUNT_DISABLED` - Account is inactive
- `409 EMAIL_IN_USE` - Email already used by another customer

**Validation Rules:**
```json
{
  "fullName": {
    "type": "string",
    "minLength": 2,
    "maxLength": 100,
    "optional": true
  },
  "email": {
    "type": "string",
    "format": "email",
    "maxLength": 255,
    "unique": true,
    "optional": true
  }
}
```

**Examples:**

Update name only:
```json
{
  "fullName": "New Name"
}
```

Update email only:
```json
{
  "email": "newemail@example.com"
}
```

Update both:
```json
{
  "fullName": "New Name",
  "email": "newemail@example.com"
}
```

Clear email (set to empty):
```json
{
  "email": ""
}
```

---

### POST /api/v1/customer/account/deactivate
Deactivate (soft delete) authenticated customer's account.

**What This Does:**
- Marks account as inactive (`isActive: false`)
- Logs out from all devices (revokes all refresh tokens)
- Prevents future logins
- **Preserves all data**: agreements, orders, payments remain intact

**What This Does NOT Do:**
- Does NOT permanently delete the account
- Does NOT delete agreements
- Does NOT delete orders
- Does NOT delete payment history
- Does NOT delete documents

**Request:**
```http
POST /api/v1/customer/account/deactivate
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Customer account deactivated successfully"
}
```

**Error Responses:**
- `400 CUSTOMER_ALREADY_DEACTIVATED` - Account already inactive
- `401 UNAUTHORIZED` - No token or invalid token
- `403 CUSTOMER_ACCOUNT_DISABLED` - Account is already inactive
- `404 CUSTOMER_NOT_FOUND` - Customer not found

**After Deactivation:**
- Access token remains valid until expiration (15 minutes)
- Refresh tokens are revoked immediately
- Subsequent API calls will fail with `CUSTOMER_ACCOUNT_DISABLED`
- Customer cannot login again (OTP verification will fail)

**Reactivation:**
Requires admin intervention (not available via customer API).

---

## Security & Authorization

### Identity Verification
All operations use the customer ID from the JWT token, **never** from request data.

**Safe:**
```typescript
// Customer ID comes from authenticated token
const customerId = req.customer.id; // Set by authentication middleware
```

**Unsafe (never done):**
```typescript
// NEVER trust customer ID from request
const customerId = req.body.customerId; // ❌ INSECURE
```

### IDOR Protection
Customer A cannot access or modify Customer B's profile.

**Example Attack (Prevented):**
```http
PATCH /api/v1/customer/profile
Authorization: Bearer <customer_A_token>

{
  "customerId": "customer_B_id",  // Ignored/rejected
  "fullName": "Hacked Name"
}
```

The API will:
1. Extract customer ID from token (Customer A)
2. Reject `customerId` field in request (validation error)
3. Update only Customer A's profile

### Field Access Control

**Public Fields** (returned in responses):
- id, fullName, mobile, email
- mobileVerified, mobileVerifiedAt, isEmailVerified
- isActive, createdAt, updatedAt

**Hidden Fields** (never returned):
- googleId, password hashes, OTP hashes
- token hashes, internal secrets

**Protected Fields** (cannot be modified via update):
- id, mobile, isActive
- mobileVerified, mobileVerifiedAt
- createdAt (updatedAt auto-managed)

## Usage Examples

### TypeScript/JavaScript
```typescript
// Get profile
const getProfile = async (accessToken: string) => {
  const response = await fetch('http://localhost:5000/api/v1/customer/profile', {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });
  
  const data = await response.json();
  return data.data.customer;
};

// Update profile
const updateProfile = async (accessToken: string, updates: { fullName?: string, email?: string }) => {
  const response = await fetch('http://localhost:5000/api/v1/customer/profile', {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(updates)
  });
  
  const data = await response.json();
  return data.data.customer;
};

// Deactivate account
const deactivateAccount = async (accessToken: string) => {
  const response = await fetch('http://localhost:5000/api/v1/customer/account/deactivate', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });
  
  return await response.json();
};
```

### cURL
```bash
# Get profile
curl -X GET http://localhost:5000/api/v1/customer/profile \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# Update profile
curl -X PATCH http://localhost:5000/api/v1/customer/profile \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"fullName":"New Name","email":"new@example.com"}'

# Deactivate account
curl -X POST http://localhost:5000/api/v1/customer/account/deactivate \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Error Codes

| Code | Meaning | HTTP Status |
|------|---------|-------------|
| NO_TOKEN | No authentication token provided | 401 |
| UNAUTHORIZED | Invalid or expired token | 401 |
| CUSTOMER_NOT_FOUND | Customer does not exist | 404 |
| CUSTOMER_ACCOUNT_DISABLED | Account is inactive | 403 |
| CUSTOMER_ALREADY_DEACTIVATED | Account already deactivated | 400 |
| VALIDATION_ERROR | Invalid input data | 400 |
| INVALID_NAME | Invalid full name format | 400 |
| INVALID_EMAIL | Invalid email format | 400 |
| EMAIL_IN_USE | Email already used by another customer | 409 |
| UPDATE_FAILED | Failed to update profile | 500 |

## Best Practices

### Profile Updates
1. **Validate client-side first** to provide better UX
2. **Handle validation errors** gracefully
3. **Update UI immediately** on success
4. **Refresh token** if expired during operation

### Account Deactivation
1. **Warn user** about consequences
2. **Confirm action** with explicit user consent
3. **Clear local storage** after deactivation
4. **Redirect to login** or landing page
5. **Explain reactivation** requires admin contact

### Error Handling
```typescript
try {
  const updated = await updateProfile(token, { fullName: newName });
  // Success - update UI
} catch (error) {
  if (error.status === 401) {
    // Token expired - redirect to login
  } else if (error.status === 409) {
    // Email in use - show error message
  } else if (error.status === 400) {
    // Validation error - show field errors
  } else {
    // General error - show generic message
  }
}
```

## Testing

### Manual Testing
1. Login as customer to get access token
2. Test profile retrieval
3. Test valid profile updates
4. Test invalid updates (too short name, invalid email, forbidden fields)
5. Test duplicate email
6. Test account deactivation
7. Test that deactivated account cannot access APIs

### Automated Testing
See `tests/customer-profile.test.ts` for comprehensive test suite covering:
- Profile retrieval
- Profile updates (valid and invalid)
- Account deactivation
- Security (IDOR, mass assignment, sensitive field exposure)

---

**Version**: 1.0.0  
**Last Updated**: December 4, 2026  
**Status**: Production Ready
