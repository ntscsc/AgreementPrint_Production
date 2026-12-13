const { readdirSync, readFileSync } = require('fs');
const path = require('path');
const { createHash } = require('crypto');
async function checkMigrationHistory(db) {
  const directory = path.resolve(__dirname, '../../prisma/migrations');
  const applied = await db.$queryRawUnsafe(
    'SELECT migration_name, checksum, finished_at, rolled_back_at FROM public."_prisma_migrations"'
  );
  const names = readdirSync(directory)
    .filter((name) => /^\d/.test(name))
    .sort();
  for (const name of names) {
    const checksum = createHash('sha256')
      .update(readFileSync(path.join(directory, name, 'migration.sql')))
      .digest('hex');
    const history = applied.filter((row) => row.migration_name === name && !row.rolled_back_at);
    if (
      history.some((row) => !row.finished_at) ||
      !history.some((row) => row.finished_at && row.checksum === checksum)
    )
      throw new Error(
        'Database migrations are pending, failed, or modified (' +
          name +
          '). Review prisma:status, back up the database, deploy reviewed migrations and regenerate the client.'
      );
  }
  if (
    applied.some(
      (row) => !row.rolled_back_at && (!row.finished_at || !names.includes(row.migration_name))
    )
  )
    throw new Error(
      'Database has failed or unknown migration history; review the release before deployment'
    );
  return {
    status: 'PASS',
    readOnly: true,
    migrationHistoryVerified: true,
    migrations: names.length,
  };
}
module.exports = { checkMigrationHistory };
