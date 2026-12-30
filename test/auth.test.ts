import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hashSync } from 'bcrypt';
import { resetDb, startServer } from './helpers';

describe('auth', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  const account = { id: 'u1', email: 'owner@example.com', name: 'Owner', password: hashSync('right-password', 4) };

  before(async () => { server = await startServer(); });
  after(() => server.close());
  beforeEach(() => resetDb({ user: { findUnique: (args: any) => (args.where.email === account.email || args.where.id === account.id ? account : null) } }));

  const login = (email: string, password: string) => server.request('POST', '/api/auth/login', { body: { email, password } });

  it('logs in with the right password and sets the cookie', async () => {
    const res = await login(account.email, 'right-password');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie') ?? '', /^Authorization=.+HttpOnly/);
    assert.equal(res.body.data.password, undefined);
  });

  it('answers the same 401 for an unknown email and a wrong password', async () => {
    const wrong = await login(account.email, 'wrong-password');
    const unknown = await login('nobody@example.com', 'wrong-password');
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
  });

  it('rejects protected routes without a cookie', async () => {
    const res = await server.request('GET', '/api/stores');
    assert.equal(res.status, 401);
  });
});
