// Test harness: swaps the Prisma client and Stripe for in-memory fakes before the app is loaded,
// so the tests need no database and no network.
import type { AddressInfo } from 'net';
import { sign } from 'jsonwebtoken';

// Set every variable the app reads, so configDotenv() (which never overrides) cannot pull in real ones from .env
Object.assign(process.env, {
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test',
  DATABASE_URL_MAIN: '',
  JWT_SECRET: 'test-only-secret',
  WHITELISTED_URLS: 'http://localhost:3000',
  STRIPE_API_KEY: 'sk_test_fake',
  STRIPE_WEBHOOK_SECRET: 'whsec_fake',
  FRONTEND_STORE_URL: 'http://localhost:3001',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
  CLOUDINARY_UPLOAD_PRESET: '',
});

// Controllers log the errors they handle; keep the test output readable
console.error = () => {};
console.warn = () => {};

type Fn = (...args: any[]) => any;
type Stubs = Record<string, any>;

let stubs: Stubs = {};
export let calls: { name: string; args: any[] }[] = [];

function invoke(name: string, fn: Fn | undefined, args: any[]) {
  calls.push({ name, args });
  // Anything a test did not stub fails loudly instead of pretending to succeed
  if (!fn) return Promise.reject(new Error(`Unstubbed database call: ${name}`));
  return Promise.resolve().then(() => fn(...args));
}

const fakeDb: any = new Proxy({}, {
  get(_target, model: string) {
    if (model === '$transaction') {
      return (input: any) => (typeof input === 'function' ? input(fakeDb) : Promise.all(input));
    }
    if (model.startsWith('$')) return (...args: any[]) => invoke(model, stubs[model], args);
    return new Proxy({}, {
      get: (_t, method: string) => (...args: any[]) => invoke(`${model}.${method}`, stubs[model]?.[method], args),
    });
  },
});

export const fakeStripe = {
  checkout: { sessions: { create: async (_params: any): Promise<any> => ({ url: 'https://stripe.test/session' }) } },
  webhooks: { constructEvent: (body: string, _signature: string, _secret: string): any => JSON.parse(body) },
};

/** Replace all database stubs. The rate limiter's query defaults to "first request in the window". */
export function resetDb(next: Stubs = {}) {
  calls = [];
  stubs = {
    $queryRaw: () => [{ count: 1, expiresAt: new Date(Date.now() + 60_000) }],
    $executeRaw: () => 0,
    ...next,
  };
}

export const callsTo = (name: string) => calls.filter((call) => call.name === name);

function stubModule(path: string, exports: unknown) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as unknown as NodeJS.Module;
}

stubModule('../src/libs/prisma-client', { __esModule: true, default: fakeDb });
stubModule('../src/libs/stripe', { __esModule: true, stripe: fakeStripe });

const app = require('../src/app').default;

export async function startServer() {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function request(method: string, path: string, options: { body?: unknown; userId?: string; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...options.headers };
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    if (options.userId) headers.cookie = `Authorization=${sign({ userId: options.userId }, process.env.JWT_SECRET!)}`;

    const res = await fetch(base + path, {
      method,
      headers,
      body: options.body === undefined ? undefined : typeof options.body === 'string' ? options.body : JSON.stringify(options.body),
    });
    const text = await res.text();
    let body: any = text;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body, headers: res.headers };
  }

  return { request, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

/** Stubs for a signed-in user who owns store "s1". */
export function ownerStubs(extra: Stubs = {}): Stubs {
  const store = { id: 's1', userId: 'u1', name: 'Shop', slug: 'shop' };
  const own = (args: any) => (args.where.id === 's1' && (!args.where.userId || args.where.userId === 'u1') ? store : null);
  const { store: storeExtra, ...rest } = extra;
  return {
    user: { findUnique: () => ({ id: 'u1', email: 'owner@example.com' }) },
    store: { findUnique: own, findFirst: own, ...storeExtra },
    ...rest,
  };
}
