import { assertShopLeaseLanguage } from '../config/shop-lease';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import { populateAgreement } from '../../renderer/populate-docx.cjs';
import { AppError, NotFoundError } from '../utils/AppError';
import logger from '../utils/logger';
import { AgreementFull } from './agreement-lifecycle.service';
import {
  agreementDetails,
  agreementWordParticulars,
  buildClientReplacements,
  Replacement,
  resolveClientTemplate,
  templateDirectory,
} from './client-template.service';
import { documentService, toPublicDocument } from './document.service';
import { paidOrderWhere } from './paid-order';

const wordType = 'GENERATED_AGREEMENT_WORD' as const;
const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface WordPlan {
  revision: 1;
  file: string;
  sha256: string;
  stampValue: number;
  replacements: Replacement[];
  customRules: string[];
  splitClauseAfter?: string;
}

/** Capture the selected source and the exact confirmed replacement values before payment. */
export async function freezeAgreementWord(agreement: AgreementFull, stampValue: number | null) {
  if (agreement.agreementType.code === 'CUSTOMIZED_LEGAL') return undefined;
  const details = agreementDetails(agreement);
  if (agreement.agreementType.code === 'SHOP_LEASE')
    assertShopLeaseLanguage(details.agreementLanguage as string | null);
  // Pre-existing completed agreements retain their historical workflow.
  if (!details.wordParticulars) return undefined;
  const selected = await resolveClientTemplate(
    agreement.agreementType.code,
    details.agreementLanguage as string,
    stampValue,
  );
  const plan: WordPlan = {
    revision: 1,
    file: selected.template.file,
    sha256: selected.template.sha256,
    stampValue: selected.template.stampValue,
    replacements: buildClientReplacements(selected.template, details),
    customRules: agreementWordParticulars(details).customRules ?? [],
    ...(selected.template.splitClauseAfter
      ? { splitClauseAfter: selected.template.splitClauseAfter }
      : {}),
  };
  return plan as unknown as Prisma.InputJsonValue;
}

const eligible = {
  ...paidOrderWhere,
  status: { not: 'CANCELLED' },
} satisfies Prisma.OrderWhereInput;
const activeWord = (orderId: string) => ({
  orderId,
  documentType: wordType,
  status: 'ACTIVE' as const,
});

export async function generatePaidWord(orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, ...eligible },
    select: {
      id: true,
      agreementId: true,
      agreementWordPlan: true,
      stampPaperValue: true,
      agreement: { select: { referenceNumber: true } },
    },
  });
  if (!order) throw new NotFoundError('Paid agreement order not found');
  const existing = await prisma.document.findFirst({ where: activeWord(orderId) });
  if (existing) return toPublicDocument(existing);
  if (!order.agreementWordPlan)
    throw new AppError(
      'This order has no saved Word document plan. Use its existing documents.',
      409,
      'WORD_PLAN_UNAVAILABLE',
    );

  let stage = 'template';
  try {
    const plan = order.agreementWordPlan as unknown as WordPlan;
    if (
      plan.revision !== 1 ||
      plan.stampValue !== order.stampPaperValue ||
      path.basename(plan.file) !== plan.file ||
      !plan.file.endsWith('.docx')
    ) {
      throw new Error('Unexpected saved Word document version');
    }
    const bytes = await fs.readFile(path.join(templateDirectory(), plan.file));
    if (createHash('sha256').update(bytes).digest('hex') !== plan.sha256)
      throw new Error('The saved Word template version is unavailable');
    stage = 'population';
    const { docx } = await populateAgreement(bytes, plan.replacements, {
      customRules: plan.customRules,
      splitClauseAfter: plan.splitClauseAfter,
      finalWordLayout: true,
    });
    const reference = order.agreement.referenceNumber.replace(/[^a-z0-9_-]/gi, '-');
    stage = 'storage';
    const result = await documentService.storeThenPersist(
      { buffer: docx, extension: '.docx' },
      (storagePath) =>
        prisma.$transaction(async (tx) => {
          stage = 'database';
          await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
          if (!(await tx.order.count({ where: { id: orderId, ...eligible } })))
            throw new NotFoundError('Paid agreement order not found');
          const saved = await tx.document.findFirst({ where: activeWord(orderId) });
          if (saved) return { document: saved, unusedStoragePath: storagePath };
          const document = await tx.document.create({
            data: {
              agreementId: order.agreementId,
              orderId,
              documentType: wordType,
              originalFilename: `${reference}.docx`,
              storagePath,
              mimeType: docxMime,
              fileSize: docx.length,
            },
          });
          await tx.order.update({ where: { id: orderId }, data: { agreementWordFailedAt: null } });
          return { document, unusedStoragePath: null };
        }),
    );
    if (result.unusedStoragePath) await documentService.removeStoredFile(result.unusedStoragePath);
    return toPublicDocument(result.document);
  } catch (error) {
    await prisma.order
      .updateMany({
        where: {
          id: orderId,
          ...eligible,
          documents: { none: { documentType: wordType, status: 'ACTIVE' } },
        },
        data: { agreementWordFailedAt: new Date() },
      })
      .catch(() => logger.error('Unable to record Word generation failure'));
    logger.error('Paid agreement Word generation failed', {
      orderId,
      stage,
      errorName: (error as Error).name,
      errorCode: (error as { code?: string }).code,
    });
    throw new AppError(
      'The Word document could not be generated. Retry from the paid order.',
      503,
      'WORD_GENERATION_FAILED',
    );
  }
}

let jobs = Promise.resolve();
const pending = new Set<string>();

/** Payment is already committed. An interrupted job can be retried by an admin. */
export function queuePaidWord(orderId: string) {
  if (pending.has(orderId)) return;
  pending.add(orderId);
  jobs = jobs.then(async () => {
    try {
      await generatePaidWord(orderId);
    } catch {
      // Failure is recorded separately from the payment. The admin can retry.
    } finally {
      pending.delete(orderId);
    }
  });
}
