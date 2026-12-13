import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import { NotFoundError } from '../utils/AppError';
import { AgreementTypeCode } from './agreement-lifecycle.service';
import { activityLog } from './activity-log.service';

export type JsonInput = Record<string, unknown>;

/** Collision-resistant, human-friendly agreement reference number. */
export const generateReferenceNumber = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

/** undefined -> leave unchanged, otherwise convert to Decimal. */
export const toDecimal = (
  value: number | Prisma.Decimal | undefined
): Prisma.Decimal | undefined =>
  value === undefined || value === null ? undefined : new Prisma.Decimal(value.toString());

export const toDate = (value: Date | string | undefined): Date | undefined =>
  value === undefined || value === null ? undefined : new Date(value);

export const toJson = (value: JsonInput | undefined): Prisma.InputJsonValue | undefined =>
  value === undefined ? undefined : (value as Prisma.InputJsonValue);

/** Resolve an active agreement type by code (only active types accept new agreements). */
export const getActiveAgreementTypeId = async (code: AgreementTypeCode): Promise<string> => {
  const type = await prisma.agreementType.findUnique({ where: { code } });
  if (!type || !type.isActive) {
    throw new NotFoundError(`${code.toLowerCase().replace('_', ' ')} agreement type not found`);
  }
  return type.id;
};

/**
 * Create a DRAFT agreement plus its type-specific details in one transaction.
 */
export const createDraftAgreement = async <D>(
  customerId: string,
  code: AgreementTypeCode,
  prefix: string,
  createDetails: (tx: Prisma.TransactionClient, agreementId: string) => Promise<D>
) => {
  const agreementTypeId = await getActiveAgreementTypeId(code);
  return prisma.$transaction(async (tx) => {
    const agreement = await tx.agreement.create({
      data: {
        referenceNumber: generateReferenceNumber(prefix),
        customerId,
        agreementTypeId,
        status: 'DRAFT',
      },
    });
    const details = await createDetails(tx, agreement.id);
    await activityLog.record(
      {
        actorType: 'CUSTOMER',
        actorId: customerId,
        action: 'AGREEMENT_CREATED',
        entityType: 'AGREEMENT',
        entityId: agreement.id,
        metadata: { type: code },
      },
      tx
    );
    return { agreement, details };
  });
};
