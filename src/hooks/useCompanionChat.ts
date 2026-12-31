import { useCallback, useEffect, useRef, useState } from 'react';
import { redirectToSignIn } from '../auth/AuthContext';

export interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  createdAt: number;
  failed?: boolean;
}

export type ChatConnectionState = 'unknown' | 'connected' | 'error';

export const COMPANION_WELCOME_MESSAGE =
  "Hey there! I'm glad you're here. How are you feeling today?";

export const COMPANION_ERROR_MESSAGE =
  "Looks like we're having a little trouble connecting right now. Please try again in a moment. 🌿";

const COMPANION_OFFLINE_MESSAGE =
  "You appear to be offline right now. Check your connection and tap retry when you're ready. 🌿";

const COMPANION_RATE_LIMIT_MESSAGE =
  "We've exchanged quite a few messages quickly — please pause for a minute and try again. 🌿";

const COMPANION_TIMEOUT_MESSAGE =
  "That took a little longer than expected. Please tap retry whenever you're ready. 🌿";

const COMPANION_UNAVAILABLE_MESSAGE =
  'Companion chat is resting right now. Please check back in a little while. 🌿';

export type CompanionAuthStatus = 'loading' | 'ready' | 'unavailable';

const CLIENT_CHAT_TIMEOUT_MS = 50_000;
const CHAT_SESSION_STORAGE_KEY = 'mindscope_chat_session_v1';
const VALID_SESSION_ID_PATTERN = /^mindscope_[A-Za-z0-9_-]{8,128}$/;

interface StoredChatSession {
  userId: string;
  sessionId: string;
}

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mindscope_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `mindscope_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function clearStoredSessionId(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CHAT_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage access errors (private browsing / restricted iframes)
  }
}

function readStoredSessionId(userId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CHAT_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredChatSession> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.sessionId !== 'string'
    ) {
      clearStoredSessionId();
      return null;
    }
    const storedUserId = parsed.userId.trim();
    const storedSessionId = parsed.sessionId.trim();
    if (storedUserId !== userId || !VALID_SESSION_ID_PATTERN.test(storedSessionId)) {
      clearStoredSessionId();
      return null;
    }
    return storedSessionId;
  } catch {
    clearStoredSessionId();
    return null;
  }
}

function writeStoredSessionId(userId: string, sessionId: string): void {
  if (typeof window === 'undefined') return;
  if (!userId || !VALID_SESSION_ID_PATTERN.test(sessionId)) return;
  try {
    const payload: StoredChatSession = { userId, sessionId };
    window.sessionStorage.setItem(CHAT_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
}

function getOrCreateUserSessionId(userId: string): string {
  const existing = readStoredSessionId(userId);
  if (existing) return existing;
  const created = createSessionId();
  writeStoredSessionId(userId, created);
  return created;
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: `welcome_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    role: 'assistant',
    content: COMPANION_WELCOME_MESSAGE,
    createdAt: Date.now(),
  };
}

function resolveFriendlyError(
  status: number,
  data: { error?: string; code?: string } | null
): string {
  if (status === 429 || data?.code === 'RATE_LIMITED') {
    return COMPANION_RATE_LIMIT_MESSAGE;
  }
  if (status === 503 || data?.code === 'CHAT_UNAVAILABLE') {
    return COMPANION_UNAVAILABLE_MESSAGE;
  }
  if (status === 504 || data?.code === 'TIMEOUT') {
    return COMPANION_TIMEOUT_MESSAGE;
  }
  if (status === 400 && typeof data?.error === 'string' && data.error.trim().length > 0) {
    return data.error.trim();
  }
  return COMPANION_ERROR_MESSAGE;
}

export interface CompanionChatController {
  isOpen: boolean;
  sessionId: string;
  messages: ChatMessage[];
  isSending: boolean;
  errorMessage: string | null;
  connectionState: ChatConnectionState;
  openChat: () => void;
  closeChat: () => void;
  toggleChat: () => void;
  sendMessage: (rawText: string) => Promise<boolean>;
  retryMessage: (messageId: string) => Promise<void>;
  startNewConversation: () => void;
}

