// server.ts
import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

// src/server/auth.ts
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import session from "express-session";
import MongoStore from "connect-mongo";
import { MongoClient, ObjectId } from "mongodb";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
var EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
var SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
var AUTH_USERS_COLLECTION = "authUsers";
var SESSION_COLLECTION = "authSessions";
var SIGN_IN_LIMIT = 12;
var SIGN_UP_LIMIT = 8;
var RATE_WINDOW_MS = 15 * 60 * 1e3;
var DUMMY_SALT = "mindscope-auth-dummy-salt";
var DUMMY_HASH = "0".repeat(128);
async function checkRateLimit(db, req, scope, maximum) {
  const config = configuration();
  if (!config) throw new Error("AUTH_CONFIGURATION_MISSING");
  const now = Date.now();
  const windowStartMs = Math.floor(now / RATE_WINDOW_MS) * RATE_WINDOW_MS;
  const windowStart = new Date(windowStartMs);
  const key = createHmac("sha256", config.sessionSecret).update(`${scope}:${req.ip || "unknown"}`).digest("hex");
  const filter = { key, windowStart };
  const collection2 = db.collection("authRateLimits");
  try {
    await collection2.updateOne(
      filter,
      {
        $inc: { count: 1 },
        $setOnInsert: { key, windowStart, expiresAt: new Date(windowStartMs + RATE_WINDOW_MS) }
      },
      { upsert: true }
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    await collection2.updateOne(filter, { $inc: { count: 1 } });
  }
  const entry = await collection2.findOne(filter, { projection: { count: 1 } });
  if (!entry) throw new Error("AUTH_RATE_LIMIT_UNAVAILABLE");
  return {
    allowed: entry.count <= maximum,
    retryAfterSec: Math.max(1, Math.ceil((windowStartMs + RATE_WINDOW_MS - now) / 1e3))
  };
}
var clientPromise = null;
var databasePromise = null;
var storePromise = null;
var sessionMiddleware = null;
function writeDiagnostic(event, details = {}) {
  console.info(JSON.stringify({ level: "info", component: "auth", event, ...details }));
}
function configuration() {
  const mongoUri = process.env.MONGODB_URI?.trim();
  const databaseName = process.env.MONGODB_DB?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
  const configuredCallbackUrl = process.env.GOOGLE_CALLBACK_URL?.trim() || (appUrl ? `${appUrl}/api/auth/google/callback` : "");
  let googleCallbackUrl = "";
  try {
    const callbackUrl = new URL(configuredCallbackUrl);
    if ((callbackUrl.protocol === "https:" || process.env.NODE_ENV !== "production" && callbackUrl.protocol === "http:") && !callbackUrl.username && !callbackUrl.password && !callbackUrl.hash) {
      googleCallbackUrl = callbackUrl.toString();
    }
  } catch {
    googleCallbackUrl = "";
  }
  if (!mongoUri || !databaseName || !sessionSecret || Buffer.byteLength(sessionSecret, "utf8") < 32) {
    return null;
  }
  if (process.env.NODE_ENV === "production") {
    try {
      const mongoUrl = new URL(mongoUri);
      const usesTls = mongoUrl.protocol === "mongodb+srv:" || mongoUrl.searchParams.get("tls") === "true" || mongoUrl.searchParams.get("ssl") === "true";
      if (!usesTls) return null;
    } catch {
      return null;
    }
  }
  return {
    mongoUri,
    databaseName,
    sessionSecret,
    googleClientId: googleClientId ?? "",
    googleClientSecret: googleClientSecret ?? "",
    googleCallbackUrl
  };
}
function getAuthConfigurationIssues() {
  const issues = [];
  const mongoUri = process.env.MONGODB_URI?.trim();
  const databaseName = process.env.MONGODB_DB?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (!mongoUri) {
    issues.push("MONGODB_URI is not set");
  } else if (process.env.NODE_ENV === "production") {
    try {
      const mongoUrl = new URL(mongoUri);
      const usesTls = mongoUrl.protocol === "mongodb+srv:" || mongoUrl.searchParams.get("tls") === "true" || mongoUrl.searchParams.get("ssl") === "true";
      if (!usesTls) {
        issues.push("MONGODB_URI must use TLS (mongodb+srv:// or tls=true) in production");
      }
    } catch {
      issues.push("MONGODB_URI is not a valid URL");
    }
  }
  if (!databaseName) {
    issues.push("MONGODB_DB is not set");
  }
  if (!sessionSecret) {
    issues.push("SESSION_SECRET is not set");
  } else if (Buffer.byteLength(sessionSecret, "utf8") < 32) {
    issues.push("SESSION_SECRET must be at least 32 bytes");
  }
  return issues;
}
function safeReturnTo(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("\\") || value.includes("\r") || value.includes("\n")) return "/";
  try {
    const parsed = new URL(value, "https://mindscope.invalid");
    return parsed.origin === "https://mindscope.invalid" ? `${parsed.pathname}${parsed.search}${parsed.hash}` : "/";
  } catch {
    return "/";
  }
}
function isDuplicateKeyError(error) {
  return Boolean(
    error && typeof error === "object" && "code" in error && error.code === 11e3
  );
}
function isSameOriginRequest(req) {
  const origin = req.get("origin");
  if (!origin) return req.get("sec-fetch-site") !== "cross-site";
  try {
    const originUrl = new URL(origin);
    const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
    const requestHost = forwardedHost || req.get("host");
    return Boolean(requestHost) && originUrl.host.toLowerCase() === requestHost?.toLowerCase();
  } catch {
    return false;
  }
}
var ALLOWED_GOOGLE_AVATAR_HOSTS = ["googleusercontent.com", "ggpht.com"];
function normalizeGoogleAvatarUrl(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1e3) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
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
function profileFor(user) {
  return {
    id: user._id.toHexString(),
    name: user.name,
    email: user.email,
    avatarUrl: normalizeGoogleAvatarUrl(user.avatarUrl),
    hasGoogleLinked: Boolean(user.googleSub),
    hasPassword: Boolean(user.passwordHash)
  };
}
function isValidEmail(email) {
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}
function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return isValidEmail(email) ? email : null;
}
function userCollection(db) {
  return db.collection(AUTH_USERS_COLLECTION);
}
async function derivePassword(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, derivedKey) => error ? reject(error) : resolve(derivedKey)
    );
  });
}
async function database() {
  const config = configuration();
  if (!config) throw new Error("AUTH_CONFIGURATION_MISSING");
  if (!clientPromise) {
    clientPromise = MongoClient.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5e3,
      connectTimeoutMS: 5e3,
      maxPoolSize: 10
    });
    databasePromise = clientPromise.then(async (client) => {
      const db = client.db(config.databaseName);
      await Promise.all([
        userCollection(db).createIndexes([
          { key: { email: 1 }, name: "auth_email_unique", unique: true },
          {
            key: { googleSub: 1 },
            name: "auth_google_sub_unique",
            unique: true,
            partialFilterExpression: { googleSub: { $type: "string" } }
          }
        ]),
        db.collection("authRateLimits").createIndexes([
          {
            key: { key: 1, windowStart: 1 },
            name: "auth_rate_window_unique",
            unique: true
          },
          { key: { expiresAt: 1 }, name: "auth_rate_expiry", expireAfterSeconds: 0 }
        ])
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
        writeDiagnostic("database.connection_cleanup_failed");
      }
    });
  }
  if (!databasePromise) throw new Error("AUTH_DATABASE_UNAVAILABLE");
  return databasePromise;
}
async function getSessionMiddleware() {
  const config = configuration();
  if (!config) throw new Error("AUTH_CONFIGURATION_MISSING");
  await database();
  const client = await clientPromise;
  if (!client) throw new Error("AUTH_DATABASE_UNAVAILABLE");
  if (!storePromise) {
    storePromise = Promise.resolve(
      MongoStore.create({
        client,
        dbName: config.databaseName,
        collectionName: SESSION_COLLECTION,
        ttl: Math.floor(SESSION_MAX_AGE_MS / 1e3),
        touchAfter: 24 * 60 * 60
      })
    );
  }
  const store = await storePromise;
  if (!sessionMiddleware) {
    sessionMiddleware = session({
      name: "mindscope.sid",
      secret: config.sessionSecret,
      store,
      resave: false,
      saveUninitialized: false,
      proxy: process.env.NODE_ENV === "production",
      cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: SESSION_MAX_AGE_MS,
        path: "/"
      }
    });
  }
  return sessionMiddleware;
}
async function regenerateSession(req) {
  const googleReturnTo = req.session.googleReturnTo;
  const googleIntent = req.session.googleIntent;
  const pendingGoogle = req.session.pendingGoogle;
  await new Promise((resolve, reject) => {
    req.session.regenerate((error) => error ? reject(error) : resolve());
  });
  req.session.googleReturnTo = googleReturnTo;
  req.session.googleIntent = googleIntent;
  req.session.pendingGoogle = pendingGoogle;
}
async function saveSession(req) {
  await new Promise((resolve, reject) => {
    req.session.save((error) => error ? reject(error) : resolve());
  });
}
async function establishSession(req, user) {
  await regenerateSession(req);
  req.session.userId = user._id.toHexString();
  await saveSession(req);
}
function redirectForAuth(req, notice) {
  const returnTo = safeReturnTo(req.session.googleReturnTo);
  req.session.googleReturnTo = void 0;
  if (notice !== "google-link-required" && notice !== "google-link-sign-in") {
    req.session.googleIntent = void 0;
    req.session.pendingGoogle = void 0;
  }
  const target = returnTo === "/" ? "/signin" : returnTo;
  if (!notice) return returnTo;
  const parsed = new URL(target, "https://mindscope.invalid");
  parsed.searchParams.set("authNotice", notice);
  if (target === "/signin" && returnTo !== "/") parsed.searchParams.set("returnTo", returnTo);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
function authFailure(res, error, operation) {
  const code = error instanceof Error && /^AUTH_[A-Z_]+$/.test(error.message) ? error.message : "";
  if (code === "AUTH_CONFIGURATION_MISSING") {
    res.status(503).json({
      success: false,
      code: "SERVICE_UNAVAILABLE",
      error: "Sign-in is temporarily unavailable. Please try again later."
    });
    return;
  }
  writeDiagnostic("request.failed", { operation, reason: code || "unexpected_error" });
  res.status(503).json({
    success: false,
    code: "SERVICE_UNAVAILABLE",
    error: "Sign-in is temporarily unavailable. Please try again later."
  });
}
function googleIdentity(profile) {
  const verifiedEmail = profile.emails?.find((entry) => entry.verified)?.value;
  const email = normalizeEmail(verifiedEmail);
  if (!email || !profile.id) return null;
  const name = profile.displayName?.trim().slice(0, 100) || email.split("@")[0] || "MindScope member";
  const rawJson = profile._json;
  const avatarUrl = normalizeGoogleAvatarUrl(profile.photos?.[0]?.value ?? rawJson?.picture);
  return { subject: profile.id, email, name, avatarUrl };
}
async function syncGoogleAvatar(db, user, identity) {
  if (!identity.avatarUrl || identity.avatarUrl === user.avatarUrl) return user;
  const now = /* @__PURE__ */ new Date();
  await userCollection(db).updateOne(
    { _id: user._id },
    { $set: { avatarUrl: identity.avatarUrl, updatedAt: now } }
  );
  return { ...user, avatarUrl: identity.avatarUrl, updatedAt: now };
}
async function linkGoogleIdentity(db, user, identity) {
  if (user.email !== identity.email) return false;
  const users = userCollection(db);
  const owner = await users.findOne({ googleSub: identity.subject });
  if (owner && !owner._id.equals(user._id)) return false;
  const updates = {
    googleSub: identity.subject,
    updatedAt: /* @__PURE__ */ new Date()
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
        { googleSub: identity.subject }
      ]
    },
    { $set: updates }
  );
  return result.matchedCount === 1;
}
async function findSessionUser(req, db) {
  const id = req.session.userId;
  if (!id || !ObjectId.isValid(id)) return null;
  return userCollection(db).findOne({ _id: new ObjectId(id) });
}
async function completeGoogleLogin(req, res, db, identity) {
  const users = userCollection(db);
  const returnTo = safeReturnTo(req.session.googleReturnTo);
  const intent = req.session.googleIntent ?? "login";
  const signedInUser = await findSessionUser(req, db);
  if (req.session.userId && !signedInUser) {
    req.session.userId = void 0;
  }
  if (signedInUser) {
    if (signedInUser.googleSub === identity.subject) {
      await syncGoogleAvatar(db, signedInUser, identity);
      res.redirect(303, redirectForAuth(req));
      return;
    }
    if (signedInUser.googleSub && signedInUser.googleSub !== identity.subject) {
      res.redirect(303, redirectForAuth(req, "google-link-conflict"));
      return;
    }
    if (signedInUser.email !== identity.email) {
      res.redirect(303, redirectForAuth(req, "google-email-mismatch"));
      return;
    }
    if (!await linkGoogleIdentity(db, signedInUser, identity)) {
      res.redirect(303, redirectForAuth(req, "google-link-conflict"));
      return;
    }
    writeDiagnostic("google.account_linked");
    res.redirect(303, redirectForAuth(req));
    return;
  }
  const linkedUser = await users.findOne({ googleSub: identity.subject });
  if (linkedUser) {
    const refreshedUser = await syncGoogleAvatar(db, linkedUser, identity);
    await establishSession(req, refreshedUser);
    writeDiagnostic("google.signin.success");
    res.redirect(303, redirectForAuth(req));
    return;
  }
  const existingEmailUser = await users.findOne({ email: identity.email });
  if (intent === "link" || existingEmailUser) {
    req.session.pendingGoogle = identity;
    req.session.googleIntent = "link";
    await saveSession(req);
    res.redirect(
      303,
      redirectForAuth(
        req,
        intent === "link" ? "google-link-sign-in" : "google-link-required"
      )
    );
    return;
  }
  const now = /* @__PURE__ */ new Date();
  const newUser = {
    _id: new ObjectId(),
    name: identity.name,
    email: identity.email,
    passwordHash: null,
    passwordSalt: null,
    googleSub: identity.subject,
    avatarUrl: identity.avatarUrl ?? null,
    createdAt: now,
    updatedAt: now
  };
  try {
    await users.insertOne(newUser);
    await establishSession(req, newUser);
    writeDiagnostic("google.signup.success");
    res.redirect(303, returnTo);
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    writeDiagnostic("google.account_creation_conflict");
    res.redirect(303, redirectForAuth(req, "google-account-conflict"));
  }
}
function unauthenticated(res) {
  res.status(401).json({
    success: false,
    code: "UNAUTHENTICATED",
    error: "Please sign in to continue."
  });
}
function loadAuthSession(req, res, next) {
  if (!isSameOriginRequest(req) && req.method !== "GET") {
    res.status(403).json({ success: false, error: "This request could not be verified." });
    return;
  }
  void getSessionMiddleware().then((middleware) => {
    middleware(req, res, (error) => {
      if (error) {
        authFailure(res, error, "session");
        return;
      }
      next();
    });
  }).catch((error) => authFailure(res, error, "session"));
}
function requireAuth(req, res, next) {
  const userId = req.session?.userId;
  if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
    unauthenticated(res);
    return;
  }
  void database().then((db) => userCollection(db).findOne({ _id: new ObjectId(userId) })).then((user) => {
    if (!user) {
      unauthenticated(res);
      return;
    }
    req.authUserId = user._id;
    req.authAccount = {
      id: user._id,
      name: user.name,
      email: user.email
    };
    next();
  }).catch((error) => authFailure(res, error, "authorization"));
}
async function getAuthDatabase() {
  return database();
}
function authUserId(req) {
  if (!req.authUserId) {
    throw new Error("AUTHENTICATED_USER_REQUIRED");
  }
  return req.authUserId;
}
function authAccount(req) {
  if (!req.authAccount) {
    throw new Error("AUTHENTICATED_USER_REQUIRED");
  }
  return req.authAccount;
}
function registerAuthRoutes(app) {
  const googlePassport = new passport.Passport();
  const config = configuration();
  async function enforceRateLimit(req, res, scope, maximum) {
    try {
      const result = await checkRateLimit(await database(), req, scope, maximum);
      if (result.allowed) return true;
      res.setHeader("Retry-After", String(result.retryAfterSec));
      res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        error: "Too many attempts. Please wait a little and try again."
      });
      return false;
    } catch (error) {
      authFailure(res, error, `${scope}_rate_limit`);
      return false;
    }
  }
  if (config?.googleClientId && config.googleClientSecret && config.googleCallbackUrl) {
    googlePassport.use(
      "google",
      new GoogleStrategy(
        {
          clientID: config.googleClientId,
          clientSecret: config.googleClientSecret,
          callbackURL: config.googleCallbackUrl,
          scope: ["email", "profile"],
          state: true
        },
        (_accessToken, _refreshToken, profile, done) => {
          const identity = googleIdentity(profile);
          if (!identity) {
            done(null, false);
            return;
          }
          done(null, identity);
        }
      )
    );
  }
  app.use("/api/auth", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!isSameOriginRequest(req) && req.method !== "GET") {
      res.status(403).json({ success: false, error: "This request could not be verified." });
      return;
    }
    if (!configuration()) {
      authFailure(res, new Error("AUTH_CONFIGURATION_MISSING"), "configuration");
      return;
    }
    loadAuthSession(req, res, () => googlePassport.initialize()(req, res, next));
  });
  app.get("/api/auth/me", async (req, res) => {
    try {
      const db = await database();
      const user = await findSessionUser(req, db);
      res.status(200).json({ success: true, user: user ? profileFor(user) : null });
    } catch (error) {
      authFailure(res, error, "me");
    }
  });
  app.post("/api/auth/signup", async (req, res) => {
    if (!await enforceRateLimit(req, res, "signup", SIGN_UP_LIMIT)) return;
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!name || name.length > 100 || !email || password.length < 10 || password.length > 128) {
      res.status(400).json({
        success: false,
        code: "VALIDATION_ERROR",
        error: "Enter your name, a valid email, and a password between 10 and 128 characters."
      });
      return;
    }
    try {
      const db = await database();
      const salt = randomBytes(16).toString("hex");
      const passwordHash = (await derivePassword(password, salt)).toString("hex");
      const now = /* @__PURE__ */ new Date();
      const user = {
        _id: new ObjectId(),
        name,
        email,
        passwordHash,
        passwordSalt: salt,
        googleSub: null,
        avatarUrl: null,
        createdAt: now,
        updatedAt: now
      };
      await userCollection(db).insertOne(user);
      await establishSession(req, user);
      writeDiagnostic("signup.success");
      res.status(201).json({ success: true, user: profileFor(user) });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        writeDiagnostic("signup.duplicate_email");
        res.status(409).json({
          success: false,
          code: "ACCOUNT_EXISTS",
          error: "An account already uses this email. Please sign in instead."
        });
        return;
      }
      authFailure(res, error, "signup");
    }
  });
  app.post("/api/auth/signin", async (req, res) => {
    if (!await enforceRateLimit(req, res, "signin", SIGN_IN_LIMIT)) return;
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || password.length === 0 || password.length > 128) {
      res.status(400).json({
        success: false,
        code: "VALIDATION_ERROR",
        error: "Enter a valid email address and password."
      });
      return;
    }
    try {
      const db = await database();
      const user = await userCollection(db).findOne({ email });
      const salt = user?.passwordSalt ?? DUMMY_SALT;
      const expectedHash = user?.passwordHash ?? DUMMY_HASH;
      const actualHash = await derivePassword(password, salt);
      const expected = Buffer.from(expectedHash, "hex");
      const valid = expected.length === actualHash.length && timingSafeEqual(expected, actualHash);
      if (!user || !user.passwordHash || !user.passwordSalt || !valid) {
        writeDiagnostic("signin.rejected");
        res.status(401).json({
          success: false,
          code: "INVALID_CREDENTIALS",
          error: "Email or password is incorrect."
        });
        return;
      }
      const pendingGoogle = req.session.pendingGoogle;
      if (pendingGoogle && pendingGoogle.email !== user.email) {
        res.status(409).json({
          success: false,
          code: "GOOGLE_EMAIL_MISMATCH",
          error: "This Google account uses a different email. Cancel linking or sign in to the matching account."
        });
        return;
      }
      if (pendingGoogle && !await linkGoogleIdentity(db, user, pendingGoogle)) {
        res.status(409).json({
          success: false,
          code: "GOOGLE_LINK_CONFLICT",
          error: "This Google account could not be linked to this account. Your account and content are unchanged."
        });
        return;
      }
      await establishSession(req, user);
      if (pendingGoogle) {
        req.session.pendingGoogle = void 0;
        req.session.googleIntent = void 0;
        req.session.googleReturnTo = void 0;
        await saveSession(req);
      }
      const updatedUser = pendingGoogle ? {
        ...user,
        googleSub: pendingGoogle.subject,
        avatarUrl: pendingGoogle.avatarUrl ?? user.avatarUrl ?? null
      } : user;
      writeDiagnostic("signin.success");
      res.status(200).json({
        success: true,
        user: profileFor(updatedUser),
        notice: pendingGoogle ? "google-linked" : void 0
      });
    } catch (error) {
      authFailure(res, error, "signin");
    }
  });
  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((error) => {
      if (error) {
        authFailure(res, error, "logout");
        return;
      }
      res.clearCookie("mindscope.sid", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/"
      });
      writeDiagnostic("logout.success");
      res.status(200).json({ success: true });
    });
  });
  app.get("/api/auth/google", (req, res, next) => {
    const authConfig = configuration();
    if (!authConfig?.googleClientId || !authConfig.googleClientSecret || !authConfig.googleCallbackUrl) {
      res.redirect(303, "/signin?authNotice=google-unavailable");
      return;
    }
    req.session.googleReturnTo = safeReturnTo(req.query.returnTo);
    req.session.googleIntent = req.query.intent === "link" ? "link" : "login";
    const authenticate = googlePassport.authenticate("google", {
      scope: ["email", "profile"],
      session: false
    });
    authenticate(req, res, next);
  });
  app.get("/api/auth/google/callback", (req, res, next) => {
    const authenticate = googlePassport.authenticate(
      "google",
      { session: false },
      (error, identity) => {
        if (error) {
          const reason = error instanceof Error && typeof error.message === "string" ? error.message : "";
          if (reason.startsWith("AUTH_")) {
            authFailure(res, error, "google_callback");
            return;
          }
          writeDiagnostic("google.callback.failed", { reason: "provider_error" });
          res.redirect(303, redirectForAuth(req, "google-error"));
          return;
        }
        if (!identity) {
          writeDiagnostic("google.callback.cancelled");
          res.redirect(303, redirectForAuth(req, "google-cancelled"));
          return;
        }
        void database().then((db) => completeGoogleLogin(req, res, db, identity)).catch((caught) => authFailure(res, caught, "google_callback"));
      }
    );
    authenticate(req, res, next);
  });
  app.get("/api/auth/google/link/status", (req, res) => {
    res.status(200).json({
      success: true,
      pending: Boolean(req.session.pendingGoogle),
      email: req.session.pendingGoogle?.email ?? null
    });
  });
  app.post("/api/auth/google/link/cancel", (req, res) => {
    req.session.pendingGoogle = void 0;
    req.session.googleIntent = void 0;
    req.session.googleReturnTo = void 0;
    req.session.save((error) => {
      if (error) {
        authFailure(res, error, "google_link_cancel");
        return;
      }
      res.status(200).json({ success: true });
    });
  });
  app.post("/api/auth/google/link", async (req, res) => {
    const identity = req.session.pendingGoogle;
    if (!identity) {
      res.status(400).json({
        success: false,
        code: "NO_PENDING_GOOGLE_ACCOUNT",
        error: "Start Google linking again to continue."
      });
      return;
    }
    try {
      const db = await database();
      const user = await findSessionUser(req, db);
      if (!user) {
        res.status(401).json({
          success: false,
          code: "SIGN_IN_REQUIRED",
          error: "Sign in to your existing account before linking Google."
        });
        return;
      }
      if (!await linkGoogleIdentity(db, user, identity)) {
        res.status(409).json({
          success: false,
          code: "GOOGLE_LINK_CONFLICT",
          error: "This Google account could not be linked. Your existing account and content are unchanged."
        });
        return;
      }
      const updatedUser = {
        ...user,
        googleSub: identity.subject,
        avatarUrl: identity.avatarUrl ?? user.avatarUrl ?? null
      };
      req.session.pendingGoogle = void 0;
      req.session.googleIntent = void 0;
      await saveSession(req);
      writeDiagnostic("google.account_linked");
      res.status(200).json({ success: true, user: profileFor(updatedUser) });
    } catch (error) {
      authFailure(res, error, "google_link");
    }
  });
  app.post("/api/auth/profile", async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name || name.length > 100) {
      res.status(400).json({
        success: false,
        code: "VALIDATION_ERROR",
        error: "Enter a display name between 1 and 100 characters."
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
      const now = /* @__PURE__ */ new Date();
      await userCollection(db).updateOne(
        { _id: user._id },
        { $set: { name, updatedAt: now } }
      );
      writeDiagnostic("profile.updated");
      res.status(200).json({
        success: true,
        user: profileFor({ ...user, name, updatedAt: now })
      });
    } catch (error) {
      authFailure(res, error, "profile_update");
    }
  });
}
async function closeAuthConnections() {
  const connection = clientPromise;
  clientPromise = null;
  databasePromise = null;
  storePromise = null;
  sessionMiddleware = null;
  if (!connection) return;
  const client = await connection;
  await client.close();
}

