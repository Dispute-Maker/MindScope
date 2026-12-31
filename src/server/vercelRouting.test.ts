import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import vercelHandler from '../../api/index.ts';
import { closeAuthConnections } from './auth.ts';
import { normalizeVercelApiUrl } from './vercelUrl.ts';

test('normalizeVercelApiUrl restores rewritten /api/* routes and preserves OAuth query params', () => {
  const loginReq = { url: '/api/index?__path=auth/google&intent=login&returnTo=%2F' };
  assert.equal(
    normalizeVercelApiUrl(loginReq),
    '/api/auth/google?intent=login&returnTo=%2F'
  );

  const callbackReq = {
    url: '/api/index?__path=auth%2Fgoogle%2Fcallback&state=abc123&code=xyz789',
  };
  assert.equal(
    normalizeVercelApiUrl(callbackReq),
    '/api/auth/google/callback?state=abc123&code=xyz789'
  );

  const directReq = { url: '/api/auth/google?intent=login&returnTo=%2F' };
  assert.equal(
    normalizeVercelApiUrl(directReq),
    '/api/auth/google?intent=login&returnTo=%2F'
  );

  // Query param cannot override an already-resolved API route
  const overrideAttempt = { url: '/api/auth/google?__path=health&intent=login' };
  assert.equal(normalizeVercelApiUrl(overrideAttempt), '/api/auth/google?intent=login');

  // Traversal attempts are neutralized inside /api
  const traversalReq = { url: '/api/index?__path=../../etc/passwd' };
  assert.equal(normalizeVercelApiUrl(traversalReq), '/api/__invalid_path__');

  // Strips duplicate /api/api prefix if ever encountered
  const dupPrefix = { url: '/api/api/health' };
  assert.equal(normalizeVercelApiUrl(dupPrefix), '/api/health');

  // Deletes __path from pre-parsed req.query objects too
  const withParsedQuery = {
    url: '/api/index?__path=auth/me',
    query: { __path: 'auth/me', foo: 'bar' },
  };
  assert.equal(normalizeVercelApiUrl(withParsedQuery), '/api/auth/me');
  assert.deepEqual(withParsedQuery.query, { foo: 'bar' });
});

let mongo: MongoMemoryServer | null = null;
let server: Server | null = null;
let baseUrl = '';

before(async () => {
  process.env.NODE_ENV = 'test';
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  process.env.MONGODB_URI = mongo.getUri();
  process.env.MONGODB_DB = 'mindscope_routing_test';
  process.env.SESSION_SECRET = 'local-routing-test-secret-with-32-bytes';
  process.env.GOOGLE_CLIENT_ID = 'mindscope-routing-client';
  process.env.GOOGLE_CLIENT_SECRET = 'mindscope-routing-secret';
  process.env.GOOGLE_CALLBACK_URL = 'https://mindscopekhushi.vercel.app/api/auth/google/callback';

  server = http.createServer((req, res) => {
    void vercelHandler(req as never, res as never);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
}, { timeout: 90_000 });

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => (error ? reject(error) : resolve()));
    });
  }
  await closeAuthConnections();
  if (mongo) {
    await mongo.stop();
  }
}, { timeout: 45_000 });

test('Vercel serverless handler routes /api/health, /api/auth/google, callback, and unknown routes cleanly', async () => {
  const health = await fetch(`${baseUrl}/api/index?__path=health`, { redirect: 'manual' });
  assert.equal(health.status, 200);
  const healthBody = (await health.json()) as { status?: string; service?: string };
  assert.deepEqual(healthBody, { status: 'ok', service: 'mindscope' });

  const googleStart = await fetch(
    `${baseUrl}/api/index?__path=auth/google&intent=login&returnTo=%2F`,
    { redirect: 'manual' }
  );
  assert.equal(googleStart.status, 302);
  const authLocation = googleStart.headers.get('location') ?? '';
  assert.match(authLocation, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const parsedAuthUrl = new URL(authLocation);
  assert.equal(
    parsedAuthUrl.searchParams.get('redirect_uri'),
    'https://mindscopekhushi.vercel.app/api/auth/google/callback'
  );
  assert.ok(parsedAuthUrl.searchParams.get('state'));

  const me = await fetch(`${baseUrl}/api/index?__path=auth/me`, { redirect: 'manual' });
  assert.equal(me.status, 200);
  const meBody = (await me.json()) as { success?: boolean; user?: unknown };
  assert.deepEqual(meBody, { success: true, user: null });

  const callback = await fetch(
    `${baseUrl}/api/index?__path=auth/google/callback&error=access_denied`,
    { redirect: 'manual' }
  );
  // Missing session state redirects safely back to sign-in notice rather than 404
  assert.notEqual(callback.status, 404);
  assert.equal(callback.status, 303);
  assert.match(callback.headers.get('location') ?? '', /authNotice=google-cancelled/);

  const unknownApi = await fetch(`${baseUrl}/api/index?__path=unknown/nested/route`, {
    redirect: 'manual',
  });
  assert.equal(unknownApi.status, 404);
  assert.match(unknownApi.headers.get('content-type') ?? '', /application\/json/);
});
