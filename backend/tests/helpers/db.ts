import prisma from './fixture-database';
import { assertTestDatabase } from './test-safety';

/**
 * Delete all rows in foreign-key-safe order (historical tables use ON DELETE RESTRICT).
 * Refuses to run outside NODE_ENV=test.
 */
export const resetDatabase = async (): Promise<void> => {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetDatabase may only run in the test environment');
  }
  assertTestDatabase(process.env.TEST_DATABASE_URL);
  if (process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL)
    throw new Error('Test and runtime database targets must match before deleting fixtures');
  await prisma.$transaction([
    prisma.rentReceiptBatch.deleteMany({}),
    prisma.commission.deleteMany({}),
    prisma.orderStatusHistory.deleteMany({}),
    prisma.payment.deleteMany({}),
    prisma.notification.deleteMany({}),
    prisma.activityLog.deleteMany({}),
    prisma.customizedAgreementDetails.deleteMany({}),
    prisma.document.deleteMany({}),
    prisma.order.deleteMany({}),
    prisma.houseRentalAgreementDetails.deleteMany({}),
    prisma.leaseAgreementDetails.deleteMany({}),
    prisma.shopRentalAgreementDetails.deleteMany({}),
    prisma.agreement.deleteMany({}),
    prisma.agreementTemplate.deleteMany({}),
    prisma.stampPaperOption.deleteMany({}),
    prisma.agreementType.deleteMany({}),
    prisma.broker.deleteMany({}),
    prisma.refreshToken.deleteMany({}),
    prisma.otpChallenge.deleteMany({}),
    prisma.customer.deleteMany({}),
    prisma.adminRefreshToken.deleteMany({}),
    prisma.admin.deleteMany({}),
  ]);
};
