import {
  createHouseRentalSchema,
  updateHouseRentalSchema,
} from '../src/validators/house-rental.validator';
import { createLeaseSchema, updateLeaseSchema } from '../src/validators/lease.validator';
import {
  createShopRentalSchema,
  updateShopRentalSchema,
} from '../src/validators/shop-rental.validator';

describe('Source agreement particulars contracts', () => {
  const body = {
    agreementLanguage: 'TAMIL',
    executionPlace: 'Chennai',
    executionDate: '2026-12-07T00:00:00.000Z',
    ownerRelationship: 'SPOUSE_OF',
    ownerParentName: 'Source Person',
    ownerAge: 78,
    ownerAddress: '12 Source Street',
    tenantRelationship: 'SON_OF',
    tenantParentName: 'Source Parent',
    tenantAddress: '34 Source Street',
    durationMonths: 11,
    rentDueDay: 5,
    witness1Name: 'Witness',
    reviewConfirmed: true,
  };
  const params = { agreementId: '11111111-1111-4111-8111-111111111111' };
  it.each([
    [createHouseRentalSchema, updateHouseRentalSchema],
    [createLeaseSchema, updateLeaseSchema],
    [createShopRentalSchema, updateShopRentalSchema],
  ])('accepts and preserves source particulars on create/update', (create, update) => {
    expect(create.parse({ body }).body.ownerRelationship).toBe('SPOUSE_OF');
    expect(update.parse({ params, body }).body.durationMonths).toBe(11);
  });
  it('does not require rent or a second deposit in lease drafts', () => {
    const parsed = createLeaseSchema.parse({ body: { leaseAmount: 500000, durationMonths: 11 } });
    expect(parsed.body).toEqual({ leaseAmount: 500000, durationMonths: 11 });
  });
  it('accepts shop name without imposing an area requirement on drafts', () => {
    expect(createShopRentalSchema.parse({ body: { shopName: 'Source Store' } }).body.shopName).toBe(
      'Source Store',
    );
  });
  it.each([
    { ownerAge: -1 },
    { ownerRelationship: 'UNKNOWN' },
    { executionDate: 'invalid' },
    { pincode: 'abc' },
    { rentDueDay: 32 },
    { durationMonths: 0 },
  ])('rejects malformed particulars %j', (invalid) => {
    expect(createHouseRentalSchema.safeParse({ body: invalid }).success).toBe(false);
  });
});
