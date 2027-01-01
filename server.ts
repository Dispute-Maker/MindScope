import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  authAccount,
  authUserId,
  closeAuthConnections,
  getAuthConfigurationIssues,
  getAuthDatabase,
  loadAuthSession,
  registerAuthRoutes,
  requireAuth,
} from './src/server/auth.ts';
import {
  findWellnessRecord,
  listWellnessRecords,
  saveWellnessRecord,
  wellnessAssessmentSummary,
  wellnessRecordSummary,
} from './src/server/ownedData.ts';
import {
  ASSESSMENT_QUESTIONS,
  DURATION_LABELS,
  buildGroundedReflection,
  getScaleLabel,
  type AssessmentAnswers,
  type SafetyOptionValue,
  type ScaleQuestionId,
} from './src/lib/assessmentData.ts';

const __filename = import.meta.url ? fileURLToPath(import.meta.url) : '';
const __dirname = __filename ? path.dirname(__filename) : process.cwd();

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function parsePort(raw: string | undefined): number {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= 65535) {
    return num;
  }
  return 3000;
}

const PORT = parsePort(process.env.PORT);

function normalizeConfiguredOrigin(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function normalizeConfiguredAppUrl(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

const CONFIGURED_APP_URL = normalizeConfiguredAppUrl(process.env.APP_URL);

const ALLOWED_CORS_ORIGINS = new Set<string>(
  [
    normalizeConfiguredOrigin(process.env.APP_URL),
    ...(process.env.ALLOWED_ORIGINS
      ? process.env.ALLOWED_ORIGINS.split(',').map((entry) => normalizeConfiguredOrigin(entry))
      : []),
  ].filter((origin): origin is string => Boolean(origin))
);

// Dedicated module-scope Gemini TTS client (v1beta required for speechMetadata & speechConfig)
const ttsAi = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'MindScope/1.0',
        },
      },
    })
  : null;

type VoiceCueId = 'welcome' | 'inhale' | 'hold' | 'exhale' | 'rest' | 'completion';

interface VoiceCueConfig {
  text: string;
  style: string;
}

const VOICE_CUE_LIBRARY: Record<VoiceCueId, VoiceCueConfig> = {
  welcome: {
    text: "Let's take a little moment for ourselves.",
    style:
      'Young, gentle feminine companion voice. Soft, warm, friendly, natural human speech, unhurried and comforting like a kind companion sitting in a peaceful garden. Not theatrical, not robotic, not high-pitched cartoon.',
  },
  inhale: {
    text: 'Breathe in slowly...',
    style:
      'Young, gentle feminine companion voice. Soft, calm, warm and unhurried with natural gentle pacing. Reassuring and soothing without sounding dramatic.',
  },
  hold: {
    text: 'And gently hold...',
    style:
      'Young, gentle feminine companion voice. Quiet, tender, reassuring and steady with natural soft warmth. Brief and unhurried.',
  },
  exhale: {
    text: 'Now, breathe out...',
    style:
      'Young, gentle feminine companion voice. Warm, soft, releasing and peaceful with a smooth unhurried cadence. Comforting and natural.',
  },
  rest: {
    text: 'Beautiful. Take your time.',
    style:
      'Young, gentle feminine companion voice. Warm, softly smiling, comforting and light, spoken smoothly at a natural conversational pace with only a very brief pause so it finishes gently within two seconds.',
  },
  completion: {
    text: 'Ahh... that feels nice. I feel a little more relaxed now.',
    style:
      'Young, gentle feminine companion voice. Begin with a soft, natural, genuine sigh of quiet relief on "Ahh...", then speak warmly, softly, and peacefully as though she just finished breathing alongside a friend and is sharing her own little moment of calm. Gentle, heartfelt, unhurried, never congratulatory, never dramatic, never robotic.',
  },
};

const VOICE_CACHE_VERSION = 'v1-zephyr-gentle';
const CUE_CACHE_OVERRIDE: Partial<Record<VoiceCueId, string>> = {
  rest: 'v2-zephyr-rest',
  completion: 'v2-zephyr-relaxed-closing',
};
const VOICE_CACHE_DIR =
  process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? path.join('/tmp', 'mindscope-breathing-voice')
    : path.resolve(__dirname, '.cache', 'breathing-voice');
const voiceMemoryCache = new Map<VoiceCueId, Buffer>();
const voiceInFlight = new Map<VoiceCueId, Promise<Buffer>>();

function isValidVoiceCue(value: string): value is VoiceCueId {
  return Object.prototype.hasOwnProperty.call(VOICE_CUE_LIBRARY, value);
}

