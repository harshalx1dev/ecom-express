import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { callsTo, ownerStubs, resetDb, startServer } from './helpers';

describe('delete rules', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let used: Record<string, number>;

  before(async () => { server = await startServer(); });
  after(() => server.close());

  const row = (args: any) => ({ id: args.where.id, storeId: 's1' });
  const model = (name: string) => ({ findUnique: row, delete: row, count: () => used[name] ?? 0 });

  beforeEach(() => {
    used = {};
    resetDb(ownerStubs({
      billboard: model('billboard'), category: model('category'), size: model('size'), color: model('color'),
      product: model('product'), orderItem: { count: () => used.orderItem ?? 0 },
      store: { delete: row },
    }));
  });

  const remove = (path: string) => server.request('DELETE', `/api/s1/${path}`, { userId: 'u1' });

  const cases = [
    { path: 'billboards/b1', model: 'billboard', users: 'category' },
    { path: 'categories/c1', model: 'category', users: 'product' },
    { path: 'categories/c1', model: 'category', users: 'size' },
    { path: 'sizes/sz1', model: 'size', users: 'product' },
    { path: 'colors/col1', model: 'color', users: 'product' },
    { path: 'products/p1', model: 'product', users: 'orderItem' },
  ];

  for (const test of cases) {
    it(`answers 409 for a ${test.model} used by a ${test.users}`, async () => {
      used[test.users] = 2;
      const res = await remove(test.path);
      assert.equal(res.status, 409);
      assert.equal(res.body.status, 'error');
      assert.equal(callsTo(`${test.model}.delete`).length, 0);
    });
  }

  for (const path of ['billboards/b1', 'categories/c1', 'sizes/sz1', 'colors/col1', 'products/p1']) {
    it(`deletes ${path} when nothing uses it`, async () => {
      assert.equal((await remove(path)).status, 200);
    });
  }

  it('suggests archiving an ordered product', async () => {
    used.orderItem = 1;
    assert.match((await remove('products/p1')).body.message, /Archive/);
  });

  it('explains why a store with content cannot be deleted', async () => {
    resetDb(ownerStubs({ store: { delete: () => { throw Object.assign(new Error('fk'), { code: 'P2003' }); } } }));
    const res = await server.request('DELETE', '/api/stores/s1', { userId: 'u1' });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /store still has/);
  });
});
