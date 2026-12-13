# NetTimeSystems Database Schema Documentation

## Overview

This document describes the database schema for the NetTimeSystems platform. The schema is designed to support:

- Customer and admin authentication
- Multiple agreement types (House Rental, Lease, Shop Rental, Customized)
- Broker/agent referral system
- Order management and fulfillment
- Payment processing (Razorpay integration)
- Document management
- Commission tracking

## Technology

- **Database:** PostgreSQL
- **ORM:** Prisma
- **Migrations:** Prisma Migrate

## Entity Relationship Overview

```
Customer ──┬─→ Agreement ──→ Order ──→ Payment
           │      │            │
           └──────┼────────────┴──→ Document
                  │
                  ├──→ HouseRentalAgreementDetails
                  ├──→ LeaseAgreementDetails
                  ├──→ ShopRentalAgreementDetails
                  └──→ CustomizedAgreementDetails
                  
Broker ────┬──→ Agreement
           ├──→ Order
           └──→ Commission

Admin (independent authentication)

AgreementType ──→ Agreement
```

## Core Models

### Customer

The single customer-facing authentication entity. Supports multiple authentication methods.

**Fields:**
- `id` - UUID primary key
- `mobile` - Unique mobile number (for OTP authentication)
- `email` - Email address
- `googleId` - Unique Google OAuth identifier
- `fullName` - Customer's full name
- `isActive` - Account status
- `isEmailVerified` - Email verification status
- `createdAt` - Account creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Has many Agreements
- Has many Orders

**Indexes:**
- mobile (unique)
- googleId (unique)
- email

**Authentication Support:**
- Mobile + OTP (primary method - to be implemented)
- Google OAuth (alternative method - to be implemented)
- Email is optional (not used for authentication)

### Admin

Internal staff authentication entity.

**Fields:**
- `id` - UUID primary key
- `email` - Unique email address
- `passwordHash` - Bcrypt hashed password
- `fullName` - Admin's full name
- `isActive` - Account status
- `createdAt` - Account creation timestamp
- `updatedAt` - Last update timestamp

**Security:**
- Passwords are hashed using bcrypt
- Never store plaintext passwords
- Admin authentication is separate from customer authentication

### Broker

Referral agents/brokers (NOT login users, managed by admins).

**Fields:**
- `id` - UUID primary key
- `name` - Broker name
- `mobile` - Contact mobile number
- `email` - Contact email (optional)
- `agentCode` - Unique referral/agent code
- `commissionRate` - Commission percentage (Decimal 5,2)
- `isActive` - Active status
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Has many Agreements (referred)
- Has many Orders (referred)
- Has many Commissions

**Indexes:**
- agentCode (unique)
- mobile

**Business Rules:**
- Brokers do NOT have login accounts
- Managed entirely by admin interface
- Commission rate is percentage (e.g., 5.00 = 5%)

### AgreementType

Types of agreements supported by the system.

**Fields:**
- `id` - UUID primary key
- `name` - Display name (e.g., "House Rental Agreement")
- `code` - Unique identifier code (e.g., "house_rental")
- `description` - Optional description
- `isActive` - Active status
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Has many Agreements

**Standard Types:**
1. House Rental Agreement (code: `house_rental`)
2. Lease Agreement (code: `lease`)
3. Shop Rental Agreement (code: `shop_rental`)
4. Customized Legal Agreement (code: `customized`)

### Agreement

Main agreement entity representing a customer's agreement preparation request.

**Fields:**
- `id` - UUID primary key
- `referenceNumber` - Unique reference identifier
- `customerId` - Foreign key to Customer
- `agreementTypeId` - Foreign key to AgreementType
- `brokerId` - Foreign key to Broker (optional)
- `status` - Agreement status (enum)
- `stampPaperValue` - Stamp paper value: 100 or 200 rupees (optional)
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Belongs to Customer
- Belongs to AgreementType
- Optionally belongs to Broker
- Has one HouseRentalAgreementDetails (optional)
- Has one LeaseAgreementDetails (optional)
- Has one ShopRentalAgreementDetails (optional)
- Has one CustomizedAgreementDetails (optional)
- Has many Documents
- Has one Order

