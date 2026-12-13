import { randomUUID } from 'crypto';
import { Prisma, RentReceiptBatch } from '@prisma/client';
import prisma from '../config/database';
import { AppError, NotFoundError } from '../utils/AppError';
import { decimal, paise, periods, ReceiptInput, ReceiptSnapshot } from './rent-receipt.domain';
import { rentReceiptPdf } from './rent-receipt-pdf.service';

const summarySelect = {
  id: true,
  createdAt: true,
  startDate: true,
  endDate: true,
  tenantName: true,
  monthlyRent: true,
  totalPaid: true,
  receiptCount: true,
} as const;
export async function eligibleAgreements(customerId: string) {
  const agreements = await prisma.agreement.findMany({
    where: { customerId, agreementType: { code: { in: ['HOUSE_RENTAL', 'SHOP_RENTAL'] } } },
    include: { houseRentalDetails: true, shopRentalDetails: true },
    orderBy: { createdAt: 'desc' },
  });
  return agreements.flatMap((a) => {
    const d = a.houseRentalDetails || a.shopRentalDetails;
    if (!d?.tenantName || !d.landlordName || !d.monthlyRent?.greaterThan(0)) return [];
    const address = a.houseRentalDetails?.propertyAddress || a.shopRentalDetails?.shopAddress;
    if (!address) return [];
    return [
      {
        id: a.id,
        referenceNumber: a.referenceNumber,
        tenantName: d.tenantName,
        tenantMobile: d.tenantContact || '',
        ownerName: d.landlordName,
        ownerMobile: d.landlordContact || '',
        ownerAddress: d.ownerAddress || '',
        propertyAddress: address,
        monthlyRent: d.monthlyRent.toFixed(2),
      },
    ];
  });
}
export async function ownedBatch(customerId: string, id: string) {
  const batch = await prisma.rentReceiptBatch.findFirst({ where: { id, customerId } });
  if (!batch) throw new NotFoundError('Rent receipt batch not found');
  if (batch.templateVersion !== 1)
    throw new AppError('Unsupported receipt template version', 503, 'TEMPLATE_UNAVAILABLE');
  return batch;
}
export const snapshotOf = (batch: RentReceiptBatch) => batch.snapshot as unknown as ReceiptSnapshot;
export async function createReceiptBatch(customerId: string, input: ReceiptInput) {
  const existing = await prisma.rentReceiptBatch.findUnique({
    where: { customerId_requestKey: { customerId, requestKey: input.requestKey } },
  });
  if (existing) return existing;
  if (
    input.agreementId &&
    !(await eligibleAgreements(customerId)).some((a) => a.id === input.agreementId)
  )
    throw new NotFoundError('Eligible rental agreement not found');
  const id = randomUUID();
  const { payments, requestKey, ...details } = input;
  delete details.agreementId;
  const months = periods(input.startDate, input.endDate);
  const receipts = payments
    .filter((p) => p.confirmed)
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((p) => ({
      ...p,
      amount: decimal(paise(p.amount)),
      ...months.find((m) => m.month === p.month)!,
      reference: `RR-${p.month.replace('-', '')}-${id.replace(/-/g, '').toUpperCase()}`,
    }));
  const snapshot: ReceiptSnapshot = { ...details, receipts };
  // A failed renderer cannot create a misleading successful history entry.
  await rentReceiptPdf(snapshot);
  try {
    return await prisma.rentReceiptBatch.create({
      data: {
        id,
        customerId,
        requestKey,
        tenantName: input.tenantName,
        startDate: input.startDate,
        endDate: input.endDate,
        monthlyRent: input.monthlyRent,
        totalPaid: decimal(receipts.reduce((sum, r) => sum + paise(r.amount), 0)),
        receiptCount: receipts.length,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      return prisma.rentReceiptBatch.findUniqueOrThrow({
        where: { customerId_requestKey: { customerId, requestKey } },
      });
    throw error;
  }
}
export async function receiptHistory(customerId: string, page: number) {
  const where = { customerId };
  const [batches, total] = await prisma.$transaction([
    prisma.rentReceiptBatch.findMany({
      where,
      select: summarySelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * 10,
      take: 10,
    }),
    prisma.rentReceiptBatch.count({ where }),
  ]);
  return { batches, page, total, pages: Math.ceil(total / 10) };
}