async function synthesizeVoiceCue(cueId: VoiceCueId): Promise<Buffer> {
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
      throw new Error('VOICE_UNAVAILABLE');
    }

    const spec = VOICE_CUE_LIBRARY[cueId];
    const modelsToTry = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
    let lastError: unknown = null;

    for (const model of modelsToTry) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ttsAi.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: spec.text,
                    speechMetadata: {
                      style: spec.style,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Zephyr' },
                },
              },
            },
          });

          const base64Audio =
            response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (!base64Audio) {
            throw new Error('TTS returned empty audio payload.');
          }

          const wavBuffer = Buffer.from(base64Audio, 'base64');
          voiceMemoryCache.set(cueId, wavBuffer);
          try {
            await fs.promises.mkdir(VOICE_CACHE_DIR, { recursive: true });
            await fs.promises.writeFile(diskPath, wavBuffer);
          } catch {
            // Memory cache still holds the clip cleanly if disk cache is read-only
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

    throw lastError instanceof Error ? lastError : new Error('Voice synthesis failed.');
  })();

  voiceInFlight.set(cueId, runPromise);
  try {
    return await runPromise;
  } finally {
    voiceInFlight.delete(cueId);
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const SCALE_IDS: ScaleQuestionId[] = [
  'emotional_state',
  'stress_frequency',
  'sleep_quality',
  'energy_level',
  'concentration',
  'worry_anxiety',
  'emotional_expression',
  'social_support',
  'daily_impact',
];

const VALID_SAFETY_VALUES = new Set<SafetyOptionValue>([
  'safe',
  'difficult_thoughts_safe',
  'unsafe_or_self_harm',
]);

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxBuckets = 10_000;

  constructor(windowMs: number, maxRequests: number) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  public check(clientKey: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const entry = this.buckets.get(clientKey);
    if (!entry || entry.resetAt <= now) {
      if (this.buckets.size >= this.maxBuckets) {
        this.prune(now);
        // Evict oldest entry if still full
        if (this.buckets.size >= this.maxBuckets) {
          const firstKey = this.buckets.keys().next().value;
          if (firstKey !== undefined) {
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
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }

    entry.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  public prune(now = Date.now()): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}

const assessmentLimiter = new FixedWindowRateLimiter(15 * 60 * 1000, 10);
const chatLimiter = new FixedWindowRateLimiter(10 * 60 * 1000, 40);
const voiceLimiter = new FixedWindowRateLimiter(10 * 60 * 1000, 60);

const rateLimitPruneTimer = setInterval(() => {
  const now = Date.now();
  assessmentLimiter.prune(now);
  chatLimiter.prune(now);
  voiceLimiter.prune(now);
}, 5 * 60 * 1000);
rateLimitPruneTimer.unref();

const IPV4_LITERAL_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^fc|^fd|^fe80:/i.test(host)
  ) {
    return true;
  }
  // Reject raw IPv4 or IPv6 literals for webhook destinations
  if (IPV4_LITERAL_PATTERN.test(host) || host.includes(':')) {
    return true;
  }
  return false;
}

/**
 * Validates server-configured Activepieces HTTPS webhook destinations.
 * Strictly requires HTTPS, rejects embedded credentials, rejects private/local/IP targets,
 * and ensures a valid public domain name.
 */
function validateHttpsWebhookUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.') || isPrivateOrLocalHost(host)) {
    return null;
  }

  return parsed.toString();
}

function getAssessmentWebhookUrl(): string | null {
  return validateHttpsWebhookUrl(process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL);
}

const ACTIVEPIECES_ASYNC_WEBHOOK_PATH = /^\/api\/v1\/webhooks\/[^/]+\/?$/i;

export interface ActivepiecesWebhookTarget {
  url: string;
  host: string;
  usedSyncSuffix: boolean;
}

/**
 * Activepieces base webhook URLs (`/api/v1/webhooks/<id>`) trigger flows asynchronously
 * and immediately return HTTP 200 `{}` while the flow runs in the background.
 * Appending `/sync` instructs Activepieces to wait for the Return Response step and
 * return the JSON payload (e.g. `{ output }`). Existing `/sync` URLs, `/test` URLs,
 * and non-Activepieces URLs are left unchanged.
 */