**Status Values (AgreementStatus enum):**
- `DRAFT` - Agreement being prepared
- `SUBMITTED` - Submitted for review
- `UNDER_REVIEW` - Being reviewed
- `APPROVED` - Approved for processing
- `REJECTED` - Rejected
- `COMPLETED` - Finalized

**Indexes:**
- customerId
- agreementTypeId
- brokerId
- status
- referenceNumber (unique)

**Design Notes:**
- One agreement has ONE specific detail model based on agreement type
- Stamp paper is optional (not all agreements require it)
- Reference number is auto-generated and unique

## Agreement Detail Models

### HouseRentalAgreementDetails

Structured data specific to house rental agreements.

**Fields:**
- `id` - UUID primary key
- `agreementId` - Foreign key to Agreement (unique, one-to-one)
- `propertyAddress` - Property address
- `propertyType` - Type (e.g., "apartment", "house", "villa")
- `landlordName` - Landlord name
- `landlordContact` - Landlord contact
- `tenantName` - Tenant name
- `tenantContact` - Tenant contact
- `monthlyRent` - Monthly rent amount (Decimal 10,2)
- `securityDeposit` - Security deposit amount (Decimal 10,2)
- `leasePeriodMonths` - Lease period in months
- `startDate` - Agreement start date
- `endDate` - Agreement end date
- `additionalTerms` - Additional terms as JSON
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Belongs to Agreement (one-to-one)

**Design Notes:**
- All fields are nullable (allow draft state)
- JSON field allows flexible additional terms
- Exact field requirements will be finalized in agreement-specific objectives

### LeaseAgreementDetails

Structured data specific to lease agreements.

**Fields:**
- `id` - UUID primary key
- `agreementId` - Foreign key to Agreement (unique, one-to-one)
- `propertyAddress` - Property address
- `propertyType` - Property type
- `lessorName` - Lessor name
- `lessorContact` - Lessor contact
- `lesseeName` - Lessee name
- `lesseeContact` - Lessee contact
- `leaseAmount` - Lease amount (Decimal 10,2)
- `securityDeposit` - Security deposit (Decimal 10,2)
- `leasePeriodYears` - Lease period in years
- `startDate` - Agreement start date
- `endDate` - Agreement end date
- `additionalTerms` - Additional terms as JSON
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Belongs to Agreement (one-to-one)

### ShopRentalAgreementDetails

Structured data specific to shop rental agreements.

**Fields:**
- `id` - UUID primary key
- `agreementId` - Foreign key to Agreement (unique, one-to-one)
- `shopAddress` - Shop address
- `shopArea` - Shop area (e.g., "500 sq ft")
- `landlordName` - Landlord name
- `landlordContact` - Landlord contact
- `tenantName` - Tenant name
- `tenantContact` - Tenant contact
- `monthlyRent` - Monthly rent (Decimal 10,2)
- `securityDeposit` - Security deposit (Decimal 10,2)
- `leasePeriodMonths` - Lease period in months
- `startDate` - Agreement start date
- `endDate` - Agreement end date
- `additionalTerms` - Additional terms as JSON
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Belongs to Agreement (one-to-one)

### CustomizedAgreementDetails

For customer-uploaded legal documents.

**Fields:**
- `id` - UUID primary key
- `agreementId` - Foreign key to Agreement (unique, one-to-one)
- `description` - Customer description/notes
- `sourceDocumentId` - Foreign key to source Document (unique)
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Belongs to Agreement (one-to-one)
- Has one source Document (uploaded file)

**Design Notes:**
- Customer uploads existing legal document
- System does not generate or modify the content
- Source document stored as Document entity

## Document Model

Generic document/file metadata storage.

**Fields:**
- `id` - UUID primary key
- `documentType` - Type of document (enum)
- `originalFilename` - Original filename
- `storagePath` - Storage key/path/reference (S3, Supabase, etc.)
- `mimeType` - MIME type (e.g., "application/pdf")
- `fileSize` - File size in bytes
- `status` - Document status (enum)
- `agreementId` - Foreign key to Agreement (optional)
- `orderId` - Foreign key to Order (optional)
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Optionally belongs to Agreement
- Optionally belongs to Order
- Reverse relation to CustomizedAgreementDetails (as source)

