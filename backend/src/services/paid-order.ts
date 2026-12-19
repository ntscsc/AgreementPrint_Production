import { Prisma } from '@prisma/client';

export const paidOrderWhere = {
  paidAt: { not: null },
  payments: { some: { status: 'COMPLETED' } },
} satisfies Prisma.OrderWhereInput;

export const customerOrderStateSelect = {
  id: true,
  orderNumber: true,
  status: true,
  totalAmount: true,
  _count: { select: { payments: { where: { razorpayOrderId: { not: null } } } } },
  paidAt: true,
  payments: { where: { status: 'COMPLETED' }, select: { id: true } },
} satisfies Prisma.OrderSelect;

export const resolveAgreementOrder = <
  T extends {
    status: string;
    order: { id: string; status: string; paidAt: Date | null; payments: { id: string }[] } | null;
  },
>(
  agreement: T,
) => {
  const paid = !!agreement.order?.paidAt && !!agreement.order.payments.length;
  const details = (
    agreement as T & {
      customizedDetails?: {
        reviewStatus?: string | null;
        quotationAmount?: Prisma.Decimal | null;
      } | null;
    }
  ).customizedDetails;
  const attempts = (agreement.order as { _count?: { payments: number } } | null)?._count?.payments;
  return {
    ...agreement,
    displayStatus: paid
      ? agreement.order!.status
      : attempts
        ? 'AWAITING_PAYMENT'
        : details && agreement.status !== 'DRAFT'
          ? details.reviewStatus || 'AWAITING_REVIEW'
          : agreement.status,
    isPaid: paid,
    checkoutAllowed: !paid && (!details || !!details.quotationAmount),
    order: agreement.order ? { ...agreement.order, payments: undefined } : null,
  };
};
