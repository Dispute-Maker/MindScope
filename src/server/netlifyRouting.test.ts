import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { handler as netlifyHandler } from '../../netlify/functions/api.ts';
import { closeAuthConnections } from './auth.ts';
import {
  normalizeNetlifyApiPath,
  normalizeNetlifyEvent,
  type NetlifyFunctionEvent,
} from './netlifyUrl.ts';

interface NetlifyResponse {
  statusCode: number;
  body: string;
  isBase64Encoded?: boolean;
  headers?: Record<string, string>;
  multiValueHeaders?: Record<string, string[]>;
}

function getHeader(response: NetlifyResponse, name: string): string {
  const lower = name.toLowerCase();
  const single = Object.entries(response.headers ?? {}).find(
    ([k]) => k.toLowerCase() === lower
  )?.[1];
  if (single !== undefined) return single;
  const multi = Object.entries(response.multiValueHeaders ?? {}).find(
    ([k]) => k.toLowerCase() === lower
  )?.[1];
  return multi?.[0] ?? '';
}

function getCookies(response: NetlifyResponse): string[] {
  const multi = Object.entries(response.multiValueHeaders ?? {}).find(
    ([k]) => k.toLowerCase() === 'set-cookie'
  )?.[1];
  if (multi && multi.length > 0) return multi;
  const single = getHeader(response, 'set-cookie');
  return single ? [single] : [];
}

function buildCookieHeader(cookies: string[]): string {
  return cookies.map((cookie) => cookie.split(';')[0]).join('; ');
}

function makeEvent(overrides: NetlifyFunctionEvent = {}): NetlifyFunctionEvent {
  return {
    httpMethod: 'GET',
    path: '/.netlify/functions/api/health',
    headers: {
      host: 'mindscope.netlify.app',
      'x-forwarded-proto': 'https',
    },
    body: '',
    isBase64Encoded: false,
    requestContext: {},
    ...overrides,
  };
}

test('normalizeNetlifyApiPath resolves proxied, direct, duplicate, and invalid paths safely', () => {
  assert.equal(normalizeNetlifyApiPath('/.netlify/functions/api/health'), '/api/health');
  assert.equal(
    normalizeNetlifyApiPath('/.netlify/functions/api/auth/google/callback'),
    '/api/auth/google/callback'
  );
  assert.equal(normalizeNetlifyApiPath('/.netlify/functions/api'), '/api');
  assert.equal(normalizeNetlifyApiPath('/.netlify/functions/api/'), '/api');
  assert.equal(normalizeNetlifyApiPath('/api/auth/me'), '/api/auth/me');
  assert.equal(normalizeNetlifyApiPath('/api/api/health'), '/api/health');
  assert.equal(
    normalizeNetlifyApiPath('/.netlify/functions/api/api/chat'),
    '/api/chat'
  );
  assert.equal(
    normalizeNetlifyApiPath('/.netlify/functions/api/../../etc/passwd'),
    '/api/__invalid_path__'
  );
});

test('normalizeNetlifyEvent preserves rawQuery OAuth params and Netlify client IP', () => {
  const normalized = normalizeNetlifyEvent({
    httpMethod: 'GET',
    path: '/.netlify/functions/api/auth/google',
    rawQuery: 'intent=login&returnTo=%2Fassessment&state=abc123',
    headers: {
      host: 'mindscope.netlify.app',
      'x-nf-client-connection-ip': '203.0.113.10',
    },
  });

  assert.equal(normalized.path, '/api/auth/google');
  assert.equal(normalized.headers?.['x-forwarded-for'], '203.0.113.10');
  assert.deepEqual(normalized.multiValueQueryStringParameters, {
    intent: ['login'],
    returnTo: ['/assessment'],
    state: ['abc123'],
  });
});

let mongo: MongoMemoryServer | null = null;
const originalEnv: Record<string, string | undefined> = {};

before(async () => {
  for (const key of [
    'NODE_ENV',
    'MONGODB_URI',
    'MONGODB_DB',
    'SESSION_SECRET',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_CALLBACK_URL',
    'APP_URL',
  ]) {
    originalEnv[key] = process.env[key];
  }

  process.env.NODE_ENV = 'test';
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  process.env.MONGODB_URI = mongo.getUri();
  process.env.MONGODB_DB = 'mindscope_netlify_test';
  process.env.SESSION_SECRET = 'local-netlify-test-secret-with-32-bytes';
  process.env.GOOGLE_CLIENT_ID = 'mindscope-netlify-client';
  process.env.GOOGLE_CLIENT_SECRET = 'mindscope-netlify-secret';
  process.env.APP_URL = 'https://mindscope.netlify.app';
  process.env.GOOGLE_CALLBACK_URL = 'https://mindscope.netlify.app/api/auth/google/callback';
}, { timeout: 90_000 });