// src/server/ownedData.ts
import { ObjectId as ObjectId2 } from "mongodb";
var WELLNESS_RECORDS_COLLECTION = "mindscopeWellnessRecords";
var indexesPromise = null;
async function ensureIndexes(db) {
  if (!indexesPromise) {
    indexesPromise = db.collection(WELLNESS_RECORDS_COLLECTION).createIndex({ userId: 1, createdAt: -1 }, { name: "wellness_owner_created_desc" });
  }
  try {
    await indexesPromise;
  } catch (error) {
    indexesPromise = null;
    throw error;
  }
}
function collection(db) {
  return db.collection(WELLNESS_RECORDS_COLLECTION);
}
async function saveWellnessRecord(db, userId, answers, reflection) {
  await ensureIndexes(db);
  const record = {
    _id: new ObjectId2(),
    userId,
    answers,
    reflection,
    createdAt: /* @__PURE__ */ new Date()
  };
  await collection(db).insertOne(record);
  return record;
}
async function listWellnessRecords(db, userId) {
  await ensureIndexes(db);
  return collection(db).find({ userId }).sort({ createdAt: -1, _id: -1 }).limit(100).toArray();
}
async function findWellnessRecord(db, userId, id) {
  if (!/^[a-f\d]{24}$/i.test(id)) return null;
  await ensureIndexes(db);
  return collection(db).findOne({ _id: new ObjectId2(id), userId });
}
function wellnessRecordSummary(record) {
  return {
    id: record._id.toHexString(),
    createdAt: record.createdAt.toISOString(),
    reflection: record.reflection
  };
}
function wellnessAssessmentSummary(record) {
  return {
    id: record._id.toHexString(),
    createdAt: record.createdAt.toISOString(),
    answers: record.answers
  };
}