export function resolveActivepiecesChatWebhookTarget(
  rawUrl: string | undefined
): ActivepiecesWebhookTarget | null {
  const validated = validateHttpsWebhookUrl(rawUrl);
  if (!validated) return null;

  const parsed = new URL(validated);
  let usedSyncSuffix = false;
  if (ACTIVEPIECES_ASYNC_WEBHOOK_PATH.test(parsed.pathname)) {
    parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}/sync`;
    usedSyncSuffix = true;
  }

  return {
    url: parsed.toString(),
    host: parsed.hostname.toLowerCase(),
    usedSyncSuffix,
  };
}

function getChatWebhookTarget(): ActivepiecesWebhookTarget | null {
  return resolveActivepiecesChatWebhookTarget(process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL);
}

function getChatWebhookUrl(): string | null {
  return getChatWebhookTarget()?.url ?? null;
}

function buildActivepiecesHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
  };
  const sharedSecret = process.env.ACTIVEPIECES_WEBHOOK_SECRET?.trim();
  if (sharedSecret) {
    headers['X-MindScope-Webhook-Secret'] = sharedSecret;
  }
  return headers;
}

function logStartupConfiguration(): void {
  const warnings: string[] = [];

  for (const authIssue of getAuthConfigurationIssues()) {
    warnings.push(`${authIssue}; account sign-in, chat, and saved reports will return 503 until configured.`);
  }
  if (!getAssessmentWebhookUrl()) {
    warnings.push(
      process.env.ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL
        ? 'ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL is invalid (must be a public HTTPS URL); email delivery is disabled while on-page reports remain available.'
        : 'ACTIVEPIECES_ASSESSMENT_WEBHOOK_URL is not set; assessments will save to MongoDB and show on-page reports without email delivery.'
    );
  }
  if (!getChatWebhookUrl()) {
    warnings.push(
      process.env.ACTIVEPIECES_CHAT_WEBHOOK_URL
        ? 'ACTIVEPIECES_CHAT_WEBHOOK_URL is invalid (must be a public HTTPS URL); companion chat is disabled.'
        : 'ACTIVEPIECES_CHAT_WEBHOOK_URL is not set; companion chat will return 503 until configured.'
    );
  }
  if (!ttsAi) {
    warnings.push(
      'GEMINI_API_KEY is not set; guided breathing will run silently with nature ambience until configured.'
    );
  }
  if (process.env.APP_URL && !CONFIGURED_APP_URL) {
    warnings.push('APP_URL is invalid; canonical URL and CORS origin allowlist ignored.');
  }

  if (warnings.length > 0) {
    console.warn(`[MindScope] Configuration notice:\n  - ${warnings.join('\n  - ')}`);
  }
}

function extractReplyFromObject(obj: Record<string, unknown>, depth = 0): string | null {
  if (depth > 4) return null;
  const candidateKeys = ['output', 'text', 'response', 'message', 'reply', 'content', 'answer'];
  for (const key of candidateKeys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  for (const nestedKey of ['body', 'data', 'json']) {
    const nested = obj[nestedKey];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      const found = extractReplyFromObject(nested as Record<string, unknown>, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

export interface ChatPayloadDiagnostics {
  bodyLength: number;
  payloadShape:
    | 'empty'
    | 'empty_object'
    | 'json_object'
    | 'json_array'
    | 'json_string'
    | 'html'
    | 'text'
    | 'invalid_json';
  hasOutputKey: boolean;
  outputValueType?: string;
  keyCount?: number;
}

function sanitizeContentType(raw: string | null): string {
  if (!raw) return 'unknown';
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80) || 'unknown';
}

/**
 * Produces privacy-safe structural diagnostics for upstream chat payloads.
 * Never includes response text, prompt content, webhook paths, or credentials.
 */
function inspectChatPayloadDiagnostics(rawText: string): ChatPayloadDiagnostics {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { bodyLength: rawText.length, payloadShape: 'empty', hasOutputKey: false };
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'string') {
      return { bodyLength: rawText.length, payloadShape: 'json_string', hasOutputKey: false };
    }
    if (Array.isArray(parsed)) {
      return { bodyLength: rawText.length, payloadShape: 'json_array', hasOutputKey: false };
    }
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      const keyCount = Object.keys(record).length;
      const hasOutputKey = Object.prototype.hasOwnProperty.call(record, 'output');
      return {
        bodyLength: rawText.length,
        payloadShape: keyCount === 0 ? 'empty_object' : 'json_object',
        hasOutputKey,
        ...(hasOutputKey ? { outputValueType: record.output === null ? 'null' : typeof record.output } : {}),
        keyCount,
      };
    }
    return { bodyLength: rawText.length, payloadShape: 'text', hasOutputKey: false };
  } catch {
    if (/^<!doctype\s+html|^<html[\s>]/i.test(trimmed)) {
      return { bodyLength: rawText.length, payloadShape: 'html', hasOutputKey: false };
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return { bodyLength: rawText.length, payloadShape: 'invalid_json', hasOutputKey: false };
    }
    return { bodyLength: rawText.length, payloadShape: 'text', hasOutputKey: false };
  }
}

/**
 * Parses Activepieces webhook responses across common return formats:
 * - Standard JSON object ({ output }, { reply }, { text }, { response }, { message }, { body }, { data })
 * - JSON array wrapper ([{ output }] or [{ reply }])
 * - Streaming NDJSON lines ({ type: "item", content: "..." })
 * - Plain text response (rejects raw HTML error pages)
 */
export function parseActivepiecesChatResponseText(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'string') {
      return parsed.trim() || null;
    }
    if (Array.isArray(parsed)) {
      const parts: string[] = [];
      for (const item of parsed) {
        if (typeof item === 'string' && item.trim()) {
          parts.push(item.trim());
        } else if (item && typeof item === 'object') {
          const found = extractReplyFromObject(item as Record<string, unknown>);
          if (found) parts.push(found);
        }
      }
      if (parts.length > 0) return parts.join('\n\n');
      return null;
    }
    if (parsed && typeof parsed === 'object') {
      return extractReplyFromObject(parsed as Record<string, unknown>);
    }
  } catch {
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length > 0 && lines[0].startsWith('{')) {
      const chunks: string[] = [];
      let parsedAnyChunk = false;
      for (const line of lines) {
        try {
          const obj = JSON.parse(line) as Record<string, unknown>;
          parsedAnyChunk = true;
          if (obj.type === 'item' && typeof obj.content === 'string') {
            chunks.push(obj.content);
          } else if (typeof obj.output === 'string') {
            chunks.push(obj.output);
          } else if (typeof obj.text === 'string') {
            chunks.push(obj.text);
          } else if (typeof obj.reply === 'string') {
            chunks.push(obj.reply);
          }
        } catch {
          // Ignore malformed partial chunk lines
        }
      }
      if (parsedAnyChunk) {
        const joined = chunks.join('').trim();
        return joined.length > 0 ? joined : null;
      }
    }
  }

  if (/^<!doctype\s+html|^<html[\s>]/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

const activeAssessmentUsers = new Set<string>();

function formatAssessmentWebhookAnswers(
  answers: AssessmentAnswers
): Array<{ question: string; answer: string }> {
  return ASSESSMENT_QUESTIONS.map((q) => {
    if (q.type === 'scale') {
      return {
        question: q.prompt,
        answer: getScaleLabel(q.id as ScaleQuestionId, answers[q.id as ScaleQuestionId]),
      };
    }
    if (q.id === 'duration') {
      return {
        question: q.prompt,
        answer: DURATION_LABELS[answers.duration] || answers.duration,
      };
    }
    if (q.id === 'safety_check') {
      const matched = q.choiceOptions?.find((option) => option.value === answers.safety_check);
      return {
        question: q.prompt,
        answer: matched?.label || answers.safety_check,
      };
    }
    return {
      question: q.prompt,
      answer: answers.improvement_goal.trim() || 'Skipped (not specified)',
    };
  });
}

function isConfirmedWebhookPayload(parsed: unknown, rawText: string): boolean {
  const trimmed = rawText.trim();
  if (/^<!doctype\s+html|^<html[\s>]/i.test(trimmed)) {
    return false;
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const rawStatus = typeof obj.status === 'string' ? obj.status.trim().toLowerCase() : '';
    if (
      obj.success === false ||
      obj.emailSent === false ||
      rawStatus === 'failed' ||
      rawStatus === 'error' ||
      (typeof obj.error === 'string' && obj.error.trim().length > 0)
    ) {
      return false;
    }
  }
  return true;
}

function validateAndSanitizeSubmission(body: unknown): {
  valid: boolean;
  error?: string;
  data?: {
    consent: boolean;
    answers: AssessmentAnswers;
  };
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Please complete the assessment before submitting.' };
  }

  const record = body as Record<string, unknown>;
  const consent = record.consent === true;
  const rawAnswers = record.answers as Record<string, unknown> | undefined;

  if (!consent) {
    return {
      valid: false,
      error:
        'Please confirm your consent so we can prepare and email your personalized reflection.',
    };
  }
  if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
    return { valid: false, error: 'Assessment answers are missing.' };
  }

  const sanitizedAnswers: AssessmentAnswers = {
    emotional_state: null,
    stress_frequency: null,
    sleep_quality: null,
    energy_level: null,
    concentration: null,
    worry_anxiety: null,
    emotional_expression: null,
    social_support: null,
    daily_impact: null,
    duration: '',
    improvement_goal: '',
    safety_check: '',
  };

  for (const id of SCALE_IDS) {
    const val = Number(rawAnswers[id]);
    if (!Number.isInteger(val) || val < 1 || val > 5) {
      return {
        valid: false,
        error: 'Please answer each reflection scale question before continuing.',
      };
    }
    sanitizedAnswers[id] = val;
  }

  const duration = typeof rawAnswers.duration === 'string' ? rawAnswers.duration.trim() : '';
  if (!Object.prototype.hasOwnProperty.call(DURATION_LABELS, duration)) {
    return {
      valid: false,
      error: 'Please select how long you have been experiencing these feelings.',
    };
  }
  sanitizedAnswers.duration = duration;

  const improvementGoal =
    typeof rawAnswers.improvement_goal === 'string'
      ? rawAnswers.improvement_goal.trim().slice(0, 1200)
      : '';
  sanitizedAnswers.improvement_goal = improvementGoal;

  const safetyCheck =
    typeof rawAnswers.safety_check === 'string' ? rawAnswers.safety_check.trim() : '';
  if (!VALID_SAFETY_VALUES.has(safetyCheck as SafetyOptionValue)) {
    return { valid: false, error: 'Please complete the safety check-in question.' };
  }
  sanitizedAnswers.safety_check = safetyCheck as SafetyOptionValue;

  return {
    valid: true,
    data: {
      consent,
      answers: sanitizedAnswers,
    },
  };
}

function buildProductionHtml(rawHtml: string, appUrl: string | null): string {
  if (!appUrl) return rawHtml;

  const safeCanonical = `${appUrl}/`;
  const safeOgImage = `${appUrl}/og-image.png`;

  let output = rawHtml
    .replace(
      /(<meta\s+property="og:image"\s+content=")[^"]*(")/i,
      `$1${safeOgImage}$2`
    )
    .replace(
      /(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i,
      `$1${safeOgImage}$2`
    );

  const canonicalTags = [
    `    <link rel="canonical" href="${safeCanonical}" />`,
    `    <meta property="og:url" content="${safeCanonical}" />`,
  ].join('\n');

  output = output.replace('</head>', `${canonicalTags}\n  </head>`);
  return output;
}

function isOriginAllowedForRequest(req: Request, origin: string): boolean {
  if (ALLOWED_CORS_ORIGINS.has(origin)) return true;
  try {
    const originUrl = new URL(origin);
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)
      ?.split(',')[0]
      ?.trim()
      .toLowerCase();
    const requestHost = (forwardedHost || req.headers.host || '').toLowerCase();
    return Boolean(requestHost) && originUrl.host.toLowerCase() === requestHost;
  } catch {
    return false;
  }
}

export async function createApp(options: { serveFrontend?: boolean } = {}) {
  logStartupConfiguration();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline production security headers (iframe-compatible)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (IS_PRODUCTION && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Strict origin-checked CORS for API endpoints (no wildcard '*')
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      if (isOriginAllowedForRequest(req, origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
      } else if (req.method === 'OPTIONS') {
        res.status(403).end();
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '32kb' }));

  // Clean JSON response for malformed request payloads (never leak Express HTML stack traces)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err) {
      res.status(400).json({
        success: false,
        error: 'The request could not be read. Please try again.',
      });
      return;
    }
    next(err);
  });

  registerAuthRoutes(app);

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok', service: 'mindscope' });
  });

  app.get('/api/breathing-voice/:cue', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const limit = voiceLimiter.check(clientIp);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: 'Too many audio requests right now. Please wait a moment and try again.',
      });
      return;
    }

    const rawCue = typeof req.params.cue === 'string' ? req.params.cue.trim().toLowerCase() : '';
    if (!isValidVoiceCue(rawCue)) {
      res.status(400).json({ error: 'Unknown breathing voice cue.' });
      return;
    }

    try {
      const wavBuffer = await synthesizeVoiceCue(rawCue);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.status(200).send(wavBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'VOICE_UNAVAILABLE') {
        res.status(503).json({
          error: 'Companion voice guidance is currently unavailable.',
        });
        return;
      }
      console.error(`Breathing voice synthesis failed for cue "${rawCue}"`);
      res.status(502).json({
        error: 'Unable to load companion voice audio right now.',
      });
    }
  });

  app.post('/api/chat', loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const clientIp = req.ip || 'unknown';
    const limit = chatLimiter.check(clientIp);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error:
          "We've exchanged quite a few messages quickly — please pause for a minute and try again. 🌿",
      });
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({
        success: false,
        code: 'INVALID_INPUT',
        error: 'Please enter a message before sending.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const rawInput = typeof body.chatInput === 'string' ? body.chatInput.trim() : '';
    const rawSessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';

    if (!rawInput || rawInput.length > 2000) {
      res.status(400).json({
        success: false,
        code: 'INVALID_INPUT',
        error: 'Please enter a message before sending (up to 2,000 characters).',
      });
      return;
    }

    if (!rawSessionId || rawSessionId.length < 4 || rawSessionId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(rawSessionId)) {
      res.status(400).json({
        success: false,
        code: 'INVALID_SESSION',
        error: 'Your chat session needs a quick refresh. Please start a new conversation. 🌿',
      });
      return;
    }

    const chatTarget = getChatWebhookTarget();
    if (!chatTarget) {
      res.status(503).json({
        success: false,
        code: 'CHAT_UNAVAILABLE',
        error: 'Companion chat is resting right now. Please check back in a little while. 🌿',
      });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45_000);
    const startedAt = Date.now();

    try {
      const chatResponse = await fetch(chatTarget.url, {
        method: 'POST',
        headers: buildActivepiecesHeaders(),
        body: JSON.stringify({
          chatInput: rawInput,
          sessionId: rawSessionId,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const responseText = await chatResponse.text();
      const durationMs = Date.now() - startedAt;
      const contentType = sanitizeContentType(chatResponse.headers.get('content-type'));
      const baseDiag = {
        status: chatResponse.status,
        contentType,
        bodyLength: responseText.length,
        durationMs,
        host: chatTarget.host,
        usedSyncSuffix: chatTarget.usedSyncSuffix,
      };

      if (chatResponse.status === 429) {
        console.warn('Companion chat upstream rate limited', baseDiag);
        res.status(429).json({
          success: false,
          code: 'RATE_LIMITED',
          error:
            "We've exchanged quite a few messages quickly — please pause for a moment and try again. 🌿",
        });
        return;
      }

      if (chatResponse.status === 408 || chatResponse.status === 504) {
        console.error('Companion chat upstream timed out', baseDiag);
        res.status(504).json({
          success: false,
          code: 'TIMEOUT',
          error:
            'That took a little longer than expected. Please tap retry whenever you feel ready. 🌿',
        });
        return;
      }

      if (!chatResponse.ok) {
        console.error(`Companion chat upstream returned HTTP ${chatResponse.status}`, baseDiag);
        res.status(502).json({
          success: false,
          code: 'UPSTREAM_ERROR',
          error:
            "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿",
        });
        return;
      }

      const reply = parseActivepiecesChatResponseText(responseText);
      if (!reply) {
        const payloadDiag = inspectChatPayloadDiagnostics(responseText);
        console.error('Companion chat upstream returned an empty or unreadable payload', {
          ...baseDiag,
          ...payloadDiag,
        });
        res.status(502).json({
          success: false,
          code: 'EMPTY_REPLY',
          error:
            "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿",
        });
        return;
      }

      res.status(200).json({
        success: true,
        reply,
        sessionId: rawSessionId,
      });
    } catch (err) {
      clearTimeout(timeoutId);
      const durationMs = Date.now() - startedAt;
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      console.error(
        `Companion chat request failed (${isTimeout ? 'timeout' : err instanceof Error ? err.name : 'error'})`,
        {
          durationMs,
          host: chatTarget.host,
          usedSyncSuffix: chatTarget.usedSyncSuffix,
        }
      );
      res.status(isTimeout ? 504 : 502).json({
        success: false,
        code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        error: isTimeout
          ? 'That took a little longer than expected. Please tap retry whenever you feel ready. 🌿'
          : "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿",
      });
    }
  });

  app.get('/api/assessments', loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const records = await listWellnessRecords(await getAuthDatabase(), authUserId(req));
      res.status(200).json({
        success: true,
        assessments: records.map(wellnessAssessmentSummary),
      });
    } catch {
      console.error('Account assessment history lookup failed');
      res.status(503).json({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        error: 'Your assessment history is temporarily unavailable. Please try again shortly.',
      });
    }
  });

  app.get('/api/assessments/:id', loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const record = await findWellnessRecord(
        await getAuthDatabase(),
        authUserId(req),
        req.params.id
      );
      if (!record) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', error: 'Assessment not found.' });
        return;
      }
      res.status(200).json({ success: true, assessment: wellnessAssessmentSummary(record) });
    } catch {
      console.error('Account assessment lookup failed');
      res.status(503).json({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        error: 'Your assessment is temporarily unavailable. Please try again shortly.',
      });
    }
  });

  app.get('/api/reports', loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const records = await listWellnessRecords(await getAuthDatabase(), authUserId(req));
      res.status(200).json({ success: true, reports: records.map(wellnessRecordSummary) });
    } catch {
      console.error('Account report history lookup failed');
      res.status(503).json({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        error: 'Your report history is temporarily unavailable. Please try again shortly.',
      });
    }
  });

  app.get('/api/reports/:id', loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const record = await findWellnessRecord(
        await getAuthDatabase(),
        authUserId(req),
        req.params.id
      );
      if (!record) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', error: 'Report not found.' });
        return;
      }
      res.status(200).json({ success: true, report: wellnessRecordSummary(record) });
    } catch {
      console.error('Account report lookup failed');
      res.status(503).json({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        error: 'Your report is temporarily unavailable. Please try again shortly.',
      });
    }
  });

  app.post('/api/assessment', loadAuthSession, requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const requestOrigin = req.headers.origin;
    if (requestOrigin && !isOriginAllowedForRequest(req, requestOrigin)) {
      res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ORIGIN',
        error: 'Request origin is not permitted.',
      });
      return;
    }

    const clientIp = req.ip || 'unknown';
    const limit = assessmentLimiter.check(clientIp);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: 'Too many submissions in a short window. Please wait a few minutes and try again.',
      });
      return;
    }

    const account = authAccount(req);
    const ownerKey = account.id.toHexString();
    if (activeAssessmentUsers.has(ownerKey)) {
      res.status(409).json({
        success: false,
        code: 'SUBMISSION_IN_PROGRESS',
        error: 'Your wellness reflection is already being prepared. Please wait a moment.',
      });
      return;
    }

    const validation = validateAndSanitizeSubmission(req.body);
    if (!validation.valid || !validation.data) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        error: validation.error || 'Please check your responses and try again.',
      });
      return;
    }

    activeAssessmentUsers.add(ownerKey);
    try {
      const { answers } = validation.data;
      const verifiedName = account.name.trim() || 'MindScope Member';
      const verifiedEmail = account.email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(verifiedEmail)) {
        res.status(400).json({
          success: false,
          code: 'INVALID_ACCOUNT_EMAIL',
          error: 'Your account email could not be verified. Please sign in again.',
        });
        return;
      }

      const reflection = buildGroundedReflection(verifiedName, answers);
      const webhookPayload = {
        name: verifiedName,
        email: verifiedEmail,
        answers: formatAssessmentWebhookAnswers(answers),
      };

      const requestedRecordId =
        typeof (req.body as Record<string, unknown>)?.existingRecordId === 'string'
          ? ((req.body as Record<string, unknown>).existingRecordId as string).trim()
          : '';

      let savedRecordId = '';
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
        console.error('Account wellness record could not be saved');
        res.status(503).json({
          success: false,
          code: 'SERVICE_UNAVAILABLE',
          error: 'Your reflection could not be safely saved right now. Please try again shortly.',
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
          emailDeliveryStatus: 'not_configured',
          reflection,
        });
        return;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45_000);
      const startedAt = Date.now();
      let webhookHost = 'unknown';
      try {
        webhookHost = new URL(webhookUrl).hostname.toLowerCase();
      } catch {
        // Keep fallback host label
      }

      try {
        const webhookResponse = await fetch(webhookUrl, {
          method: 'POST',
          headers: buildActivepiecesHeaders(),
          body: JSON.stringify(webhookPayload),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        const responseText = await webhookResponse.text();
        let parsedWebhookData: unknown = null;
        if (responseText) {
          try {
            parsedWebhookData = JSON.parse(responseText);
          } catch {
            parsedWebhookData = null;
          }
        }

        if (webhookResponse.status === 429) {
          console.error('Assessment upstream rate limited', {
            status: 429,
            durationMs: Date.now() - startedAt,
            host: webhookHost,
          });
          res.status(429).json({
            success: false,
            code: 'RATE_LIMITED',
            recordId: savedRecordId,
            deliveredToWebhook: false,
            emailDeliveryStatus: 'failed',
            error:
              'Our reflection service is briefly busy. Your answers are saved — please try again in a minute.',
          });
          return;
        }

        if (!webhookResponse.ok) {
          console.error(`Assessment upstream responded with HTTP ${webhookResponse.status}`, {
            status: webhookResponse.status,
            durationMs: Date.now() - startedAt,
            host: webhookHost,
          });
          res.status(502).json({
            success: false,
            code: 'UPSTREAM_ERROR',
            recordId: savedRecordId,
            deliveredToWebhook: false,
            emailDeliveryStatus: 'failed',
            error:
              'We could not generate your wellness reflection just now. Your answers are safely preserved — please try again.',
          });
          return;
        }

        if (!isConfirmedWebhookPayload(parsedWebhookData, responseText)) {
          console.error('Assessment upstream returned an unconfirmed or invalid response', {
            status: webhookResponse.status,
            bodyLength: responseText.length,
            durationMs: Date.now() - startedAt,
            host: webhookHost,
          });
          res.status(502).json({
            success: false,
            code: 'INVALID_UPSTREAM_RESPONSE',
            recordId: savedRecordId,
            deliveredToWebhook: false,
            emailDeliveryStatus: 'failed',
            error:
              'The reflection workflow did not confirm completion. Your answers are safely preserved — please retry.',
          });
          return;
        }

        // Return only safe delivery status indicators from upstream (never leak internal metadata)
        const safeWebhookMeta =
          parsedWebhookData &&
          typeof parsedWebhookData === 'object' &&
          !Array.isArray(parsedWebhookData)
            ? {
                status:
                  typeof (parsedWebhookData as Record<string, unknown>).status === 'string'
                    ? (parsedWebhookData as Record<string, unknown>).status
                    : undefined,
                emailSent:
                  typeof (parsedWebhookData as Record<string, unknown>).emailSent === 'boolean'
                    ? (parsedWebhookData as Record<string, unknown>).emailSent
                    : undefined,
                success:
                  typeof (parsedWebhookData as Record<string, unknown>).success === 'boolean'
                    ? (parsedWebhookData as Record<string, unknown>).success
                    : undefined,
              }
            : undefined;

        res.status(200).json({
          success: true,
          recordId: savedRecordId,
          accountName: verifiedName,
          accountEmail: verifiedEmail,
          deliveredToWebhook: true,
          emailDeliveryStatus: 'sent',
          reflection,
          webhookResponse: safeWebhookMeta,
        });
      } catch (err) {
        clearTimeout(timeoutId);
        const isTimeout = err instanceof Error && err.name === 'AbortError';
        console.error(
          `Assessment delivery request failed (${isTimeout ? 'timeout' : err instanceof Error ? err.name : 'error'})`,
          {
            durationMs: Date.now() - startedAt,
            host: webhookHost,
          }
        );
        res.status(isTimeout ? 504 : 502).json({
          success: false,
          code: isTimeout ? 'TIMEOUT' : 'UPSTREAM_ERROR',
          recordId: savedRecordId,
          deliveredToWebhook: false,
          emailDeliveryStatus: 'failed',
          error: isTimeout
            ? 'Preparing your reflection took a little too long. Your answers are safely preserved — please retry.'
            : 'We could not reach the reflection service right now. Your answers are safely preserved — please retry.',
        });
      }
    } finally {
      activeAssessmentUsers.delete(ownerKey);
    }
  });

  // Never allow SPA fallback to swallow unknown /api/* routes
  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      success: false,
      error: 'Endpoint not found.',
    });
  });

  if (options.serveFrontend !== false) {
    if (!IS_PRODUCTION) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, 'dist');
      const indexHtmlPath = path.join(distPath, 'index.html');

      if (!fs.existsSync(indexHtmlPath)) {
        console.error(
          '[MindScope] Production build directory (dist/index.html) not found. Run "npm run build" before starting.'
        );
        process.exit(1);
      }

      const cachedProductionHtml = buildProductionHtml(
        fs.readFileSync(indexHtmlPath, 'utf-8'),
        CONFIGURED_APP_URL
      );

      // Long-lived immutable caching for Vite-hashed assets
      app.use(
        '/assets',
        express.static(path.join(distPath, 'assets'), {
          maxAge: '1y',
          immutable: true,
          index: false,
        })
      );

      // Static files (favicons, OG image, etc.) without intercepting index.html
      app.use(
        express.static(distPath, {
          index: false,
          maxAge: '1d',
        })
      );

      // SPA fallback for client routes (never interferes with /api/*)
      app.get('*', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.status(200).send(cachedProductionHtml);
      });
    }
  }

  // Final unexpected error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err instanceof Error ? err.message : 'Unknown error');
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: 'Something unexpected happened. Please try again in a moment.',
      });
    }
  });

  return app;
}

async function startServer() {
  const app = await createApp();
  const server: http.Server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `MindScope server listening on port ${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`MindScope received ${signal}, shutting down gracefully...`);
    clearInterval(rateLimitPruneTimer);

    const forceTimer = setTimeout(() => {
      console.error('MindScope forced shutdown after timeout.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close((closeErr) => {
      clearTimeout(forceTimer);
      if (closeErr) {
        console.error('Error closing server:', closeErr.message);
        process.exit(1);
      }
      void closeAuthConnections()
        .then(() => process.exit(0))
        .catch(() => {
          console.error('Error closing authentication database connection.');
          process.exit(1);
        });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (process.argv[1] && __filename && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start MindScope server:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
