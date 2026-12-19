import crypto from 'crypto';
import request from 'supertest';
import { Prisma, CommissionStatus, PaymentStatus } from '@prisma/client';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import { createAdmin, createCustomer, seedReferenceData } from './helpers/factories';
import { commissionPeriod } from '../src/services/monthly-commission.service';
import { activityLog } from '../src/services/activity-log.service';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
describe('Broker monthly commissions and atomic reviewed settlements', () => {
  let admin: string,
    customer: string,
    customerId: string,
    typeId: string,
    brokerA: string,
    brokerB: string,
    inactive: string,
    zero: string,
    oldPaidId: string,
    oldPaidAt: Date,
    reviewA: string;
  const base = '/api/v1/admin/commissions/monthly';
  async function broker(name = 'Same Broker', isActive = true) {
    return (
      await prisma.broker.create({
        data: {
          name,
          mobile: '9876543210',
          agentCode: crypto.randomBytes(5).toString('hex'),
          commissionRate: 2,
          isActive,
        },
      })
    ).id;
  }
  async function record(
    brokerId: string,
    amount: string,
    status: CommissionStatus = 'PENDING',
    date = '2026-12-01T05:00:00Z',
    options: {
      verified?: boolean;
      paymentStatus?: PaymentStatus;
      paid?: boolean;
      direct?: boolean;
      draft?: boolean;
    } = {},
  ) {
    const agreement = await prisma.agreement.create({
      data: {
        customerId,
        agreementTypeId: typeId,
        referenceNumber: 'MONTH-' + crypto.randomUUID(),
        status: options.draft ? 'DRAFT' : 'SUBMITTED',
        brokerId: options.direct ? null : brokerId,
      },
    });
    const order = await prisma.order.create({
      data: {
        customerId,
        agreementId: agreement.id,
        brokerId: options.direct ? null : brokerId,
        orderNumber: 'MONTH-' + crypto.randomUUID(),
        status: options.paid === false ? 'PENDING_PAYMENT' : 'PAYMENT_CONFIRMED',
        baseAmount: 100,
        totalAmount: 100,
        paidAt: options.paid === false ? null : new Date(date),
        payments: {
          create: {
            amount: 100,
            status: options.paymentStatus || 'COMPLETED',
            signatureVerified: options.verified !== false,
            verifiedAt: options.verified === false ? null : new Date(date),
          },
        },
      },
    });
    return prisma.commission.create({
      data: {
        brokerId,
        orderId: order.id,
        orderAmount: 100,
        commissionRate: 2,
        commissionAmount: new Prisma.Decimal(amount),
        status,
        paidAt: status === 'PAID' ? new Date('2027-01-15T05:00:00Z') : null,
      },
    });
  }
  const detail = async (id: string, month = '2026-12') =>
    (await request(app).get(`${base}/${id}?month=${month}`).set(auth(admin)).expect(200)).body.data
      .detail;
  const settle = (id: string, token: string, month = '2026-12') =>
    request(app).post(`${base}/${id}/settle`).set(auth(admin)).send({ month, reviewToken: token });
  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    admin = (await createAdmin()).token;
    const c = await createCustomer();
    customer = c.token;
    customerId = c.customer.id;
    typeId = (await prisma.agreementType.findUniqueOrThrow({ where: { code: 'HOUSE_RENTAL' } })).id;
    brokerA = await broker();
    brokerB = await broker();
    inactive = await broker('Historical Broker', false);
    zero = await broker('Zero Broker');
    const paid = await record(brokerA, '2.00', 'PAID');
    oldPaidId = paid.id;
    oldPaidAt = paid.paidAt!;
    await record(brokerA, '4.00');
    await record(brokerA, '4.00', 'APPROVED');
    await record(brokerB, '1.11');
    await record(inactive, '0.01');
    await record(zero, '0.00');
    await record(brokerA, '100', 'PENDING', undefined, {
      paid: false,
      paymentStatus: 'PENDING',
      verified: false,
    });
    await record(brokerA, '100', 'PENDING', undefined, {
      paymentStatus: 'FAILED',
      verified: false,
    });
    await record(brokerA, '100', 'PENDING', undefined, { verified: false });
    await record(brokerA, '100', 'PENDING', undefined, { direct: true });
    await record(brokerA, '100', 'PENDING', undefined, { draft: true });
    await record(brokerA, '100', 'CANCELLED');
  });
  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });
  it('routes monthly search strings through the collection route while preserving UUID detail validation', async () => {
    const target = await broker('Jana R');
    await prisma.broker.update({ where: { id: target }, data: { agentCode: 'JANAR001' } });
    await record(target, '2.00');
    const empty = await broker('Vasanth');
    await prisma.broker.update({ where: { id: empty }, data: { agentCode: 'VASANTH001' } });
    const all = await request(app)
      .get(base + '?month=2026-12')
      .set(auth(admin))
      .expect(200);
    for (const search of [
      'Jana R',
      'Jana',
      'jana',
      'JANAR001',
      'janar001',
      'JANAR',
      '  JANAR001  ',
    ]) {
      const response = await request(app)
        .get(base)
        .query({ month: '2026-12', search })
        .set(auth(admin))
        .expect(200);
      expect(response.body.data.records.map((r: { brokerId: string }) => r.brokerId)).toEqual([
        target,
      ]);
      expect(response.body.data.summary).toEqual(all.body.data.summary);
    }
    for (const search of ['VASANTH001', 'missing-broker']) {
      const response = await request(app)
        .get(base)
        .query({ month: '2026-12', search })
        .set(auth(admin))
        .expect(200);
      expect(response.body.data.records).toEqual([]);
    }
    await request(app)
      .get(base + '?month=2026-12')
      .expect(401);
    await request(app)
      .get(base + '?month=2026-12')
      .set(auth(customer))
      .expect(403);
    const cleared = await request(app)
      .get(base)
      .query({ month: '2026-12', search: '' })
      .set(auth(admin))
      .expect(200);
    expect(cleared.body.data.pagination.total).toBe(all.body.data.pagination.total);
    const filtered = await request(app)
      .get(base)
      .query({ month: '2026-12', search: 'janar', status: 'UNPAID' })
      .set(auth(admin))
      .expect(200);
    expect(filtered.body.data.records[0].brokerId).toBe(target);
    const other = await request(app)
      .get(base)
      .query({ month: '2026-11', search: 'JANAR001' })
      .set(auth(admin))
      .expect(200);
    expect(other.body.data.records).toEqual([]);
    await request(app)
      .get('/api/v1/admin/brokers/' + target)
      .set(auth(admin))
      .expect(200);
    await request(app).get('/api/v1/admin/brokers/JANAR001').set(auth(admin)).expect(400);
    await request(app)
      .get(base + '/JANAR001?month=2026-12')
      .set(auth(admin))
      .expect(400);
    await request(app)
      .get(base + '/' + target + '?month=2026-12')
      .set(auth(admin))
      .expect(200);
    // Remove only this test's fixtures so the existing summary assertions remain deterministic.
    await prisma.commission.deleteMany({ where: { brokerId: target } });
    const orders = await prisma.order.findMany({
      where: { brokerId: target },
      select: { id: true, agreementId: true },
    });
    await prisma.payment.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
    await prisma.order.deleteMany({ where: { id: { in: orders.map((o) => o.id) } } });
    await prisma.agreement.deleteMany({ where: { id: { in: orders.map((o) => o.agreementId) } } });
    await prisma.broker.deleteMany({ where: { id: { in: [target, empty] } } });
  });
  it('groups stable broker IDs, includes inactive/zero rows, and summarizes the entire month independently of filters/pages', async () => {
    const response = await request(app)
      .get(base + '?month=2026-12&limit=1')
      .set(auth(admin))
      .expect(200);
    const data = response.body.data;
    expect(data.pagination.total).toBe(4);
    expect(data.records).toHaveLength(1);
    expect(data.summary).toEqual({
      referredOrders: 6,
      totalCommission: '11.12',
      paidCommission: '2.00',
      pendingCommission: '9.12',
    });
    const full = (
      await request(app)
        .get(base + '?month=2026-12')
        .set(auth(admin))
        .expect(200)
    ).body.data;
    expect(
      full.records.filter((r: { broker: { name: string } }) => r.broker.name === 'Same Broker'),
    ).toHaveLength(2);
    expect(
      full.records.find((r: { brokerId: string }) => r.brokerId === inactive).broker.isActive,
    ).toBe(false);
    expect(full.records.find((r: { brokerId: string }) => r.brokerId === zero).payoutStatus).toBe(
      'NO_COMMISSION',
    );
    const filter = (
      await request(app)
        .get(base + '?month=2026-12&status=PARTIALLY_PAID&search=Same')
        .set(auth(admin))
        .expect(200)
    ).body.data;
    expect(filter.records).toHaveLength(1);
    expect(filter.records[0].brokerId).toBe(brokerA);
    expect(filter.summary).toEqual(data.summary);
    const d = await detail(brokerA);
    expect(d.totalCommission).toBe('10.00');
    expect(d.paidCommission).toBe('2.00');
    expect(d.pendingCommission).toBe('8.00');
    expect(d.outstandingRecords).toBe(2);
  });
  it('uses IST inclusive/exclusive boundaries including year rollover and ignores payout date/current broker rates', async () => {
    expect(commissionPeriod('2027-01')).toEqual({
      start: new Date('2026-12-31T18:30:00Z'),
      end: new Date('2027-01-31T18:30:00Z'),
    });
    const id = await broker('Boundary Broker');
    await record(id, '1', 'PENDING', '2026-12-31T18:29:59.999Z');
    await record(id, '2', 'PENDING', '2026-12-31T18:30:00Z');
    await record(id, '3', 'PENDING', '2027-01-31T18:29:59.999Z');
    await record(id, '4', 'PENDING', '2027-01-31T18:30:00Z');
    expect((await detail(id, '2027-01')).totalCommission).toBe('5.00');
    expect((await detail(id, '2027-01')).referredOrders).toBe(2);
    await prisma.broker.update({ where: { id: brokerA }, data: { commissionRate: 99 } });
    const a = await detail(brokerA);
    expect(a.totalCommission).toBe('10.00');
    expect(a.records.every((r: { commissionRate: string }) => Number(r.commissionRate) === 2)).toBe(
      true,
    );
    expect(a.records.find((r: { id: string }) => r.id === oldPaidId).paidAt).toBe(
      oldPaidAt.toISOString(),
    );
  });
  it('settles only the reviewed outstanding records atomically; concurrent/repeated confirms never overwrite historical payouts or order/payment state', async () => {
    const d = await detail(brokerA);
    reviewA = d.reviewToken;
    const ids = d.records.map((r: { orderId: string }) => r.orderId);
    const before = await prisma.order.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        status: true,
        paidAt: true,
        payments: { select: { id: true, status: true, paidAt: true } },
      },
      orderBy: { id: 'asc' },
    });
    const [first, second] = await Promise.all([settle(brokerA, reviewA), settle(brokerA, reviewA)]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect([first.body.data.alreadyRecorded, second.body.data.alreadyRecorded].sort()).toEqual([
      false,
      true,
    ]);
    const after = await detail(brokerA);
    expect(after.payoutStatus).toBe('PAID');
    expect(after.pendingCommission).toBe('0.00');
    expect(after.settlements).toHaveLength(1);
    expect(after.settlements[0].metadata.amount).toBe('8.00');
    expect(after.settlements[0].metadata.commissionIds).toHaveLength(2);
    expect(after.settlements[0].actorId).toBeTruthy();
    expect(
      (await prisma.commission.findUniqueOrThrow({ where: { id: oldPaidId } })).paidAt,
    ).toEqual(oldPaidAt);
    expect(
      await prisma.order.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          status: true,
          paidAt: true,
          payments: { select: { id: true, status: true, paidAt: true } },
        },
        orderBy: { id: 'asc' },
      }),
    ).toEqual(before);
    expect((await detail(brokerB)).pendingCommission).toBe('1.11');
  });
  it('rejects stale review snapshots after new records/amount changes and rejects client-supplied totals', async () => {
    const id = await broker('Stale Broker');
    const row = await record(id, '0.10', 'PENDING', '2027-02-05T00:00:00Z');
    const d = await detail(id, '2027-02');
    await record(id, '0.20', 'PENDING', '2027-02-06T00:00:00Z');
    expect((await settle(id, d.reviewToken, '2027-02')).body.error.code).toBe('STALE_SETTLEMENT');
    const fresh = await detail(id, '2027-02');
    await prisma.commission.update({ where: { id: row.id }, data: { commissionAmount: '0.11' } });
    await settle(id, fresh.reviewToken, '2027-02').expect(409);
    expect((await detail(id, '2027-02')).paidCommission).toBe('0.00');
    await request(app)
      .post(`${base}/${id}/settle`)
      .set(auth(admin))
      .send({ month: '2027-02', reviewToken: fresh.reviewToken, amount: 1 })
      .expect(400);
  });
  it('keeps late referrals payable and previous settlements/timestamps intact; replay never includes new records', async () => {
    const before = await detail(brokerA);
    const dates = new Map(
      before.records.map((r: { id: string; paidAt: string }) => [r.id, r.paidAt]),
    );
    const late = await record(brokerA, '3.00');
    await settle(brokerA, reviewA).expect(200);
    expect((await prisma.commission.findUniqueOrThrow({ where: { id: late.id } })).status).toBe(
      'PENDING',
    );
    const d = await detail(brokerA);
    expect(d.totalCommission).toBe('13.00');
    expect(d.pendingCommission).toBe('3.00');
    expect(d.payoutStatus).toBe('PARTIALLY_PAID');
    await settle(brokerA, d.reviewToken).expect(200);
    const after = await detail(brokerA);
    expect(after.settlements).toHaveLength(2);
    for (const row of after.records)
      if (dates.has(row.id)) expect(row.paidAt).toBe(dates.get(row.id));
  });
  it('rolls back commission changes if transactional audit persistence fails', async () => {
    const id = await broker('Rollback Broker');
    const row = await record(id, '0.15', 'PENDING', '2027-03-01T00:00:00Z');
    const d = await detail(id, '2027-03');
    const mock = jest
      .spyOn(activityLog, 'record')
      .mockRejectedValueOnce(new Error('Controlled audit failure'));
    try {
      await settle(id, d.reviewToken, '2027-03').expect(500);
    } finally {
      mock.mockRestore();
    }
    const stored = await prisma.commission.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored.status).toBe('PENDING');
    expect(stored.paidAt).toBeNull();
    expect((await detail(id, '2027-03')).settlements).toHaveLength(0);
  });
  it('preserves existing individual API compatibility and cancellation semantics', async () => {
    const id = await broker('Individual Broker');
    const row = await record(id, '1', 'PENDING', '2027-04-01T00:00:00Z');
    await record(id, '1', 'PENDING', '2027-04-02T00:00:00Z');
    await request(app)
      .patch(`/api/v1/admin/commissions/${row.id}/status`)
      .set(auth(admin))
      .send({ status: 'PAID' })
      .expect(200);
    expect((await detail(id, '2027-04')).payoutStatus).toBe('PARTIALLY_PAID');
    const cancelled = await record(id, '4', 'PENDING', '2027-04-03T00:00:00Z');
    await request(app)
      .patch(`/api/v1/admin/orders/${cancelled.orderId}/status`)
      .set(auth(admin))
      .send({ status: 'CANCELLED' })
      .expect(200);
    expect((await detail(id, '2027-04')).totalCommission).toBe('2.00');
    await request(app)
      .patch(`/api/v1/admin/orders/${row.orderId}/status`)
      .set(auth(admin))
      .send({ status: 'CANCELLED' })
      .expect(200);
    expect((await detail(id, '2027-04')).paidCommission).toBe('1.00');
  });
  it('enforces administrator roles, month validation and no payable zero-commission settlements', async () => {
    await request(app)
      .get(base + '?month=2026-12')
      .expect(401);
    await request(app)
      .get(base + '?month=2026-12')
      .set(auth(customer))
      .expect(403);
    await request(app)
      .get(base + '?month=2026-13')
      .set(auth(admin))
      .expect(400);
    await request(app)
      .post(`${base}/${brokerA}/settle`)
      .set(auth(customer))
      .send({ month: '2026-12', reviewToken: reviewA })
      .expect(403);
    expect((await detail(zero)).reviewToken).toBeNull();
    await settle(zero, 'a'.repeat(64)).expect(409);
  });
});
