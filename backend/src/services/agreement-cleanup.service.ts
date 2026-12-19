import prisma from '../config/database';
import { getStorage } from '../storage';
import logger from '../utils/logger';

let running: Promise<void> | undefined;
export function cleanupDeletedAgreementFiles(): Promise<void> {
  if (running) return running;
  running = (async () => {
    const documents = await prisma.document.findMany({
      where: { status: 'DELETED', agreementId: null, orderId: null, storagePath: { not: '' } },
      orderBy: { updatedAt: 'asc' }, take: 25,
    });
    for (const document of documents) {
      try {
        if (await prisma.document.count({ where: { storagePath: document.storagePath, id: { not: document.id } } }))
          continue;
        await getStorage().delete(document.storagePath);
        await prisma.document.update({ where: { id: document.id }, data: { storagePath: '' } });
      } catch {
        await prisma.document.update({ where: { id: document.id }, data: { updatedAt: new Date() } }).catch(() => {});
        logger.warn('Agreement storage cleanup will be retried', { documentId: document.id });
      }
    }
  })().catch(() => { logger.warn('Agreement cleanup queue unavailable. Cleanup will be retried.'); })
    .finally(() => { running = undefined; });
  return running;
}

export function startAgreementCleanup() {
  void cleanupDeletedAgreementFiles();
  const timer = setInterval(() => { void cleanupDeletedAgreementFiles(); }, 60000);
  timer.unref();
  return () => clearInterval(timer);
}
