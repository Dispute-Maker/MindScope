import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Application, NextFunction, Request, Response } from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import { MongoClient, ObjectId, type Collection, type Db } from 'mongodb';
import passport from 'passport';
import { Strategy as GoogleStrategy, type Profile } from 'passport-google-oauth20';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const AUTH_USERS_COLLECTION = 'authUsers';
const SESSION_COLLECTION = 'authSessions';
const SIGN_IN_LIMIT = 12;
const SIGN_UP_LIMIT = 8;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const DUMMY_SALT = 'mindscope-auth-dummy-salt';
const DUMMY_HASH = '0'.repeat(128);

interface AuthUser {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string | null;
  passwordSalt: string | null;
  googleSub: string | null;
  avatarUrl?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

async function checkRateLimit(
  db: Db,
  req: Request,
  scope: string,
  maximum: number
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const config = configuration();
  if (!config) throw new Error('AUTH_CONFIGURATION_MISSING');
  const now = Date.now();
  const windowStartMs = Math.floor(now / RATE_WINDOW_MS) * RATE_WINDOW_MS;
  const windowStart = new Date(windowStartMs);
  const key = createHmac('sha256', config.sessionSecret)
    .update(`${scope}:${req.ip || 'unknown'}`)
    .digest('hex');
  const filter = { key, windowStart };
  const collection = db.collection<RateLimitEntry>('authRateLimits');
  try {
    await collection.updateOne(
      filter,
      {
        $inc: { count: 1 },
        $setOnInsert: { key, windowStart, expiresAt: new Date(windowStartMs + RATE_WINDOW_MS) },
      },
      { upsert: true }
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    await collection.updateOne(filter, { $inc: { count: 1 } });
  }
  const entry = await collection.findOne(filter, { projection: { count: 1 } });
  if (!entry) throw new Error('AUTH_RATE_LIMIT_UNAVAILABLE');
  return {
    allowed: entry.count <= maximum,
    retryAfterSec: Math.max(1, Math.ceil((windowStartMs + RATE_WINDOW_MS - now) / 1000)),
  };
}

interface GoogleIdentity {
  subject: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

interface AuthSessionData extends session.SessionData {
  userId?: string;
  googleReturnTo?: string;
  googleIntent?: 'login' | 'link';
  pendingGoogle?: GoogleIdentity;
}

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    googleReturnTo?: string;
    googleIntent?: 'login' | 'link';
    pendingGoogle?: GoogleIdentity;
  }
}

declare global {
  namespace Express {
    interface Request {
      authUserId?: ObjectId;
      authAccount?: {
        id: ObjectId;
        name: string;
        email: string;
      };
    }
  }
}

interface RateLimitEntry {
  key: string;
  windowStart: Date;
  count: number;
  expiresAt: Date;
}

let clientPromise: Promise<MongoClient> | null = null;
let databasePromise: Promise<Db> | null = null;
let storePromise: Promise<session.Store> | null = null;
let sessionMiddleware: ReturnType<typeof session> | null = null;

function writeDiagnostic(event: string, details: Record<string, string | number> = {}): void {
  console.info(JSON.stringify({ level: 'info', component: 'auth', event, ...details }));
}

function configuration(): {
  mongoUri: string;
  databaseName: string;
  sessionSecret: string;
  googleClientId: string;
  googleClientSecret: string;
  googleCallbackUrl: string;
} | null {
  const mongoUri = process.env.MONGODB_URI?.trim();
  const databaseName = process.env.MONGODB_DB?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
  const configuredCallbackUrl =
    process.env.GOOGLE_CALLBACK_URL?.trim() ||
    (appUrl ? `${appUrl}/api/auth/google/callback` : '');
  let googleCallbackUrl = '';
  try {
    const callbackUrl = new URL(configuredCallbackUrl);
    if (
      (callbackUrl.protocol === 'https:' ||
        (process.env.NODE_ENV !== 'production' && callbackUrl.protocol === 'http:')) &&
      !callbackUrl.username &&
      !callbackUrl.password &&
      !callbackUrl.hash
    ) {
      googleCallbackUrl = callbackUrl.toString();
    }
  } catch {
    googleCallbackUrl = '';
  }

  if (
    !mongoUri ||
    !databaseName ||
    !sessionSecret ||
    Buffer.byteLength(sessionSecret, 'utf8') < 32
  ) {
    return null;
  }
  if (process.env.NODE_ENV === 'production') {
    try {
      const mongoUrl = new URL(mongoUri);
      const usesTls =
        mongoUrl.protocol === 'mongodb+srv:' ||
        mongoUrl.searchParams.get('tls') === 'true' ||
        mongoUrl.searchParams.get('ssl') === 'true';
      if (!usesTls) return null;
    } catch {
      return null;
    }
  }
  return {
    mongoUri,
    databaseName,
    sessionSecret,
    googleClientId: googleClientId ?? '',
    googleClientSecret: googleClientSecret ?? '',
    googleCallbackUrl,
  };
}

export function getAuthConfigurationIssues(): string[] {
  const issues: string[] = [];
  const mongoUri = process.env.MONGODB_URI?.trim();
  const databaseName = process.env.MONGODB_DB?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim();

  if (!mongoUri) {
    issues.push('MONGODB_URI is not set');
  } else if (process.env.NODE_ENV === 'production') {
    try {
      const mongoUrl = new URL(mongoUri);
      const usesTls =
        mongoUrl.protocol === 'mongodb+srv:' ||
        mongoUrl.searchParams.get('tls') === 'true' ||
        mongoUrl.searchParams.get('ssl') === 'true';
      if (!usesTls) {
        issues.push('MONGODB_URI must use TLS (mongodb+srv:// or tls=true) in production');
      }
    } catch {
      issues.push('MONGODB_URI is not a valid URL');
    }
  }
  if (!databaseName) {
    issues.push('MONGODB_DB is not set');
  }
  if (!sessionSecret) {
    issues.push('SESSION_SECRET is not set');
  } else if (Buffer.byteLength(sessionSecret, 'utf8') < 32) {
    issues.push('SESSION_SECRET must be at least 32 bytes');
  }
  return issues;
}

export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/';
  if (value.includes('\\') || value.includes('\r') || value.includes('\n')) return '/';
  try {
    const parsed = new URL(value, 'https://mindscope.invalid');
    return parsed.origin === 'https://mindscope.invalid' ? `${parsed.pathname}${parsed.search}${parsed.hash}` : '/';
  } catch {
    return '/';
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000
  );
}