**DocumentType enum:**
- `CUSTOMIZED_SOURCE` - Customer uploaded source document
- `GENERATED_AGREEMENT` - System generated agreement PDF
- `SUPPORTING_DOCUMENT` - Other supporting documents

**DocumentStatus enum:**
- `ACTIVE` - Active document
- `ARCHIVED` - Archived
- `DELETED` - Soft deleted

**Design Notes:**
- Stores metadata only, NOT binary content
- Binary files stored in external storage (S3, Supabase Storage, etc.)
- storagePath is the key/reference to external storage
- File upload implementation in future objectives

## Order Model

Order/fulfillment entity for agreement processing.

**Fields:**
- `id` - UUID primary key
- `orderNumber` - Unique order identifier
- `customerId` - Foreign key to Customer
- `agreementId` - Foreign key to Agreement (unique, one-to-one)
- `brokerId` - Foreign key to Broker (optional)
- `status` - Order status (enum)
- `baseAmount` - Base agreement cost (Decimal 10,2)
- `stampPaperCost` - Stamp paper cost (Decimal 10,2)
- `totalAmount` - Total order amount (Decimal 10,2)
- `deliveryAddress` - Delivery address
- `deliveryCity` - Delivery city
- `deliveryState` - Delivery state
- `deliveryPincode` - Delivery pincode
- `createdAt` - Order creation timestamp
- `updatedAt` - Last update timestamp
- `paidAt` - Payment completion timestamp
- `dispatchedAt` - Dispatch timestamp
- `deliveredAt` - Delivery timestamp

**Relations:**
- Belongs to Customer
- Belongs to Agreement (one-to-one)
- Optionally belongs to Broker
- Has many Payments
- Has many Documents
- Has one Commission

**OrderStatus enum:**
- `PENDING_PAYMENT` - Awaiting payment
- `PAYMENT_CONFIRMED` - Payment received
- `PROCESSING` - Being processed
- `PRINTED` - Agreement printed
- `DISPATCHED` - Dispatched for delivery
- `DELIVERED` - Delivered to customer
- `CANCELLED` - Order cancelled

**Indexes:**
- customerId
- agreementId (unique)
- brokerId
- status
- orderNumber (unique)

**Design Notes:**
- One agreement = one order (one-to-one)
- Order created after agreement approval
- Tracks physical fulfillment lifecycle
- Payment status separate from order status

## Payment Model

Payment transaction records (Razorpay integration).

**Fields:**
- `id` - UUID primary key
- `orderId` - Foreign key to Order
- `razorpayOrderId` - Razorpay order ID (unique)
- `razorpayPaymentId` - Razorpay payment ID (unique)
- `razorpaySignature` - Razorpay signature for verification
- `amount` - Payment amount (Decimal 10,2)
- `currency` - Currency code (default: "INR")
- `status` - Payment status (enum)
- `paymentMethod` - Payment method (e.g., "upi", "card")
- `gatewayResponse` - Full gateway response as JSON
- `createdAt` - Payment initiation timestamp
- `updatedAt` - Last update timestamp
- `paidAt` - Payment completion timestamp

**Relations:**
- Belongs to Order

**PaymentStatus enum:**
- `PENDING` - Payment initiated
- `PROCESSING` - Payment processing
- `COMPLETED` - Payment successful
- `FAILED` - Payment failed
- `REFUNDED` - Payment refunded

**Indexes:**
- orderId
- razorpayOrderId (unique)
- razorpayPaymentId (unique)
- status

**Design Notes:**
- Razorpay integration fields (to be implemented)
- Never store card details or sensitive payment data
- gatewayResponse stores full webhook payload as JSON
- Multiple payment attempts possible per order

## Commission Model

Broker commission tracking and payment.

**Fields:**
- `id` - UUID primary key
- `orderId` - Foreign key to Order (unique, one-to-one)
- `brokerId` - Foreign key to Broker
- `orderAmount` - Order amount for commission calculation (Decimal 10,2)
- `commissionRate` - Commission rate applied (Decimal 5,2)
- `commissionAmount` - Calculated commission amount (Decimal 10,2)
- `status` - Commission status (enum)
- `paidAt` - Commission payment timestamp
- `createdAt` - Record creation timestamp
- `updatedAt` - Last update timestamp

