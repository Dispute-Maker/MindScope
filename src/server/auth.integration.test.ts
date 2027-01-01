import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import nock from 'nock';
import {
  createApp,
  parseActivepiecesChatResponseText,
  resolveActivepiecesChatWebhookTarget,
} from '../../server.ts';
import { closeAuthConnections } from './auth.ts';

interface ApiResult {
  success: boolean;
  user?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
    hasGoogleLinked?: boolean;
    hasPassword?: boolean;
  } | null;
  error?: string;
  code?: string;
  notice?: string;
  pending?: boolean;
  recordId?: string;
  reply?: string;
  deliveredToWebhook?: boolean;
  emailDeliveryStatus?: string;
  accountName?: string;
  accountEmail?: string;
  reflection?: Record<string, unknown>;
  assessments?: { id: string; createdAt: string; answers: Record<string, unknown> }[];
  reports?: { id: string; createdAt: string; reflection: Record<string, unknown> }[];
}

let mongo: MongoMemoryServer;
let server: Server;
let baseUrl: string;
let testClient: InstanceType<typeof MongoClient>;

function cookieFrom(response: Response): string | undefined {
  return response.headers.get('set-cookie')?.split(';', 1)[0];
}

async function request(
  path: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
    cookie?: string;
    redirect?: RequestRedirect;
  } = {}
): Promise<{ response: Response; body: ApiResult; cookie?: string }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    redirect: options.redirect ?? 'manual',
    signal: AbortSignal.timeout(20_000),
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let body: ApiResult = { success: false };
  try {
    body = (await response.json()) as ApiResult;
  } catch {
    body = { success: false };
  }
  return { response, body, cookie: cookieFrom(response) };
}

async function beginGoogle(
  intent: 'login' | 'link' = 'login',
  cookie?: string,
  returnTo = '/'
): Promise<{ cookie: string; state: string }> {
  const query = new URLSearchParams({ intent, returnTo });
  const { response, cookie: newCookie } = await request(`/api/auth/google?${query}`, { cookie });
  assert.equal(response.status, 302);
  const authorizationUrl = new URL(response.headers.get('location') ?? '');
  const state = authorizationUrl.searchParams.get('state');
  assert.ok(state);
  const sessionCookie = newCookie ?? cookie;
  assert.ok(sessionCookie);
  return { cookie: sessionCookie, state };
}

function mockGoogleProfile(
  subject: string,
  email: string,
  name: string,
  picture?: string
): void {
  nock('https://www.googleapis.com')
    .post('/oauth2/v4/token')
    .reply(200, { access_token: 'test-access-token', token_type: 'Bearer', expires_in: 3600 })
    .get('/oauth2/v3/userinfo')
    .query({ access_token: 'test-access-token' })
    .reply(200, {
      sub: subject,
      email,
      email_verified: true,
      name,
      ...(picture ? { picture } : {}),
    });
}

async function finishGoogle(
  state: string,
  cookie: string,
  code = 'test-code'
): Promise<{ response: Response; cookie?: string }> {
  const query = new URLSearchParams({ state, code });
  const { response, cookie: newCookie } = await request(
    `/api/auth/google/callback?${query}`,
    { cookie }
  );
  return { response, cookie: newCookie };
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_DB = 'mindscope_auth_test';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/mindscope_auth_test';
  process.env.SESSION_SECRET = 'local-integration-test-secret-with-32-bytes';
  process.env.GOOGLE_CLIENT_ID = 'mindscope-test-client';
  process.env.GOOGLE_CLIENT_SECRET = 'mindscope-test-secret';
  process.env.GOOGLE_CALLBACK_URL = 'http://localhost:3018/api/auth/google/callback';

  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  nock.disableNetConnect();
  nock.enableNetConnect('127.0.0.1');
  const app = await createApp({ serveFrontend: false });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
}, { timeout: 90_000 });

