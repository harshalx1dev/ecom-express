import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import { ownerStubs, resetDb, startServer } from './helpers';

describe('signed Cloudinary uploads', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  const now = () => Math.round(Date.now() / 1000);
  const params = () => ({ timestamp: now(), upload_preset: 'next_ecom_admin_preset', source: 'uw' });
  const sign = (paramsToSign: unknown, userId: string | undefined = 'u1') =>
    server.request('POST', '/api/cloudinary/sign', { body: { paramsToSign }, userId });

  before(async () => { server = await startServer(); });
  after(() => server.close());
  beforeEach(() => {
    resetDb(ownerStubs());
    process.env.CLOUDINARY_API_KEY = 'key';
    process.env.CLOUDINARY_API_SECRET = 'secret';
  });

  it('requires a signed-in user', async () => {
    const res = await server.request('POST', '/api/cloudinary/sign', { body: { paramsToSign: params() } });
    assert.equal(res.status, 401);
  });

  it('answers 501 while the credentials are unset', async () => {
    process.env.CLOUDINARY_API_SECRET = '';
    const res = await sign(params());
    assert.equal(res.status, 501);
    assert.match(res.body.message, /CLOUDINARY_API_SECRET/);
  });

  it('signs what the upload widget sends', async () => {
    const sent = params();
    const res = await sign(sent);
    assert.equal(res.status, 200);
    const expected = createHash('sha1')
      .update(`source=uw&timestamp=${sent.timestamp}&upload_preset=next_ecom_admin_presetsecret`)
      .digest('hex');
    assert.equal(res.body.signature, expected);
  });

  it('refuses other parameters, presets and stale timestamps', async () => {
    for (const bad of [
      { ...params(), public_id: 'someone-elses-image' },
      { ...params(), overwrite: true },
      { ...params(), upload_preset: 'another' },
      { timestamp: now() },
      { ...params(), timestamp: now() - 7200 },
      { ...params(), source: 'uw&public_id=x' },
      null,
    ]) {
      const res = await sign(bad);
      assert.equal(res.status, 400, JSON.stringify(bad));
      assert.equal(res.body.signature, undefined);
    }
  });
});