**Relations:**
- Belongs to Order (one-to-one)
- Belongs to Broker

**CommissionStatus enum:**
- `PENDING` - Commission pending
- `APPROVED` - Approved for payment
- `PAID` - Commission paid
- `CANCELLED` - Commission cancelled

**Indexes:**
- orderId (unique)
- brokerId
- status

**Design Notes:**
- Commission created when broker-referred order is confirmed
- Commission rate captured at order time (may differ from current broker rate)
- Commission calculation logic in future objectives

## Database Constraints

### Primary Keys
- All tables use UUID as primary key

### Foreign Key Constraints
- Customer deletions cascade to Agreements and Orders
- Agreement deletions cascade to detail models and Documents
- Order deletions cascade to Payments and Commission
- Broker deletions use SET NULL for agreements/orders

### Unique Constraints
- Customer: mobile, googleId
- Admin: email
- Broker: agentCode
- Agreement: referenceNumber
- Order: orderNumber, agreementId
- Payment: razorpayOrderId, razorpayPaymentId
- All detail models: agreementId (one-to-one)

### Indexes
- Performance indexes on foreign keys
- Lookup indexes on frequently queried fields
- Status fields for filtering

## Schema Evolution

### Current State
- Core schema implemented (Objective 2)
- Authentication structure prepared
- Agreement detail models with minimal fields
- Document and payment infrastructure ready

### Future Extensions
- Authentication implementation (Objective 3+)
- Complete agreement field definitions (per agreement type objectives)
- File upload/storage integration
- Razorpay payment processing
- Notification system integration
- Admin audit log

## Migrations

### Creating Migrations

```bash
# Create migration
npx prisma migrate dev --name migration_name

# Apply migrations in production
npx prisma migrate deploy

# Reset database (development only)
npx prisma migrate reset
```

### Migration Best Practices
- Always test migrations in development first
- Never edit migration files after creation
- Use descriptive migration names
- Review generated SQL before applying

## Prisma Client Usage

### Generating Client

```bash
npx prisma generate
```

### Example Queries

```typescript
// Find customer with agreements
const customer = await prisma.customer.findUnique({
  where: { mobile: '+919876543210' },
  include: {
    agreements: {
      include: {
        agreementType: true,
        houseRentalDetails: true,
      },
    },
  },
});

// Create agreement with details
const agreement = await prisma.agreement.create({
  data: {
    referenceNumber: 'AGR-2024-001',
    customer: { connect: { id: customerId } },
    agreementType: { connect: { id: agreementTypeId } },
    houseRentalDetails: {
      create: {
        propertyAddress: '123 Main St',
        monthlyRent: 15000,
        // ...
      },
    },
  },
});

// Update order status
await prisma.order.update({
  where: { id: orderId },
  data: { 
    status: 'DISPATCHED',
    dispatchedAt: new Date(),
  },
});
```

## Security Considerations

### Sensitive Data
- Admin passwords hashed with bcrypt
- Never store plaintext passwords
- Payment credentials stored in environment variables
- Document binary content NOT in database

### Data Privacy
- Customer mobile numbers are sensitive
- Delivery addresses must be protected
- Payment information follows PCI compliance
- Access control via admin authentication

### Audit Trail
- All models have createdAt and updatedAt timestamps
- Future: Admin action audit log
- Future: Customer activity tracking

## Performance Optimization

### Indexes
- Foreign keys indexed for join performance
- Status fields indexed for filtering
- Unique constraints for fast lookups

### Query Optimization
- Use appropriate includes for relations
- Implement pagination for list queries
- Use select to fetch only needed fields
- Consider database connection pooling

### Scaling Considerations
- PostgreSQL supports horizontal scaling
- Read replicas for reporting queries
- Caching layer for frequently accessed data
- Document storage separate from database

---

**Version:** 1.0.0  
**Last Updated:** December 2024  
**Status:** Objective 2 Complete - Ready for Objective 3