function isSameOriginRequest(req: Request): boolean {
  const origin = req.get('origin');
  if (!origin) return req.get('sec-fetch-site') !== 'cross-site';
  try {
    const originUrl = new URL(origin);
    const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
    const requestHost = forwardedHost || req.get('host');
    return Boolean(requestHost) && originUrl.host.toLowerCase() === requestHost?.toLowerCase();
  } catch {
    return false;
  }
}

const ALLOWED_GOOGLE_AVATAR_HOSTS = ['googleusercontent.com', 'ggpht.com'];

/**
 * Validates verified Google OAuth profile picture URLs.
 * Allows only HTTPS URLs hosted on Google's image CDN domains without credentials.
 */
export function normalizeGoogleAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const isAllowedHost = ALLOWED_GOOGLE_AVATAR_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    if (!isAllowedHost) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function profileFor(user: AuthUser): {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  hasGoogleLinked: boolean;
  hasPassword: boolean;
} {
  return {
    id: user._id.toHexString(),
    name: user.name,
    email: user.email,
    avatarUrl: normalizeGoogleAvatarUrl(user.avatarUrl),
    hasGoogleLinked: Boolean(user.googleSub),
    hasPassword: Boolean(user.passwordHash),
  };
}

function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return isValidEmail(email) ? email : null;
}

function userCollection(db: Db): Collection<AuthUser> {
  return db.collection<AuthUser>(AUTH_USERS_COLLECTION);
}

export async function derivePassword(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, derivedKey) => (error ? reject(error) : resolve(derivedKey))
    );
  });
}

