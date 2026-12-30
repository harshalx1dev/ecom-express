import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { callsTo, fakeStripe, resetDb, startServer } from './helpers';

const variant = { id: 'v1', stock: 3, size: { name: 'M' }, color: { name: 'Blue' } };
const shirt = { id: 'p1', name: 'Shirt', price: new Prisma.Decimal('19.99'), variants: [variant] };
const mug = { id: 'p2', name: 'Mug', price: new Prisma.Decimal('8'), variants: [] };

describe('checkout stock rules', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let sessions: any[] = [];

  before(async () => {
    server = await startServer();
    fakeStripe.checkout.sessions.create = async (params) => { sessions.push(params); return { url: 'https://stripe.test/session' }; };
  });
  after(() => server.close());
  beforeEach(() => {
    sessions = [];
    resetDb({
      product: { findMany: (args: any) => [shirt, mug].filter((p) => args.where.storeId === 's1' && args.where.id.in.includes(p.id)) },
      order: { create: () => ({ id: 'o1' }) },
      store: { findUnique: () => ({ slug: 'shop' }) },
    });
  });

  const checkout = (items: unknown, storeId = 's1') => server.request('POST', `/api/${storeId}/checkout`, { body: { items } });

  it('creates an unpaid order and a Stripe session when stock is enough', async () => {
    const res = await checkout([{ productId: 'p1', variantId: 'v1', quantity: 3 }, { productId: 'p2', quantity: 1 }]);
    assert.equal(res.status, 200);
    assert.equal(res.body.url, 'https://stripe.test/session');
    assert.equal(callsTo('order.create')[0].args[0].data.isPaid, false);
    assert.deepEqual(sessions[0].line_items.map((l: any) => l.price_data.unit_amount), [1999, 800]);
    assert.equal(sessions[0].metadata.orderId, 'o1');
  });

  it('refuses more than the stock, counting duplicate lines together', async () => {
    const res = await checkout([{ productId: 'p1', variantId: 'v1', quantity: 2 }, { productId: 'p1', variantId: 'v1', quantity: 2 }]);
    assert.equal(res.status, 409);
    assert.match(res.body.message, /Only 3 left/);
    assert.equal(callsTo('order.create').length, 0);
    assert.equal(sessions.length, 0);
  });

  it('requires a variant for a product that has variants', async () => {
    const res = await checkout([{ productId: 'p1', quantity: 1 }]);
    assert.equal(res.status, 400);
    assert.equal(callsTo('order.create').length, 0);
  });

  it('refuses a product from another store', async () => {
    const res = await checkout([{ productId: 'p2', quantity: 1 }], 'other-store');
    assert.equal(res.status, 400);
    assert.equal(callsTo('order.create').length, 0);
  });

  it('refuses quantities outside 1 to 99', async () => {
    for (const quantity of [0, -1, 1.5, 100, 'two']) {
      const res = await checkout([{ productId: 'p2', quantity }]);
      assert.equal(res.status, 400, `quantity ${quantity}`);
    }
    assert.equal(callsTo('order.create').length, 0);
  });
});
