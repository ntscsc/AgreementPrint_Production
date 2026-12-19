import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import prisma from './fixture-database';
import config from '../../src/config/env';
import { hashPassword } from '../../src/utils/password.util';

let mobileCounter = 0;
const nextMobile = (): string => {
  mobileCounter += 1;
  const n = (crypto.randomInt(10000000, 99999999) + mobileCounter) % 100000000;
  return `+919${String(n).padStart(9, '0').slice(0, 9)}`;
};

export const createCustomer = async (overrides: { isActive?: boolean; email?: string } = {}) => {
  const customer = await prisma.customer.create({
    data: {
      mobile: nextMobile(),
      fullName: 'Test Customer',
      mobileVerified: true,
      isActive: overrides.isActive ?? true,
      email: overrides.email,
    },
  });
  const token = jwt.sign(
    { customerId: customer.id, mobile: customer.mobile, type: 'access', role: 'customer' },
    config.jwtSecret,
    { expiresIn: '1h' },
  );
  return { customer, token };
};

export const createAdmin = async () => {
  const admin = await prisma.admin.create({
    data: {
      email: `admin-${crypto.randomBytes(4).toString('hex')}@example.com`,
      passwordHash: await hashPassword('Admin@12345'),
      fullName: 'Test Admin',
    },
  });
  const token = jwt.sign(
    { adminId: admin.id, email: admin.email, type: 'access', role: 'admin' },
    config.jwtSecret,
    { expiresIn: '1h' },
  );
  return { admin, token };
};

export const seedReferenceData = async (options: { serviceFee?: number } = {}) => {
  const types = [
    { code: 'HOUSE_RENTAL', name: 'House Rental Agreement', displayOrder: 1 },
    { code: 'LEASE', name: 'Lease Agreement', displayOrder: 2 },
    { code: 'SHOP_RENTAL', name: 'Shop Rental Agreement', displayOrder: 3 },
    { code: 'CUSTOMIZED_LEGAL', name: 'Customized Legal Agreement', displayOrder: 4 },
  ];
  for (const t of types) {
    await prisma.agreementType.upsert({
      where: { code: t.code },
      update: {},
      create: { ...t, serviceFee: options.serviceFee ?? 0 },
    });
  }
  await prisma.stampPaperOption.upsert({
    where: { code: 'STAMP_100' },
    update: {},
    create: {
      code: 'STAMP_100',
      label: 'Rs.100 Stamp Paper',
      stampValue: 100,
      price: 100,
      applicableAgreementTypes: [],
    },
  });
  await prisma.stampPaperOption.upsert({
    where: { code: 'STAMP_200' },
    update: {},
    create: {
      code: 'STAMP_200',
      label: 'Rs.200 Stamp Paper',
      stampValue: 200,
      price: 200,
      applicableAgreementTypes: ['LEASE', 'SHOP_RENTAL'],
    },
  });
};

export const completeCollectionParticulars = {
  agreementLanguage: 'ENGLISH',
  premisesUsage: 'Residential',
  doorNumber: '12',
  street: 'Gandhi Road',
  locality: 'Test Locality',
  city: 'Chennai',
  district: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600001',
  ownerAddress: '12 Owner Road',
  tenantAddress: '14 Tenant Road',
  electricityResponsibility: 'TENANT',
  noticePeriodMonths: 2,
  wordParticulars: { ownerTitle: 'Mr', tenantTitle: 'Mrs', paintingDeduction: 2000 },
  reviewConfirmed: true,
};
export const completeHouseRentalPayload = {
  ...completeCollectionParticulars,
  durationMonths: 11,
  rentDueDay: 5,
  propertyAddress: '12 Gandhi Road, Chennai',
  propertyType: 'apartment',
  landlordName: 'Landlord Person',
  landlordContact: '9876543210',
  tenantName: 'Tenant Person',
  tenantContact: '9876543211',
  monthlyRent: 15000,
  securityDeposit: 50000,
  leasePeriodMonths: 11,
  startDate: '2025-01-01T00:00:00.000Z',
  endDate: '2025-11-30T00:00:00.000Z',
};

export const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
export const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

export const completeDeliveryPayload = {
  senderName: 'Test Sender',
  senderMobile: '9876543210',
  senderAddress: '12 Sender Street',
  senderCity: 'Chennai',
  senderState: 'Tamil Nadu',
  senderPincode: '600001',
  recipientName: 'Test Recipient',
  recipientMobile: '9876543211',
  deliveryAddress: '45 Recipient Street',
  deliveryCity: 'Chennai',
  deliveryState: 'Tamil Nadu',
  deliveryPincode: '600017',
  deliveryRegion: 'CHENNAI' as const,
  deliveryAddressSource: 'OTHER' as const,
  deliveryConfirmed: true as const,
};
