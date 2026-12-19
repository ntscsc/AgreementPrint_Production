import prisma from '../config/database';
import { AppError, NotFoundError } from '../utils/AppError';
import { documentService, toPublicDocument } from './document.service';
import { fromPaise } from './pricing-configuration.service';

export async function getCustomizedRequest(id: string) {
  const a = await prisma.agreement.findUnique({
    where: { id },
    include: {
      agreementType: true,
      customer: { select: { fullName: true } },
      order: {
        select: {
          id: true,
          status: true,
          paidAt: true,
          payments: { select: { razorpayOrderId: true, status: true, amount: true } },
        },
      },
      customizedDetails: { include: { sourceDocument: true } },
    },
  });
  if (!a || a.agreementType.code !== 'CUSTOMIZED_LEGAL' || a.status === 'DRAFT')
    throw new NotFoundError('Submitted customized request not found');
  const details = a.customizedDetails;
  const revisions = await prisma.activityLog.findMany({
    where: { entityId: id, action: 'QUOTATION_PUBLISHED' },
    select: { metadata: true, createdAt: true, actorId: true },
    orderBy: { createdAt: 'desc' },
  });
  const admin = details?.quotationAdminId
    ? await prisma.admin.findUnique({
        where: { id: details.quotationAdminId },
        select: { fullName: true },
      })
    : null;
  return {
    ...a,
    customizedDetails: details
      ? {
          ...details,
          sourceDocument:
            details.sourceDocument &&
            validSourceAssociation(a.id, a.order?.id, details.sourceDocument)
              ? toPublicDocument(details.sourceDocument)
              : null,
          sourceDocumentError: !details.sourceDocument
            ? 'The submitted source document is missing. Contact support; no replacement file will be generated.'
            : !validSourceAssociation(a.id, a.order?.id, details.sourceDocument)
              ? 'The source document association is invalid. Contact support before downloading.'
              : null,
        }
      : null,
    revisions,
    quotationAdmin: admin?.fullName ?? null,
    displayStatus:
      a.order?.paidAt && a.order.payments.some((payment) => payment.status === 'COMPLETED')
        ? a.order.status
        : a.order?.payments.some((payment) => !!payment.razorpayOrderId)
          ? 'AWAITING_PAYMENT'
          : details?.reviewStatus || 'HISTORICAL_RECORD',
    legacyRecord: a.status !== 'SUBMITTED' || !a.submittedAt || !details?.reviewStatus,
    paymentLocked:
      !!a.order?.paidAt ||
      !!a.order?.payments.some(
        (payment) => payment.razorpayOrderId || ['COMPLETED', 'REFUNDED'].includes(payment.status),
      ),
  };
}

