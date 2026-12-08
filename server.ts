import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  ASSESSMENT_QUESTIONS,
  DURATION_LABELS,
  buildGroundedReflection,
  getScaleLabel,
  type AssessmentAnswers,
  type SafetyOptionValue,
  type ScaleQuestionId,
} from './src/lib/assessmentData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_N8N_WEBHOOK_URL =
  'https://dispute.app.n8n.cloud/webhook/0fa2493e-fe71-4b98-ab95-7d679436e954';
const DEFAULT_N8N_CHAT_WEBHOOK_URL =
  'https://dispute.app.n8n.cloud/webhook/960b8463-dd37-4b04-a8c8-17dfbc272cd0/chat';

const PORT = Number(process.env.PORT) || 3000;

// Dedicated module-scope Gemini TTS client (v1beta required for speechMetadata & speechConfig)
const ttsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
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
const VOICE_CACHE_DIR = path.resolve(__dirname, '.cache', 'breathing-voice');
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
      throw new Error('GEMINI_API_KEY_MISSING');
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
            // Memory cache still holds the clip cleanly if disk cache is unavailable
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

// Lightweight in-memory rate limiter per IP (10 assessment submissions per 15 min)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = 10;

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

// Lightweight in-memory rate limiter for chat messages per IP (40 messages per 10 min)
const chatRateBuckets = new Map<string, { count: number; resetAt: number }>();
const CHAT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const CHAT_RATE_LIMIT_MAX = 40;

function checkChatRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const entry = chatRateBuckets.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    chatRateBuckets.set(clientKey, { count: 1, resetAt: now + CHAT_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= CHAT_RATE_LIMIT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

function validateN8nHttpsUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:') {
    throw new Error('Webhook endpoint must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    !(host === 'dispute.app.n8n.cloud' || host.endsWith('.n8n.cloud'))
  ) {
    throw new Error('Invalid webhook destination host.');
  }
  return parsed.toString();
}

function getValidatedWebhookUrl(): string {
  return validateN8nHttpsUrl(process.env.N8N_WEBHOOK_URL || DEFAULT_N8N_WEBHOOK_URL);
}

function getValidatedChatWebhookUrl(): string {
  return validateN8nHttpsUrl(process.env.N8N_CHAT_WEBHOOK_URL || DEFAULT_N8N_CHAT_WEBHOOK_URL);
}

function extractReplyFromObject(obj: Record<string, unknown>): string | null {
  const candidateKeys = ['output', 'text', 'response', 'message', 'reply', 'content', 'answer'];
  for (const key of candidateKeys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    return extractReplyFromObject(obj.data as Record<string, unknown>);
  }
  if (obj.json && typeof obj.json === 'object' && !Array.isArray(obj.json)) {
    return extractReplyFromObject(obj.json as Record<string, unknown>);
  }
  return null;
}

/**
 * Parses standard n8n Chat Trigger responses across all response modes:
 * - Standard JSON object ({ output }, { text }, { response }, { message })
 * - JSON array wrapper ([{ output }])
 * - Streaming NDJSON lines ({ type: "item", content: "..." })
 * - Plain text response
 */
function parseN8nChatResponseText(rawText: string): string | null {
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
    // Check for n8n Chat Trigger streaming NDJSON chunks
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

  // Fallback for plain text responses (avoid passing raw HTML error pages to visitors)
  if (/^<!doctype\s+html|^<html[\s>]/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function validateAndSanitizeSubmission(body: unknown): {
  valid: boolean;
  error?: string;
  data?: {
    name: string;
    email: string;
    consent: boolean;
    answers: AssessmentAnswers;
  };
} {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Please complete the assessment before submitting.' };
  }

  const record = body as Record<string, unknown>;
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  const email = typeof record.email === 'string' ? record.email.trim().toLowerCase() : '';
  const consent = record.consent === true;
  const rawAnswers = record.answers as Record<string, unknown> | undefined;

  if (name.length < 1 || name.length > 100) {
    return { valid: false, error: 'Please share your name (up to 100 characters).' };
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 160) {
    return { valid: false, error: 'Please enter a valid email address so we can send your reflection.' };
  }
  if (!consent) {
    return {
      valid: false,
      error: 'Please confirm your consent so we can prepare and email your personalized reflection.',
    };
  }
  if (!rawAnswers || typeof rawAnswers !== 'object') {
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
      return { valid: false, error: 'Please answer each reflection scale question before continuing.' };
    }
    sanitizedAnswers[id] = val;
  }

  const duration = typeof rawAnswers.duration === 'string' ? rawAnswers.duration.trim() : '';
  if (!Object.prototype.hasOwnProperty.call(DURATION_LABELS, duration)) {
    return { valid: false, error: 'Please select how long you have been experiencing these feelings.' };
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
      name,
      email,
      consent,
      answers: sanitizedAnswers,
    },
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'mindscope' });
  });

  app.get('/api/breathing-voice/:cue', async (req, res) => {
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
      const message = err instanceof Error ? err.message : 'Unable to generate voice audio.';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'Voice guidance is temporarily unavailable because GEMINI_API_KEY is not configured.',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to load companion voice audio right now.',
      });
    }
  });

  app.post('/api/chat', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkChatRateLimit(clientIp)) {
      res.status(429).json({
        success: false,
        error:
          "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿",
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const rawInput = typeof body?.chatInput === 'string' ? body.chatInput.trim() : '';
    const rawSessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';

    if (!rawInput || rawInput.length > 2000) {
      res.status(400).json({
        success: false,
        error: 'Please enter a message before sending.',
      });
      return;
    }

    if (!rawSessionId || rawSessionId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(rawSessionId)) {
      res.status(400).json({
        success: false,
        error: 'Invalid chat session.',
      });
      return;
    }

    let chatWebhookUrl: string;
    try {
      chatWebhookUrl = getValidatedChatWebhookUrl();
    } catch {
      res.status(500).json({
        success: false,
        error:
          "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿",
      });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    try {
      const n8nResponse = await fetch(chatWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/plain, */*',
        },
        body: JSON.stringify({
          action: 'sendMessage',
          sessionId: rawSessionId,
          chatInput: rawInput,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const responseText = await n8nResponse.text();
      if (!n8nResponse.ok) {
        console.error(`Companion chat webhook responded with HTTP ${n8nResponse.status}`);
        res.status(502).json({
          success: false,
          error:
            "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿",
        });
        return;
      }

      const reply = parseN8nChatResponseText(responseText);
      if (!reply) {
        console.error('Companion chat webhook returned an empty or unreadable payload');
        res.status(502).json({
          success: false,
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
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      console.error(
        `Companion chat webhook failed (${isTimeout ? 'timeout' : err instanceof Error ? err.name : 'error'})`
      );
      res.status(isTimeout ? 504 : 502).json({
        success: false,
        error:
          "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿",
      });
    }
  });

  app.post('/api/assessment', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        success: false,
        error: 'Too many submissions in a short window. Please wait a few minutes and try again.',
      });
      return;
    }

    const validation = validateAndSanitizeSubmission(req.body);
    if (!validation.valid || !validation.data) {
      res.status(400).json({
        success: false,
        error: validation.error || 'Please check your responses and try again.',
      });
      return;
    }

    const { name, email, consent, answers } = validation.data;
    const reflection = buildGroundedReflection(name, answers);

    // Keep safety response explicitly separated from wellness scoring
    const wellnessResponses = ASSESSMENT_QUESTIONS.filter((q) => q.id !== 'safety_check').map(
      (q) => {
        if (q.type === 'scale') {
          const val = answers[q.id as ScaleQuestionId];
          return {
            id: q.id,
            question: q.prompt,
            value: val,
            label: getScaleLabel(q.id as ScaleQuestionId, val),
            scale: '1-5',
          };
        }
        if (q.id === 'duration') {
          return {
            id: q.id,
            question: q.prompt,
            value: answers.duration,
            label: DURATION_LABELS[answers.duration] || answers.duration,
          };
        }
        return {
          id: q.id,
          question: q.prompt,
          value: answers.improvement_goal,
          label: answers.improvement_goal || 'Not specified',
        };
      }
    );

    const payload = {
      source: 'MindScope Web Experience',
      submittedAt: new Date().toISOString(),
      user: {
        name,
        email,
        consentGiven: consent,
        consentStatement:
          'User consented to processing their responses to generate and email a personalized non-diagnostic MindScope wellness reflection.',
      },
      // Convenience top-level fields for common n8n field mappings
      name,
      email,
      consent,
      answers: {
        emotional_state: answers.emotional_state,
        stress_frequency: answers.stress_frequency,
        sleep_quality: answers.sleep_quality,
        energy_level: answers.energy_level,
        concentration: answers.concentration,
        worry_anxiety: answers.worry_anxiety,
        emotional_expression: answers.emotional_expression,
        social_support: answers.social_support,
        daily_impact: answers.daily_impact,
        duration: answers.duration,
        duration_label: DURATION_LABELS[answers.duration],
        improvement_goal: answers.improvement_goal,
      },
      detailedResponses: wellnessResponses,
      safetyCheck: {
        status: answers.safety_check,
        requiresImmediateSupportNotice: answers.safety_check !== 'safe',
        excludedFromWellnessScoring: true,
      },
      nonDiagnosticNotice:
        'MindScope provides personal self-reflection only and is not a clinical or medical diagnosis.',
      generatedReflection: reflection,
    };

    let webhookUrl: string;
    try {
      webhookUrl = getValidatedWebhookUrl();
    } catch {
      res.status(500).json({
        success: false,
        error: 'The report delivery service is temporarily misconfigured. Please try again later.',
      });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);

    try {
      const webhookResponse = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/plain, */*',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const responseText = await webhookResponse.text();
      let parsedWebhookData: unknown = null;
      if (responseText) {
        try {
          parsedWebhookData = JSON.parse(responseText);
        } catch {
          parsedWebhookData = responseText;
        }
      }

      if (!webhookResponse.ok) {
        console.error(`Assessment webhook responded with HTTP ${webhookResponse.status}`);
        res.status(502).json({
          success: false,
          error:
            'We could not reach the report delivery service right now. Your answers are safely kept on this page so you can try again.',
          upstreamStatus: webhookResponse.status,
        });
        return;
      }

      res.status(200).json({
        success: true,
        deliveredToWebhook: true,
        reflection,
        webhookResponse:
          typeof parsedWebhookData === 'object' && parsedWebhookData !== null
            ? parsedWebhookData
            : undefined,
      });
    } catch (err) {
      clearTimeout(timeoutId);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      console.error(
        `Assessment webhook request failed (${isTimeout ? 'timeout' : err instanceof Error ? err.name : 'error'})`
      );
      res.status(isTimeout ? 504 : 502).json({
        success: false,
        error: isTimeout
          ? 'The report delivery service took a little too long to respond. Your answers are still here — please try submitting again.'
          : 'We encountered a network interruption while sending your reflection. Your answers are preserved so you can retry safely.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MindScope server listening on http://localhost:${PORT}`);
  });
}

startServer();
