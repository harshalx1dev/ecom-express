import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { callsTo, ownerStubs, resetDb, startServer } from './helpers';
import { buildCatalog, STARTER_TEMPLATES } from '../src/libs/starter-catalog';
import { checkImages, checkPrice, checkText, LIMIT } from '../src/libs/validate';

const CATALOG = ['billboard', 'category', 'size', 'color', 'product'];

describe('starter catalog templates', () => {
  it('offers apparel, electronics and home', () => {
    assert.deepEqual(STARTER_TEMPLATES.map((t) => t.id), ['apparel', 'electronics', 'home']);
  });

  for (const template of STARTER_TEMPLATES) {
    it(`${template.id}: every row passes the rules of a normal write`, () => {
      const rows = buildCatalog(template, 's1');
      const ids = (list: { id: string }[]) => new Set(list.map((row) => row.id));

      for (const b of rows.billboards) assert.equal(checkText({ Label: [b.label, LIMIT.label], URL: [b.imageUrl, LIMIT.url], Color: [b.labelColor, LIMIT.value] }), null);
      for (const c of rows.categories) {
        assert.ok(c.name && ids(rows.billboards).has(c.billboardId));
        assert.equal(checkText({ Name: [c.name, LIMIT.name] }), null);
      }
      for (const s of [...rows.sizes, ...rows.colors]) {
        assert.ok(s.name && s.value);
        assert.equal(checkText({ Name: [s.name, LIMIT.name], Value: [s.value, LIMIT.value] }), null);
      }
      for (const p of rows.products) {
        assert.match(p.name, /^Sample /);
        assert.equal(checkText({ Name: [p.name, LIMIT.name] }), null);
        assert.equal(checkPrice(p.price), null);
        assert.equal(checkImages(rows.images.filter((image) => image.productId === p.id)), null);
        assert.ok(ids(rows.categories).has(p.categoryId) && ids(rows.colors).has(p.colorId));
        // A product's own size is one of its category's sizes
        assert.equal(rows.sizes.find((s) => s.id === p.sizeId)?.categoryId, p.categoryId);
      }
      const pairs = new Set<string>();
      for (const v of rows.variants) {
        assert.ok(ids(rows.sizes).has(v.sizeId) && ids(rows.colors).has(v.colorId));
        assert.ok(Number.isInteger(v.stock) && v.stock >= 0);
        const pair = `${v.productId}:${v.sizeId}:${v.colorId}`;
        assert.ok(!pairs.has(pair), 'size and color pair listed twice');
        pairs.add(pair);
      }
      assert.ok(rows.images.every((image) => image.url.startsWith('https://cdn.dummyjson.com/')));
      assert.equal(rows.categories.length, 4);
      assert.equal(rows.products.length, 12);
      assert.ok(rows.products.some((p) => p.isFeatured) && rows.products.some((p) => !p.isFeatured));
      assert.ok(rows.variants.length > 0);
    });
  }
});

describe('starter catalog endpoint', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let existing: Record<string, number>;

  before(async () => { server = await startServer(); });
  after(() => server.close());

  beforeEach(() => {
    existing = {};
    const model = (name: string) => ({ count: () => existing[name] ?? 0, createMany: (args: any) => ({ count: args.data.length }) });
    resetDb(ownerStubs({
      billboard: model('billboard'), category: model('category'), size: model('size'), color: model('color'),
      product: model('product'), image: model('image'), productVariant: model('productVariant'),
      store: { update: () => ({ id: 's1' }) },
    }));
  });

  const post = (body: unknown, userId: string | undefined = 'u1', path = '/api/s1/starter') =>
    server.request('POST', path, { body, userId });
  const inserts = () => CATALOG.reduce((sum, name) => sum + callsTo(`${name}.createMany`).length, 0);

  it('needs a session', async () => {
    assert.equal((await server.request('GET', '/api/s1/starter')).status, 401);
    assert.equal((await server.request('POST', '/api/s1/starter', { body: { template: 'home' } })).status, 401);
    assert.equal(inserts(), 0);
  });

  it('refuses a store the user does not own', async () => {
    assert.equal((await post({ template: 'home' }, 'u1', '/api/other/starter')).status, 404);
    assert.equal((await post({ template: 'home' }, 'u2')).status, 404);
    assert.equal(inserts(), 0);
  });

  it('refuses an unknown template', async () => {
    for (const body of [{}, { template: 'toys' }, { template: ['home'] }, { template: '__proto__' }]) {
      assert.equal((await post(body)).status, 400);
    }
    assert.equal(inserts(), 0);
  });

  for (const name of CATALOG) {
    it(`answers 409 when the store already has a ${name}`, async () => {
      existing[name] = 1;
      const res = await post({ template: 'apparel' });
      assert.equal(res.status, 409);
      assert.match(res.body.message, /already has a catalog/);
      assert.equal(inserts(), 0);
    });
  }

  it('adds the whole catalog to an empty store', async () => {
    const res = await post({ template: 'electronics' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.counts.products, 12);
    for (const name of [...CATALOG, 'image', 'productVariant']) {
      const [call] = callsTo(`${name}.createMany`);
      assert.ok(call.args[0].data.length > 0, name);
    }
    assert.ok(callsTo('product.createMany')[0].args[0].data.every((p: any) => p.storeId === 's1'));
    // The store row is locked before the emptiness check
    assert.equal(callsTo('store.update').length, 1);
  });

  it('lists the templates and whether the store is empty', async () => {
    const res = await server.request('GET', '/api/s1/starter', { userId: 'u1' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.empty, true);
    assert.equal(res.body.data.templates.length, 3);

    existing.color = 3;
    assert.equal((await server.request('GET', '/api/s1/starter', { userId: 'u1' })).body.data.empty, false);
  });
});
