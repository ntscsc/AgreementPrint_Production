import request from 'supertest';
import app from '../../src/app';

/** Exercise the real pricing API before checkout, as the customer UI does. */
export async function reviewedCheckout<T extends { agreementId: string }>(
  token: string,
  body: T,
): Promise<T & { reviewToken: string }> {
  const query = new URLSearchParams();
  for (const field of ['deliveryRegion']) {
    const value = (body as Record<string, unknown>)[field];
    if (typeof value === 'string') query.set(field, value);
  }
  const response = await request(app)
    .get(`/api/v1/agreements/${body.agreementId}/pricing?${query}`)
    .set('Authorization', `Bearer ${token}`);
  if (response.status >= 500) throw new Error('Authoritative test pricing API failed');
  // Negative lifecycle/ownership cases intentionally have no payable quote. Their
  // existing assertions must still verify the specific refusal from order creation.
  return {
    ...body,
    reviewToken: response.body.data?.pricing?.reviewToken || 'unreviewed-negative-test-case',
  };
}
