import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { callsTo, ownerStubs, resetDb, startServer } from './helpers';

describe('archived products', () => {
  let server: Awaited<ReturnType<typeof startServer>>;

  before(async () => { server = await startServer(); });
  after(() => server.close());

  beforeEach(() => {
    const all = [{ id: 'live', isArchived: false }, { id: 'old', isArchived: true }];
    resetDb(ownerStubs({
      product: { findMany: (args: any) => all.filter((p) => args.where.isArchived === undefined || p.isArchived === args.where.isArchived) },
    }));
  });

  const list = (query: string, userId?: string) => server.request('GET', `/api/s1/products${query}`, { userId });
  const ids = (res: { body: any }) => res.body.data.map((p: { id: string }) => p.id);

  it('keeps them out of the public list, signed in or not', async () => {
    for (const userId of [undefined, 'u1']) {
      for (const query of ['', '?includeArchived=false', '?includeArchived=1', '?includeArchived=true&includeArchived=true', '?isArchived=true']) {
        assert.deepEqual(ids(await list(query, userId)), ['live'], `${query} ${userId}`);
      }
    }
  });

  it('never gives them to an anonymous request', async () => {
    const res = await list('?includeArchived=true');
    assert.equal(res.status, 401);
    assert.equal(res.body.data, undefined);
    assert.equal(callsTo('product.findMany').length, 0);
  });

  it('rejects a forged token', async () => {
    const res = await server.request('GET', '/api/s1/products?includeArchived=true', { headers: { cookie: 'Authorization=not-a-token' } });
    assert.equal(res.status, 401);
    assert.equal(callsTo('product.findMany').length, 0);
  });

  it('never gives them to another user', async () => {
    const res = await list('?includeArchived=true', 'u2');
    assert.equal(res.status, 404);
    assert.equal(callsTo('product.findMany').length, 0);
  });

  it('gives the owner everything, uncached', async () => {
    const res = await list('?includeArchived=true', 'u1');
    assert.equal(res.status, 200);
    assert.deepEqual(ids(res), ['live', 'old']);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  });
});
