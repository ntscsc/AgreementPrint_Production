# Manual Supabase security deployment

**Local security implementation is verified; production activation remains HOLD pending the operator/client gates in this guide.** The updated implementation instructions approve backend-only authorizing policies. Both migrations and the dedicated runtime path have been tested only on isolated PostgreSQL. No client deployment, provisioning, credential rotation or dashboard change was performed by the agent. Execute these commands manually only after reviewing the final report/evidence, selecting the correct project, approving the maintenance window and completing backup/rehearsal.

Read the [implementation report](DATABASE_SECURITY_HARDENING_REPORT.md), existing [backup guide](DATABASE_AND_DOCUMENT_BACKUP_GUIDE.md), and [release checklist](FINAL_RELEASE_CHECKLIST.md). The owner path remains compatible for staging. Runtime uses only DATABASE_URL; migration deploy/status and the privileged checksum preflight use DIRECT_URL. Runtime has no table or column access to Prisma migration history.

## Review and backup first

Keep the Data API disabled; no dashboard change is needed for this implementation. Verify the selected project, database and operator identity privately. Inventory all public table/view/foreign-table/routine owners, SECURITY DEFINER and extension entry points, role inheritance, explicit column rights and owner-specific defaults using `DATABASE_SECURITY_VERIFICATION.sql`. The script is read-only, returns catalog metadata only, and does not select function bodies, passwords, JWTs or customer rows. A clean local simulation does not prove the remote catalog matches it.

Deploy both `20261214000000_database_security_hardening` and `20261215000000_runtime_role_authorization`, in order. The first expects 24 ordinary public application tables and no existing policies; the second expects the first migration's restrictive guards and no existing authorizers. The second revokes the first stage's four-column runtime metadata grant and limits admin UPDATE to login timestamps. Unexpected policies, role collisions or inherited API access cause failure. Inventory all other owners' routines/views and extension RPCs: the migration restricts only non-extension public routines/views owned by its executor. Review the scope with anyone operating platform integrations. In particular, PUBLIC database TEMP revocation can affect other roles; global defaults for this creator affect future functions outside public as well. Existing auth/storage/vault/internal objects are not altered. Do not add broad fallback grants to bypass a preflight failure.

Take an approved maintenance window, stop writes/queued work, record the deployed application version and the existing private DATABASE_URL/DIRECT_URL in the secret manager, and make a consistent database/private-upload backup. Use an encrypted restricted backup destination **outside the codebase and web root**. Ensure backups have an actual tested restore procedure. Database dumps contain personal/legal information and credentials stored as hashes or tokens; do not attach them to tickets or this report. Database dumps do not back up cluster login passwords, dashboard settings or filesystem uploads. Retain the read-only before catalog for ACL/default/owner recovery, and retain role attributes/memberships securely without password hashes.

Install PostgreSQL client tools compatible with the server. These PowerShell commands use interactive password prompts and placeholders; replace host/project/path privately. `PGSSLMODE=require` requires encryption; use `verify-full` with a trusted CA when supported by your deployed client configuration. Use the session pooler/direct connection, never transaction pooler port 6543, for Prisma migrations. Confirm custom login routing and any project-qualified username in the selected Supabase dashboard connection settings; do not guess the host or username format.

```powershell
Set-Location 'D:\Madhesh\Freelancing\Project AgreementPrint\Codebase'
$pgBin = 'C:\Program Files\PostgreSQL\17\bin'
$dbHost = '<SESSION_POOLER_OR_DIRECT_HOST>'
$migrationUser = '<PRIVILEGED_USERNAME_FROM_DASHBOARD>'
$backupRoot = '<EXISTING_ENCRYPTED_PRIVATE_BACKUP_DIRECTORY>'
$env:PGSSLMODE = 'require'

# Read-only catalog and interactive-password database backup.
& "$pgBin\psql.exe" -X -h $dbHost -p 5432 -U $migrationUser -d postgres -W -v ON_ERROR_STOP=1 -f '.\docs\production-readiness\DATABASE_SECURITY_VERIFICATION.sql' -o "$backupRoot\security-before.txt"
if ($LASTEXITCODE -ne 0) { throw 'Stop: catalog verification failed' }
& "$pgBin\pg_dump.exe" -h $dbHost -p 5432 -U $migrationUser -d postgres -W --format=custom --file="$backupRoot\before-security.dump"
if ($LASTEXITCODE -ne 0) { throw 'Stop: backup failed' }
& "$pgBin\pg_restore.exe" --list "$backupRoot\before-security.dump" > "$backupRoot\backup-manifest.txt"
if ($LASTEXITCODE -ne 0) { throw 'Stop: backup cannot be read' }
```

