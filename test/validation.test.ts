import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sign } from 'jsonwebtoken';
import { calls, callsTo, ownerStubs, resetDb, startServer } from './helpers';

// Rows that exist, keyed by the store that owns them
const owned: Record<string, string> = { b1: 's1', c1: 's1', col1: 's1', sz1: 's1', 'b-other': 's2', 'c-other': 's2', 'col-other': 's2', 'sz-other': 's2' };
const count = (args: any) => (owned[args.where.id] === args.where.storeId ? 1 : 0);
const created = (args: any) => ({ id: 'new', ...args.data });
const current = (args: any) => ({ id: args.where.id, storeId: 's1', name: 'Old', value: 'old', billboardId: 'b1', categoryId: 'c1' });
const model = { count, create: created, findUnique: current, update: created };

const product = {
  name: 'Shirt',
  price: 19.99,
  images: [{ url: 'https://res.cloudinary.com/demo/shirt.jpg' }],
  categoryId: 'c1',
  colorId: 'col1',
  sizeId: 'sz1',
  isFeatured: false,
  isArchived: false,
  variants: [{ sizeId: 'sz1', colorId: 'col1', stock: 5 }],
};

describe('write validation', () => {
  let server: Awaited<ReturnType<typeof startServer>>;

  before(async () => { server = await startServer(); });
  after(() => server.close());
  beforeEach(() => resetDb(ownerStubs({
    billboard: model, category: model, color: model, size: model, product: model,
    store: { update: created, create: created },
    productVariant: { deleteMany: () => ({ count: 0 }), upsert: () => ({}) },
  })));

  const post = (path: string, body: unknown) => server.request('POST', `/api/s1/${path}`, { body, userId: 'u1' });
  const patch = (path: string, body: unknown) => server.request('PATCH', `/api/s1/${path}`, { body, userId: 'u1' });
  const writes = () => calls.filter((c) => /\.(create|update|upsert|delete|deleteMany)$/.test(c.name));

  async function rejects(res: { status: number; body: any }, message?: RegExp) {
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.status, 'error');
    if (message) assert.match(res.body.message, message);
    assert.equal(writes().length, 0);
  }

  it('accepts what the admin forms send', async () => {
    const responses = [
      await post('billboards', { label: 'Sale', imageUrl: 'https://res.cloudinary.com/demo/a.jpg', labelColor: '#000' }),
      await post('categories', { name: 'Shirts', billboardId: 'b1' }),
      await post('sizes', { name: 'Medium', value: 'M', categoryId: 'c1' }),
      await post('colors', { name: 'Blue', value: '#00f' }),
      await post('products', product),
      await patch('products/p1', product),
      await patch('products/p1', { ...product, price: '25.50', variants: [] }),
      await patch('billboards/b1', { label: 'New', imageUrl: 'https://x.test/a.jpg', labelColor: 'white' }),
      await patch('categories/c1', { name: 'Tops', billboardId: 'b1' }),
      await server.request('POST', '/api/stores', { body: { name: 'Second shop' }, userId: 'u1' }),
      await server.request('PATCH', '/api/stores/s1', { body: { name: 'Renamed' }, userId: 'u1' }),
    ].map((res) => [res.status, res.body.message]);
    assert.deepEqual(responses.filter(([status]) => status !== 200), []);
  });

  it('stores only the URL of each image', async () => {
    await post('products', { ...product, images: [{ url: 'https://x.test/a.jpg', id: 'chosen-by-client' }] });
    assert.deepEqual(callsTo('product.create')[0].args[0].data.images.createMany.data, [{ url: 'https://x.test/a.jpg' }]);
  });

  it('rejects wrong types', async () => {
    await rejects(await post('colors', { name: 42, value: '#000' }), /Name must be text/);
    await rejects(await post('billboards', { label: ['a'], imageUrl: 'x' }), /Label must be text/);
    await rejects(await patch('categories/c1', { billboardId: { not: 'x' } }), /Billboard must be text/);
    await rejects(await patch('sizes/sz1', { categoryId: { set: 'c-other' } }), /Category must be text/);
    await rejects(await patch('products/p1', { categoryId: { set: 'c-other' } }), /Category must be text/);
    await rejects(await patch('products/p1', { name: 7 }), /Name must be text/);
    await rejects(await post('products', { ...product, isFeatured: 'yes' }), /isFeatured/);
    await rejects(await post('products', { ...product, images: 'x' }), /image/i);
    await rejects(await post('products', { ...product, images: [{ url: 5 }] }), /image/i);
    await rejects(await server.request('POST', '/api/stores', { body: { name: { a: 1 } }, userId: 'u1' }), /must be text/);
  });

  it('rejects over-long strings', async () => {
    await rejects(await post('colors', { name: 'x'.repeat(201), value: '#000' }), /too long/);
    await rejects(await post('billboards', { label: 'ok', imageUrl: 'x'.repeat(2049) }), /too long/);
    await rejects(await patch('products/p1', { name: 'x'.repeat(201) }), /too long/);
  });

  it('rejects negative, zero, non-numeric and absurd prices', async () => {
    for (const price of [-1, 0, 'free', 1_000_000, '', true]) {
      await rejects(await post('products', { ...product, price }), /Price/);
      await rejects(await patch('products/p1', { price }), /Price/);
    }
  });

  it('rejects a missing body without crashing', async () => {
    await rejects(await server.request('POST', '/api/s1/colors', { userId: 'u1' }));
  });

  it('rejects references to another store', async () => {
    await rejects(await post('categories', { name: 'N', billboardId: 'b-other' }), /does not belong/);
    await rejects(await patch('categories/c1', { billboardId: 'b-other' }), /does not belong/);
    await rejects(await post('sizes', { name: 'N', value: 'v', categoryId: 'c-other' }), /does not belong/);
    await rejects(await patch('sizes/sz1', { categoryId: 'c-other' }), /does not belong/);
    for (const ref of [{ categoryId: 'c-other' }, { colorId: 'col-other' }, { sizeId: 'sz-other' }]) {
      await rejects(await post('products', { ...product, ...ref }), /does not belong/);
      await rejects(await patch('products/p1', ref), /does not belong/);
    }
    for (const variant of [{ sizeId: 'sz-other', colorId: 'col1', stock: 1 }, { sizeId: 'sz1', colorId: 'col-other', stock: 1 }]) {
      await rejects(await post('products', { ...product, variants: [variant] }), /does not belong/);
      await rejects(await patch('products/p1', { variants: [variant] }), /does not belong/);
    }
  });

  it("does not let a user write to someone else's store", async () => {
    const res = await server.request('POST', '/api/s2/colors', { body: { name: 'N', value: 'v' }, userId: 'u1' });
    assert.equal(res.status, 404);
    assert.equal(writes().length, 0);
  });

  it('answers 401, not 500, to a forged or expired token', async () => {
    for (const token of ['not-a-token', sign({ userId: 'u1' }, 'wrong-secret'), sign({ userId: 'u1', exp: 1 }, process.env.JWT_SECRET!)]) {
      const res = await server.request('GET', '/api/stores', { headers: { cookie: `Authorization=${token}` } });
      assert.equal(res.status, 401);
    }
  });

  it('rejects non-text login fields with 400', async () => {
    const res = await server.request('POST', '/api/auth/login', { body: { email: { not: '' }, password: 'x' } });
    assert.equal(res.status, 400);
    assert.equal(callsTo('user.findUnique').length, 0);
  });
});