export async function publishQuotation(
  id: string,
  adminId: string,
  input: { expectedVersion: number; amountPaise: number; notes?: string; contacted: true },
) {
  if (
    !Number.isSafeInteger(input.amountPaise) ||
    input.amountPaise <= 0 ||
    input.amountPaise > 999999999 ||
    input.contacted !== true
  )
    throw new AppError(
      'Confirm customer contact and enter a positive price with at most two decimal places.',
      400,
      'INVALID_QUOTATION',
    );
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM agreements WHERE id = ${id} FOR UPDATE`;
    const a = await tx.agreement.findUnique({
      where: { id },
      include: {
        agreementType: true,
        customizedDetails: true,
        order: { include: { payments: true } },
      },
    });
    if (!a || a.agreementType.code !== 'CUSTOMIZED_LEGAL' || a.status === 'DRAFT')
      throw new NotFoundError('Submitted customized request not found');
    if (
      a.order &&
      (a.order.paidAt ||
        a.order.payments.some(
          (p) => p.razorpayOrderId || ['COMPLETED', 'REFUNDED'].includes(p.status),
        ))
    )
      throw new AppError(
        'This request has a recorded payment or an existing Razorpay order. Use Check Payment Status below; resume its saved checkout if the gateway order is still payable. A failed or dismissed attempt does not cancel that order.',
        409,
        'QUOTATION_LOCKED',
      );
    if (a.status !== 'SUBMITTED')
      throw new AppError(
        'This historical agreement is not a submitted quotation request. Review its lifecycle history before reopening; no payment or quotation was altered.',
        409,
        'LEGACY_REQUEST_REVIEW_REQUIRED',
      );
    if (a.order && a.order.status !== 'PENDING_PAYMENT')
      throw new AppError(
        'This legacy local order is not awaiting payment. Review its order/status history before reopening; no payment or quotation has been altered.',
        409,
        'LEGACY_ORDER_REVIEW_REQUIRED',
      );
    const d = a.customizedDetails;
    if (!d?.contactMobile)
      throw new AppError(
        'The customer must provide request contact details before a quotation can be published.',
        409,
        'CONTACT_REQUIRED',
      );
    if (d.quotationVersion !== input.expectedVersion)
      throw new AppError(
        'Quotation changed. Reload before publishing.',
        409,
        'QUOTATION_VERSION_CONFLICT',
      );
    const amount = fromPaise(input.amountPaise);
    const updated = await tx.customizedAgreementDetails.update({
      where: { agreementId: id },
      data: {
        quotationAmount: amount,
        quotationVersion: { increment: 1 },
        quotationNotes: input.notes || null,
        quotationPublishedAt: new Date(),
        quotationAdminId: adminId,
        reviewStatus: 'QUOTATION_AVAILABLE',
      },
    });
    await tx.activityLog.create({
      data: {
        actorType: 'ADMIN',
        actorId: adminId,
        action: 'QUOTATION_PUBLISHED',
        entityType: 'AGREEMENT',
        entityId: id,
        metadata: {
          previousAmount: d.quotationAmount?.toFixed(2) ?? null,
          amount: amount.toFixed(2),
          version: updated.quotationVersion,
          contacted: input.contacted,
          notes: input.notes ?? null,
        },
      },
    });
    await tx.notification.create({
      data: {
        customerId: a.customerId,
        channel: 'IN_APP',
        event: 'QUOTATION_AVAILABLE',
        title: 'Customized agreement quotation available',
        message: `Your quotation for ${a.referenceNumber} is ₹${amount.toFixed(2)}, excluding courier. Review the latest quotation before paying.`,
        status: 'SENT',
        sentAt: new Date(),
        metadata: { agreementId: id, quotationVersion: updated.quotationVersion },
      },
    });
    return updated;
  });
}

function validSourceAssociation(
  agreementId: string,
  orderId: string | undefined,
  document: {
    agreementId: string | null;
    orderId: string | null;
    documentType: string;
    status: string;
  },
): boolean {
  return (
    document.agreementId === agreementId &&
    (!document.orderId || document.orderId === orderId) &&
    document.documentType === 'CUSTOMIZED_SOURCE' &&
    document.status === 'ACTIVE'
  );
}
export async function getCustomizedRequestSource(id: string) {
  const a = await prisma.agreement.findUnique({
    where: { id },
    include: {
      agreementType: true,
      order: { select: { id: true } },
      customizedDetails: { include: { sourceDocument: true } },
    },
  });
  if (!a || a.agreementType.code !== 'CUSTOMIZED_LEGAL' || a.status === 'DRAFT')
    throw new NotFoundError('Submitted customized request not found');
  const doc = a.customizedDetails?.sourceDocument;
  if (!doc)
    throw new AppError(
      'The original submitted document is missing. Contact support; no replacement document is available.',
      404,
      'SOURCE_DOCUMENT_MISSING',
    );
  if (!validSourceAssociation(id, a.order?.id, doc))
    throw new AppError(
      'The source document is not associated with this request. Contact support.',
      409,
      'SOURCE_DOCUMENT_ASSOCIATION_INVALID',
    );
  return documentService.getForAdmin(doc.id);
}