Inspecting the manifest is not a restore test. Restore to a separately verified empty rehearsal database with private restored upload storage using the existing backup guide. Do not aim pg_restore/clean/reset/test/seed commands at the client. Verify both old-migration upgrade and fresh installation in rehearsal, normal data integrity, owner/runtime permissions and native PDF workflows before continuing.

## Separate private connection variables

Backend-only environment shape, never frontend VITE variables:

```dotenv
# Keep existing working postgres DATABASE_URL during staging.
DATABASE_URL=postgresql://<CURRENT_BACKEND_USER>:<URL_ENCODED_PASSWORD>@<HOST>:5432/postgres?sslmode=require
# Privileged migration owner; never use this from request handling or a browser.
DIRECT_URL=postgresql://<MIGRATION_USER>:<URL_ENCODED_PASSWORD>@<HOST>:5432/postgres?sslmode=require
# Candidate check only; optional, remove after cutover verification.
RUNTIME_DATABASE_URL=postgresql://<DASHBOARD_SUPPORTED_RUNTIME_USERNAME>:<URL_ENCODED_PASSWORD>@<HOST>:5432/postgres?sslmode=require
```

Set the runtime username for `agreementprint_app` according to supported connection routing. Use a direct endpoint if the selected pooler cannot route this custom login, and verify target network support. For TLS identity validation, configure the appropriate trusted CA and supported verify-full connection mode. Keep a reviewed pool size; runtime transaction pooling requires separate Prisma compatibility verification. Password characters in URLs must be percent-encoded. Store URLs in an access-controlled service secret store; do not paste them into shell commands, chats, reports, SQL editor history or source control.

For an interactive operator shell, the following helper accepts a private URL without placing it in command history or echoing it. The process environment still contains the plaintext while needed; use a trusted operator session and clear it afterwards. Persistent service configuration must be updated through your private secret management mechanism.

```powershell
function Set-PrivateProcessVariable([string]$Name, [string]$Prompt) {
    $secretInput = Read-Host $Prompt -AsSecureString
    $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secretInput)
    try {
        [Environment]::SetEnvironmentVariable($Name, [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer), 'Process')
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
        $secretInput.Dispose()
    }
}
Set-PrivateProcessVariable 'DIRECT_URL' 'Privileged direct/session migration URL'
Set-PrivateProcessVariable 'DATABASE_URL' 'Existing working backend URL (keep during staging)'
```

## Deploy the reviewed migration manually

After reviewing final file hashes, passing the local release checks, completing backup/rehearsal and approving the client maintenance window:

```powershell
Set-Location 'D:\Madhesh\Freelancing\Project AgreementPrint\Codebase\backend'
npm ci
if ($LASTEXITCODE -ne 0) { throw 'Dependency install failed' }
npm run prisma:status
# For the reported client baseline, nine applied and the two security migrations pending is expected.
# Prisma status may exit nonzero for pending migrations: inspect the actual output.
# Stop for drift, failed history, connection errors or unexpected pending migrations.
npm run prisma:deploy
if ($LASTEXITCODE -ne 0) { throw 'Stop: migration failed; do not restart or retry blindly' }
npm run prisma:generate
if ($LASTEXITCODE -ne 0) { throw 'Client generation failed' }
npm run prisma:status
if ($LASTEXITCODE -ne 0) { throw 'Migration history is not current' }
npm run typecheck
if ($LASTEXITCODE -ne 0) { throw 'Typecheck failed' }
npm run lint
if ($LASTEXITCODE -ne 0) { throw 'Lint failed' }
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
npm run db:check-migrations
if ($LASTEXITCODE -ne 0) { throw 'Privileged migration checksum/history verification failed' }
& "$pgBin\psql.exe" -X -h $dbHost -p 5432 -U $migrationUser -d postgres -W -v ON_ERROR_STOP=1 -f '..\docs\production-readiness\DATABASE_SECURITY_VERIFICATION.sql' -o "$backupRoot\security-after.txt"
if ($LASTEXITCODE -ne 0) { throw 'Post-deployment verification failed' }
```

The production wrapper chooses DIRECT_URL independently of runtime DATABASE_URL. It runs only migrate status/deploy, not reset/dev/db push. Do not run automated tests or the seed against the client: reference data is already seeded. Do not rerun historic migrations or edit deployed checksums. Verify 24 enabled RLS flags, FORCE false, unchanged owners, no effective API table/column/sequence rights, restricted defaults and closed reviewed view/RPC paths. `service_role` BYPASSRLS does not itself supply missing table ACLs; no privileged platform role flags are changed. Review inventories of objects outside the migration scope separately.

## Provision and verify the candidate; cut over last

The provisioning script requires backend-only authorizers on all **23 application tables**, safe group attributes and zero runtime metadata privileges. It refuses an existing login rather than changing/resetting it. Do not bypass its checks with BYPASSRLS, ownership, postgres membership or PUBLIC/API policies. After both migrations and privileged verification pass, open interactive psql:

