/**
 * Objectives 21-23, 26-27: admin dashboard, customer & broker management, pricing admin,
 * activity logs, admin/customer separation.
 */

import request from 'supertest';
import app from '../src/app';
import prisma from './helpers/fixture-database';
import { resetDatabase } from './helpers/db';
import { createAdmin, createCustomer, seedReferenceData } from './helpers/factories';

describe('Admin operations', () => {
  let adminToken: string;
  let customerToken: string;
  let customerId: string;
  let brokerId: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    await resetDatabase();
    await seedReferenceData();
    adminToken = (await createAdmin()).token;
    const c = await createCustomer({ email: 'findme@example.com' });
    customerToken = c.token;
    customerId = c.customer.id;
  });

  afterAll(async () => {
    await resetDatabase();
    await prisma.$disconnect();
  });

  it('rejects customer tokens on admin endpoints and admin tokens on customer endpoints', async () => {
    expect(
      (await request(app).get('/api/v1/admin/dashboard/metrics').set(auth(customerToken))).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/admin/dashboard/metrics')).status).toBe(401);
    expect((await request(app).get('/api/v1/orders').set(auth(adminToken))).status).toBe(401);
  });

  it('returns dashboard metrics', async () => {
    const res = await request(app).get('/api/v1/admin/dashboard/metrics').set(auth(adminToken));
    expect(res.status).toBe(200);
    const m = res.body.data.metrics;
    expect(m.customers.total).toBe(1);
    expect(m.orders).toMatchObject({
      total: 0,
      processing: 0,
      printed: 0,
      dispatched: 0,
      delivered: 0,
    });
    expect(m.commissions.PENDING).toEqual({ count: 0, amount: '0.00' });
    expect(m.payments.revenue).toBe('0.00');
  });

  it('creates, searches, updates and deactivates brokers (no broker login)', async () => {
    const created = await request(app)
      .post('/api/v1/admin/brokers')
      .set(auth(adminToken))
      .send({ name: 'Ramesh Agent', mobile: '9876500000', agentCode: 'ram-01', commissionRate: 5 });
    expect(created.status).toBe(201);
    expect(created.body.data.broker.agentCode).toBe('ram-01');
    expect(created.body.data.broker.mobile).toBe('+919876500000');
    brokerId = created.body.data.broker.id;

    const dup = await request(app)
      .post('/api/v1/admin/brokers')
      .set(auth(adminToken))
      .send({ name: 'Dup', mobile: '9876500001', agentCode: 'RAM-01' });
    expect(dup.status).toBe(409);

    const search = await request(app)
      .get('/api/v1/admin/brokers?search=ramesh')
      .set(auth(adminToken));
    expect(search.body.data.brokers).toHaveLength(1);
    const byCode = await request(app)
      .get('/api/v1/admin/brokers?search=RaM-01')
      .set(auth(adminToken))
      .expect(200);
    expect(byCode.body.data.brokers).toMatchObject([{ id: brokerId, agentCode: 'ram-01' }]);

    const updated = await request(app)
      .patch(`/api/v1/admin/brokers/${brokerId}`)
      .set(auth(adminToken))
      .send({ commissionRate: 7.5 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.broker.commissionRate).toBe('7.5');

    const off = await request(app)
      .patch(`/api/v1/admin/brokers/${brokerId}/status`)
      .set(auth(adminToken))
      .send({ isActive: false });
    expect(off.body.data.broker.isActive).toBe(false);

    const detail = await request(app)
      .get(`/api/v1/admin/brokers/${brokerId}`)
      .set(auth(adminToken));
    expect(detail.status).toBe(200);
    const refs = await request(app)
      .get(`/api/v1/admin/brokers/${brokerId}/referrals`)
      .set(auth(adminToken));
    expect(refs.body.data.referrals).toEqual([]);

    const noLogin = await request(app)
      .post('/api/v1/auth/broker/login')
      .send({ agentCode: 'RAM-01' });
    expect(noLogin.status).toBe(404);
  });

  it('lists, searches and deactivates customers without exposing secrets', async () => {
    const list = await request(app)
      .get('/api/v1/admin/customers?search=findme')
      .set(auth(adminToken));
    expect(list.status).toBe(200);
    expect(list.body.data.customers).toHaveLength(1);
    const c = list.body.data.customers[0];
    expect(c).not.toHaveProperty('googleId');
    expect(c).not.toHaveProperty('refreshTokens');
    expect(c).not.toHaveProperty('otpChallenges');

    const off = await request(app)
      .patch(`/api/v1/admin/customers/${customerId}/status`)
      .set(auth(adminToken))
      .send({ isActive: false });
    expect(off.status).toBe(200);

    // A deactivated customer's still-valid access token is rejected immediately
    const blocked = await request(app).get('/api/v1/agreements').set(auth(customerToken));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('CUSTOMER_ACCOUNT_DISABLED');

    await request(app)
      .patch(`/api/v1/admin/customers/${customerId}/status`)
      .set(auth(adminToken))
      .send({ isActive: true })
      .expect(200);
    expect((await request(app).get('/api/v1/agreements').set(auth(customerToken))).status).toBe(
      200,
    );
  });

  it('manages stamp paper pricing and agreement type service fees', async () => {
    const created = await request(app)
      .post('/api/v1/admin/stamp-paper-options')
      .set(auth(adminToken))
      .send({ code: 'STAMP_500', label: 'Rs.500 Stamp Paper', stampValue: 500, price: 500 });
    expect(created.status).toBe(201);
    const upd = await request(app)
      .patch(`/api/v1/admin/stamp-paper-options/${created.body.data.option.id}`)
      .set(auth(adminToken))
      .send({ isActive: false });
    expect(upd.body.data.option.isActive).toBe(false);

    const type = await prisma.agreementType.findUniqueOrThrow({ where: { code: 'LEASE' } });
    const fee = await request(app)
      .patch(`/api/v1/admin/agreement-types/${type.id}`)
      .set(auth(adminToken))
      .send({ serviceFee: 199 });
    expect(fee.status).toBe(200);
    expect(fee.body.data.agreementType.serviceFee).toBe('199');
  });

  it('keeps template content immutable once used by an agreement', async () => {
    const type = await prisma.agreementType.findUniqueOrThrow({ where: { code: 'LEASE' } });
    const tpl = await request(app)
      .post(`/api/v1/admin/agreement-types/${type.id}/templates`)
      .set(auth(adminToken))
      .send({
        name: 'Lease Template',
        version: '1.0',
        isActive: true,
        isDefault: true,
        content: 'Lessor {{lessorName}}',
      });
    expect(tpl.status).toBe(201);
    const id = tpl.body.data.template.id;

    await prisma.agreement.create({
      data: {
        referenceNumber: 'LS-TEST-1',
        customerId,
        agreementTypeId: type.id,
        status: 'SUBMITTED',
        templateId: id,
      },
    });
    const change = await request(app)
      .patch(`/api/v1/admin/templates/${id}`)
      .set(auth(adminToken))
      .send({ content: 'Changed' });
    expect(change.status).toBe(409);
    expect(change.body.error.code).toBe('TEMPLATE_IN_USE');
    const rename = await request(app)
      .patch(`/api/v1/admin/templates/${id}`)
      .set(auth(adminToken))
      .send({ name: 'Lease Template v1' });
    expect(rename.status).toBe(200);
  });

  it('exposes an operational audit trail', async () => {
    // Exercise both real admin actions independently of the broker CRUD scenario.
    const created = await request(app)
      .post('/api/v1/admin/brokers')
      .set(auth(adminToken))
      .send({
        name: 'Audit Agent',
        mobile: '9876500002',
        agentCode: 'Audit_07-X',
        commissionRate: 5,
      })
      .expect(201);
    const broker = created.body.data.broker;
    expect(broker.agentCode).toBe('Audit_07-X');
    await request(app)
      .patch(`/api/v1/admin/brokers/${broker.id}/status`)
      .set(auth(adminToken))
      .send({ isActive: false })
      .expect(200);
    const logs = await request(app)
      .get('/api/v1/admin/activity-logs?entityType=BROKER')
      .set(auth(adminToken));
    expect(logs.status).toBe(200);
    const actions = logs.body.data.logs
      .filter((entry: { entityId: string }) => entry.entityId === broker.id)
      .map((entry: { action: string }) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['BROKER_CREATED', 'BROKER_DEACTIVATED']));
  });

  it('validates admin list filters', async () => {
    expect(
      (await request(app).get('/api/v1/admin/orders?status=BOGUS').set(auth(adminToken))).status,
    ).toBe(400);
    const orders = await request(app).get('/api/v1/admin/orders?search=NTS').set(auth(adminToken));
    expect(orders.status).toBe(200);
    expect(orders.body.data.pagination.total).toBe(0);
  });
});
