# Environment variable reference

Derived from the current environment schema, seed/CLI/renderer code and frontend API module. Examples are placeholders, not deployment credentials. Existing working .env files were preserved.

| Name | Scope | Purpose | Required/default | Safe development example | Production requirement | Sensitive |
|---|---|---|---|---|---|---|
| `NODE_ENV` | Backend | Runtime mode | Default development | `development` | production | No (configuration/identity) |
| `PORT` | Backend | Backend listener | Default 5000 | `5000` | Private service port behind proxy | No (configuration/identity) |
| `API_VERSION` | Backend | API path version | Default v1 | `v1` | Keep v1 with current frontend | No (configuration/identity) |
| `DATABASE_URL` | Backend | Runtime PostgreSQL connection | Required | `postgresql://USER:PASSWORD@HOST:5432/DB` | Private runtime role, appropriate pooling/TLS | Yes |
| `FRONTEND_URL` | Backend | OAuth/frontend redirects | Default localhost:3000 | `http://localhost:3000` | Public frontend HTTPS origin | No (configuration/identity) |
| `ALLOWED_ORIGINS` | Backend | Comma-separated CORS allowlist | Default localhost:3000 | `http://localhost:3000` | Explicit trusted production origins, never wildcard/empty | No (configuration/identity) |
| `JWT_SECRET` | Backend | Access-token signing | Required, >=32 chars | `<random-access-secret>` | Strong random value different from refresh secret | Yes |
| `JWT_EXPIRES_IN` | Backend | Access lifetime | Default 15m | `15m` | Retain short-lived tokens; logout revokes refresh tokens, not existing access JWTs | No (configuration/identity) |
| `JWT_REFRESH_SECRET` | Backend | Refresh/OAuth signing | Required, >=32 chars | `<different-random-secret>` | Strong separate value, protected backend only | Yes |
| `JWT_REFRESH_EXPIRES_IN` | Backend | Refresh lifetime | Default 30d | `30d` | Review session policy and rotation/revocation | No (configuration/identity) |
| `OTP_LENGTH` | Backend | Legacy OTP generation length | Default 6 | `6` | Keep 6 to match current validator | No (configuration/identity) |
| `OTP_EXPIRY_SECONDS` | Backend | OTP challenge lifetime | Default 300 | `300` | Valid positive numeric value | No (configuration/identity) |
| `OTP_MAX_ATTEMPTS` | Backend | OTP guesses per challenge | Default 3 | `3` | Retain abuse protection | No (configuration/identity) |
| `OTP_RESEND_COOLDOWN_SECONDS` | Backend | OTP resend cooldown | Default 60 | `60` | Retain abuse protection | No (configuration/identity) |
| `OTP_PROVIDER` | Backend | Legacy OTP delivery | Default console; production requires msg91 | `console` | msg91 with working credentials/template; console forbidden | No (configuration/identity) |
| `MSG91_AUTH_KEY` | Backend | OTP provider credential | Required for msg91 | `<msg91-key>` | Backend only; synthetic smoke placeholders are not deployment values | Yes |
| `MSG91_OTP_TEMPLATE_ID` | Backend | Approved OTP template | Required for msg91 | `<template-id>` | Match account-approved OTP template | No (configuration/identity) |
| `MSG91_OTP_VARIABLE` | Backend | Template substitution key | Default otp | `otp` | Match provider template variable | No (configuration/identity) |
| `GOOGLE_CLIENT_ID` | Backend | OAuth client identity | Optional group | `<google-client-id>` | All three Google variables configured or all empty | No (configuration/identity) |
| `GOOGLE_CLIENT_SECRET` | Backend | OAuth code exchange | Optional group | `<google-client-secret>` | Backend only; rotate formerly exposed example credential | Yes |
| `GOOGLE_REDIRECT_URI` | Backend | Backend OAuth callback | Optional group | `http://localhost:5000/api/v1/auth/customer/google/callback` | Public HTTPS /api/v1/auth/customer/google/callback; no localhost | No (configuration/identity) |
| `RAZORPAY_KEY_ID` | Backend | Gateway account/key identity | Optional; absent disables payments | `rzp_test_PLACEHOLDER` | Client account public ID; correct live/test mode | No (configuration/identity) |
| `RAZORPAY_KEY_SECRET` | Backend | Gateway API/HMAC secret | Required when payments enabled | `<test-key-secret>` | Server only; account/mode must match key ID | Yes |
| `RAZORPAY_WEBHOOK_SECRET` | Backend | Raw webhook HMAC | Required for webhook processing | `<independent-webhook-secret>` | Match dashboard webhook; distinct from API secret | Yes |
| `RAZORPAY_ALLOW_LIVE` | Backend | Explicit live activation | Default false | `false` | true only with NODE_ENV=production and approved live activation | No (configuration/identity) |
| `UPLOAD_DIR` | Backend | Private filesystem storage | Default uploads | `../private-data/uploads` | Absolute durable private path with restricted ACLs/backups | No (configuration/identity) |
| `MAX_FILE_SIZE` | Backend | Upload bytes | Default 5242880 | `5242880` | Coordinate with proxy body limits; validate deployment input | No (configuration/identity) |
| `RATE_LIMIT_WINDOW_SECONDS` | Backend | Auth limiter window | Default 900 | `900` | Single-process counters; add shared/upstream controls before scaling | No (configuration/identity) |
| `RATE_LIMIT_AUTH_MAX` | Backend | Requests per auth bucket | Default 20 | `20` | Do not deploy elevated audit-test limits | No (configuration/identity) |
| `APP_URL` | Backend | Backend public origin | Default localhost:5000 | `http://localhost:5000` | Public API HTTPS origin | No (configuration/identity) |
| `TRUST_PROXY` | Backend | Trust one proxy hop | Default false | `false` | true only behind exactly one restricted proxy rewriting forwarded headers | No (configuration/identity) |
| `DIRECT_URL` | Backend | Migration/status connection | Required separately for restricted runtime; direct/session operator connection | `postgresql://MIGRATOR:PASSWORD@HOST:5432/DB` | Direct/session connection; consumed by production CLI wrappers | Yes |
| `RUNTIME_DATABASE_URL` | Operator/backend only | Explicit read-only candidate check; never falls back to DATABASE_URL | Optional, unset normally | `postgresql://RUNTIME_USER:PASSWORD@HOST:5432/DB?sslmode=require` | Private candidate login; verify role/ACL/RLS/model checks before cutover; no metadata access | Yes |
| `SEED_ADMIN_EMAIL` | Backend | First-admin identity | Optional provisioning group | `admin@example.invalid` | Unique admin; unset after bootstrap | No (configuration/identity) |
| `SEED_ADMIN_PASSWORD` | Backend | First-admin password | Optional provisioning group | `<strong-bootstrap-password>` | >=12 chars upper/lower/digit/symbol; protected and unset after use | Yes |
| `SEED_ADMIN_NAME` | Backend | Admin display name | Optional; Administrator default | `Administrator` | Seed does not overwrite existing admin | No (configuration/identity) |
| `CLIENT_TEMPLATE_DIR` | Backend | Private original DOCX override | Optional | `../Agreements_for_website` | Preserve all twelve hashes/mappings | No (configuration/identity) |
| `CHROMIUM_EXECUTABLE_PATH` | Backend | Managed browser override | Optional | `<absolute-browser-path>` | Otherwise install backend Playwright Chromium revision | No (configuration/identity) |
| `LIBREOFFICE_PATH` | Backend | Converter binary override | Optional | `<absolute-soffice-path>` | soffice.com on Windows, soffice on Linux; service-account access | No (configuration/identity) |
| `TEST_DATABASE_URL` | Tests only | Destructive integration-test DB | Test execution only | `postgresql://postgres@127.0.0.1:55450/application_test` | Loopback named test database only; never client services | Yes |
| `TEST_FIXTURE_DATABASE_URL` | Tests only | Privileged fixture setup/cleanup while source services use the actual restricted login | Optional, explicit opt-in only | `postgresql://postgres@127.0.0.1:55451/application_test?connection_limit=3` | Same verified loopback test endpoint/database/query as TEST_DATABASE_URL; never client credentials or a production fallback | Yes |
| `TEST_UPLOAD_DIR` | Tests only | Isolated test files | Optional tests only | `../.verify/production-readiness/test-uploads` | Do not use genuine upload storage | No (configuration/identity) |
| `ALLOW_TEST_DB_RESET` | Tests only | Removed destructive bypass | Ignored/forced false in tests | `false` | Does not bypass the isolated TEST_DATABASE_URL guard | No (configuration/identity) |
| `VITE_API_BASE_URL` | Frontend public | Public browser API URL | Default /api/v1 | `/api/v1` | Build-time public URL; same-origin proxy preferred | No (configuration/identity) |
| `API_PROXY_TARGET` | Frontend dev server | Vite dev API proxy | Dev only, default 127.0.0.1:5000 | `http://127.0.0.1:5000` | No effect on built frontend; use production reverse proxy | No (configuration/identity) |

Only explicitly public VITE_API_BASE_URL is read as browser configuration. Never prefix server secrets with VITE_. DIRECT_URL is used by CLI wrappers, not runtime Prisma. OS-provided PATH, TEMP/TMP and SystemRoot must resolve installed tools/fonts and private writable temporary storage. SAL_DISABLE_OPENCL and SAL_DISABLESKIA are set internally by the renderer. Numeric settings need valid positive values; retain checked defaults unless a deployment change is reviewed.

Database hardening transition: preserve the existing working DATABASE_URL during staged migration/provisioning, then switch only after privileged db:check-migrations and candidate/runtime verification. DIRECT_URL stays privileged and is consumed by operator migration/check commands, never by request handling. db:check-runtime uses only explicit RUNTIME_DATABASE_URL; runtime cannot query Prisma history. Keep privileged deployment secrets outside the runtime service environment when possible. Never put these URLs in frontend VITE configuration. See SUPABASE_SECURITY_DEPLOYMENT_GUIDE.md for provisioning, TLS, secret handling and rollback.