```powershell
& "$pgBin\psql.exe" -X -h $dbHost -p 5432 -U $migrationUser -d postgres -W -v ON_ERROR_STOP=1
```

Inside psql, from the backend directory:

```text
\i scripts/provision-runtime-role.sql
\password agreementprint_app
\q
```

The SQL creates a new LOGIN without any password literal, admin flags or ownership, grants only the `agreementprint_runtime` group, and pins search_path. Existing login names cause an explicit stop; do not automatically reset an existing account. `\password` prompts privately and avoids a password literal in SQL history. Confirm role creation/membership is permitted by your actual Supabase administrator. Do not execute a raw password-bearing ALTER ROLE statement in saved SQL.

Set only the candidate variable first, retaining the current DATABASE_URL:

```powershell
Set-PrivateProcessVariable 'RUNTIME_DATABASE_URL' 'Candidate runtime URL'
npm run db:check-runtime
if ($LASTEXITCODE -ne 0) { throw 'Do not switch DATABASE_URL: candidate verification failed' }
```

The candidate check runs a read-only transaction. It rejects elevated roles, extra inherited privileges, object ownership, database/schema DDL, **any metadata table/column access**, unexpected table/column operations or grant options, inaccessible model columns, missing/wrongly scoped authorizers and unused non-extension public routine/view privileges. It never reads migration history or uses DIRECT_URL; the separate privileged db:check-migrations command verifies all 11 source migration checksums and failed/unknown history. Candidate checks passed locally with both fallback URLs deliberately unavailable. Read-only checks do not prove all legitimate writes or per-customer isolation; complete runtime regressions passed locally, and approved deployment acceptance remains required.

Only after all gates, save the candidate as the service's DATABASE_URL privately (the interactive equivalent is `$env:DATABASE_URL = $env:RUNTIME_DATABASE_URL`), retain privileged DIRECT_URL in operator migration jobs only, restart the compiled service and verify liveness/readiness, customer/admin login and refresh, cross-customer denial, all agreement types, quotation/pricing, PDFs/previews/receipts, checkout/payment/webhook idempotency, courier/order/broker/commission/audit/notification behavior through approved acceptance procedures. Do not introduce fabricated customer records or real charges without client approval. Shared backend role access does not replace request-level ownership/role checks. Seeding/migrations/admin provisioning use the privileged operator path, not the runtime login.

Post-provision read-only verification through the actual runtime connection (use the runtime host/username supported by your selected endpoint):

```powershell
$runtimeDbHost = '<VERIFIED_RUNTIME_HOST>'
$runtimeUser = '<SUPPORTED_RUNTIME_LOGIN_USERNAME>'
& "$pgBin\psql.exe" -X -h $runtimeDbHost -p 5432 -U $runtimeUser -d postgres -W -v ON_ERROR_STOP=1 -f '..\docs\production-readiness\DATABASE_SECURITY_VERIFICATION.sql' -o "$backupRoot\security-runtime.txt"
if ($LASTEXITCODE -ne 0) { throw 'Runtime catalog verification failed' }
# After all acceptance gates, save this same candidate privately in the service secret store.
# Interactive foreground startup example; use the approved service manager for deployment.
$env:DATABASE_URL = $env:RUNTIME_DATABASE_URL
$env:NODE_ENV = 'production'
npm run start
```

From a second trusted shell after startup, or through the deployment health probes:

```powershell
$publicApiOrigin = '<HTTPS_API_ORIGIN>'
Invoke-RestMethod -Uri "$publicApiOrigin/api/v1/health"
Invoke-RestMethod -Uri "$publicApiOrigin/api/v1/health/ready"
```

A green readiness endpoint is not a substitute for the approved authorization, document, payment and provider acceptance procedures above. Do not run the automated test suite or seed on the client as an acceptance shortcut.

Remove temporary operator variables when finished:

```powershell
Remove-Item Env:DATABASE_URL, Env:DIRECT_URL, Env:RUNTIME_DATABASE_URL, Env:PGSSLMODE -ErrorAction SilentlyContinue
```

## Future migrations and release preflight

Defaults deny automatic runtime/API access. For each new application table, explicitly enable RLS, add only backend-scoped authorizers for the required operations, retain a restrictive nonmember guard, grant the reviewed operations/sequence USAGE and update the runtime checker operation map if the model is append-only or otherwise special. Do not grant migration-history access to satisfy startup. Existing and new creator roles each need reviewed global/schema defaults; a grant to one creator does not secure another creator's objects.

Ship the backend scripts/lib modules with dist, prisma/migrations, renderer and installed dependencies; a dist-only copy is insufficient for startup and operator checks.