async function database(): Promise<Db> {
  const config = configuration();
  if (!config) throw new Error('AUTH_CONFIGURATION_MISSING');

  if (!clientPromise) {
    clientPromise = MongoClient.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      maxPoolSize: 10,
    });
    databasePromise = clientPromise.then(async (client) => {
      const db = client.db(config.databaseName);
      await Promise.all([
        userCollection(db).createIndexes([
          { key: { email: 1 }, name: 'auth_email_unique', unique: true },
          {
            key: { googleSub: 1 },
            name: 'auth_google_sub_unique',
            unique: true,
            partialFilterExpression: { googleSub: { $type: 'string' } },
          },
        ]),
        db.collection<RateLimitEntry>('authRateLimits').createIndexes([
          {
            key: { key: 1, windowStart: 1 },
            name: 'auth_rate_window_unique',
            unique: true,
          },
          { key: { expiresAt: 1 }, name: 'auth_rate_expiry', expireAfterSeconds: 0 },
        ]),
      ]);
      return db;
    });
    databasePromise.catch(async () => {
      const failedClient = clientPromise;
      clientPromise = null;
      databasePromise = null;
      storePromise = null;
      sessionMiddleware = null;
      try {
        await (await failedClient)?.close();
      } catch {
        writeDiagnostic('database.connection_cleanup_failed');
      }
    });
  }
  if (!databasePromise) throw new Error('AUTH_DATABASE_UNAVAILABLE');
  return databasePromise;
}

async function getSessionMiddleware(): Promise<ReturnType<typeof session>> {
  const config = configuration();
  if (!config) throw new Error('AUTH_CONFIGURATION_MISSING');
  await database();
  const client = await clientPromise;
  if (!client) throw new Error('AUTH_DATABASE_UNAVAILABLE');
  if (!storePromise) {
    storePromise = Promise.resolve(
      MongoStore.create({
        client,
        dbName: config.databaseName,
        collectionName: SESSION_COLLECTION,
        ttl: Math.floor(SESSION_MAX_AGE_MS / 1000),
        touchAfter: 24 * 60 * 60,
      })
    );
  }
  const store = await storePromise;
  if (!sessionMiddleware) {
    sessionMiddleware = session({
      name: 'mindscope.sid',
      secret: config.sessionSecret,
      store,
      resave: false,
      saveUninitialized: false,
      proxy: process.env.NODE_ENV === 'production',
      cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: SESSION_MAX_AGE_MS,
        path: '/',
      },
    });
  }
  return sessionMiddleware;
}

