# NetTimeSystems - Agreement Preparation & Delivery Platform

> Current Cloudflare Pages / Render native Node / Supabase rollout: see the [cloud implementation report](docs/production-readiness/CLOUD_IMPLEMENTATION_REPORT.md). Production remains on hold pending renderer, storage and target-host acceptance.

Online agreement preparation and physical document delivery platform.

Responsive UI coverage, device-testing commands and remaining browser checks are documented in the [responsive UI verification report](docs/production-readiness/RESPONSIVE_UI_VERIFICATION_REPORT.md).

## Start the complete application (PowerShell)

The configured database is hosted on Supabase. Its project must be running and this machine must be allowed to connect to the host/port in `backend/.env` (currently TCP 5432). Starting a local PostgreSQL service will not restore this hosted database. Keep the existing credentials; do not switch to a test database to work around connectivity errors.

First-time dependency setup, or after dependencies change:

```powershell
Set-Location 'D:\Madhesh\Freelancing\Project AgreementPrint\Codebase'
npm --prefix backend install
npm --prefix frontend install
npm --prefix backend run prisma:generate
```

Check the database before starting. If migrations are pending, review their SQL and take a successful backup of the **configured database** before deploying them:

```powershell
npm --prefix backend run prisma:status
# Only after a successful database backup and review:
npm --prefix backend run prisma:deploy
npm --prefix backend run prisma:generate
```

For this machine, the existing backup helper is `node .verify/rent-receipts/backup.cjs` from Codebase. It uses the existing backend configuration and PostgreSQL 17 pg_dump. A failed or empty backup is not sufficient to proceed. Never use a database reset or destructive schema synchronization.

Normal startup:

```powershell
Set-Location 'D:\Madhesh\Freelancing\Project AgreementPrint\Codebase'
npm run dev
```

Stop any independently running frontend/backend terminals with Ctrl+C first. The root command refuses occupied ports, starts the backend with the existing `backend/.env`, waits for database/schema readiness, then starts the frontend at `http://localhost:3000` and the backend at `http://127.0.0.1:5000` (or the existing configured backend PORT). Output is labeled `[backend]` and `[frontend]`. Ctrl+C stops both owned process trees. A backend crash stops the combined application with a nonzero exit code; the launcher never starts or changes a database and never kills unrelated servers. It passes the configured backend address to Vite's proxy.

Independent commands remain available in two PowerShell terminals:

```powershell
# Terminal 1
Set-Location 'D:\Madhesh\Freelancing\Project AgreementPrint\Codebase'
npm --prefix backend run dev
```

```powershell
# Terminal 2
Set-Location 'D:\Madhesh\Freelancing\Project AgreementPrint\Codebase'
npm --prefix frontend run dev
```

Readiness checks:

```powershell
Invoke-RestMethod 'http://127.0.0.1:5000/api/v1/health/ready'
Invoke-RestMethod 'http://localhost:3000/api/v1/health/ready'
```

If startup reports P1001, check Supabase project availability, network/VPN/firewall access and the existing connection configuration. If startup reports pending/failed/modified migrations, review the named migration and follow the backup/deploy procedure above. A port conflict means another server is already running; stop its own terminal instead of launching duplicates. Client errors distinguish backend unavailability, database unavailability, invalid credentials, validation failures and expired sessions without exposing internal details.

## Project Structure

This repository contains:

```
Codebase/
├── backend/           # Backend API (Node.js + Express)
└── frontend/          # React/Vite landing page
```

## Getting Started

### Backend Setup

See [backend/README.md](backend/README.md) for detailed backend documentation.

Quick start:

```bash
cd backend
npm install
npm run dev
```

The backend API will be available at: `http://localhost:5000/api/v1`

### Frontend Setup

The landing page is implemented in `frontend/` using React, JavaScript, Vite, and responsive CSS. See [frontend/README.md](frontend/README.md) for setup, scope, and visual verification notes.

