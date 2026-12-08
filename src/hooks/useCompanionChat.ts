import { useCallback, useRef, useState } from 'react';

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

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mindscope_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `mindscope_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: `welcome_${Date.now()}`,
    role: 'assistant',
    content: COMPANION_WELCOME_MESSAGE,
    createdAt: Date.now(),
  };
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
 * history across close/reopen cycles and communicates strictly with the n8n AI Agent.
 */
export function useCompanionChat(): CompanionChatController {
  const [isOpen, setIsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ChatConnectionState>('unknown');

  const sessionIdRef = useRef(sessionId);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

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
    inFlightRef.current = true;
    setIsSending(true);
    setErrorMessage(null);

    const activeSessionId = sessionIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId: activeSessionId,
          chatInput: text,
        }),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => null)) as {
        success?: boolean;
        reply?: string;
        error?: string;
      } | null;

      // Ignore stale responses if the user started a brand new conversation while in flight
      if (activeSessionId !== sessionIdRef.current) {
        return false;
      }

      if (!response.ok || !data?.success || typeof data.reply !== 'string' || !data.reply.trim()) {
        setConnectionState('error');
        setErrorMessage(COMPANION_ERROR_MESSAGE);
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
      if (err instanceof Error && err.name === 'AbortError') {
        return false;
      }
      if (activeSessionId !== sessionIdRef.current) {
        return false;
      }
      setConnectionState('error');
      setErrorMessage(COMPANION_ERROR_MESSAGE);
      setMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, failed: true } : msg))
      );
      return false;
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      inFlightRef.current = false;
      setIsSending(false);
    }
  }, []);

  const sendMessage = useCallback(
    async (rawText: string): Promise<boolean> => {
      const text = rawText.trim();
      if (!text || inFlightRef.current) return false;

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
        (msg) => msg.id === messageId && msg.role === 'user'
      );
      if (!target?.content) return;
      setMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, failed: false } : msg))
      );
      await dispatchToAgent(target.content, messageId);
    },
    [dispatchToAgent]
  );

  const startNewConversation = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    inFlightRef.current = false;
    const nextSession = createSessionId();
    sessionIdRef.current = nextSession;
    setSessionId(nextSession);
    setMessages([createWelcomeMessage()]);
    setIsSending(false);
    setErrorMessage(null);
    setConnectionState('unknown');
  }, []);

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