after(async () => {
  await closeAuthConnections();
  if (mongo) {
    await mongo.stop();
  }
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}, { timeout: 45_000 });

test('Netlify Function handler serves health, auth sessions, OAuth redirects, origin checks, and JSON 404s', async () => {
  const ctx: { callbackWaitsForEmptyEventLoop?: boolean } = {};

  const health = (await netlifyHandler(
    makeEvent({ path: '/.netlify/functions/api/health' }),
    ctx
  )) as unknown as NetlifyResponse;
  assert.equal(ctx.callbackWaitsForEmptyEventLoop, false);
  assert.equal(health.statusCode, 200);
  assert.deepEqual(JSON.parse(health.body), { status: 'ok', service: 'mindscope' });

  const guestMe = (await netlifyHandler(
    makeEvent({ path: '/.netlify/functions/api/auth/me' }),
    {}
  )) as unknown as NetlifyResponse;
  assert.equal(guestMe.statusCode, 200);
  assert.deepEqual(JSON.parse(guestMe.body), { success: true, user: null });

  // Signup + session persistence round-trip via Set-Cookie
  const signup = (await netlifyHandler(
    makeEvent({
      httpMethod: 'POST',
      path: '/.netlify/functions/api/auth/signup',
      headers: {
        host: 'mindscope.netlify.app',
        origin: 'https://mindscope.netlify.app',
        'content-type': 'application/json',
        'x-forwarded-proto': 'https',
      },
      body: JSON.stringify({
        name: 'Netlify Tester',
        email: 'netlify-tester@example.com',
        password: 'GentleCalmPassword123!',
      }),
    }),
    {}
  )) as unknown as NetlifyResponse;
  assert.equal(signup.statusCode, 201);
  const cookies = getCookies(signup);
  assert.ok(cookies.some((c) => c.startsWith('mindscope.sid=')));

  const authedMe = (await netlifyHandler(
    makeEvent({
      path: '/.netlify/functions/api/auth/me',
      headers: {
        host: 'mindscope.netlify.app',
        'x-forwarded-proto': 'https',
        cookie: buildCookieHeader(cookies),
      },
    }),
    {}
  )) as unknown as NetlifyResponse;
  assert.equal(authedMe.statusCode, 200);
  const meData = JSON.parse(authedMe.body) as {
    success?: boolean;
    user?: { email?: string; name?: string } | null;
  };
  assert.equal(meData.success, true);
  assert.equal(meData.user?.email, 'netlify-tester@example.com');
  assert.equal(meData.user?.name, 'Netlify Tester');

  // Cross-origin POST must be blocked
  const forbidden = (await netlifyHandler(
    makeEvent({
      httpMethod: 'POST',
      path: '/.netlify/functions/api/auth/logout',
      headers: {
        host: 'mindscope.netlify.app',
        origin: 'https://evil.example.com',
        'x-forwarded-proto': 'https',
        cookie: buildCookieHeader(cookies),
      },
      body: '{}',
    }),
    {}
  )) as unknown as NetlifyResponse;
  assert.equal(forbidden.statusCode, 403);

  // Google OAuth start preserves redirect_uri and state via rawQuery
  const googleStart = (await netlifyHandler(
    makeEvent({
      path: '/.netlify/functions/api/auth/google',
      rawQuery: 'intent=login&returnTo=%2F',
    }),
    {}
  )) as unknown as NetlifyResponse;
  assert.equal(googleStart.statusCode, 302);
  const authLocation = getHeader(googleStart, 'location');
  assert.match(authLocation, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const parsedAuth = new URL(authLocation);
  assert.equal(
    parsedAuth.searchParams.get('redirect_uri'),
    'https://mindscope.netlify.app/api/auth/google/callback'
  );
  assert.ok(parsedAuth.searchParams.get('state'));

  // Google OAuth callback denial redirects cleanly back to sign-in notice
  const callback = (await netlifyHandler(
    makeEvent({
      path: '/.netlify/functions/api/auth/google/callback',
      rawQuery: 'error=access_denied',
    }),
    {}
  )) as unknown as NetlifyResponse;
  assert.equal(callback.statusCode, 303);
  assert.match(getHeader(callback, 'location'), /authNotice=google-cancelled/);

  // Unknown API routes return JSON 404 (never SPA HTML)
  const unknown = (await netlifyHandler(
    makeEvent({ path: '/.netlify/functions/api/unknown/nested/route' }),
    {}
  )) as unknown as NetlifyResponse;
  assert.equal(unknown.statusCode, 404);
  assert.match(getHeader(unknown, 'content-type'), /application\/json/);
});