## Application Roles

1. **Customer** - Create agreements, make payments, track orders
2. **Admin** - Manage customers, brokers, orders, and payments

## Key Features

### ✅ Implemented

- Customer & Admin authentication (JWT + OTP)
- Customer profile management
- Multiple agreement types:
  - House Rental Agreement (complete information collection)
  - Lease Agreement (complete information collection)
  - Shop Rental Agreement (complete information collection)
  - Customized Legal Agreement (file upload & document management)
- Agreement workflow (create, retrieve, update, complete)
- File upload infrastructure (PDF, JPEG, JPG, PNG - max 5MB)
- Document storage with UUID-based security
- IDOR protection across all endpoints

### 🚧 In Progress

- Agreement preview and PDF generation (Objective 11)

### 📋 Planned

- Stamp paper selection
- Razorpay payment integration
- Broker/referral system with commissions
- Order management and tracking
- Document delivery management
- Admin dashboard

## Technology Stack

### Backend

- Node.js
- Express.js
- PostgreSQL
- JWT Authentication
- Razorpay Payment Gateway

### Frontend

- React
- (Additional frontend details to be documented)

## Development Status

**Current Phase:** Agreement Information Collection APIs (Objectives 7-10) ✅

**Completed Objectives:**

- ✅ **Objective 1:** Backend Foundation & Architecture
- ✅ **Objective 2:** Database Schema & Models
- ✅ **Objective 3:** Customer Authentication (JWT, OTP)
- ✅ **Objective 4:** Admin Authentication & Authorization
- ✅ **Objective 5:** Agreement Workflow Foundation
- ✅ **Objective 6:** Customer Profile Management
- ✅ **Objective 7:** House Rental Agreement Information Collection (19 tests passing)
- ✅ **Objective 8:** Lease Agreement Information Collection (23 tests passing)
- ✅ **Objective 9:** Shop Rental Agreement Information Collection (23 tests passing)
- ✅ **Objective 10:** Customized Legal Agreement Upload & Processing (8/9 tests passing, file upload infrastructure)

**Next Phase:** Agreement Document Preview (Objective 11)

## API Documentation

### Base URL

```
http://localhost:5000/api/v1
```

### Current Endpoints

#### Authentication

- `POST /api/v1/auth/customer/request-otp` - Request OTP for customer login
- `POST /api/v1/auth/customer/verify-otp` - Verify OTP and get JWT token
- `POST /api/v1/auth/admin/login` - Admin login with password
- `POST /api/v1/auth/admin/logout` - Admin logout

#### Customer Profile

- `GET /api/v1/customers/profile` - Get authenticated customer profile
- `PATCH /api/v1/customers/profile` - Update customer profile

#### House Rental Agreements (Objective 7)

- `POST /api/v1/agreements/house-rental` - Create house rental agreement
- `GET /api/v1/agreements/house-rental/:agreementId` - Get agreement details
- `PATCH /api/v1/agreements/house-rental/:agreementId` - Update agreement
- `POST /api/v1/agreements/house-rental/:agreementId/complete` - Complete agreement

#### Lease Agreements (Objective 8)

- `POST /api/v1/agreements/lease` - Create lease agreement
- `GET /api/v1/agreements/lease/:agreementId` - Get agreement details
- `PATCH /api/v1/agreements/lease/:agreementId` - Update agreement
- `POST /api/v1/agreements/lease/:agreementId/complete` - Complete agreement

#### Shop Rental Agreements (Objective 9)

- `POST /api/v1/agreements/shop-rental` - Create shop rental agreement
- `GET /api/v1/agreements/shop-rental/:agreementId` - Get agreement details
- `PATCH /api/v1/agreements/shop-rental/:agreementId` - Update agreement
- `POST /api/v1/agreements/shop-rental/:agreementId/complete` - Complete agreement

#### Customized Legal Agreements (Objective 10)

