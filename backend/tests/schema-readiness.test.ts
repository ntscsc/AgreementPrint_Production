import { PrismaClient } from '@prisma/client';
import { assertSchemaReady } from '../src/config/schema-readiness';
import { readFileSync, readdirSync } from 'fs';
import { createHash } from 'crypto';
import path from 'path';

const directory = path.join(__dirname, '../prisma/migrations');
const history = readdirSync(directory)
  .filter((name) => /^\d/.test(name))
  .map((name) => ({
    migration_name: name,
    checksum: createHash('sha256')
      .update(readFileSync(path.join(directory, name, 'migration.sql')))
      .digest('hex'),
    finished_at: new Date(),
    rolled_back_at: null,
  }));
const mockClient = (rows = history) => {
  const query = jest
    .fn()
    .mockResolvedValueOnce([{ restricted_runtime: false }])
    .mockResolvedValueOnce(rows)
    .mockResolvedValue([]);
  return { client: { $queryRawUnsafe: query } as unknown as PrismaClient, query };
};
describe('Schema readiness', () => {
  it('rejects a missing migration before model queries', async () => {
    const { client, query } = mockClient(history.slice(0, -1));
    await expect(assertSchemaReady(client)).rejects.toThrow('pending');
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('rejects modified migration SQL', async () => {
    const { client } = mockClient(
      history.map((row, i) => (i ? row : { ...row, checksum: 'wrong' })),
    );
    await expect(assertSchemaReady(client)).rejects.toThrow('modified');
  });
  it('rejects an unfinished migration', async () => {
    const { client } = mockClient([
      ...history,
      { ...history[0], finished_at: null as unknown as Date },
    ]);
    await expect(assertSchemaReady(client)).rejects.toThrow('failed');
  });
  it('detects schema drift even when history is complete', async () => {
    const { client, query } = mockClient();
    query.mockRejectedValueOnce(new Error('missing column'));
    await expect(assertSchemaReady(client)).rejects.toThrow('missing column');
  });
  it('checks every model using read-only empty selects', async () => {
    const { client, query } = mockClient();
    await assertSchemaReady(client);
    expect(query.mock.calls.slice(2).every(([sql]) => /^SELECT .+ LIMIT 0$/.test(sql))).toBe(true);
    expect(
      query.mock.calls.some(
        ([sql]) => sql.includes('"senderName"') && sql.includes('"trackingUrl"'),
      ),
    ).toBe(true);
  });
});