// src/lib/assessmentData.ts
var ASSESSMENT_QUESTIONS = [
  {
    id: "emotional_state",
    stepLabel: "Emotional weather",
    prompt: "How have you been feeling emotionally lately?",
    subtext: "Notice your general mood over the past little while, without judging it.",
    type: "scale",
    required: true,
    scaleOptions: [
      { value: 1, label: "Very heavy", hint: "Often low or weighed down" },
      { value: 2, label: "A bit unsettled", hint: "More hard days than calm ones" },
      { value: 3, label: "In between", hint: "A mix of bright and cloudy moments" },
      { value: 4, label: "Mostly steady", hint: "Generally grounded and okay" },
      { value: 5, label: "Warm and bright", hint: "Feeling peaceful and uplifted" }
    ]
  },
  {
    id: "stress_frequency",
    stepLabel: "Stress & pace",
    prompt: "How often have you felt stressed or overwhelmed?",
    subtext: "Think about how frequently life has felt like a little too much at once.",
    type: "scale",
    required: true,
    reverseScored: true,
    scaleOptions: [
      { value: 1, label: "Rarely", hint: "Almost never overwhelmed" },
      { value: 2, label: "Occasionally", hint: "Once in a while, easy to recover" },
      { value: 3, label: "Sometimes", hint: "A few times a week" },
      { value: 4, label: "Often", hint: "Most days feel stretched thin" },
      { value: 5, label: "Nearly always", hint: "Carrying constant pressure" }
    ]
  },
  {
    id: "sleep_quality",
    stepLabel: "Rest & sleep",
    prompt: "How would you describe your sleep quality?",
    subtext: "Consider both falling asleep and how rested you feel in the morning.",
    type: "scale",
    required: true,
    scaleOptions: [
      { value: 1, label: "Very restless", hint: "Hard to sleep or waking tired" },
      { value: 2, label: "Light & broken", hint: "Often tossing or short on rest" },
      { value: 3, label: "Mixed", hint: "Some good nights, some restless" },
      { value: 4, label: "Mostly restful", hint: "Usually waking refreshed" },
      { value: 5, label: "Deep & restorative", hint: "Sleeping soundly and well" }
    ]
  },
  {
    id: "energy_level",
    stepLabel: "Daily vitality",
    prompt: "How has your energy level been recently?",
    subtext: "Notice how much gentle momentum you have for your usual days.",
    type: "scale",
    required: true,
    scaleOptions: [
      { value: 1, label: "Very depleted", hint: "Running close to empty" },
      { value: 2, label: "Low", hint: "Tiring easily through the day" },
      { value: 3, label: "Moderate", hint: "Enough for essentials, dips later" },
      { value: 4, label: "Steady", hint: "Comfortable energy most days" },
      { value: 5, label: "Vibrant", hint: "Feeling lively and replenished" }
    ]
  },
  {
    id: "concentration",
    stepLabel: "Clarity & focus",
    prompt: "How easily can you concentrate on everyday activities?",
    subtext: "Reading, conversations, small tasks, or staying present with what you are doing.",
    type: "scale",
    required: true,
    scaleOptions: [
      { value: 1, label: "Very difficult", hint: "Mind feels foggy or pulled away" },
      { value: 2, label: "Often distracted", hint: "Takes extra effort to stay on track" },
      { value: 3, label: "Manageable", hint: "Focused in stretches, drifts at times" },
      { value: 4, label: "Fairly clear", hint: "Can settle into tasks easily" },
      { value: 5, label: "Clear & present", hint: "Easy to engage deeply" }
    ]
  },
  {
    id: "worry_anxiety",
    stepLabel: "Quiet mind",
    prompt: "How often do you experience excessive worry or anxiety?",
    subtext: "Racing thoughts, restlessness, or anticipating the worst even in calm moments.",
    type: "scale",
    required: true,
    reverseScored: true,
    scaleOptions: [
      { value: 1, label: "Rarely", hint: "Mind feels mostly at ease" },
      { value: 2, label: "Occasionally", hint: "Mild moments that pass quickly" },
      { value: 3, label: "Sometimes", hint: "Noticeable worry several times a week" },
      { value: 4, label: "Frequently", hint: "Hard to quiet racing thoughts" },
      { value: 5, label: "Almost constantly", hint: "Persistent tension or unease" }
    ]
  },
  {
    id: "emotional_expression",
    stepLabel: "Openness",
    prompt: "How comfortable do you feel expressing your emotions?",
    subtext: "Whether through words, writing, or sharing honestly with someone you trust.",
    type: "scale",
    required: true,
    scaleOptions: [
      { value: 1, label: "Very guarded", hint: "Usually keep everything bottled inside" },
      { value: 2, label: "Hesitant", hint: "Hard to put feelings into words" },
      { value: 3, label: "Sometimes open", hint: "Depends on the feeling or moment" },
      { value: 4, label: "Mostly comfortable", hint: "Can share honestly when it matters" },
      { value: 5, label: "Very open", hint: "At ease naming and sharing feelings" }
    ]
  },
  {
    id: "social_support",
    stepLabel: "Connection",
    prompt: "How supported do you feel by people around you?",
    subtext: "Feeling understood, cared for, or knowing someone would listen if you reached out.",
    type: "scale",
    required: true,
    scaleOptions: [
      { value: 1, label: "Very alone", hint: "Feeling disconnected right now" },
      { value: 2, label: "A little isolated", hint: "Wish I had more closeness" },
      { value: 3, label: "Somewhat supported", hint: "A few people, though not always close" },
      { value: 4, label: "Well supported", hint: "People I can lean on" },
      { value: 5, label: "Deeply supported", hint: "Surrounded by warmth and care" }
    ]
  },
  {
    id: "daily_impact",
    stepLabel: "Everyday rhythm",
    prompt: "How much have your emotions affected your daily activities?",
    subtext: "Work, studies, routines, hobbies, or simple everyday enjoyment.",
    type: "scale",
    required: true,
    reverseScored: true,
    scaleOptions: [
      { value: 1, label: "Not at all", hint: "Daily life flows comfortably" },
      { value: 2, label: "Slightly", hint: "Small ripples, mostly manageable" },
      { value: 3, label: "Moderately", hint: "Some tasks feel noticeably harder" },
      { value: 4, label: "Significantly", hint: "Getting in the way of regular routines" },
      { value: 5, label: "Deeply", hint: "Making everyday life feel very hard" }
    ]
  },
  {
    id: "duration",
    stepLabel: "Timeline",
    prompt: "How long have you been experiencing these feelings?",
    subtext: "Choose whichever timeframe feels closest to your recent experience.",
    type: "choice",
    required: true,
    choiceOptions: [
      { value: "just_a_few_days", label: "Just a few days", description: "A very recent shift" },
      { value: "one_to_two_weeks", label: "About 1 to 2 weeks", description: "Noticeable over the past fortnight" },
      { value: "about_a_month", label: "About a month", description: "Lingering through recent weeks" },
      { value: "several_months", label: "Several months", description: "Part of a longer season" },
      { value: "more_than_six_months", label: "Longer than 6 months", description: "An ongoing pattern over time" },
      { value: "steady_overall", label: "I have been feeling mostly steady", description: "Checking in for mindful reflection" }
    ]
  },
  {
    id: "improvement_goal",
    stepLabel: "Gentle intention",
    prompt: "What is one thing you would like to improve in your life right now?",
    subtext: "Optional \u2014 even a single honest sentence is plenty.",
    type: "text",
    required: false,
    placeholder: "For example: sleeping more peacefully, slowing down my evenings, or feeling less stretched thin..."
  },
  {
    id: "safety_check",
    stepLabel: "Your safety",
    prompt: "Before we prepare your reflection, are you feeling safe right now?",
    subtext: "This question is kept separate from your wellness reflection so we can offer immediate care if you need support right now.",
    type: "safety",
    required: true,
    choiceOptions: [
      {
        value: "safe",
        label: "Yes, I feel safe right now",
        description: "I am not experiencing thoughts of self-harm."
      },
      {
        value: "difficult_thoughts_safe",
        label: "I have had some heavy thoughts lately, though I am safe right now",
        description: "I would appreciate seeing supportive resources alongside my reflection."
      },
      {
        value: "unsafe_or_self_harm",
        label: "I am currently feeling unsafe or having thoughts of self-harm",
        description: "Please show me immediate, compassionate crisis support right away."
      }
    ]
  }
];
var DURATION_LABELS = {
  just_a_few_days: "Just a few days",
  one_to_two_weeks: "About 1 to 2 weeks",
  about_a_month: "About a month",
  several_months: "Several months",
  more_than_six_months: "Longer than 6 months",
  steady_overall: "Feeling mostly steady overall"
};
function getScaleLabel(id, value) {
  if (!value) return "";
  const question = ASSESSMENT_QUESTIONS.find((q) => q.id === id);
  const option = question?.scaleOptions?.find((o) => o.value === value);
  return option ? `${option.label} (${value}/5)` : `${value}/5`;
}
function buildGroundedReflection(name, answers) {
  const safeName = name.trim() || "Friend";
  const mood = answers.emotional_state ?? 3;
  const stress = answers.stress_frequency ?? 3;
  const sleep = answers.sleep_quality ?? 3;
  const energy = answers.energy_level ?? 3;
  const focus = answers.concentration ?? 3;
  const worry = answers.worry_anxiety ?? 3;
  const expression = answers.emotional_expression ?? 3;
  const support = answers.social_support ?? 3;
  const impact = answers.daily_impact ?? 3;
  const durationLabel = DURATION_LABELS[answers.duration] || "recent weeks";
  const goal = answers.improvement_goal.trim();
  const normalizedValues = [
    mood,
    6 - stress,
    sleep,
    energy,
    focus,
    6 - worry,
    expression,
    support,
    6 - impact
  ];
  const avgComfort = normalizedValues.reduce((sum, v) => sum + v, 0) / normalizedValues.length;
  const introduction = `Dear ${safeName}, thank you for pausing beneath the flowering tree to check in with yourself. Taking even a few quiet minutes to notice how you are genuinely doing is a meaningful act of care.`;
  let emotionalWellbeingSummary = "";
  if (avgComfort >= 3.8) {
    emotionalWellbeingSummary = `Your responses point to a relatively grounded season overall, with your emotional mood described as "${getScaleLabel("emotional_state", mood)}" and your recent timeframe noted as "${durationLabel.toLowerCase()}."`;
  } else if (avgComfort >= 2.7) {
    emotionalWellbeingSummary = `Your responses describe a mixed, human season\u2014some areas feel manageable while others are asking for gentler pacing. You described your recent mood as "${getScaleLabel("emotional_state", mood)}" over "${durationLabel.toLowerCase()}."`;
  } else {
    emotionalWellbeingSummary = `You have been carrying quite a lot lately. You shared that your emotional mood has felt "${getScaleLabel("emotional_state", mood)}" over "${durationLabel.toLowerCase()}," and it makes complete sense to feel stretched when several areas feel heavy at once.`;
  }
  let stressAndEmotionalPatterns = "";
  if (stress >= 4 || worry >= 4) {
    stressAndEmotionalPatterns = `You noted noticeable pressure in your nervous system, rating stress as "${getScaleLabel("stress_frequency", stress)}" and worry as "${getScaleLabel("worry_anxiety", worry)}." When stress and worry stay elevated together, your mind works overtime trying to anticipate what comes next.`;
  } else if (stress <= 2 && worry <= 2) {
    stressAndEmotionalPatterns = `You shared that stress ("${getScaleLabel("stress_frequency", stress)}") and worry ("${getScaleLabel("worry_anxiety", worry)}") have stayed relatively light recently, leaving room for steadier emotional balance.`;
  } else {
    stressAndEmotionalPatterns = `Stress ("${getScaleLabel("stress_frequency", stress)}") and worry ("${getScaleLabel("worry_anxiety", worry)}") appear to ebb and flow for you\u2014present at times, yet not always overwhelming.`;
  }
  let sleepAndEnergyObservations = "";
  if (sleep <= 2 && energy <= 2) {
    sleepAndEnergyObservations = `Both sleep ("${getScaleLabel("sleep_quality", sleep)}") and daily energy ("${getScaleLabel("energy_level", energy)}") were rated on the lower side. When rest is disrupted, even small daily decisions naturally require more effort.`;
  } else if (sleep >= 4 && energy >= 4) {
    sleepAndEnergyObservations = `Restorative sleep ("${getScaleLabel("sleep_quality", sleep)}") and steady vitality ("${getScaleLabel("energy_level", energy)}") stand out as meaningful anchors supporting your day-to-day rhythm.`;
  } else {
    sleepAndEnergyObservations = `You described sleep as "${getScaleLabel("sleep_quality", sleep)}" and energy as "${getScaleLabel("energy_level", energy)}." Paying gentle attention to evening wind-down cues can help bridge any gap between rest and daytime energy.`;
  }
  let concentrationAndDailyLife = "";
  if (focus <= 2 || impact >= 4) {
    concentrationAndDailyLife = `With concentration rated "${getScaleLabel("concentration", focus)}" and emotional impact on everyday life rated "${getScaleLabel("daily_impact", impact)}," your emotions are noticeably coloring your daily routine right now. Breaking tasks into smaller, kinder steps can soften that friction.`;
  } else {
    concentrationAndDailyLife = `You shared that concentration feels "${getScaleLabel("concentration", focus)}" and emotions have affected daily activities at "${getScaleLabel("daily_impact", impact)}." Protecting pockets of unhurried focus can help keep this rhythm steady.`;
  }
  const strengths = [];
  if (mood >= 4) strengths.push("A warm, steady emotional baseline that you can continue to nurture.");
  if (stress <= 2) strengths.push("A sustainable relationship with everyday stress and pressure.");
  if (sleep >= 4) strengths.push("Restorative sleep habits that support both clarity and resilience.");
  if (energy >= 4) strengths.push("Healthy recent energy levels to carry into the things you care about.");
  if (focus >= 4) strengths.push("Clear focus and presence during everyday activities.");
  if (worry <= 2) strengths.push("A relatively calm mind with space between passing thoughts.");
  if (expression >= 4) strengths.push("Comfort expressing your feelings honestly rather than bottling them up.");
  if (support >= 4) strengths.push("A meaningful sense of support from people in your life.");
  if (impact <= 2) strengths.push("Ability to stay engaged with your regular everyday routines.");
  if (strengths.length === 0) {
    strengths.push("Honest self-awareness\u2014pausing to name how you truly feel is a quiet strength in itself.");
    strengths.push("Willingness to slow down and give yourself a moment of care.");
  }
  const areasForAttention = [];
  if (mood <= 2) areasForAttention.push("Your emotional mood has felt heavy lately and deserves extra gentleness.");
  if (stress >= 4) areasForAttention.push("Frequent feelings of stress or overwhelm may be signaling a need to lighten your load where possible.");
  if (sleep <= 2) areasForAttention.push("Restless or light sleep may be quietly draining your emotional reserves.");
  if (energy <= 2) areasForAttention.push("Low energy suggests your body and mind may be asking for deeper pauses.");
  if (focus <= 2) areasForAttention.push("Difficulty concentrating can be a natural companion to mental fatigue or worry.");
  if (worry >= 4) areasForAttention.push("Recurring worry or anxiety may benefit from grounding practices or talking things through aloud.");
  if (expression <= 2) areasForAttention.push("Keeping emotions guarded can feel heavy over time\u2014small private outlets like brief journaling can help.");
  if (support <= 2) areasForAttention.push("Feeling under-supported can make hard weeks feel longer; even one low-pressure check-in with someone kind can ease isolation.");
  if (impact >= 4) areasForAttention.push("Emotions have been noticeably affecting daily routines, which is a gentle cue to simplify expectations.");
  if (areasForAttention.length === 0) {
    areasForAttention.push("Maintaining small restorative pauses even during steadier seasons helps protect long-term balance.");
  }
  const selfCareSuggestions = [];
  if (stress >= 3 || worry >= 3) {
    selfCareSuggestions.push("Return to 3 slow rounds of 4-3-5 breathing (inhale 4, hold 3, exhale 5) whenever your shoulders tighten or thoughts speed up.");
  }
  if (sleep <= 3 || energy <= 3) {
    selfCareSuggestions.push("Try a soft 20-minute screen-free transition before bed\u2014dim light, warm tea, or quiet reading\u2014to signal safety to your nervous system.");
  }
  if (expression <= 3) {
    selfCareSuggestions.push("Spend two unedited minutes writing down three honest words for how today felt, with no need to solve them.");
  }
  if (support <= 3) {
    selfCareSuggestions.push("Consider sending one simple message to a friend or family member you feel comfortable around, just to share a small moment of connection.");
  }
  if (focus <= 3 || impact >= 3) {
    selfCareSuggestions.push("Choose just one gentle priority for the morning and allow smaller tasks to wait without guilt.");
  }
  if (selfCareSuggestions.length < 3) {
    selfCareSuggestions.push("Take a short unhurried walk outdoors without headphones, noticing three natural details\u2014light, breeze, or leaves.");
  }
  const goalClause = goal ? ` You mentioned wanting to focus on: "${goal}". Consider taking one tiny, kind step toward that this week rather than trying to change everything overnight.` : " Consider choosing one small, nourishing habit this week\u2014not as another chore, but as a kindness to yourself.";
  const encouragingNextSteps = `Remember that wellbeing is not a test to pass; it shifts like countryside weather.${goalClause} If heavy feelings have lasted for several weeks or feel difficult to carry alone, speaking with a qualified counselor, therapist, or healthcare professional can offer warm, personalized support.`;
  const disclaimer = "MindScope is a self-reflection and wellness experience, not a medical or diagnostic service. This reflection summarizes the answers you shared for personal insight only and does not diagnose any condition or replace professional mental healthcare.";
  return {
    introduction,
    emotionalWellbeingSummary,
    stressAndEmotionalPatterns,
    sleepAndEnergyObservations,
    concentrationAndDailyLife,
    strengths,
    areasForAttention,
    selfCareSuggestions,
    encouragingNextSteps,
    disclaimer
  };
}

