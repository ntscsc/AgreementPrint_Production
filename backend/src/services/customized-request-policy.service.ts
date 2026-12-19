import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import { paidOrderWhere } from './paid-order';

export const INTERNAL_VERIFICATION_ACTION = 'INTERNAL_VERIFICATION_RECORD_CONFIRMED';
export const REQUEST_REVIEW_STAGES = ['AWAITING_REVIEW', 'UNDER_REVIEW', 'QUOTATION_AVAILABLE'];

/** Explicit, audited provenance only. Never exclude real customers by names/reference prefixes. */
export async function customizedRequestWhere(
  status?: string,
  scope: 'requests' | 'history' = 'requests',
): Promise<Prisma.AgreementWhereInput> {
  const confirmed = await prisma.activityLog.findMany({
    where: {
      action: INTERNAL_VERIFICATION_ACTION,
      entityType: 'AGREEMENT',
      entityId: { not: null },
    },
    select: { entityId: true },
  });
  const paid: Prisma.AgreementWhereInput = { order: { is: paidOrderWhere } };
  const activeAttempt: Prisma.AgreementWhereInput = {
    order: { is: { paidAt: null, payments: { some: { razorpayOrderId: { not: null } } } } },
  };
  const filter: Prisma.AgreementWhereInput[] = [];
  if (status === 'PAID') filter.push(paid);
  else if (status && ['PROCESSING', 'PRINTED', 'DISPATCHED', 'DELIVERED'].includes(status))
    filter.push(paid, { order: { is: { status: status as 'PROCESSING' } } });
  else if (status === 'AWAITING_PAYMENT') filter.push({ NOT: paid }, activeAttempt);
  else if (status)
    filter.push(
      { NOT: paid },
      { NOT: activeAttempt },
      { customizedDetails: { is: { reviewStatus: status } } },
    );
  const workflow: Prisma.AgreementWhereInput = {
    submittedAt: { not: null },
    status: 'SUBMITTED',
    customizedDetails: { is: { reviewStatus: { in: REQUEST_REVIEW_STAGES } } },
  };
  return {
    agreementType: { code: 'CUSTOMIZED_LEGAL' },
    status: { not: 'DRAFT' },
    customizedDetails: { isNot: null },
    ...(confirmed.length ? { id: { notIn: confirmed.map((row) => row.entityId!) } } : {}),
    AND: [scope === 'history' ? { NOT: workflow } : workflow, ...filter],
  };
}
