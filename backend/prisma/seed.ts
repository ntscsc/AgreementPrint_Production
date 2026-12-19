/**
 * Idempotent reference-data seed. Safe to run repeatedly against any environment:
 * it only inserts missing rows and never overwrites admin-edited values.
 *
 *   npm run db:seed
 *
 * Optional first admin (no public admin registration exists):
 *   SEED_ADMIN_EMAIL=... SEED_ADMIN_PASSWORD=... SEED_ADMIN_NAME=... npm run db:seed
 */

import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/utils/password.util';

const prisma = new PrismaClient();

const AGREEMENT_TYPES = [
  { code: 'HOUSE_RENTAL', name: 'House Rental Agreement', displayOrder: 1 },
  { code: 'LEASE', name: 'Lease Agreement', displayOrder: 2 },
  { code: 'SHOP_RENTAL', name: 'Shop Rental Agreement', displayOrder: 3 },
  { code: 'SHOP_LEASE', name: 'Shop Lease Agreement', displayOrder: 4 },
  { code: 'CUSTOMIZED_LEGAL', name: 'Customized Legal Agreement', displayOrder: 5 },
];

// Stamp paper denominations. The price defaults to the stamp's face value and can be
// changed by admins via /api/v1/admin/stamp-paper-options.
const STAMP_OPTIONS = [
  { code: 'STAMP_100', label: '₹100 Stamp Paper', stampValue: 100, price: 100 },
  { code: 'STAMP_200', label: '₹200 Stamp Paper', stampValue: 200, price: 200 },
];

const isStrongPassword = (p: string): boolean =>
  p.length >= 12 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);

async function main(): Promise<void> {
  for (const t of AGREEMENT_TYPES) {
    await prisma.agreementType.upsert({
      where: { code: t.code },
      update: {},
      create: { ...t, isActive: true },
    });
  }
  for (const o of STAMP_OPTIONS) {
    await prisma.stampPaperOption.upsert({
      where: { code: o.code },
      update: {},
      create: { ...o, applicableAgreementTypes: [], isActive: true },
    });
  }

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (Boolean(email) !== Boolean(password)) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must both be configured');
  }
  if (email && password) {
    if (!isStrongPassword(password)) {
      throw new Error(
        'SEED_ADMIN_PASSWORD must be >= 12 chars with upper, lower, digit and symbol',
      );
    }
    const existing = await prisma.admin.findUnique({ where: { email } });
    if (!existing) {
      await prisma.admin.create({
        data: {
          email,
          passwordHash: await hashPassword(password),
          fullName: process.env.SEED_ADMIN_NAME?.trim() || 'Administrator',
        },
      });
      console.log(`Created admin ${email}`);
    } else {
      console.log(`Admin ${email} already exists (unchanged)`);
    }
  } else {
    console.log(
      'Admin bootstrap skipped (set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the first admin)',
    );
  }
  console.log('Seed completed');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
