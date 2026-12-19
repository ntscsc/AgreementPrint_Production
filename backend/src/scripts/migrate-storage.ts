/** Operator-only copy tool. Defaults to dry run; never changes DB rows or local files. */
import { createHash } from 'crypto';
import config from '../config/env';
import prisma from '../config/database';
import { LocalStorageProvider } from '../storage/local-storage.provider';
import { SupabaseStorageProvider } from '../storage/supabase-storage.provider';

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  if (!config.storage.url || !config.storage.secret)
    throw new Error('Configure server storage credentials');
  const local = new LocalStorageProvider(config.upload.dir);
  const remote = new SupabaseStorageProvider(
    config.storage.url,
    config.storage.secret,
    config.storage.bucket,
  );
  const hash = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');
  let cursor: string | undefined;
  let verified = 0;
  do {
    const documents = await prisma.document.findMany({
      take: 100,
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!documents.length) break;
    for (const doc of documents) {
      const bytes = await local.readBuffer(doc.storagePath);
      if (bytes.length !== doc.fileSize || bytes.length > 10485760)
        throw new Error('Document size mismatch or bucket limit exceeded');
      if (apply) {
        if (!(await remote.exists(doc.storagePath))) await remote.save(doc.storagePath, bytes);
        if (hash(await remote.readBuffer(doc.storagePath)) !== hash(bytes))
          throw new Error('Remote document checksum mismatch');
      }
      verified += 1;
    }
    cursor = documents[documents.length - 1].id;
  } while (cursor);
  console.log(
    JSON.stringify({
      mode: apply ? 'copy-and-verify' : 'local-dry-run',
      documentsVerified: verified,
      localFilesDeleted: false,
      databaseModified: false,
    }),
  );
}
main()
  .catch(() => {
    console.error(
      'Storage migration stopped. Check credentials, local documents, metadata and bucket limits. No source files were removed.',
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
