import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { callsTo, resetDb, startServer } from './helpers';

describe('rate limiting', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let counts: Map<string, number>;

  before(async () => { server = await startServer(); });
  after(() => server.close());

  // Behaves like the upsert: one counter per key. The first template value is the key.
  const counter = (_sql: TemplateStringsArray, key: string) => {
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return [{ count: counts.get(key), expiresAt: new Date(Date.now() + 90_000) }];
  };
  const noUser = { findUnique: () => null };

  beforeEach(() => {
    counts = new Map();
    resetDb({ $queryRaw: counter, user: noUser });
  });

  const login = (email: string, ip: string) =>
    server.request('POST', '/api/auth/login', { body: { email, password: 'wrong' }, headers: { 'x-vercel-forwarded-for': ip } });

  it('answers 429 with Retry-After after 10 logins for one email, from any address', async () => {
    for (let i = 0; i < 10; i++) assert.equal((await login('a@example.com', `10.0.0.${i}`)).status, 401);
    const res = await login('A@Example.com ', '10.0.0.99');
    assert.equal(res.status, 429);
    assert.equal(res.body.status, 'error');
    assert.match(res.body.message, /try again in 2 minutes/);
    const retry = Number(res.headers.get('retry-after'));
    assert.ok(retry > 0 && retry <= 90);
  });

  it('counts each address separately and stores neither address nor email', async () => {
    for (let i = 0; i < 30; i++) assert.equal((await login(`user${i}@example.com`, '10.1.1.1')).status, 401);
    assert.equal((await login('other@example.com', '10.1.1.1')).status, 429);
    assert.equal((await login('other@example.com', '10.1.1.2')).status, 401);
    for (const key of counts.keys()) assert.match(key, /^login-(ip|email):[0-9a-f]{64}$/);
  });

  it('takes the first address of the forwarded chain', async () => {
    await login('a@example.com', '10.2.2.2, 172.16.0.1');
    await login('a@example.com', '10.2.2.2');
    const ipCounts = [...counts].filter(([key]) => key.startsWith('login-ip:'));
    assert.deepEqual(ipCounts.map(([, count]) => count), [2]);
  });

  it('limits signup and checkout', async () => {
    for (let i = 0; i < 10; i++) await server.request('POST', '/api/auth/register', { body: {} });
    assert.equal((await server.request('POST', '/api/auth/register', { body: {} })).status, 429);

    for (let i = 0; i < 30; i++) await server.request('POST', '/api/s1/checkout', { body: {} });
    const res = await server.request('POST', '/api/s1/checkout', { body: {}, headers: { origin: 'http://localhost:3000' } });
    assert.equal(res.status, 429);
    // The browser must still be able to read the message cross-origin
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3000');
  });

  it('does not count checkout preflights', async () => {
    await server.request('OPTIONS', '/api/s1/checkout', { headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'POST' } });
    assert.equal(callsTo('$queryRaw').length, 0);
  });

  it('lets requests through when the counter query fails (table not migrated yet)', async () => {
    resetDb({ $queryRaw: () => { throw Object.assign(new Error('relation "RateLimit" does not exist'), { code: 'P2010' }); }, user: noUser });
    for (let i = 0; i < 40; i++) assert.equal((await login('a@example.com', '10.3.3.3')).status, 401);
  });
});