/**
 * Single authoritative chat controller shared by both the interactive girl mascot
 * and the navbar "Chat" entry point. Preserves the authenticated user's sessionId
 * in sessionStorage across page refreshes (never storing chat messages), clears it
 * on logout or account switching, and guards every async update against race
 * conditions via monotonic request tokens + session/owner checks.
 */
export function useCompanionChat(
  userId?: string | null,
  authStatus?: CompanionAuthStatus
): CompanionChatController {
  const normalizedUserId = userId?.trim() ? userId.trim() : null;
  const [isOpen, setIsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() =>
    normalizedUserId ? getOrCreateUserSessionId(normalizedUserId) : ''
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ChatConnectionState>('unknown');

  const sessionIdRef = useRef(sessionId);
  const ownerUserIdRef = useRef<string | null>(normalizedUserId);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const activeRequestIdRef = useRef(0);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRequestIdRef.current += 1;
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      inFlightRef.current = false;
    };
  }, []);

  const openChat = useCallback(() => {
    setIsOpen(true);
  }, []);

  const closeChat = useCallback(() => {
    setIsOpen(false);
  }, []);

  const toggleChat = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  const dispatchToAgent = useCallback(async (text: string, messageId: string): Promise<boolean> => {
    if (inFlightRef.current) return false;

    const activeUserId = ownerUserIdRef.current;
    if (!activeUserId) return false;

    let activeSessionId = sessionIdRef.current;
    if (!activeSessionId) {
      activeSessionId = getOrCreateUserSessionId(activeUserId);
      sessionIdRef.current = activeSessionId;
      if (mountedRef.current) {
        setSessionId(activeSessionId);
      }
    }

    const requestId = ++activeRequestIdRef.current;
    const isStillCurrent = () =>
      mountedRef.current &&
      requestId === activeRequestIdRef.current &&
      activeSessionId === sessionIdRef.current &&
      activeUserId === ownerUserIdRef.current;

    // Detect explicit browser offline state immediately without leaving UI stuck
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (isStillCurrent()) {
        setConnectionState('error');
        setErrorMessage(COMPANION_OFFLINE_MESSAGE);
        setMessages((prev) =>
          prev.map((msg) => (msg.id === messageId ? { ...msg, failed: true } : msg))
        );
      }
      return false;
    }

    inFlightRef.current = true;
    setIsSending(true);
    setErrorMessage(null);

    const controller = new AbortController();
    abortRef.current = controller;

    let timedOut = false;
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }
    const localTimeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CLIENT_CHAT_TIMEOUT_MS);
    timeoutRef.current = localTimeoutId;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sessionId: activeSessionId,
          chatInput: text,
        }),
        signal: controller.signal,
      });

      if (response.status === 401) {
        redirectToSignIn();
        return false;
      }

      const data = (await response.json().catch(() => null)) as {
        success?: boolean;
        reply?: string;
        error?: string;
        code?: string;
      } | null;

      // Ignore stale responses if the user started a brand new conversation or another request superseded this one
      if (!isStillCurrent()) {
        return false;
      }

      if (!response.ok || !data?.success || typeof data.reply !== 'string' || !data.reply.trim()) {
        setConnectionState('error');
        setErrorMessage(resolveFriendlyError(response.status, data));
        setMessages((prev) =>
          prev.map((msg) => (msg.id === messageId ? { ...msg, failed: true } : msg))
        );
        return false;
      }

      const replyText = data.reply.trim();
      setConnectionState('connected');
      setErrorMessage(null);
      setMessages((prev) => [
        ...prev.map((msg) => (msg.id === messageId ? { ...msg, failed: false } : msg)),
        {
          id: `assistant_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          role: 'assistant',
          content: replyText,
          createdAt: Date.now(),
        },
      ]);
      return true;
    } catch (err) {
      if (!isStillCurrent()) {
        return false;
      }

      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort && !timedOut) {
        // Explicitly cancelled (e.g., new conversation started) — stay silent
        return false;
      }

      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setConnectionState('error');
      setErrorMessage(
        timedOut
          ? COMPANION_TIMEOUT_MESSAGE
          : isOffline
            ? COMPANION_OFFLINE_MESSAGE
            : COMPANION_ERROR_MESSAGE
      );
      setMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, failed: true } : msg))
      );
      return false;
    } finally {
      window.clearTimeout(localTimeoutId);
      if (timeoutRef.current === localTimeoutId) {
        timeoutRef.current = null;
      }
      // Critical: ONLY the active request may release the in-flight lock & loading state
      if (requestId === activeRequestIdRef.current) {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        inFlightRef.current = false;
        if (mountedRef.current) {
          setIsSending(false);
        }
      }
    }
  }, []);

  const sendMessage = useCallback(
    async (rawText: string): Promise<boolean> => {
      const text = rawText.trim();
      if (!text || text.length > 2000 || inFlightRef.current || !ownerUserIdRef.current) {
        return false;
      }

      const userMessageId = `user_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const userMessage: ChatMessage = {
        id: userMessageId,
        role: 'user',
        content: text,
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, userMessage]);
      return dispatchToAgent(text, userMessageId);
    },
    [dispatchToAgent]
  );

  const retryMessage = useCallback(
    async (messageId: string): Promise<void> => {
      if (inFlightRef.current) return;
      const target = messagesRef.current.find(
        (msg) => msg.id === messageId && msg.role === 'user' && msg.failed
      );
      if (!target?.content) return;
      setErrorMessage(null);
      setMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, failed: false } : msg))
      );
      await dispatchToAgent(target.content, messageId);
    },
    [dispatchToAgent]
  );

  const resetConversationState = useCallback((nextSession: string) => {
    // Advance monotonic request token FIRST so any settling older promise becomes a no-op
    activeRequestIdRef.current += 1;
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    inFlightRef.current = false;

    sessionIdRef.current = nextSession;
    setSessionId(nextSession);
    setMessages([createWelcomeMessage()]);
    setIsSending(false);
    setErrorMessage(null);
    setConnectionState('unknown');
  }, []);

  const startNewConversation = useCallback(() => {
    const activeUserId = ownerUserIdRef.current;
    if (!activeUserId) {
      clearStoredSessionId();
      resetConversationState('');
      return;
    }

    const nextSession = createSessionId();
    writeStoredSessionId(activeUserId, nextSession);
    resetConversationState(nextSession);
  }, [resetConversationState]);

  useEffect(() => {
    // Never clear or reset a valid stored session while auth is still loading or unavailable
    if (authStatus === 'loading' || authStatus === 'unavailable') {
      return;
    }

    const previousUserId = ownerUserIdRef.current;

    if (!normalizedUserId) {
      // Clear stored session only when confirmed signed out (explicit 'ready') or after an active user logs out
      if (authStatus === 'ready' || previousUserId !== null) {
        ownerUserIdRef.current = null;
        clearStoredSessionId();
        if (previousUserId !== null || sessionIdRef.current !== '' || inFlightRef.current) {
          resetConversationState('');
        }
        setIsOpen(false);
      }
      return;
    }

    if (previousUserId !== normalizedUserId) {
      ownerUserIdRef.current = normalizedUserId;
      if (previousUserId !== null) {
        // Account switch: clear the previous user's session ID and start clean for the new user
        clearStoredSessionId();
        const nextSession = createSessionId();
        writeStoredSessionId(normalizedUserId, nextSession);
        resetConversationState(nextSession);
        setIsOpen(false);
      } else {
        // Auth resolved after mount/refresh: restore the user's stored session ID if valid
        const restoredSession = getOrCreateUserSessionId(normalizedUserId);
        if (sessionIdRef.current !== restoredSession) {
          sessionIdRef.current = restoredSession;
          setSessionId(restoredSession);
        }
      }
    } else if (!sessionIdRef.current) {
      const restoredSession = getOrCreateUserSessionId(normalizedUserId);
      sessionIdRef.current = restoredSession;
      setSessionId(restoredSession);
    }
  }, [authStatus, normalizedUserId, resetConversationState]);

  return {
    isOpen,
    sessionId,
    messages,
    isSending,
    errorMessage,
    connectionState,
    openChat,
    closeChat,
    toggleChat,
    sendMessage,
    retryMessage,
    startNewConversation,
  };
}