after(async () => {
  nock.abortPendingRequests();
  nock.cleanAll();
  const cleanupErrors: unknown[] = [];
  try {
    if (server) {
      try {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (testClient) {
      try {
        await testClient.close();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await closeAuthConnections();
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (mongo) {
      try {
        await mongo.stop();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
  } finally {
    nock.enableNetConnect();
  }
  if (cleanupErrors.length > 0) {
    throw new AggregateError(cleanupErrors, 'Authentication integration test cleanup failed.');
  }
}, { timeout: 45_000 });

test('email auth, session persistence, outage recovery, and Google account flows', {
  timeout: 90_000,
}, async (t) => {
  await t.test('returns 503 during a database outage and recovers when storage returns', async () => {
    const unavailable = await request('/api/auth/me');
    assert.equal(unavailable.response.status, 503);
    assert.equal(unavailable.body.code, 'SERVICE_UNAVAILABLE');

    process.env.MONGODB_URI = mongo.getUri();
    const recovered = await request('/api/auth/me');
    assert.equal(recovered.response.status, 200);
    assert.equal(recovered.body.user, null);
  });

  let localCookie = '';
  let localUserId = '';
  await t.test('signs up, rejects duplicates and wrong passwords, persists sessions, and signs out', async () => {
    const signup = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'MindScope Tester', email: 'Tester@example.test', password: 'correct horse battery' },
    });
    assert.equal(signup.response.status, 201);
    assert.deepEqual(Object.keys(signup.body.user ?? {}).sort(), [
      'avatarUrl',
      'email',
      'hasGoogleLinked',
      'hasPassword',
      'id',
      'name',
    ]);
    assert.equal(signup.body.user?.avatarUrl, null);
    assert.equal(signup.body.user?.hasGoogleLinked, false);
    assert.equal(signup.body.user?.hasPassword, true);
    assert.ok(signup.cookie);
    localCookie = signup.cookie;
    localUserId = signup.body.user?.id ?? '';
    assert.ok(localUserId);

    const persisted = await request('/api/auth/me', { cookie: localCookie });
    assert.equal(persisted.body.user?.id, localUserId);

    const duplicate = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Duplicate', email: 'tester@example.test', password: 'correct horse battery' },
    });
    assert.equal(duplicate.response.status, 409);
    assert.equal(duplicate.body.code, 'ACCOUNT_EXISTS');

    const wrongPassword = await request('/api/auth/signin', {
      method: 'POST',
      body: { email: 'tester@example.test', password: 'incorrect password' },
    });
    assert.equal(wrongPassword.response.status, 401);
    assert.equal(wrongPassword.body.code, 'INVALID_CREDENTIALS');

    const logout = await request('/api/auth/logout', {
      method: 'POST',
      body: {},
      cookie: localCookie,
    });
    assert.equal(logout.response.status, 200);
    const signedOut = await request('/api/auth/me', { cookie: localCookie });
    assert.equal(signedOut.body.user, null);

    const signin = await request('/api/auth/signin', {
      method: 'POST',
      body: { email: 'tester@example.test', password: 'correct horse battery' },
    });
    assert.equal(signin.response.status, 200);
    assert.equal(signin.body.user?.id, localUserId);
    assert.ok(signin.cookie);
    localCookie = signin.cookie;
  });

  await t.test('returns to the sign-in page with a cancellation notice after Google is cancelled', async () => {
    const { cookie, state } = await beginGoogle('login', localCookie);
    const query = new URLSearchParams({ state, error: 'access_denied' });
    const cancelled = await request(`/api/auth/google/callback?${query}`, { cookie });
    assert.equal(cancelled.response.status, 303);
    assert.match(cancelled.response.headers.get('location') ?? '', /authNotice=google-cancelled/);
    assert.equal(nock.isDone(), true);
  });

  let googleCookie = '';
  let googleUserId = '';
  await t.test('creates a Google account, persists and updates profile picture, and updates display name', async () => {
    const firstPicture = 'https://lh3.googleusercontent.com/a/initial-avatar=s96-c';
    const updatedPicture = 'https://lh3.googleusercontent.com/a/updated-avatar=s96-c';
    const first = await beginGoogle('login', undefined, '/protected?tab=report');
    mockGoogleProfile('google-subject-one', 'google@example.test', 'Google Tester', firstPicture);
    const created = await finishGoogle(first.state, first.cookie);
    assert.equal(created.response.status, 303);
    assert.equal(created.response.headers.get('location'), '/protected?tab=report');
    assert.ok(created.cookie);
    googleCookie = created.cookie;
    const profile = await request('/api/auth/me', { cookie: googleCookie });
    assert.equal(profile.body.user?.email, 'google@example.test');
    assert.equal(profile.body.user?.avatarUrl, firstPicture);
    assert.equal(profile.body.user?.hasGoogleLinked, true);
    assert.equal(profile.body.user?.hasPassword, false);
    googleUserId = profile.body.user?.id ?? '';
    assert.ok(googleUserId);

    const guestUpdate = await request('/api/auth/profile', {
      method: 'POST',
      body: { name: 'Should Fail' },
    });
    assert.equal(guestUpdate.response.status, 401);

    const invalidUpdate = await request('/api/auth/profile', {
      method: 'POST',
      cookie: googleCookie,
      body: { name: '   ' },
    });
    assert.equal(invalidUpdate.response.status, 400);

    const renamed = await request('/api/auth/profile', {
      method: 'POST',
      cookie: googleCookie,
      body: { name: 'Updated Google Name' },
    });
    assert.equal(renamed.response.status, 200);
    assert.equal(renamed.body.user?.name, 'Updated Google Name');
    assert.equal(renamed.body.user?.avatarUrl, firstPicture);

    await request('/api/auth/logout', { method: 'POST', body: {}, cookie: googleCookie });
    const returning = await beginGoogle();
    mockGoogleProfile('google-subject-one', 'google@example.test', 'Google Tester', updatedPicture);
    const signedIn = await finishGoogle(returning.state, returning.cookie);
    assert.equal(signedIn.response.status, 303);
    assert.ok(signedIn.cookie);
    googleCookie = signedIn.cookie;
    const returnedProfile = await request('/api/auth/me', { cookie: googleCookie });
    assert.equal(returnedProfile.body.user?.id, googleUserId);
    assert.equal(returnedProfile.body.user?.avatarUrl, updatedPicture);
    assert.equal(returnedProfile.body.user?.name, 'Updated Google Name');
  });

  await t.test('links an existing password account only after password verification', async () => {
    const account = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Link Tester', email: 'link@example.test', password: 'correct horse battery' },
    });
    assert.ok(account.cookie);
    const accountId = account.body.user?.id;
    await request('/api/auth/logout', { method: 'POST', body: {}, cookie: account.cookie });

    const linkedAvatar = 'https://lh3.googleusercontent.com/a/linked-avatar=s96-c';
    const google = await beginGoogle();
    mockGoogleProfile('google-link-subject', 'link@example.test', 'Link Tester', linkedAvatar);
    const pending = await finishGoogle(google.state, google.cookie);
    assert.equal(pending.response.status, 303);
    assert.match(pending.response.headers.get('location') ?? '', /google-link-required/);
    const pendingCookie = pending.cookie ?? google.cookie;
    const status = await request('/api/auth/google/link/status', { cookie: pendingCookie });
    assert.equal(status.body.pending, true);

    const invalid = await request('/api/auth/signin', {
      method: 'POST',
      cookie: pendingCookie,
      body: { email: 'link@example.test', password: 'not the password' },
    });
    assert.equal(invalid.response.status, 401);
    const verified = await request('/api/auth/signin', {
      method: 'POST',
      cookie: pendingCookie,
      body: { email: 'link@example.test', password: 'correct horse battery' },
    });
    assert.equal(verified.response.status, 200);
    assert.equal(verified.body.notice, 'google-linked');
    assert.equal(verified.body.user?.id, accountId);
    assert.equal(verified.body.user?.avatarUrl, linkedAvatar);
    assert.equal(verified.body.user?.hasGoogleLinked, true);
    assert.ok(verified.cookie);

    const linkedLogin = await beginGoogle('login');
    mockGoogleProfile('google-link-subject', 'link@example.test', 'Link Tester', linkedAvatar);
    const linked = await finishGoogle(linkedLogin.state, linkedLogin.cookie);
    assert.equal(linked.response.status, 303);
    assert.ok(linked.cookie);
    const profile = await request('/api/auth/me', { cookie: linked.cookie });
    assert.equal(profile.body.user?.id, accountId);
    assert.equal(profile.body.user?.avatarUrl, linkedAvatar);
  });

  await t.test('links while signed in and preserves account content on a conflicting Google account', async () => {
    const account = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Content Owner', email: 'owner@example.test', password: 'correct horse battery' },
    });
    assert.ok(account.cookie);
    const accountId = account.body.user?.id;
    const { cookie, state } = await beginGoogle('link', account.cookie);
    mockGoogleProfile('google-owner-subject', 'owner@example.test', 'Content Owner');
    const linked = await finishGoogle(state, cookie);
    assert.equal(linked.response.status, 303);
    const linkedCookie = linked.cookie ?? cookie;
    const linkedProfile = await request('/api/auth/me', { cookie: linkedCookie });
    assert.equal(linkedProfile.body.user?.id, accountId);

    testClient = new MongoClient(mongo.getUri(), { serverSelectionTimeoutMS: 5_000 });
    await testClient.connect();
    const content = testClient.db('mindscope_auth_test').collection('wellnessReports');
    await content.insertOne({ userId: accountId, report: 'preserved test content' });

    const conflicting = await beginGoogle('link', linkedCookie);
    mockGoogleProfile('google-conflicting-subject', 'owner@example.test', 'Content Owner');
    const conflict = await finishGoogle(conflicting.state, conflicting.cookie);
    assert.equal(conflict.response.status, 303);
    assert.match(conflict.response.headers.get('location') ?? '', /google-link-conflict/);
    const unchanged = await request('/api/auth/me', { cookie: linkedCookie });
    assert.equal(unchanged.body.user?.id, accountId);
    assert.equal(await content.countDocuments({ userId: accountId }), 1);
    const storedUser = await testClient
      .db('mindscope_auth_test')
      .collection('authUsers')
      .findOne({ email: 'owner@example.test' });
    assert.equal(storedUser?.googleSub, 'google-owner-subject');
  });

  await t.test('returns a safe error after a failed Google token exchange', async () => {
    const google = await beginGoogle();
    nock('https://www.googleapis.com')
      .post('/oauth2/v4/token')
      .reply(500, { error: 'temporarily_unavailable' });
    const failed = await finishGoogle(google.state, google.cookie, 'failed-code');
    assert.equal(failed.response.status, 303);
    assert.match(failed.response.headers.get('location') ?? '', /authNotice=google-error/);
    assert.equal(nock.isDone(), true);
  });

  await t.test('protects assessment and report history by authenticated account', async () => {
    const answers = {
      emotional_state: 3,
      stress_frequency: 3,
      sleep_quality: 3,
      energy_level: 3,
      concentration: 3,
      worry_anxiety: 3,
      emotional_expression: 3,
      social_support: 3,
      daily_impact: 3,
      duration: 'about_a_month',
      improvement_goal: 'Make time to rest',
      safety_check: 'safe',
    };
    const submission = {
      name: 'Owner A',
      email: 'owner-a@example.test',
      consent: true,
      answers,
      userId: 'frontend-supplied-id-must-be-ignored',
    };

    const guestAssessment = await request('/api/assessment', {
      method: 'POST',
      body: submission,
    });
    assert.equal(guestAssessment.response.status, 401);
    const guestChat = await request('/api/chat', {
      method: 'POST',
      body: { sessionId: 'session_owner_a', chatInput: 'hello' },
    });
    assert.equal(guestChat.response.status, 401);
    const guestHistory = await request('/api/reports');
    assert.equal(guestHistory.response.status, 401);

    const ownerA = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Owner A', email: 'owner-a@example.test', password: 'correct horse battery' },
    });
    const ownerB = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Owner B', email: 'owner-b@example.test', password: 'correct horse battery' },
    });
    assert.ok(ownerA.cookie);
    assert.ok(ownerB.cookie);

    const previousAssessmentWebhookUrl = process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL;
    delete process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL;

    let created: { response: Response; body: ApiResult; cookie?: string };
    try {
      created = await request('/api/assessment', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: submission,
      });
    } finally {
      if (previousAssessmentWebhookUrl === undefined) {
        delete process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL;
      } else {
        process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL = previousAssessmentWebhookUrl;
      }
    }
    assert.equal(created.response.status, 200);
    assert.equal(created.body.success, true);
    assert.equal(created.body.deliveredToWebhook, false);
    assert.equal(created.body.emailDeliveryStatus, 'not_configured');
    assert.ok(created.body.reflection);
    assert.ok(created.body.recordId);

    const ownAssessments = await request('/api/assessments', { cookie: ownerA.cookie });
    const ownReports = await request('/api/reports', { cookie: ownerA.cookie });
    assert.equal(ownAssessments.response.status, 200);
    assert.equal(ownReports.response.status, 200);
    assert.equal(ownAssessments.body.assessments?.length, 1);
    assert.equal(ownReports.body.reports?.length, 1);
    const recordId = ownReports.body.reports?.[0]?.id;
    assert.ok(recordId);
    assert.equal(recordId, created.body.recordId);
    assert.equal(ownAssessments.body.assessments?.[0]?.id, recordId);

    const otherAssessments = await request('/api/assessments', { cookie: ownerB.cookie });
    const otherReports = await request('/api/reports', { cookie: ownerB.cookie });
    assert.deepEqual(otherAssessments.body.assessments, []);
    assert.deepEqual(otherReports.body.reports, []);
    assert.equal(
      (await request(`/api/assessments/${recordId}`, { cookie: ownerB.cookie })).response.status,
      404
    );
    assert.equal(
      (await request(`/api/reports/${recordId}`, { cookie: ownerB.cookie })).response.status,
      404
    );

    // Activepieces webhook integration (intercepted locally for hooks.example.test only)
    process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL = 'https://hooks.example.test/assessment';
    process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL = 'https://hooks.example.test/chat';
    process.env.ACTIVEPIECES_WEBHOOK_SECRET = 'test-shared-secret';
    const originalFetch = globalThis.fetch;
    let assessmentCalls = 0;
    const seenAssessmentBodies: Array<Record<string, unknown>> = [];
    let assessmentMode: 'ok' | 'error' | 'rate_limit' | 'invalid_html' | 'explicit_failure' | 'timeout' = 'ok';
    let chatCalls = 0;
    const seenChatBodies: Array<Record<string, unknown>> = [];
    let chatMode: 'output' | 'rate_limit' | 'error' | 'empty' | 'timeout' = 'output';
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://hooks.example.test/assessment') {
        const headers = new Headers(init?.headers);
        assert.equal(headers.get('x-mindscope-webhook-secret'), 'test-shared-secret');
        assessmentCalls += 1;
        seenAssessmentBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        if (assessmentMode === 'rate_limit') {
          return new Response('Too many requests', { status: 429 });
        }
        if (assessmentMode === 'error') {
          return new Response('Upstream error', { status: 500 });
        }
        if (assessmentMode === 'invalid_html') {
          return new Response('<!doctype html><html><body>Error</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        }
        if (assessmentMode === 'explicit_failure') {
          return new Response(JSON.stringify({ success: false, status: 'failed' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (assessmentMode === 'timeout') {
          const abortErr = new Error('Timed out');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        return new Response(JSON.stringify({ status: 'sent', emailSent: true, success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://hooks.example.test/chat') {
        const headers = new Headers(init?.headers);
        assert.equal(headers.get('x-mindscope-webhook-secret'), 'test-shared-secret');
        chatCalls += 1;
        const parsedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        seenChatBodies.push(parsedBody);
        if (chatMode === 'rate_limit') {
          return new Response('Too many requests', { status: 429 });
        }
        if (chatMode === 'error') {
          return new Response('Upstream error', { status: 500 });
        }
        if (chatMode === 'empty') {
          return new Response(JSON.stringify({ output: '   ' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (chatMode === 'timeout') {
          const abortErr = new Error('Timed out');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        return new Response(JSON.stringify({ output: `Reply #${chatCalls} from Activepieces!` }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    };
    try {
      const retried = await request('/api/assessment', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: {
          ...submission,
          name: 'Spoofed Name',
          email: 'spoofed@example.test',
          existingRecordId: recordId,
        },
      });
      assert.equal(retried.response.status, 200);
      assert.equal(retried.body.success, true);
      assert.equal(retried.body.deliveredToWebhook, true);
      assert.equal(retried.body.emailDeliveryStatus, 'sent');
      assert.equal(retried.body.accountName, 'Owner A');
      assert.equal(retried.body.accountEmail, 'owner-a@example.test');
      assert.equal(retried.body.recordId, recordId);
      assert.equal(assessmentCalls, 1);

      // Verify exact webhook payload structure and authenticated identity enforcement
      const sentPayload = seenAssessmentBodies[0];
      assert.equal(sentPayload.name, 'Owner A');
      assert.equal(sentPayload.email, 'owner-a@example.test');
      assert.deepEqual(Object.keys(sentPayload).sort(), ['answers', 'email', 'name']);
      assert.ok(Array.isArray(sentPayload.answers));
      assert.equal((sentPayload.answers as unknown[]).length, 12);
      const firstAnswer = (sentPayload.answers as Array<{ question: string; answer: string }>)[0];
      assert.equal(firstAnswer.question, 'How have you been feeling emotionally lately?');
      assert.equal(firstAnswer.answer, 'In between (3/5)');

      // Webhook failure modes must never report success
      for (const [mode, expectedStatus] of [
        ['rate_limit', 429],
        ['error', 502],
        ['invalid_html', 502],
        ['explicit_failure', 502],
        ['timeout', 504],
      ] as const) {
        assessmentMode = mode;
        const failed = await request('/api/assessment', {
          method: 'POST',
          cookie: ownerA.cookie,
          body: { consent: true, answers, existingRecordId: recordId },
        });
        assert.equal(failed.response.status, expectedStatus);
        assert.equal(failed.body.success, false);
        assert.equal(failed.body.deliveredToWebhook, false);
        assert.equal(failed.body.recordId, recordId);
      }
      assessmentMode = 'ok';

      // Retrying with existingRecordId does not duplicate MongoDB records
      const afterRetry = await request('/api/reports', { cookie: ownerA.cookie });
      assert.equal(afterRetry.body.reports?.length, 1);

      const chatResult = await request('/api/chat', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: { sessionId: 'session_owner_a', chatInput: 'Hi there' },
      });
      assert.equal(chatResult.response.status, 200);
      assert.equal(chatResult.body.success, true);
      assert.equal(chatResult.body.reply, 'Reply #1 from Activepieces!');
      assert.deepEqual(seenChatBodies[0], {
        chatInput: 'Hi there',
        sessionId: 'session_owner_a',
      });

      const chatFollowUp = await request('/api/chat', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: { sessionId: 'session_owner_a', chatInput: 'Second message' },
      });
      assert.equal(chatFollowUp.response.status, 200);
      assert.equal(chatFollowUp.body.reply, 'Reply #2 from Activepieces!');
      assert.deepEqual(seenChatBodies[1], {
        chatInput: 'Second message',
        sessionId: 'session_owner_a',
      });

      chatMode = 'rate_limit';
      const rateLimited = await request('/api/chat', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: { sessionId: 'session_owner_a', chatInput: 'Rate limit check' },
      });
      assert.equal(rateLimited.response.status, 429);
      assert.equal(rateLimited.body.code, 'RATE_LIMITED');
      assert.equal(JSON.stringify(rateLimited.body).includes('hooks.example.test'), false);

      chatMode = 'error';
      const upstreamError = await request('/api/chat', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: { sessionId: 'session_owner_a', chatInput: 'Error check' },
      });
      assert.equal(upstreamError.response.status, 502);
      assert.equal(upstreamError.body.code, 'UPSTREAM_ERROR');
      assert.equal(JSON.stringify(upstreamError.body).includes('hooks.example.test'), false);

      chatMode = 'empty';
      const emptyReply = await request('/api/chat', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: { sessionId: 'session_owner_a', chatInput: 'Empty check' },
      });
      assert.equal(emptyReply.response.status, 502);
      assert.equal(emptyReply.body.code, 'EMPTY_REPLY');

      chatMode = 'timeout';
      const timedOut = await request('/api/chat', {
        method: 'POST',
        cookie: ownerA.cookie,
        body: { sessionId: 'session_owner_a', chatInput: 'Timeout check' },
      });
      assert.equal(timedOut.response.status, 504);
      assert.equal(timedOut.body.code, 'TIMEOUT');
      assert.equal(chatCalls, 6);
    } finally {
      globalThis.fetch = originalFetch;
      delete process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL;
      delete process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL;
      delete process.env.ACTIVEPIECES_WEBHOOK_SECRET;
    }

    await request('/api/auth/logout', {
      method: 'POST',
      body: {},
      cookie: ownerA.cookie,
    });
    assert.equal(
      (await request('/api/reports', { cookie: ownerA.cookie })).response.status,
      401
    );
  });

  await t.test('normalizes Activepieces async chat webhook URLs to /sync and handles empty {} payloads safely', async () => {
    const normalized = resolveActivepiecesChatWebhookTarget(
      'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId'
    );
    assert.deepEqual(normalized, {
      url: 'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId/sync',
      host: 'cloud.activepieces.com',
      usedSyncSuffix: true,
    });

    const withTrailingSlash = resolveActivepiecesChatWebhookTarget(
      'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId/?foo=1'
    );
    assert.deepEqual(withTrailingSlash, {
      url: 'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId/sync?foo=1',
      host: 'cloud.activepieces.com',
      usedSyncSuffix: true,
    });

    const alreadySync = resolveActivepiecesChatWebhookTarget(
      'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId/sync'
    );
    assert.deepEqual(alreadySync, {
      url: 'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId/sync',
      host: 'cloud.activepieces.com',
      usedSyncSuffix: false,
    });

    const testPath = resolveActivepiecesChatWebhookTarget(
      'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId/test'
    );
    assert.deepEqual(testPath, {
      url: 'https://cloud.activepieces.com/api/v1/webhooks/sampleFlowId/test',
      host: 'cloud.activepieces.com',
      usedSyncSuffix: false,
    });

    assert.equal(parseActivepiecesChatResponseText('{}'), null);
    assert.equal(
      parseActivepiecesChatResponseText(JSON.stringify({ output: 'Hello from Khushi!' })),
      'Hello from Khushi!'
    );

    const user = await request('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Sync Tester', email: 'sync-chat@example.test', password: 'correct horse battery' },
    });
    assert.ok(user.cookie);

    const secretFlowId = 'private_flow_id_must_not_log';
    process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL = `https://cloud.activepieces.com/api/v1/webhooks/${secretFlowId}`;
    const originalFetch = globalThis.fetch;
    const originalConsoleError = console.error;
    const capturedLogs: string[] = [];
    const seenUrls: string[] = [];
    let mode: 'sync_ok' | 'empty_object' | 'upstream_504' = 'sync_ok';

    console.error = (...args: unknown[]) => {
      capturedLogs.push(args.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join(' '));
    };

    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith(`https://cloud.activepieces.com/api/v1/webhooks/${secretFlowId}`)) {
        seenUrls.push(url);
        if (mode === 'empty_object') {
          return new Response('{}', {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          });
        }
        if (mode === 'upstream_504') {
          return new Response('Gateway Timeout', { status: 504 });
        }
        return new Response(JSON.stringify({ output: 'Hi from sync endpoint!' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
      return originalFetch(input, init);
    };

    try {
      const ok = await request('/api/chat', {
        method: 'POST',
        cookie: user.cookie,
        body: { sessionId: 'mindscope_sync_test_01', chatInput: 'private user feeling note' },
      });
      assert.equal(ok.response.status, 200);
      assert.equal(ok.body.success, true);
      assert.equal(ok.body.reply, 'Hi from sync endpoint!');
      assert.equal(
        seenUrls[0],
        `https://cloud.activepieces.com/api/v1/webhooks/${secretFlowId}/sync`
      );

      mode = 'empty_object';
      const emptyObj = await request('/api/chat', {
        method: 'POST',
        cookie: user.cookie,
        body: { sessionId: 'mindscope_sync_test_01', chatInput: 'private user feeling note' },
      });
      assert.equal(emptyObj.response.status, 502);
      assert.equal(emptyObj.body.code, 'EMPTY_REPLY');
      const emptyLog = capturedLogs.join('\n');
      assert.match(emptyLog, /empty_object/);
      assert.match(emptyLog, /"usedSyncSuffix":true/);
      assert.equal(emptyLog.includes(secretFlowId), false);
      assert.equal(emptyLog.includes('private user feeling note'), false);

      mode = 'upstream_504';
      const gatewayTimeout = await request('/api/chat', {
        method: 'POST',
        cookie: user.cookie,
        body: { sessionId: 'mindscope_sync_test_01', chatInput: 'private user feeling note' },
      });
      assert.equal(gatewayTimeout.response.status, 504);
      assert.equal(gatewayTimeout.body.code, 'TIMEOUT');
    } finally {
      globalThis.fetch = originalFetch;
      console.error = originalConsoleError;
      delete process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL;
    }
  });
});