// server.ts
var __filename = import.meta.url ? fileURLToPath(import.meta.url) : "";
var __dirname = __filename ? path.dirname(__filename) : process.cwd();
var IS_PRODUCTION = process.env.NODE_ENV === "production";
function parsePort(raw) {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= 65535) {
    return num;
  }
  return 3e3;
}
var PORT = parsePort(process.env.PORT);
function normalizeConfiguredOrigin(raw) {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}
function normalizeConfiguredAppUrl(raw) {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}
var CONFIGURED_APP_URL = normalizeConfiguredAppUrl(process.env.APP_URL);
var ALLOWED_CORS_ORIGINS = new Set(
  [
    normalizeConfiguredOrigin(process.env.APP_URL),
    ...process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(",").map((entry) => normalizeConfiguredOrigin(entry)) : []
  ].filter((origin) => Boolean(origin))
);
var ttsAi = process.env.GEMINI_API_KEY?.trim() ? new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY.trim(),
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "MindScope/1.0"
    }
  }
}) : null;
var VOICE_CUE_LIBRARY = {
  welcome: {
    text: "Let's take a little moment for ourselves.",
    style: "Young, gentle feminine companion voice. Soft, warm, friendly, natural human speech, unhurried and comforting like a kind companion sitting in a peaceful garden. Not theatrical, not robotic, not high-pitched cartoon."
  },
  inhale: {
    text: "Breathe in slowly...",
    style: "Young, gentle feminine companion voice. Soft, calm, warm and unhurried with natural gentle pacing. Reassuring and soothing without sounding dramatic."
  },
  hold: {
    text: "And gently hold...",
    style: "Young, gentle feminine companion voice. Quiet, tender, reassuring and steady with natural soft warmth. Brief and unhurried."
  },
  exhale: {
    text: "Now, breathe out...",
    style: "Young, gentle feminine companion voice. Warm, soft, releasing and peaceful with a smooth unhurried cadence. Comforting and natural."
  },
  rest: {
    text: "Beautiful. Take your time.",
    style: "Young, gentle feminine companion voice. Warm, softly smiling, comforting and light, spoken smoothly at a natural conversational pace with only a very brief pause so it finishes gently within two seconds."
  },
  completion: {
    text: "Ahh... that feels nice. I feel a little more relaxed now.",
    style: 'Young, gentle feminine companion voice. Begin with a soft, natural, genuine sigh of quiet relief on "Ahh...", then speak warmly, softly, and peacefully as though she just finished breathing alongside a friend and is sharing her own little moment of calm. Gentle, heartfelt, unhurried, never congratulatory, never dramatic, never robotic.'
  }
};
var VOICE_CACHE_VERSION = "v1-zephyr-gentle";
var CUE_CACHE_OVERRIDE = {
  rest: "v2-zephyr-rest",
  completion: "v2-zephyr-relaxed-closing"
};
var VOICE_CACHE_DIR = process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME ? path.join("/tmp", "mindscope-breathing-voice") : path.resolve(__dirname, ".cache", "breathing-voice");
var voiceMemoryCache = /* @__PURE__ */ new Map();
var voiceInFlight = /* @__PURE__ */ new Map();
function isValidVoiceCue(value) {
  return Object.prototype.hasOwnProperty.call(VOICE_CUE_LIBRARY, value);
}
async function synthesizeVoiceCue(cueId) {
  const cachedMem = voiceMemoryCache.get(cueId);
  if (cachedMem) return cachedMem;
  const versionTag = CUE_CACHE_OVERRIDE[cueId] ?? VOICE_CACHE_VERSION;
  const diskPath = path.join(VOICE_CACHE_DIR, `${cueId}-${versionTag}.wav`);
  if (fs.existsSync(diskPath)) {
    const diskBytes = await fs.promises.readFile(diskPath);
    if (diskBytes.length > 44) {
      voiceMemoryCache.set(cueId, diskBytes);
      return diskBytes;
    }
  }
  const existingPromise = voiceInFlight.get(cueId);
  if (existingPromise) return existingPromise;
  const runPromise = (async () => {
    if (!ttsAi) {
      throw new Error("VOICE_UNAVAILABLE");
    }
    const spec = VOICE_CUE_LIBRARY[cueId];
    const modelsToTry = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
    let lastError = null;
    for (const model of modelsToTry) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ttsAi.models.generateContent({
            model,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: spec.text,
                    speechMetadata: {
                      style: spec.style
                    }
                  }
                ]
              }
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: "Zephyr" }
                }
              }
            }
          });
          const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (!base64Audio) {
            throw new Error("TTS returned empty audio payload.");
          }
          const wavBuffer = Buffer.from(base64Audio, "base64");
          voiceMemoryCache.set(cueId, wavBuffer);
          try {
            await fs.promises.mkdir(VOICE_CACHE_DIR, { recursive: true });
            await fs.promises.writeFile(diskPath, wavBuffer);
          } catch {
          }
          return wavBuffer;
        } catch (err) {
          lastError = err;
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 350));
          }
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Voice synthesis failed.");
  })();
  voiceInFlight.set(cueId, runPromise);
  try {
    return await runPromise;
  } finally {
    voiceInFlight.delete(cueId);
  }
}
var EMAIL_PATTERN2 = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
var SCALE_IDS = [
  "emotional_state",
  "stress_frequency",
  "sleep_quality",
  "energy_level",
  "concentration",
  "worry_anxiety",
  "emotional_expression",
  "social_support",
  "daily_impact"
];
var VALID_SAFETY_VALUES = /* @__PURE__ */ new Set([
  "safe",
  "difficult_thoughts_safe",
  "unsafe_or_self_harm"
]);
var FixedWindowRateLimiter = class {
  constructor(windowMs, maxRequests) {
    this.buckets = /* @__PURE__ */ new Map();
    this.maxBuckets = 1e4;
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }
  check(clientKey) {
    const now = Date.now();
    const entry = this.buckets.get(clientKey);
    if (!entry || entry.resetAt <= now) {
      if (this.buckets.size >= this.maxBuckets) {
        this.prune(now);
        if (this.buckets.size >= this.maxBuckets) {
          const firstKey = this.buckets.keys().next().value;
          if (firstKey !== void 0) {
            this.buckets.delete(firstKey);
          }
        }
      }
      this.buckets.set(clientKey, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (entry.count >= this.maxRequests) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1e3))
      };
    }
    entry.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }
  prune(now = Date.now()) {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
};
var assessmentLimiter = new FixedWindowRateLimiter(15 * 60 * 1e3, 10);
var chatLimiter = new FixedWindowRateLimiter(10 * 60 * 1e3, 40);
var voiceLimiter = new FixedWindowRateLimiter(10 * 60 * 1e3, 60);
var rateLimitPruneTimer = setInterval(() => {
  const now = Date.now();
  assessmentLimiter.prune(now);
  chatLimiter.prune(now);
  voiceLimiter.prune(now);
}, 5 * 60 * 1e3);
rateLimitPruneTimer.unref();
var IPV4_LITERAL_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;
function isPrivateOrLocalHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "0.0.0.0" || host === "::1" || host === "::" || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost") || host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.") || host.startsWith("169.254.") || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) || /^fc|^fd|^fe80:/i.test(host)) {
    return true;
  }
  if (IPV4_LITERAL_PATTERN.test(host) || host.includes(":")) {
    return true;
  }
  return false;
}
function validateHttpsWebhookUrl(rawUrl) {
  if (!rawUrl || !rawUrl.trim()) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".") || isPrivateOrLocalHost(host)) {
    return null;
  }
  return parsed.toString();
}
function getAssessmentWebhookUrl() {
  return validateHttpsWebhookUrl(process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL);
}
var ACTIVEPIECES_ASYNC_WEBHOOK_PATH = /^\/api\/v1\/webhooks\/[^/]+\/?$/i;
function resolveActivepiecesChatWebhookTarget(rawUrl) {
  const validated = validateHttpsWebhookUrl(rawUrl);
  if (!validated) return null;
  const parsed = new URL(validated);
  let usedSyncSuffix = false;
  if (ACTIVEPIECES_ASYNC_WEBHOOK_PATH.test(parsed.pathname)) {
    parsed.pathname = `${parsed.pathname.replace(/\/+$/, "")}/sync`;
    usedSyncSuffix = true;
  }
  return {
    url: parsed.toString(),
    host: parsed.hostname.toLowerCase(),
    usedSyncSuffix
  };
}
function getChatWebhookTarget() {
  return resolveActivepiecesChatWebhookTarget(process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL);
}
function getChatWebhookUrl() {
  return getChatWebhookTarget()?.url ?? null;
}
function buildActivepiecesHeaders() {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain, */*"
  };
  const sharedSecret = process.env.ACTIVEPIECES_WEBHOOK_SECRET?.trim();
  if (sharedSecret) {
    headers["X-MindScope-Webhook-Secret"] = sharedSecret;
  }
  return headers;
}
function logStartupConfiguration() {
  const warnings = [];
  for (const authIssue of getAuthConfigurationIssues()) {
    warnings.push(`${authIssue}; account sign-in, chat, and saved reports will return 503 until configured.`);
  }
  if (!getAssessmentWebhookUrl()) {
    warnings.push(
      process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL ? "ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL is invalid (must be a public HTTPS URL); email delivery is disabled while on-page reports remain available." : "ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL is not set; assessments will save to MongoDB and show on-page reports without email delivery."
    );
  }
  if (!getChatWebhookUrl()) {
    warnings.push(
      process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL ? "ACTIVEPIECES_CHAT_WEBHOOK_URL is invalid (must be a public HTTPS URL); companion chat is disabled." : "ACTIVEPIECES_CHAT_WEBHOOK_URL is not set; companion chat will return 503 until configured."
    );
  }
  if (!ttsAi) {
    warnings.push(
      "GEMINI_API_KEY is not set; guided breathing will run silently with nature ambience until configured."
    );
  }
  if (process.env.APP_URL && !CONFIGURED_APP_URL) {
    warnings.push("APP_URL is invalid; canonical URL and CORS origin allowlist ignored.");
  }
  if (warnings.length > 0) {
    console.warn(`[MindScope] Configuration notice:
  - ${warnings.join("\n  - ")}`);
  }
}
function extractReplyFromObject(obj, depth = 0) {
  if (depth > 4) return null;
  const candidateKeys = ["output", "text", "response", "message", "reply", "content", "answer"];
  for (const key of candidateKeys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  for (const nestedKey of ["body", "data", "json"]) {
    const nested = obj[nestedKey];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const found = extractReplyFromObject(nested, depth + 1);
      if (found) return found;
    }
  }
  return null;
}
function sanitizeContentType(raw) {
  if (!raw) return "unknown";
  return raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, 80) || "unknown";
}
function inspectChatPayloadDiagnostics(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { bodyLength: rawText.length, payloadShape: "empty", hasOutputKey: false };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === "string") {
      return { bodyLength: rawText.length, payloadShape: "json_string", hasOutputKey: false };
    }
    if (Array.isArray(parsed)) {
      return { bodyLength: rawText.length, payloadShape: "json_array", hasOutputKey: false };
    }
    if (parsed && typeof parsed === "object") {
      const record = parsed;
      const keyCount = Object.keys(record).length;
      const hasOutputKey = Object.prototype.hasOwnProperty.call(record, "output");
      return {
        bodyLength: rawText.length,
        payloadShape: keyCount === 0 ? "empty_object" : "json_object",
        hasOutputKey,
        ...hasOutputKey ? { outputValueType: record.output === null ? "null" : typeof record.output } : {},
        keyCount
      };
    }
    return { bodyLength: rawText.length, payloadShape: "text", hasOutputKey: false };
  } catch {
    if (/^<!doctype\s+html|^<html[\s>]/i.test(trimmed)) {
      return { bodyLength: rawText.length, payloadShape: "html", hasOutputKey: false };
    }
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      return { bodyLength: rawText.length, payloadShape: "invalid_json", hasOutputKey: false };
    }
    return { bodyLength: rawText.length, payloadShape: "text", hasOutputKey: false };
  }
}
function parseActivepiecesChatResponseText(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === "string") {
      return parsed.trim() || null;
    }
    if (Array.isArray(parsed)) {
      const parts = [];
      for (const item of parsed) {
        if (typeof item === "string" && item.trim()) {
          parts.push(item.trim());
        } else if (item && typeof item === "object") {
          const found = extractReplyFromObject(item);
          if (found) parts.push(found);
        }
      }
      if (parts.length > 0) return parts.join("\n\n");
      return null;
    }
    if (parsed && typeof parsed === "object") {
      return extractReplyFromObject(parsed);
    }
  } catch {
    const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length > 0 && lines[0].startsWith("{")) {
      const chunks = [];
      let parsedAnyChunk = false;
      for (const line of lines) {
        try {
          const obj = JSON.parse(line);
          parsedAnyChunk = true;
          if (obj.type === "item" && typeof obj.content === "string") {
            chunks.push(obj.content);
          } else if (typeof obj.output === "string") {
            chunks.push(obj.output);
          } else if (typeof obj.text === "string") {
            chunks.push(obj.text);
          } else if (typeof obj.reply === "string") {
            chunks.push(obj.reply);
          }
        } catch {
        }
      }
      if (parsedAnyChunk) {
        const joined = chunks.join("").trim();
        return joined.length > 0 ? joined : null;
      }
    }
  }
  if (/^<!doctype\s+html|^<html[\s>]/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}
var activeAssessmentUsers = /* @__PURE__ */ new Set();
function formatAssessmentWebhookAnswers(answers) {
  return ASSESSMENT_QUESTIONS.map((q) => {
    if (q.type === "scale") {
      return {
        question: q.prompt,
        answer: getScaleLabel(q.id, answers[q.id])
      };
    }
    if (q.id === "duration") {
      return {
        question: q.prompt,
        answer: DURATION_LABELS[answers.duration] || answers.duration
      };
    }
    if (q.id === "safety_check") {
      const matched = q.choiceOptions?.find((option) => option.value === answers.safety_check);
      return {
        question: q.prompt,
        answer: matched?.label || answers.safety_check
      };
    }
    return {
      question: q.prompt,
      answer: answers.improvement_goal.trim() || "Skipped (not specified)"
    };
  });
}
function isConfirmedWebhookPayload(parsed, rawText) {
  const trimmed = rawText.trim();
  if (/^<!doctype\s+html|^<html[\s>]/i.test(trimmed)) {
    return false;
  }
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const obj = parsed;
    const rawStatus = typeof obj.status === "string" ? obj.status.trim().toLowerCase() : "";
    if (obj.success === false || obj.emailSent === false || rawStatus === "failed" || rawStatus === "error" || typeof obj.error === "string" && obj.error.trim().length > 0) {
      return false;
    }
  }
  return true;
}
function validateAndSanitizeSubmission(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, error: "Please complete the assessment before submitting." };
  }
  const record = body;
  const consent = record.consent === true;
  const rawAnswers = record.answers;
  if (!consent) {
    return {
      valid: false,
      error: "Please confirm your consent so we can prepare and email your personalized reflection."
    };
  }
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return { valid: false, error: "Assessment answers are missing." };
  }
  const sanitizedAnswers = {
    emotional_state: null,
    stress_frequency: null,
    sleep_quality: null,
    energy_level: null,
    concentration: null,
    worry_anxiety: null,
    emotional_expression: null,
    social_support: null,
    daily_impact: null,
    duration: "",
    improvement_goal: "",
    safety_check: ""
  };
  for (const id of SCALE_IDS) {
    const val = Number(rawAnswers[id]);
    if (!Number.isInteger(val) || val < 1 || val > 5) {
      return {
        valid: false,
        error: "Please answer each reflection scale question before continuing."
      };
    }
    sanitizedAnswers[id] = val;
  }
  const duration = typeof rawAnswers.duration === "string" ? rawAnswers.duration.trim() : "";
  if (!Object.prototype.hasOwnProperty.call(DURATION_LABELS, duration)) {
    return {
      valid: false,
      error: "Please select how long you have been experiencing these feelings."
    };
  }
  sanitizedAnswers.duration = duration;
  const improvementGoal = typeof rawAnswers.improvement_goal === "string" ? rawAnswers.improvement_goal.trim().slice(0, 1200) : "";
  sanitizedAnswers.improvement_goal = improvementGoal;
  const safetyCheck = typeof rawAnswers.safety_check === "string" ? rawAnswers.safety_check.trim() : "";
  if (!VALID_SAFETY_VALUES.has(safetyCheck)) {
    return { valid: false, error: "Please complete the safety check-in question." };
  }
  sanitizedAnswers.safety_check = safetyCheck;
  return {
    valid: true,
    data: {
      consent,
      answers: sanitizedAnswers
    }
  };
}
function buildProductionHtml(rawHtml, appUrl) {
  if (!appUrl) return rawHtml;
  const safeCanonical = `${appUrl}/`;
  const safeOgImage = `${appUrl}/og-image.png`;
  let output = rawHtml.replace(
    /(<meta\s+property="og:image"\s+content=")[^"]*(")/i,
    `$1${safeOgImage}$2`
  ).replace(
    /(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i,
    `$1${safeOgImage}$2`
  );
  const canonicalTags = [
    `    <link rel="canonical" href="${safeCanonical}" />`,
    `    <meta property="og:url" content="${safeCanonical}" />`
  ].join("\n");
  output = output.replace("</head>", `${canonicalTags}
  </head>`);
  return output;
}
function isOriginAllowedForRequest(req, origin) {
  if (ALLOWED_CORS_ORIGINS.has(origin)) return true;
  try {
    const originUrl = new URL(origin);
    const forwardedHost = req.headers["x-forwarded-host"]?.split(",")[0]?.trim().toLowerCase();
    const requestHost = (forwardedHost || req.headers.host || "").toLowerCase();
    return Boolean(requestHost) && originUrl.host.toLowerCase() === requestHost;
  } catch {
    return false;
  }
}
async function createApp(options = {}) {
  logStartupConfiguration();
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    if (IS_PRODUCTION && (req.secure || req.headers["x-forwarded-proto"] === "https")) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      if (isOriginAllowedForRequest(req, origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
      } else if (req.method === "OPTIONS") {
        res.status(403).end();
        return;
      }
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "32kb" }));
  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && "status" in err) {
      res.status(400).json({
        success: false,
        error: "The request could not be read. Please try again."
      });
      return;
    }
    next(err);
  });
  registerAuthRoutes(app);
  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "ok", service: "mindscope" });
  });
  app.get("/api/breathing-voice/:cue", async (req, res) => {
    const clientIp = req.ip || "unknown";
    const limit = voiceLimiter.check(clientIp);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSec));
      res.status(429).json({
        error: "Too many audio requests right now. Please wait a moment and try again."
      });
      return;
    }
    const rawCue = typeof req.params.cue === "string" ? req.params.cue.trim().toLowerCase() : "";
    if (!isValidVoiceCue(rawCue)) {
      res.status(400).json({ error: "Unknown breathing voice cue." });
      return;
    }
    try {
      const wavBuffer = await synthesizeVoiceCue(rawCue);
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wavBuffer.length));
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.status(200).send(wavBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message === "VOICE_UNAVAILABLE") {
        res.status(503).json({
          error: "Companion voice guidance is currently unavailable."
        });
        return;
      }
      console.error(`Breathing voice synthesis failed for cue "${rawCue}"`);
      res.status(502).json({
        error: "Unable to load companion voice audio right now."
      });
    }
  });
  app.post("/api/chat", loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const clientIp = req.ip || "unknown";
    const limit = chatLimiter.check(clientIp);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSec));
      res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        error: "We've exchanged quite a few messages quickly \u2014 please pause for a minute and try again. \u{1F33F}"
      });
      return;
    }
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      res.status(400).json({
        success: false,
        code: "INVALID_INPUT",
        error: "Please enter a message before sending."
      });
      return;
    }
    const body = req.body;
    const rawInput = typeof body.chatInput === "string" ? body.chatInput.trim() : "";
    const rawSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
    if (!rawInput || rawInput.length > 2e3) {
      res.status(400).json({
        success: false,
        code: "INVALID_INPUT",
        error: "Please enter a message before sending (up to 2,000 characters)."
      });
      return;
    }
    if (!rawSessionId || rawSessionId.length < 4 || rawSessionId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(rawSessionId)) {
      res.status(400).json({
        success: false,
        code: "INVALID_SESSION",
        error: "Your chat session needs a quick refresh. Please start a new conversation. \u{1F33F}"
      });
      return;
    }
    const chatTarget = getChatWebhookTarget();
    if (!chatTarget) {
      res.status(503).json({
        success: false,
        code: "CHAT_UNAVAILABLE",
        error: "Companion chat is resting right now. Please check back in a little while. \u{1F33F}"
      });
      return;
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45e3);
    const startedAt = Date.now();
    try {
      const chatResponse = await fetch(chatTarget.url, {
        method: "POST",
        headers: buildActivepiecesHeaders(),
        body: JSON.stringify({
          chatInput: rawInput,
          sessionId: rawSessionId
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      const responseText = await chatResponse.text();
      const durationMs = Date.now() - startedAt;
      const contentType = sanitizeContentType(chatResponse.headers.get("content-type"));
      const baseDiag = {
        status: chatResponse.status,
        contentType,
        bodyLength: responseText.length,
        durationMs,
        host: chatTarget.host,
        usedSyncSuffix: chatTarget.usedSyncSuffix
      };
      if (chatResponse.status === 429) {
        console.warn("Companion chat upstream rate limited", baseDiag);
        res.status(429).json({
          success: false,
          code: "RATE_LIMITED",
          error: "We've exchanged quite a few messages quickly \u2014 please pause for a moment and try again. \u{1F33F}"
        });
        return;
      }
      if (chatResponse.status === 408 || chatResponse.status === 504) {
        console.error("Companion chat upstream timed out", baseDiag);
        res.status(504).json({
          success: false,
          code: "TIMEOUT",
          error: "That took a little longer than expected. Please tap retry whenever you feel ready. \u{1F33F}"
        });
        return;
      }
      if (!chatResponse.ok) {
        console.error(`Companion chat upstream returned HTTP ${chatResponse.status}`, baseDiag);
        res.status(502).json({
          success: false,
          code: "UPSTREAM_ERROR",
          error: "Looks like we're having a little trouble connecting right now. Please try again in a moment. \u{1F33F}"
        });
        return;
      }
      const reply = parseActivepiecesChatResponseText(responseText);
      if (!reply) {
        const payloadDiag = inspectChatPayloadDiagnostics(responseText);
        console.error("Companion chat upstream returned an empty or unreadable payload", {
          ...baseDiag,
          ...payloadDiag
        });
        res.status(502).json({
          success: false,
          code: "EMPTY_REPLY",
          error: "Looks like we're having a little trouble connecting right now. Please try again in a moment. \u{1F33F}"
        });
        return;
      }
      res.status(200).json({
        success: true,
        reply,
        sessionId: rawSessionId
      });
    } catch (err) {
      clearTimeout(timeoutId);
      const durationMs = Date.now() - startedAt;
      const isTimeout = err instanceof Error && err.name === "AbortError";
      console.error(
        `Companion chat request failed (${isTimeout ? "timeout" : err instanceof Error ? err.name : "error"})`,
        {
          durationMs,
          host: chatTarget.host,
          usedSyncSuffix: chatTarget.usedSyncSuffix
        }
      );
      res.status(isTimeout ? 504 : 502).json({
        success: false,
        code: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        error: isTimeout ? "That took a little longer than expected. Please tap retry whenever you feel ready. \u{1F33F}" : "Looks like we're having a little trouble connecting right now. Please try again in a moment. \u{1F33F}"
      });
    }
  });
  app.get("/api/assessments", loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const records = await listWellnessRecords(await getAuthDatabase(), authUserId(req));
      res.status(200).json({
        success: true,
        assessments: records.map(wellnessAssessmentSummary)
      });
    } catch {
      console.error("Account assessment history lookup failed");
      res.status(503).json({
        success: false,
        code: "SERVICE_UNAVAILABLE",
        error: "Your assessment history is temporarily unavailable. Please try again shortly."
      });
    }
  });
  app.get("/api/assessments/:id", loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const record = await findWellnessRecord(
        await getAuthDatabase(),
        authUserId(req),
        req.params.id
      );
      if (!record) {
        res.status(404).json({ success: false, code: "NOT_FOUND", error: "Assessment not found." });
        return;
      }
      res.status(200).json({ success: true, assessment: wellnessAssessmentSummary(record) });
    } catch {
      console.error("Account assessment lookup failed");
      res.status(503).json({
        success: false,
        code: "SERVICE_UNAVAILABLE",
        error: "Your assessment is temporarily unavailable. Please try again shortly."
      });
    }
  });
  app.get("/api/reports", loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const records = await listWellnessRecords(await getAuthDatabase(), authUserId(req));
      res.status(200).json({ success: true, reports: records.map(wellnessRecordSummary) });
    } catch {
      console.error("Account report history lookup failed");
      res.status(503).json({
        success: false,
        code: "SERVICE_UNAVAILABLE",
        error: "Your report history is temporarily unavailable. Please try again shortly."
      });
    }
  });
  app.get("/api/reports/:id", loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const record = await findWellnessRecord(
        await getAuthDatabase(),
        authUserId(req),
        req.params.id
      );
      if (!record) {
        res.status(404).json({ success: false, code: "NOT_FOUND", error: "Report not found." });
        return;
      }
      res.status(200).json({ success: true, report: wellnessRecordSummary(record) });
    } catch {
      console.error("Account report lookup failed");
      res.status(503).json({
        success: false,
        code: "SERVICE_UNAVAILABLE",
        error: "Your report is temporarily unavailable. Please try again shortly."
      });
    }
  });
  app.post("/api/assessment", loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const requestOrigin = req.headers.origin;
    if (requestOrigin && !isOriginAllowedForRequest(req, requestOrigin)) {
      res.status(403).json({
        success: false,
        code: "FORBIDDEN_ORIGIN",
        error: "Request origin is not permitted."
      });
      return;
    }
    const clientIp = req.ip || "unknown";
    const limit = assessmentLimiter.check(clientIp);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSec));
      res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        error: "Too many submissions in a short window. Please wait a few minutes and try again."
      });
      return;
    }
    const account = authAccount(req);
    const ownerKey = account.id.toHexString();
    if (activeAssessmentUsers.has(ownerKey)) {
      res.status(409).json({
        success: false,
        code: "SUBMISSION_IN_PROGRESS",
        error: "Your wellness reflection is already being prepared. Please wait a moment."
      });
      return;
    }
    const validation = validateAndSanitizeSubmission(req.body);
    if (!validation.valid || !validation.data) {
      res.status(400).json({
        success: false,
        code: "VALIDATION_ERROR",
        error: validation.error || "Please check your responses and try again."
      });
      return;
    }
    activeAssessmentUsers.add(ownerKey);
    try {
      const { answers } = validation.data;
      const verifiedName = account.name.trim() || "MindScope Member";
      const verifiedEmail = account.email.trim().toLowerCase();
      if (!EMAIL_PATTERN2.test(verifiedEmail)) {
        res.status(400).json({
          success: false,
          code: "INVALID_ACCOUNT_EMAIL",
          error: "Your account email could not be verified. Please sign in again."
        });
        return;
      }
      const reflection = buildGroundedReflection(verifiedName, answers);
      const webhookPayload = {
        name: verifiedName,
        email: verifiedEmail,
        answers: formatAssessmentWebhookAnswers(answers)
      };
      const requestedRecordId = typeof req.body?.existingRecordId === "string" ? req.body.existingRecordId.trim() : "";
      let savedRecordId = "";
      try {
        const db = await getAuthDatabase();
        if (requestedRecordId) {
          const existingRecord = await findWellnessRecord(db, account.id, requestedRecordId);
          if (existingRecord) {
            savedRecordId = existingRecord._id.toHexString();
          }
        }
        if (!savedRecordId) {
          const savedRecord = await saveWellnessRecord(db, account.id, answers, reflection);
          savedRecordId = savedRecord._id.toHexString();
        }
      } catch {
        console.error("Account wellness record could not be saved");
        res.status(503).json({
          success: false,
          code: "SERVICE_UNAVAILABLE",
          error: "Your reflection could not be safely saved right now. Please try again shortly."
        });
        return;
      }
      const webhookUrl = getAssessmentWebhookUrl();
      if (!webhookUrl) {
        res.status(200).json({
          success: true,
          recordId: savedRecordId,
          accountName: verifiedName,
          accountEmail: verifiedEmail,
          deliveredToWebhook: false,
          emailDeliveryStatus: "not_configured",
          reflection
        });
        return;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45e3);
      const startedAt = Date.now();
      let webhookHost = "unknown";
      try {
        webhookHost = new URL(webhookUrl).hostname.toLowerCase();
      } catch {
      }
      try {
        const webhookResponse = await fetch(webhookUrl, {
          method: "POST",
          headers: buildActivepiecesHeaders(),
          body: JSON.stringify(webhookPayload),
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        const responseText = await webhookResponse.text();
        let parsedWebhookData = null;
        if (responseText) {
          try {
            parsedWebhookData = JSON.parse(responseText);
          } catch {
            parsedWebhookData = null;
          }
        }
        if (webhookResponse.status === 429) {
          console.error("Assessment upstream rate limited", {
            status: 429,
            durationMs: Date.now() - startedAt,
            host: webhookHost
          });
          res.status(429).json({
            success: false,
            code: "RATE_LIMITED",
            recordId: savedRecordId,
            deliveredToWebhook: false,
            emailDeliveryStatus: "failed",
            error: "Our reflection service is briefly busy. Your answers are saved \u2014 please try again in a minute."
          });
          return;
        }
        if (!webhookResponse.ok) {
          console.error(`Assessment upstream responded with HTTP ${webhookResponse.status}`, {
            status: webhookResponse.status,
            durationMs: Date.now() - startedAt,
            host: webhookHost
          });
          res.status(502).json({
            success: false,
            code: "UPSTREAM_ERROR",
            recordId: savedRecordId,
            deliveredToWebhook: false,
            emailDeliveryStatus: "failed",
            error: "We could not generate your wellness reflection just now. Your answers are safely preserved \u2014 please try again."
          });
          return;
        }
        if (!isConfirmedWebhookPayload(parsedWebhookData, responseText)) {
          console.error("Assessment upstream returned an unconfirmed or invalid response", {
            status: webhookResponse.status,
            bodyLength: responseText.length,
            durationMs: Date.now() - startedAt,
            host: webhookHost
          });
          res.status(502).json({
            success: false,
            code: "INVALID_UPSTREAM_RESPONSE",
            recordId: savedRecordId,
            deliveredToWebhook: false,
            emailDeliveryStatus: "failed",
            error: "The reflection workflow did not confirm completion. Your answers are safely preserved \u2014 please retry."
          });
          return;
        }
        const safeWebhookMeta = parsedWebhookData && typeof parsedWebhookData === "object" && !Array.isArray(parsedWebhookData) ? {
          status: typeof parsedWebhookData.status === "string" ? parsedWebhookData.status : void 0,
          emailSent: typeof parsedWebhookData.emailSent === "boolean" ? parsedWebhookData.emailSent : void 0,
          success: typeof parsedWebhookData.success === "boolean" ? parsedWebhookData.success : void 0
        } : void 0;
        res.status(200).json({
          success: true,
          recordId: savedRecordId,
          accountName: verifiedName,
          accountEmail: verifiedEmail,
          deliveredToWebhook: true,
          emailDeliveryStatus: "sent",
          reflection,
          webhookResponse: safeWebhookMeta
        });
      } catch (err) {
        clearTimeout(timeoutId);
        const isTimeout = err instanceof Error && err.name === "AbortError";
        console.error(
          `Assessment delivery request failed (${isTimeout ? "timeout" : err instanceof Error ? err.name : "error"})`,
          {
            durationMs: Date.now() - startedAt,
            host: webhookHost
          }
        );
        res.status(isTimeout ? 504 : 502).json({
          success: false,
          code: isTimeout ? "TIMEOUT" : "UPSTREAM_ERROR",
          recordId: savedRecordId,
          deliveredToWebhook: false,
          emailDeliveryStatus: "failed",
          error: isTimeout ? "Preparing your reflection took a little too long. Your answers are safely preserved \u2014 please retry." : "We could not reach the reflection service right now. Your answers are safely preserved \u2014 please retry."
        });
      }
    } finally {
      activeAssessmentUsers.delete(ownerKey);
    }
  });
  app.all("/api/*", (_req, res) => {
    res.status(404).json({
      success: false,
      error: "Endpoint not found."
    });
  });
  if (options.serveFrontend !== false) {
    if (!IS_PRODUCTION) {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa"
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, "dist");
      const indexHtmlPath = path.join(distPath, "index.html");
      if (!fs.existsSync(indexHtmlPath)) {
        console.error(
          '[MindScope] Production build directory (dist/index.html) not found. Run "npm run build" before starting.'
        );
        process.exit(1);
      }
      const cachedProductionHtml = buildProductionHtml(
        fs.readFileSync(indexHtmlPath, "utf-8"),
        CONFIGURED_APP_URL
      );
      app.use(
        "/assets",
        express.static(path.join(distPath, "assets"), {
          maxAge: "1y",
          immutable: true,
          index: false
        })
      );
      app.use(
        express.static(distPath, {
          index: false,
          maxAge: "1d"
        })
      );
      app.get("*", (_req, res) => {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.status(200).send(cachedProductionHtml);
      });
    }
  }
  app.use((err, _req, res, _next) => {
    console.error("Unhandled server error:", err instanceof Error ? err.message : "Unknown error");
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: "Something unexpected happened. Please try again in a moment."
      });
    }
  });
  return app;
}
async function startServer() {
  const app = await createApp();
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `MindScope server listening on port ${PORT} (${IS_PRODUCTION ? "production" : "development"})`
    );
  });
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`MindScope received ${signal}, shutting down gracefully...`);
    clearInterval(rateLimitPruneTimer);
    const forceTimer = setTimeout(() => {
      console.error("MindScope forced shutdown after timeout.");
      process.exit(1);
    }, 1e4);
    forceTimer.unref();
    server.close((closeErr) => {
      clearTimeout(forceTimer);
      if (closeErr) {
        console.error("Error closing server:", closeErr.message);
        process.exit(1);
      }
      void closeAuthConnections().then(() => process.exit(0)).catch(() => {
        console.error("Error closing authentication database connection.");
        process.exit(1);
      });
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}
if (process.argv[1] && __filename && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error("Failed to start MindScope server:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
export {
  createApp,
  parseActivepiecesChatResponseText,
  resolveActivepiecesChatWebhookTarget
};