- `POST /api/v1/agreements/customized-legal` - Upload custom legal document
- `GET /api/v1/agreements/customized-legal/:agreementId` - Get agreement details
- `PATCH /api/v1/agreements/customized-legal/:agreementId` - Update/replace document
- `POST /api/v1/agreements/customized-legal/:agreementId/complete` - Complete agreement
- `GET /api/v1/agreements/customized-legal/documents/:documentId/download` - Download document

#### System

- `GET /api/v1/health` - Health check endpoint

See [backend/README.md](backend/README.md) and [OBJECTIVE_10_IMPLEMENTATION_REPORT.md](OBJECTIVE_10_IMPLEMENTATION_REPORT.md) for detailed API documentation.

## Environment Setup

Both backend and frontend require environment configuration:

1. Copy `.env.example` to `.env` in respective directories
2. Configure the required environment variables
3. Never commit `.env` files to version control

## Contributing

1. Follow the established code structure
2. Keep business logic in service layers
3. Use consistent error handling
4. Follow security best practices
5. Document all API endpoints

## License

[To be specified]

---

**Version:** 1.0.0  
**Last Updated:** December 2024

## Frontend authentication screens

The frontend implements the three remaining authentication frames from the AgreementPrint Figma file:

| Figma frame                                                  | Node ID    | Route              | Role and flow                                                                                 |
| ------------------------------------------------------------ | ---------- | ------------------ | --------------------------------------------------------------------------------------------- |
| AgreementPrint — Customer Login                              | `322:3466` | `/customer/login`  | Customer mobile OTP login, customer/admin portal navigation, and Google OAuth when configured |
| AgreementPrint — Customer Signup (Mobile OTP & Google OAuth) | `322:4984` | `/customer/signup` | Customer name + mobile OTP signup, or Google OAuth when configured                            |
| AgreementPrint — Admin Login                                 | `322:3599` | `/admin/login`     | Separate email/password administrator login; success goes to `/admin/dashboard`               |

Customer Login and Signup link to each other, and the customer/admin portal switch links between the two login routes. Each auth page links back to the public website. A protected-route redirect retains a safe same-role `next` destination; successful customer verification returns there (or to `/customer/dashboard`), while admin login always goes to `/admin/dashboard`.

Customer and admin tokens are kept in tab-scoped `sessionStorage`, matching the frontend's existing customer session strategy. OTPs and passwords are held only while the relevant form is active. Protected customer routes validate the customer session with `/auth/customer/me`; admin routes validate separately with `/auth/admin/me`. A rotating refresh token is used after an expired access token, and logout clears the local role session before requesting server-side revocation. Backend authorization remains responsible for rejecting cross-role requests.

The UI uses the existing backend contracts:

- `POST /auth/customer/request-otp`, `POST /auth/customer/verify-otp`
- `GET /auth/customer/google`, `GET /auth/customer/google/callback`
- `GET /auth/customer/me`, `POST /auth/customer/refresh`, `POST /auth/customer/logout`
- `POST /auth/admin/login`, `GET /auth/admin/me`, `POST /auth/admin/refresh`, `POST /auth/admin/logout`

The backend creates a customer on OTP request when needed; signup sends its `name` there, and verification immediately returns the authenticated customer and token pair. The backend has no username or password customer login, so customer login uses mobile OTP. Google returns to the configured backend callback on port 5000; browser navigations receive a CSP-restricted `postMessage` bridge to the configured frontend origin, while API fetches continue to receive JSON. Password reset and separate admin SSO are not implemented by the backend, so the UI directs users to support instead of simulating them.

Auth browser scenarios in `.verify/verify-auth.cjs` use isolated mocked API responses and cover form requests, OTP cooldown/expiry/errors, refresh, logout, role separation, protected routes, and the Google callback bridge. They verify frontend behavior and request contracts, not persisted accounts or real provider sign-in.