async function regenerateSession(req: Request): Promise<void> {
  const googleReturnTo = req.session.googleReturnTo;
  const googleIntent = req.session.googleIntent;
  const pendingGoogle = req.session.pendingGoogle;
  await new Promise<void>((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
  req.session.googleReturnTo = googleReturnTo;
  req.session.googleIntent = googleIntent;
  req.session.pendingGoogle = pendingGoogle;
}

async function saveSession(req: Request): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

async function establishSession(req: Request, user: AuthUser): Promise<void> {
  await regenerateSession(req);
  req.session.userId = user._id.toHexString();
  await saveSession(req);
}

function redirectForAuth(req: Request, notice?: string): string {
  const returnTo = safeReturnTo(req.session.googleReturnTo);
  req.session.googleReturnTo = undefined;
  if (notice !== 'google-link-required' && notice !== 'google-link-sign-in') {
    req.session.googleIntent = undefined;
    req.session.pendingGoogle = undefined;
  }
  const target = returnTo === '/' ? '/signin' : returnTo;
  if (!notice) return returnTo;
  const parsed = new URL(target, 'https://mindscope.invalid');
  parsed.searchParams.set('authNotice', notice);
  if (target === '/signin' && returnTo !== '/') parsed.searchParams.set('returnTo', returnTo);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function authFailure(res: Response, error: unknown, operation: string): void {
  const code =
    error instanceof Error && /^AUTH_[A-Z_]+$/.test(error.message) ? error.message : '';
  if (code === 'AUTH_CONFIGURATION_MISSING') {
    res.status(503).json({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      error: 'Sign-in is temporarily unavailable. Please try again later.',
    });
    return;
  }
  writeDiagnostic('request.failed', { operation, reason: code || 'unexpected_error' });
  res.status(503).json({
    success: false,
    code: 'SERVICE_UNAVAILABLE',
    error: 'Sign-in is temporarily unavailable. Please try again later.',
  });
}

function googleIdentity(profile: Profile): GoogleIdentity | null {
  const verifiedEmail = profile.emails?.find((entry) => entry.verified)?.value;
  const email = normalizeEmail(verifiedEmail);
  if (!email || !profile.id) return null;
  const name = profile.displayName?.trim().slice(0, 100) || email.split('@')[0] || 'MindScope member';
  const rawJson = (profile as Profile & { _json?: { picture?: unknown } })._json;
  const avatarUrl = normalizeGoogleAvatarUrl(profile.photos?.[0]?.value ?? rawJson?.picture);
  return { subject: profile.id, email, name, avatarUrl };
}

async function syncGoogleAvatar(
  db: Db,
  user: AuthUser,
  identity: GoogleIdentity
): Promise<AuthUser> {
  if (!identity.avatarUrl || identity.avatarUrl === user.avatarUrl) return user;
  const now = new Date();
  await userCollection(db).updateOne(
    { _id: user._id },
    { $set: { avatarUrl: identity.avatarUrl, updatedAt: now } }
  );
  return { ...user, avatarUrl: identity.avatarUrl, updatedAt: now };
}

async function linkGoogleIdentity(db: Db, user: AuthUser, identity: GoogleIdentity): Promise<boolean> {
  if (user.email !== identity.email) return false;
  const users = userCollection(db);
  const owner = await users.findOne({ googleSub: identity.subject });
  if (owner && !owner._id.equals(user._id)) return false;

  const updates: Partial<AuthUser> = {
    googleSub: identity.subject,
    updatedAt: new Date(),
  };
  if (identity.avatarUrl) {
    updates.avatarUrl = identity.avatarUrl;
  }

  const result = await users.updateOne(
    {
      _id: user._id,
      $or: [
        { googleSub: null },
        { googleSub: { $exists: false } },
        { googleSub: identity.subject },
      ],
    },
    { $set: updates }
  );
  return result.matchedCount === 1;
}

async function findSessionUser(req: Request, db: Db): Promise<AuthUser | null> {
  const id = req.session.userId;
  if (!id || !ObjectId.isValid(id)) return null;
  return userCollection(db).findOne({ _id: new ObjectId(id) });
}

async function completeGoogleLogin(
  req: Request,
  res: Response,
  db: Db,
  identity: GoogleIdentity
): Promise<void> {
  const users = userCollection(db);
  const returnTo = safeReturnTo(req.session.googleReturnTo);
  const intent = req.session.googleIntent ?? 'login';
  const signedInUser = await findSessionUser(req, db);

  if (req.session.userId && !signedInUser) {
    req.session.userId = undefined;
  }

  if (signedInUser) {
    if (signedInUser.googleSub === identity.subject) {
      await syncGoogleAvatar(db, signedInUser, identity);
      res.redirect(303, redirectForAuth(req));
      return;
    }
    if (signedInUser.googleSub && signedInUser.googleSub !== identity.subject) {
      res.redirect(303, redirectForAuth(req, 'google-link-conflict'));
      return;
    }
    if (signedInUser.email !== identity.email) {
      res.redirect(303, redirectForAuth(req, 'google-email-mismatch'));
      return;
    }
    if (!(await linkGoogleIdentity(db, signedInUser, identity))) {
      res.redirect(303, redirectForAuth(req, 'google-link-conflict'));
      return;
    }
    writeDiagnostic('google.account_linked');
    res.redirect(303, redirectForAuth(req));
    return;
  }

  const linkedUser = await users.findOne({ googleSub: identity.subject });
  if (linkedUser) {
    const refreshedUser = await syncGoogleAvatar(db, linkedUser, identity);
    await establishSession(req, refreshedUser);
    writeDiagnostic('google.signin.success');
    res.redirect(303, redirectForAuth(req));
    return;
  }

  const existingEmailUser = await users.findOne({ email: identity.email });
  if (intent === 'link' || existingEmailUser) {
    req.session.pendingGoogle = identity;
    req.session.googleIntent = 'link';
    await saveSession(req);
    res.redirect(
      303,
      redirectForAuth(
        req,
        intent === 'link' ? 'google-link-sign-in' : 'google-link-required'
      )
    );
    return;
  }

  const now = new Date();
  const newUser: AuthUser = {
    _id: new ObjectId(),
    name: identity.name,
    email: identity.email,
    passwordHash: null,
    passwordSalt: null,
    googleSub: identity.subject,
    avatarUrl: identity.avatarUrl ?? null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await users.insertOne(newUser);
    await establishSession(req, newUser);
    writeDiagnostic('google.signup.success');
    res.redirect(303, returnTo);
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    writeDiagnostic('google.account_creation_conflict');
    res.redirect(303, redirectForAuth(req, 'google-account-conflict'));
  }
}

function unauthenticated(res: Response): void {
  res.status(401).json({
    success: false,
    code: 'UNAUTHENTICATED',
    error: 'Please sign in to continue.',
  });
}

export function loadAuthSession(req: Request, res: Response, next: NextFunction): void {
  if (!isSameOriginRequest(req) && req.method !== 'GET') {
    res.status(403).json({ success: false, error: 'This request could not be verified.' });
    return;
  }
  void getSessionMiddleware()
    .then((middleware) => {
      middleware(req, res, (error) => {
        if (error) {
          authFailure(res, error, 'session');
          return;
        }
        next();
      });
    })
    .catch((error: unknown) => authFailure(res, error, 'session'));
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const userId = req.session?.userId;
  if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
    unauthenticated(res);
    return;
  }

  void database()
    .then((db) => userCollection(db).findOne({ _id: new ObjectId(userId) }))
    .then((user) => {
      if (!user) {
        unauthenticated(res);
        return;
      }
      req.authUserId = user._id;
      req.authAccount = {
        id: user._id,
        name: user.name,
        email: user.email,
      };
      next();
    })
    .catch((error: unknown) => authFailure(res, error, 'authorization'));
}

export async function getAuthDatabase(): Promise<Db> {
  return database();
}

export function authUserId(req: Request): ObjectId {
  if (!req.authUserId) {
    throw new Error('AUTHENTICATED_USER_REQUIRED');
  }
  return req.authUserId;
}

export function authAccount(req: Request): { id: ObjectId; name: string; email: string } {
  if (!req.authAccount) {
    throw new Error('AUTHENTICATED_USER_REQUIRED');
  }
  return req.authAccount;
}

export function registerAuthRoutes(app: Application): void {
  const googlePassport = new passport.Passport();
  const config = configuration();

  async function enforceRateLimit(
    req: Request,
    res: Response,
    scope: string,
    maximum: number
  ): Promise<boolean> {
    try {
      const result = await checkRateLimit(await database(), req, scope, maximum);
      if (result.allowed) return true;
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: 'Too many attempts. Please wait a little and try again.',
      });
      return false;
    } catch (error) {
      authFailure(res, error, `${scope}_rate_limit`);
      return false;
    }
  }

  if (config?.googleClientId && config.googleClientSecret && config.googleCallbackUrl) {
    googlePassport.use(
      'google',
      new GoogleStrategy(
        {
          clientID: config.googleClientId,
          clientSecret: config.googleClientSecret,
          callbackURL: config.googleCallbackUrl,
          scope: ['email', 'profile'],
          state: true,
        },
        (_accessToken, _refreshToken, profile, done) => {
          const identity = googleIdentity(profile);
          if (!identity) {
            done(null, false);
            return;
          }
          done(null, identity as Express.User);
        }
      )
    );
  }

  app.use('/api/auth', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req) && req.method !== 'GET') {
      res.status(403).json({ success: false, error: 'This request could not be verified.' });
      return;
    }
    if (!configuration()) {
      authFailure(res, new Error('AUTH_CONFIGURATION_MISSING'), 'configuration');
      return;
    }
    loadAuthSession(req, res, () => googlePassport.initialize()(req, res, next));
  });

  app.get('/api/auth/me', async (req, res) => {
    try {
      const db = await database();
      const user = await findSessionUser(req, db);
      res.status(200).json({ success: true, user: user ? profileFor(user) : null });
    } catch (error) {
      authFailure(res, error, 'me');
    }
  });

  app.post('/api/auth/signup', async (req, res) => {
    if (!(await enforceRateLimit(req, res, 'signup', SIGN_UP_LIMIT))) return;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!name || name.length > 100 || !email || password.length < 10 || password.length > 128) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'Enter your name, a valid email, and a password between 10 and 128 characters.',
      });
      return;
    }

    try {
      const db = await database();
      const salt = randomBytes(16).toString('hex');
      const passwordHash = (await derivePassword(password, salt)).toString('hex');
      const now = new Date();
      const user: AuthUser = {
        _id: new ObjectId(),
        name,
        email,
        passwordHash,
        passwordSalt: salt,
        googleSub: null,
        avatarUrl: null,
        createdAt: now,
        updatedAt: now,
      };
      await userCollection(db).insertOne(user);
      await establishSession(req, user);
      writeDiagnostic('signup.success');
      res.status(201).json({ success: true, user: profileFor(user) });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        writeDiagnostic('signup.duplicate_email');
        res.status(409).json({
          success: false,
          code: 'ACCOUNT_EXISTS',
          error: 'An account already uses this email. Please sign in instead.',
        });
        return;
      }
      authFailure(res, error, 'signup');
    }
  });

  app.post('/api/auth/signin', async (req, res) => {
    if (!(await enforceRateLimit(req, res, 'signin', SIGN_IN_LIMIT))) return;
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || password.length === 0 || password.length > 128) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'Enter a valid email address and password.',
      });
      return;
    }

    try {
      const db = await database();
      const user = await userCollection(db).findOne({ email });
      const salt = user?.passwordSalt ?? DUMMY_SALT;
      const expectedHash = user?.passwordHash ?? DUMMY_HASH;
      const actualHash = await derivePassword(password, salt);
      const expected = Buffer.from(expectedHash, 'hex');
      const valid = expected.length === actualHash.length && timingSafeEqual(expected, actualHash);
      if (!user || !user.passwordHash || !user.passwordSalt || !valid) {
        writeDiagnostic('signin.rejected');
        res.status(401).json({
          success: false,
          code: 'INVALID_CREDENTIALS',
          error: 'Email or password is incorrect.',
        });
        return;
      }

      const pendingGoogle = req.session.pendingGoogle;
      if (pendingGoogle && pendingGoogle.email !== user.email) {
        res.status(409).json({
          success: false,
          code: 'GOOGLE_EMAIL_MISMATCH',
          error: 'This Google account uses a different email. Cancel linking or sign in to the matching account.',
        });
        return;
      }
      if (pendingGoogle && !(await linkGoogleIdentity(db, user, pendingGoogle))) {
        res.status(409).json({
          success: false,
          code: 'GOOGLE_LINK_CONFLICT',
          error: 'This Google account could not be linked to this account. Your account and content are unchanged.',
        });
        return;
      }

      await establishSession(req, user);
      if (pendingGoogle) {
        req.session.pendingGoogle = undefined;
        req.session.googleIntent = undefined;
        req.session.googleReturnTo = undefined;
        await saveSession(req);
      }
      const updatedUser: AuthUser = pendingGoogle
        ? {
            ...user,
            googleSub: pendingGoogle.subject,
            avatarUrl: pendingGoogle.avatarUrl ?? user.avatarUrl ?? null,
          }
        : user;
      writeDiagnostic('signin.success');
      res.status(200).json({
        success: true,
        user: profileFor(updatedUser),
        notice: pendingGoogle ? 'google-linked' : undefined,
      });
    } catch (error) {
      authFailure(res, error, 'signin');
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    req.session.destroy((error) => {
      if (error) {
        authFailure(res, error, 'logout');
        return;
      }
      res.clearCookie('mindscope.sid', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
      });
      writeDiagnostic('logout.success');
      res.status(200).json({ success: true });
    });
  });

  app.get('/api/auth/google', (req, res, next) => {
    const authConfig = configuration();
    if (
      !authConfig?.googleClientId ||
      !authConfig.googleClientSecret ||
      !authConfig.googleCallbackUrl
    ) {
      res.redirect(303, '/signin?authNotice=google-unavailable');
      return;
    }
    req.session.googleReturnTo = safeReturnTo(req.query.returnTo);
    req.session.googleIntent = req.query.intent === 'link' ? 'link' : 'login';
    const authenticate = googlePassport.authenticate('google', {
      scope: ['email', 'profile'],
      session: false,
    });
    authenticate(req, res, next);
  });

  app.get('/api/auth/google/callback', (req, res, next) => {
    const authenticate = googlePassport.authenticate(
      'google',
      { session: false },
      (error: unknown, identity: GoogleIdentity | false | undefined) => {
        if (error) {
          const reason =
            error instanceof Error && typeof error.message === 'string' ? error.message : '';
          if (reason.startsWith('AUTH_')) {
            authFailure(res, error, 'google_callback');
            return;
          }
          writeDiagnostic('google.callback.failed', { reason: 'provider_error' });
          res.redirect(303, redirectForAuth(req, 'google-error'));
          return;
        }
        if (!identity) {
          writeDiagnostic('google.callback.cancelled');
          res.redirect(303, redirectForAuth(req, 'google-cancelled'));
          return;
        }
        void database()
          .then((db) => completeGoogleLogin(req, res, db, identity))
          .catch((caught) => authFailure(res, caught, 'google_callback'));
      }
    );
    authenticate(req, res, next);
  });

  app.get('/api/auth/google/link/status', (req, res) => {
    res.status(200).json({
      success: true,
      pending: Boolean(req.session.pendingGoogle),
      email: req.session.pendingGoogle?.email ?? null,
    });
  });

  app.post('/api/auth/google/link/cancel', (req, res) => {
    req.session.pendingGoogle = undefined;
    req.session.googleIntent = undefined;
    req.session.googleReturnTo = undefined;
    req.session.save((error) => {
      if (error) {
        authFailure(res, error, 'google_link_cancel');
        return;
      }
      res.status(200).json({ success: true });
    });
  });

  app.post('/api/auth/google/link', async (req, res) => {
    const identity = req.session.pendingGoogle;
    if (!identity) {
      res.status(400).json({
        success: false,
        code: 'NO_PENDING_GOOGLE_ACCOUNT',
        error: 'Start Google linking again to continue.',
      });
      return;
    }
    try {
      const db = await database();
      const user = await findSessionUser(req, db);
      if (!user) {
        res.status(401).json({
          success: false,
          code: 'SIGN_IN_REQUIRED',
          error: 'Sign in to your existing account before linking Google.',
        });
        return;
      }
      if (!(await linkGoogleIdentity(db, user, identity))) {
        res.status(409).json({
          success: false,
          code: 'GOOGLE_LINK_CONFLICT',
          error: 'This Google account could not be linked. Your existing account and content are unchanged.',
        });
        return;
      }
      const updatedUser: AuthUser = {
        ...user,
        googleSub: identity.subject,
        avatarUrl: identity.avatarUrl ?? user.avatarUrl ?? null,
      };
      req.session.pendingGoogle = undefined;
      req.session.googleIntent = undefined;
      await saveSession(req);
      writeDiagnostic('google.account_linked');
      res.status(200).json({ success: true, user: profileFor(updatedUser) });
    } catch (error) {
      authFailure(res, error, 'google_link');
    }
  });

  app.post('/api/auth/profile', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 100) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'Enter a display name between 1 and 100 characters.',
      });
      return;
    }

    try {
      const db = await database();
      const user = await findSessionUser(req, db);
      if (!user) {
        unauthenticated(res);
        return;
      }
      const now = new Date();
      await userCollection(db).updateOne(
        { _id: user._id },
        { $set: { name, updatedAt: now } }
      );
      writeDiagnostic('profile.updated');
      res.status(200).json({
        success: true,
        user: profileFor({ ...user, name, updatedAt: now }),
      });
    } catch (error) {
      authFailure(res, error, 'profile_update');
    }
  });
}

export async function closeAuthConnections(): Promise<void> {
  const connection = clientPromise;
  clientPromise = null;
  databasePromise = null;
  storePromise = null;
  sessionMiddleware = null;
  if (!connection) return;
  const client = await connection;
  await client.close();
}