Every release must run privileged status/deploy plus db:check-migrations, then candidate/runtime checks and appropriate isolated regression tests. Keep original migration files immutable. Owner startup still verifies history for compatibility; restricted startup verifies runtime permissions/schema and relies on privileged release preflight for history. Do not give a request handler an owner fallback connection.

## Recovery and rollback

If deployment fails, PostgreSQL transaction changes should roll back; Prisma may retain a failed migration history entry. Stop and inspect the private error and catalog as administrator. Resolve the cause before operator-reviewed `prisma migrate resolve --rolled-back <FAILED_MIGRATION_NAME>` and retry. Do not mark a partially applied migration successful, edit checksums or rerun blindly. Routine deploy/status commands above do not perform this recovery automatically.

After an operator has confirmed the transaction rolled back and reviewed the failed history entry, resolve using the privileged connection explicitly (never the restricted runtime):

```powershell
$previousRuntimeUrl = $env:DATABASE_URL
try {
    $env:DATABASE_URL = $env:DIRECT_URL
    # Choose ONLY the actual failed migration after inspecting history/rollback.
    $failedMigration = '<FAILED_MIGRATION_NAME>'
    if ($failedMigration -notin @('20261214000000_database_security_hardening', '20261215000000_runtime_role_authorization')) { throw 'Select the reviewed failed security migration' }
    npx prisma migrate resolve --rolled-back $failedMigration
    if ($LASTEXITCODE -ne 0) { throw 'Stop: migration history recovery failed' }
} finally {
    $env:DATABASE_URL = $previousRuntimeUrl
    Remove-Variable previousRuntimeUrl
    Remove-Variable failedMigration -ErrorAction SilentlyContinue
}
# Retry npm run prisma:deploy only after the underlying cause is corrected and reviewed.
```

If only the candidate runtime fails, restore the previously working DATABASE_URL from the secret manager and restart, leaving DIRECT_URL privileged and table RLS/ACL hardening intact. With FORCE off, the original table-owner path remains compatible. Reverting the application build does not automatically revert database ACLs or policies. Do not disable RLS or grant ALL to PUBLIC/anon/authenticated to recover service.

There is no automated security down-migration. Full security rollback of either/both additive migrations requires a separately reviewed exact ACL/default/policy restoration from the before snapshot, including database TEMP and creator defaults. Role removal requires ownership/dependency/membership inspection first; do not blindly DROP roles. Database/file restore is a last resort requiring explicit approval, a protected target, a consistent recovery point and reconciliation of writes since backup. Never restore an old dump over current customer data merely to undo ACL changes. Restore rehearsals must use isolated destinations.

## Credential rotation checklist

Treat previously exposed secrets as compromised even if the source scan is clean. Inventory all consumers, deploy updated secrets privately, verify replacement behavior, then revoke old values under an approved maintenance plan. Never log values or rely on a Git deletion to revoke a secret.

- **Client Supabase database password:** approved dashboard/provider rotation; update every migration/runtime/backup consumer, stop stale connections as appropriate, verify new sessions and revoke the old secret. Independent runtime password is provisioned/rotated interactively; never reuse the owner password.
- **Test database password:** rotate its separate credential, confirm the target is isolated and update CI/private test configuration; never reuse client credentials. Loopback trust fixtures used here do not prove remote credential rotation.
- **Google OAuth client secret:** rotate through the correct client project, update backend secret storage and verify real consent/callback/account linking; retire the old secret after transition.
- **Razorpay API key pair:** coordinate correct client account and test/live mode; replace server API credentials and public checkout key identity together, reconcile pending provider orders and verify capture handling. Do not test by charging a real customer without approval.
- **Razorpay webhook secret:** rotate independently of API keys, coordinate dashboard/backend activation so deliveries are not lost, preserve idempotency and reconcile/replay provider events through approved operations.
- **JWT access secret:** generate a unique strong random value, deploy across all backend workers; existing access tokens become invalid. Plan explicit customer/admin sign-in interruption.
- **JWT refresh secret:** rotate separately; review refresh-token revocation and OAuth state/callback timing. A signing-key change does not delete stored refresh rows or itself prove database-session revocation. Any database token cleanup needs separate approval.
- **Administrator credentials:** use an approved private password-change/provisioning process with bcrypt hashing and unique strong passwords, review active admins and sessions, and revoke compromised sessions under approval. The idempotent seed does not overwrite an existing administrator password and is not a password-reset procedure. No password reset was performed here.

Record only completion times/owners and secret-store references in the change record. Keep secrets out of browser bundles, process arguments, terminal transcripts, dumps shared with support, Git history and reports. Review remote history and CI/deployment logs separately; this audit had no remote Git history. Existing pre-live provider, host, advisory and load-test gates continue to apply.
