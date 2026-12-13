# Coordinated backup and recovery

A PostgreSQL dump alone is **not** a complete application backup. Document.storagePath points to private local files. Original templates and their pinned mapping are separate release assets. Connecting Supabase PostgreSQL does not back up the current upload directory into Supabase Storage.

## Backup

1. Pause application writes, uploads and fulfillment changes while taking the recovery point. For a low-downtime approach, obtain a reviewed consistency design; unrelated live DB/files copies are not automatically consistent.
2. Record UTC time, release identifier, migration checksums, UPLOAD_DIR and template hashes without credentials. Protect configuration/secret backups separately. Confirm destination capacity and off-host encryption.
3. Use compatible PostgreSQL client tools and the provider-approved direct/session connection. Keep credentials in a secret-injected environment or restricted PGPASSFILE/service file. In a POSIX administrative shell, with BACKUP_DATABASE_URL and BACKUP_DIRECTORY set privately:

```sh
pg_dump --dbname="$BACKUP_DATABASE_URL" --format=custom --no-owner --no-acl --file="$BACKUP_DIRECTORY/application.dump"
pg_restore --list "$BACKUP_DIRECTORY/application.dump"
```

On Windows use installed pg_dump.exe/pg_restore.exe with equivalent arguments and a protected credentials file. Do not paste expanded credential-bearing commands into tickets/logs. Supabase backup/PITR availability and retention depend on the chosen client plan; verify its entitlement and restore procedure.

4. While writes remain paused, copy the complete private UPLOAD_DIR, preserving storage filenames and exact bytes. Create a SHA-256 manifest. Back up approved templates, config/client-template-map.json, renderer/specimens and the compiled release. Preserve restrictive ACLs. Keep an encrypted off-host copy; same-disk copies do not cover disk loss.
5. Reconcile retained DB document keys, file sizes and hashes with the copied files. Investigate missing files/orphans. Do not delete uncertain files or genuine records as a cleanup shortcut. Resume writes only after the coordinated recovery point is complete.

## Restore drill

Restore first into an empty isolated database and a separate private directory. Never restore over an active client database casually:

```sh
pg_restore --dbname="$RESTORE_DATABASE_URL" --no-owner --no-acl --exit-on-error "$BACKUP_DIRECTORY/application.dump"
```

Do not add --clean against genuine data without an approved recovery decision. Reapply reviewed provider ownership/grants where needed. Restore the **matching** private files, release/templates and permissions, then configure the recovered UPLOAD_DIR. Verify migration history/checksums, readiness, record counts, document keys/lengths/SHA-256 hashes, several authorized original downloads, customer/admin access restrictions, logins and rendering. Verify uploads through an isolated environment; do not insert casual synthetic records into restored client data.

Before re-enabling payments, compare captured gateway transactions with restored local records. Restoring an older payment table can lose later captures. Replay signed events/reconcile safely; do not issue replacement charges or duplicate broker payouts. Record recovery-point gaps and obtain a recovery decision for genuine post-backup writes.

## Retention and operational ownership

Agree retention, encryption/key recovery, recovery point/time objectives, restore-drill frequency and disposal requirements with the client. No automatic genuine-record/document deletion or invented legal retention period was introduced. Monitor disk/temp capacity and backup completion/age. Prisma migrations have no tested automatic downgrade path; keep DB and files snapshots before releases.

The audit executed a separate local synthetic database-and-files restore. Exact counts and hash comparisons are in TEST_EVIDENCE/backup-restore-results.json. This is not verification of the client's Supabase backup/PITR plan. The private source snapshot under .verify may retain historical example secrets; exclude it from deployment and public evidence.
