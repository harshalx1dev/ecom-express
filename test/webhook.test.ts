import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calls, callsTo, fakeStripe, resetDb, startServer } from './helpers';

describe('stripe webhook', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let order: { id: string; isPaid: boolean } | null;

  before(async () => { server = await startServer(); });
  after(() => server.close());
  beforeEach(() => {
    order = { id: 'o1', isPaid: false };
    fakeStripe.webhooks.constructEvent = (body) => JSON.parse(body);
    resetDb({
      order: {
        updateMany: () => {
          if (!order || order.isPaid) return { count: 0 };
          order.isPaid = true;
          return { count: 1 };
        },
        findFirst: () => (order && !order.isPaid ? { id: order.id } : null),
        deleteMany: () => { order = null; return { count: 1 }; },
      },
      orderItem: { findMany: () => [{ variantId: 'v1', quantity: 2 }], deleteMany: () => ({ count: 1 }) },
    });
  });

  const send = (type: string) =>
    server.request('POST', '/api/webhook', {
      body: { type, data: { object: { metadata: { orderId: 'o1' } } } },
      headers: { 'stripe-signature': 'test' },
    });

  it('marks the order paid and takes stock only once when the event is delivered twice', async () => {
    assert.equal((await send('checkout.session.completed')).status, 200);
    assert.equal((await send('checkout.session.completed')).status, 200);
    assert.equal(order?.isPaid, true);
    assert.equal(callsTo('$executeRaw').length, 1);
  });

  it('removes an unpaid order when its checkout expires', async () => {
    assert.equal((await send('checkout.session.expired')).status, 200);
    assert.equal(order, null);
    assert.equal(callsTo('orderItem.deleteMany').length, 1);
  });

  it('never removes a paid order on expiry', async () => {
    order!.isPaid = true;
    assert.equal((await send('checkout.session.expired')).status, 200);
    assert.notEqual(order, null);
    assert.equal(callsTo('orderItem.deleteMany').length, 0);
    assert.equal(callsTo('order.deleteMany').length, 0);
  });

  it('rejects a bad signature without touching the database', async () => {
    fakeStripe.webhooks.constructEvent = () => { throw new Error('bad signature'); };
    assert.equal((await send('checkout.session.completed')).status, 400);
    assert.equal(calls.length, 0);
  });
});
