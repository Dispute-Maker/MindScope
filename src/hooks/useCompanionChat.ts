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

const CLIENT_CHAT_TIMEOUT_MS = 50_000;

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mindscope_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `mindscope_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

// Tab-scoped IDs only; chat content remains in memory on the client.
function sessionStorageKey(userId: string): string {
  return `mindscope_chat_session:${userId}`;
}

function readSessionId(userId?: string | null): string {
  if (userId && typeof window !== 'undefined') {
    try {
      const saved = window.sessionStorage.getItem(sessionStorageKey(userId));
      if (saved && /^mindscope_[a-z0-9_]+$/i.test(saved)) return saved;
    } catch {
      // Storage may be unavailable; continue with an in-memory session.
    }
  }
  return createSessionId();
}

function saveSessionId(userId: string | null, id: string): void {
  if (!userId || typeof window === 'undefined') return;
  try { window.sessionStorage.setItem(sessionStorageKey(userId), id); } catch { /* optional storage */ }
}

function clearSessionId(userId: string | null): void {
  if (!userId || typeof window === 'undefined') return;
  try { window.sessionStorage.removeItem(sessionStorageKey(userId)); } catch { /* optional storage */ }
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
 * and the navbar "Chat" entry point. Preserves sessionId and full conversation
 * history across close/reopen cycles and guards every async update against
 * race conditions via monotonic request tokens + session ID checks.
 */
export function useCompanionChat(userId?: string | null): CompanionChatController {
  const [isOpen, setIsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => readSessionId(userId));
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ChatConnectionState>('unknown');

  const sessionIdRef = useRef(sessionId);
  const ownerUserIdRef = useRef<string | null>(userId ?? null);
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

    const requestId = ++activeRequestIdRef.current;
    const activeSessionId = sessionIdRef.current;
    const isStillCurrent = () =>
      mountedRef.current &&
      requestId === activeRequestIdRef.current &&
      activeSessionId === sessionIdRef.current;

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
      if (!text || text.length > 2000 || inFlightRef.current) return false;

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

  const resetConversation = useCallback((restore: boolean, owner: string | null) => {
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

    const nextSession = restore ? readSessionId(owner) : createSessionId();
    saveSessionId(owner, nextSession);
    sessionIdRef.current = nextSession;
    setSessionId(nextSession);
    setMessages([createWelcomeMessage()]);
    setIsSending(false);
    setErrorMessage(null);
    setConnectionState('unknown');
  }, []);

  const startNewConversation = useCallback(() => {
    resetConversation(false, ownerUserIdRef.current);
  }, [resetConversation]);

  useEffect(() => {
    const normalizedUserId = userId ?? null;
    const previousUserId = ownerUserIdRef.current;
    if (previousUserId !== normalizedUserId) {
      clearSessionId(previousUserId);
      ownerUserIdRef.current = normalizedUserId;
      resetConversation(true, normalizedUserId);
      if (!normalizedUserId) setIsOpen(false);
    } else {
      saveSessionId(normalizedUserId, sessionIdRef.current);
    }
  }, [userId, resetConversation]);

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
