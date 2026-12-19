import { AppError, NotFoundError } from '../utils/AppError';
import { cleanupDeletedAgreementFiles } from './agreement-cleanup.service';
import { customerOrderStateSelect, resolveAgreementOrder } from './paid-order';
/**
 * Type-independent customer agreement operations: history, progress, validation.
 */

import { AgreementStatus, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { agreementLifecycle, AgreementFull } from './agreement-lifecycle.service';
import { toPublicDocument } from './document.service';

/** Customer-safe agreement view (no storage paths, no internal broker data). */
export const toCustomerAgreement = (a: AgreementFull) =>
  resolveAgreementOrder({
    id: a.id,
    referenceNumber: a.referenceNumber,
    status: a.status,
    agreementType: { code: a.agreementType.code, name: a.agreementType.name },
    stampPaper: a.stampPaperOption
      ? {
          code: a.stampPaperOption.code,
          label: a.stampPaperOption.label,
          stampValue: a.stampPaperOption.stampValue,
        }
      : null,
    referral: a.broker ? { agentCode: a.broker.agentCode, brokerName: a.broker.name } : null,
    template: a.template,
    order: a.order,
    houseRentalDetails: a.houseRentalDetails,
    leaseDetails: a.leaseDetails,
    shopRentalDetails: a.shopRentalDetails,
    shopLeaseDetails: a.shopLeaseDetails,
    customizedDetails: a.customizedDetails
      ? {
          id: a.customizedDetails.id,
          description: a.customizedDetails.description,
          contactMobile: a.customizedDetails.contactMobile,
          contactEmail: a.customizedDetails.contactEmail,
          reviewStatus: a.customizedDetails.reviewStatus,
          quotationAmount: a.customizedDetails.quotationAmount,
          quotationVersion: a.customizedDetails.quotationVersion,
          quotationNotes: a.customizedDetails.quotationNotes,
          quotationPublishedAt: a.customizedDetails.quotationPublishedAt,
          sourceDocument: a.customizedDetails.sourceDocument
            ? toPublicDocument(a.customizedDetails.sourceDocument)
            : null,
        }
      : null,
    submittedAt: a.submittedAt,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  });

export class AgreementService {
  async list(
    customerId: string,
    filter: { status?: AgreementStatus; type?: string; skip: number; take: number },
  ) {
    const where: Prisma.AgreementWhereInput = {
      customerId,
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.type ? { agreementType: { code: filter.type } } : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.agreement.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
        select: {
          id: true,
          referenceNumber: true,
          status: true,
          stampPaperValue: true,
          submittedAt: true,
          createdAt: true,
          updatedAt: true,
          agreementType: { select: { code: true, name: true } },
          order: { select: customerOrderStateSelect },
          documents: { select: { documentType: true, orderId: true } },
          customizedDetails: {
            select: { reviewStatus: true, quotationAmount: true, quotationVersion: true },
          },
        },
      }),
      prisma.agreement.count({ where }),
    ]);
    return { items: items.map(({ documents, ...item }) => ({ ...resolveAgreementOrder(item), canDelete: !item.order && documents.every((doc) => doc.documentType === 'CUSTOMIZED_SOURCE' && !doc.orderId) })), total };
  }

  async delete(agreementId: string, customerId: string) {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${agreementId} AND "customerId" = ${customerId} FOR UPDATE`;
      const agreement = await tx.agreement.findFirst({
        where: { id: agreementId, customerId },
        include: { order: true, documents: { include: { customizedAgreementSource: true } } },
      });
      if (!agreement) throw new NotFoundError('Agreement not found');
      if (agreement.order)
        throw new AppError('This agreement has an order or payment record and cannot safely be deleted.', 409, 'AGREEMENT_DELETE_PROTECTED');
      if (agreement.documents.some((doc) => doc.orderId || doc.documentType !== 'CUSTOMIZED_SOURCE' ||
          (doc.customizedAgreementSource && doc.customizedAgreementSource.agreementId !== agreementId)))
        throw new AppError('This agreement has protected or shared documents and cannot safely be deleted.', 409, 'AGREEMENT_DELETE_PROTECTED');
      for (const doc of agreement.documents) {
        if (await tx.document.count({ where: { storagePath: doc.storagePath, id: { not: doc.id } } }))
          throw new AppError('This agreement has a shared document and cannot safely be deleted.', 409, 'AGREEMENT_DELETE_PROTECTED');
      }
      // Detached DELETED records are a durable storage cleanup queue.
      await tx.document.updateMany({ where: { agreementId }, data: { agreementId: null, status: 'DELETED' } });
      await tx.agreement.delete({ where: { id: agreementId } });
      await tx.activityLog.create({ data: {
        actorType: 'CUSTOMER', actorId: customerId, action: 'AGREEMENT_DELETED',
        entityType: 'AGREEMENT', entityId: agreementId,
      } });
    });
    await cleanupDeletedAgreementFiles();
  }

  async get(agreementId: string, customerId: string) {
    return toCustomerAgreement(await agreementLifecycle.loadOwned(agreementId, customerId));
  }

  /** Dry-run completion validation with structured errors. Does not change state. */
  async validate(agreementId: string, customerId: string) {
    const agreement = await agreementLifecycle.loadOwned(agreementId, customerId);
    const errors = await agreementLifecycle.validate(agreement);
    return { agreementId, status: agreement.status, valid: errors.length === 0, errors };
  }
}

export const agreementService = new AgreementService();
