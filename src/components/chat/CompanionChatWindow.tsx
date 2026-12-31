import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Minus, RotateCcw, Send, X } from 'lucide-react';
import type { CompanionChatController } from '../../hooks/useCompanionChat';
import { StorybookGirl } from '../storybook/Characters';
import { SketchDivider, SketchFrame } from '../ui/ScribbleChrome';

interface CompanionChatWindowProps {
  chat: CompanionChatController;
  reducedMotion: boolean;
}

/**
 * Floating MindScope Companion chat window crafted as a warm illustrated notebook sheet.
 * - Desktop: comfortable floating bottom-right panel staying clear of the navbar.
 * - Mobile: nearly full-screen responsive modal sheet with background scroll lock.
 * - Preserves full conversation & sessionId when closed/minimized and reopened.
 */
export const CompanionChatWindow: React.FC<CompanionChatWindowProps> = React.memo(
  ({ chat, reducedMotion }) => {
    const [draft, setDraft] = useState('');
    const [isMobileViewport, setIsMobileViewport] = useState(() =>
      typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
    );
    const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
    const dialogRef = useRef<HTMLElement | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const submittingGuardRef = useRef(false);

    // Track mobile viewport state reactively for accurate modal semantics & scroll locking
    useEffect(() => {
      if (typeof window === 'undefined') return;
      const mq = window.matchMedia('(max-width: 639px)');
      const sync = () => setIsMobileViewport(mq.matches);
      sync();
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }, []);

    // Close on Escape key without destroying conversation history
    useEffect(() => {
      if (!chat.isOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          chat.closeChat();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [chat.isOpen, chat.closeChat]);

    // Prevent background page scrolling on mobile viewports where chat acts as a modal
    useEffect(() => {
      if (!chat.isOpen || !isMobileViewport) return;

      const html = document.documentElement;
      const body = document.body;
      const prevHtmlOverflow = html.style.overflow;
      const prevBodyOverflow = body.style.overflow;
      const prevBodyOverscroll = body.style.overscrollBehavior;

      html.style.overflow = 'hidden';
      body.style.overflow = 'hidden';
      body.style.overscrollBehavior = 'none';

      return () => {
        html.style.overflow = prevHtmlOverflow;
        body.style.overflow = prevBodyOverflow;
        body.style.overscrollBehavior = prevBodyOverscroll;
      };
    }, [chat.isOpen, isMobileViewport]);

    // Sync mobile chat sheet directly to window.visualViewport (zero React re-renders per frame)
    // so opening/closing the soft keyboard keeps the header, messages, and input bar cleanly
    // anchored inside the visible area above the keyboard on Android Chrome & iOS Safari.
    useEffect(() => {
      const dialog = dialogRef.current;
      if (!chat.isOpen || !isMobileViewport || !dialog) {
        setIsKeyboardOpen(false);
        if (dialog) {
          dialog.style.top = '';
          dialog.style.bottom = '';
          dialog.style.height = '';
        }
        return;
      }

      const vv = window.visualViewport;
      let baselineHeight = Math.max(window.innerHeight, vv ? vv.height : window.innerHeight);
      let lastWidth = window.innerWidth;
      let prevHeight = vv ? vv.height : window.innerHeight;
      let rafId = 0;

      const applyViewportGeometry = () => {
        rafId = 0;
        const el = dialogRef.current;
        if (!el) return;

        const curWidth = window.innerWidth;
        const vvHeight = vv ? vv.height : window.innerHeight;
        const vvOffsetTop = vv ? vv.offsetTop : 0;

        // Reset baseline on orientation change or whenever the viewport grows taller
        if (Math.abs(curWidth - lastWidth) > 40 || vvHeight > baselineHeight) {
          baselineHeight = Math.max(window.innerHeight, vvHeight);
          lastWidth = curWidth;
        }

        const keyboardNow = baselineHeight - vvHeight > 110;
        setIsKeyboardOpen((prev) => (prev === keyboardNow ? prev : keyboardNow));

        const offsetTopPx = Math.max(0, Math.round(vvOffsetTop));
        const heightPx = Math.max(220, Math.round(vvHeight));

        el.style.bottom = 'auto';
        if (keyboardNow) {
          el.style.top = `calc(${offsetTopPx}px + max(0.375rem, env(safe-area-inset-top, 0px)))`;
          el.style.height = `calc(${heightPx}px - max(0.375rem, env(safe-area-inset-top, 0px)) - 0.375rem)`;
        } else {
          el.style.top = `calc(${offsetTopPx}px + max(0.75rem, env(safe-area-inset-top, 0px)))`;
          el.style.height = `calc(${heightPx}px - max(0.75rem, env(safe-area-inset-top, 0px)) - max(0.75rem, env(safe-area-inset-bottom, 0px)))`;
        }

        // Keep the latest message visible right above the input bar as the keyboard slides up
        if (vvHeight < prevHeight - 12 && scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }
        prevHeight = vvHeight;
      };

      const scheduleSync = () => {
        if (!rafId) {
          rafId = requestAnimationFrame(applyViewportGeometry);
        }
      };

      applyViewportGeometry();
      vv?.addEventListener('resize', scheduleSync);
      vv?.addEventListener('scroll', scheduleSync);
      window.addEventListener('resize', scheduleSync, { passive: true });

      return () => {
        if (rafId) cancelAnimationFrame(rafId);
        vv?.removeEventListener('resize', scheduleSync);
        vv?.removeEventListener('scroll', scheduleSync);
        window.removeEventListener('resize', scheduleSync);
        if (dialogRef.current) {
          dialogRef.current.style.top = '';
          dialogRef.current.style.bottom = '';
          dialogRef.current.style.height = '';
        }
      };
    }, [chat.isOpen, isMobileViewport]);

    // Auto-focus message input gently when opened on desktop (avoid forcing mobile keyboard jump)
    useEffect(() => {
      if (!chat.isOpen || isMobileViewport) return;
      const timer = window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 120);
      return () => window.clearTimeout(timer);
    }, [chat.isOpen, isMobileViewport]);

    // Scroll strictly inside the message list container (never scrolls the parent page)
    useEffect(() => {
      if (!chat.isOpen) return;
      const container = scrollContainerRef.current;
      if (!container) return;

      const rafId = requestAnimationFrame(() => {
        container.scrollTo({
          top: container.scrollHeight,
          behavior: reducedMotion || isKeyboardOpen ? 'auto' : 'smooth',
        });
      });
      return () => cancelAnimationFrame(rafId);
    }, [chat.isOpen, chat.messages, chat.isSending, chat.errorMessage, reducedMotion, isKeyboardOpen]);

    // Auto-resize multiline textarea up to 4 comfortable lines
    useEffect(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, isMobileViewport && isKeyboardOpen ? 84 : 108)}px`;
    }, [draft, isMobileViewport, isKeyboardOpen]);

    const handleSubmit = async (e?: React.FormEvent) => {
      e?.preventDefault();
      const text = draft.trim();
      if (!text || chat.isSending || submittingGuardRef.current) return;

      submittingGuardRef.current = true;
      setDraft('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      try {
        await chat.sendMessage(text);
      } finally {
        submittingGuardRef.current = false;
      }
    };

    const handleNewConversation = () => {
      setDraft('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      chat.startNewConversation();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        void handleSubmit();
      }
    };

    if (!chat.isOpen) return null;

    const hasUserMessages = chat.messages.some((m) => m.role === 'user');

    return (
      <>
        {/* Soft mobile backdrop overlay so full-height mobile modal feels calm & intentional */}
        <div
          aria-hidden="true"
          onClick={chat.closeChat}
          className="fixed inset-0 z-[55] touch-none bg-[#302E26]/36 sm:hidden"
        />

        <section
          ref={dialogRef}
          role="dialog"
          aria-label="MindScope Companion chat"
          aria-modal={isMobileViewport}
          className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] flex flex-col overflow-hidden overscroll-contain rounded-[20px_14px_22px_15px/15px_20px_14px_18px] border-[1.5px] border-[#68794F]/38 bg-[#F3F0E6] text-[#302E26] shadow-[4px_6px_0_rgba(74,60,48,0.14),0_22px_48px_-20px_rgba(48,46,38,0.35)] sm:inset-auto sm:right-6 sm:bottom-6 sm:h-[min(570px,calc(100dvh-6rem))] sm:w-[min(400px,calc(100vw-3rem))] sm:rounded-[22px_15px_24px_16px/16px_22px_15px_20px]"
          style={{
            backgroundImage:
              'var(--sketch-paper-grain), linear-gradient(180deg, #FFFCF5 0%, #F3F0E6 100%)',
            backgroundSize: '96px 96px, auto',
            animation: reducedMotion
              ? undefined
              : 'chatWindowEnter 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <SketchFrame variant="folio" strokeColor="rgba(104, 121, 79, 0.34)" />

          {/* Header */}
          <header
            className={`relative z-10 shrink-0 bg-[#E9EEDC]/94 px-3 sm:bg-[#E9EEDC]/78 sm:px-4 sm:pt-3.5 sm:pb-3 sm:backdrop-blur-xs ${
              isMobileViewport && isKeyboardOpen ? 'py-1.5' : 'pt-2.5 pb-2'
            }`}
          >
            <div className="flex items-center justify-between gap-2 sm:gap-2.5">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                {/* Small framed portrait using the existing StorybookGirl illustration */}
                <div
                  className={`relative shrink-0 overflow-hidden rounded-[12px_9px_13px_10px/10px_12px_9px_11px] border-[1.4px] border-[#68794F]/45 bg-[#FFFCF5] shadow-[1.5px_2px_0_rgba(104,121,79,0.16)] sm:h-11 sm:w-11 sm:rounded-[14px_10px_15px_11px/11px_14px_10px_13px] ${
                    isMobileViewport && isKeyboardOpen ? 'h-8 w-8' : 'h-9 w-9'
                  }`}
                >
                  <div
                    className={`pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 sm:w-[56px] ${
                      isMobileViewport && isKeyboardOpen ? 'w-[40px]' : 'w-[46px]'
                    }`}
                    aria-hidden="true"
                  >
                    <StorybookGirl pose="curious" facing="left" reducedMotion />
                  </div>
                </div>

                <div className="min-w-0">
                  <h2 className="font-editorial truncate text-[15px] font-medium leading-tight text-[#302E26] sm:text-[17px]">
                    MindScope Companion
                  </h2>
                  {!(isMobileViewport && isKeyboardOpen) && (
                    <p className="mt-0.5 truncate text-[11px] text-[#5c5749] sm:text-xs">
                      A quiet space to talk. 🌿
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {hasUserMessages && (
                  <button
                    type="button"
                    onClick={handleNewConversation}
                    aria-label="Start a new conversation"
                    title="New conversation"
                    className="btn-storybook btn-storybook-ghost btn-shape-c h-8 w-8 text-[#5c5749]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}

                {!isMobileViewport && (
                  <button
                    type="button"
                    onClick={chat.closeChat}
                    aria-label="Minimize chat"
                    title="Minimize"
                    className="btn-storybook btn-storybook-ghost btn-shape-a h-8 w-8 text-[#5c5749]"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={chat.closeChat}
                  aria-label="Close chat"
                  title="Close"
                  className="btn-storybook btn-storybook-ghost btn-shape-b h-8 w-8 text-[#5c5749]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              className={`${
                isMobileViewport && isKeyboardOpen ? 'mt-1.5 -mb-1.5' : 'mt-2 -mb-2'
              } sm:mt-2.5 sm:-mb-3`}
              aria-hidden="true"
            >
              <SketchDivider color="rgba(104, 121, 79, 0.28)" />
            </div>
          </header>

          {/* Scrollable Message Thread (isolated scroll container prevents parent page jumps) */}
          <div
            ref={scrollContainerRef}
            className="relative z-10 min-h-0 flex-1 touch-pan-y space-y-2.5 overflow-y-auto overscroll-contain px-3 py-3 sm:space-y-3 sm:px-4 sm:py-4"
            aria-live="polite"
          >
            {chat.messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[86%] px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words sm:max-w-[84%] sm:px-3.5 sm:py-2.5 sm:text-[13.5px] ${
                      isUser
                        ? 'rounded-[16px_11px_5px_16px/13px_14px_6px_15px] border border-[#52623d]/45 bg-[#68794F] text-[#FFFCF5] shadow-[1.5px_2px_0_rgba(74,90,54,0.18)]'
                        : 'rounded-[11px_16px_16px_5px/14px_13px_15px_6px] border border-[#68794F]/26 bg-[#FFFCF5] text-[#302E26] shadow-[1.5px_2px_0_rgba(74,60,48,0.08)]'
                    } ${msg.failed ? 'opacity-80' : ''}`}
                  >
                    {msg.content}
                  </div>

                  {msg.failed && (
                    <button
                      type="button"
                      onClick={() => void chat.retryMessage(msg.id)}
                      disabled={chat.isSending}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#8c4f4a] underline decoration-[#D8A6A0] underline-offset-2 hover:text-[#6e3834] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Not delivered · Tap to retry
                    </button>
                  )}
                </div>
              );
            })}

            {/* Single typing indicator while awaiting Khushi's response */}
            {chat.isSending && (
              <div
                className="flex items-start"
                role="status"
                aria-label="Khushi is typing"
              >
                <div className="inline-flex items-center gap-2 rounded-[11px_16px_16px_5px/14px_13px_15px_6px] border border-[#68794F]/26 bg-[#E9EEDC]/80 px-3 py-2 text-[12.5px] text-[#4f5940] shadow-[1.5px_2px_0_rgba(74,60,48,0.06)] sm:px-3.5 sm:py-2.5 sm:text-[13px]">
                  <span className="italic">Khushi is typing...</span>
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span
                      className={`h-1.5 w-1.5 rounded-full bg-[#68794F] ${
                        reducedMotion ? '' : 'animate-chat-dot'
                      }`}
                    />
                    <span
                      className={`h-1.5 w-1.5 rounded-full bg-[#68794F] ${
                        reducedMotion ? '' : 'animate-chat-dot'
                      }`}
                      style={reducedMotion ? undefined : { animationDelay: '180ms' }}
                    />
                    <span
                      className={`h-1.5 w-1.5 rounded-full bg-[#D8A6A0] ${
                        reducedMotion ? '' : 'animate-chat-dot'
                      }`}
                      style={reducedMotion ? undefined : { animationDelay: '360ms' }}
                    />
                  </span>
                </div>
              </div>
            )}

            {/* Gentle connection error state (never exposes raw API errors) */}
            {chat.errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[13px_9px_14px_10px/10px_13px_9px_12px] border border-[#D8A6A0] bg-[#FAF0EE] px-2.5 py-2 text-[11.5px] leading-relaxed text-[#6b3c38] sm:px-3 sm:py-2.5 sm:text-xs"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#a56660]" aria-hidden="true" />
                <span>{chat.errorMessage}</span>
              </div>
            )}
          </div>

          {/* Input Footer */}
          <div
            className={`relative z-10 shrink-0 bg-[#FFFCF5]/92 px-3 sm:px-3.5 sm:pt-2.5 sm:pb-3 ${
              isMobileViewport && isKeyboardOpen ? 'py-2' : 'pt-2 pb-2.5'
            }`}
          >
            <div className="-mt-2 mb-2 sm:-mt-2.5 sm:mb-2.5" aria-hidden="true">
              <SketchDivider color="rgba(104, 121, 79, 0.22)" />
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="flex items-end gap-1.5 sm:gap-2">
              <label htmlFor="mindscope-companion-input" className="sr-only">
                Message MindScope Companion
              </label>
              <textarea
                id="mindscope-companion-input"
                ref={textareaRef}
                rows={1}
                maxLength={2000}
                enterKeyHint="send"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => {
                  if (isMobileViewport && scrollContainerRef.current) {
                    requestAnimationFrame(() => {
                      if (scrollContainerRef.current) {
                        scrollContainerRef.current.scrollTop =
                          scrollContainerRef.current.scrollHeight;
                      }
                    });
                  }
                }}
                placeholder="Share what's on your mind..."
                className="storybook-input max-h-[108px] min-h-[38px] flex-1 resize-none px-3 py-1.5 text-[16px] leading-snug text-[#302E26] placeholder:text-[#867d72] sm:min-h-[42px] sm:px-3.5 sm:py-2.5 sm:text-[13.5px]"
              />

              <button
                type="submit"
                disabled={chat.isSending || draft.trim().length === 0}
                aria-label="Send message"
                className="btn-storybook btn-storybook-sage btn-shape-a h-[38px] w-[38px] shrink-0 sm:h-[42px] sm:w-[42px]"
              >
                <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </button>
            </form>

            {!(isMobileViewport && isKeyboardOpen) && (
              <p className="mt-1 text-center text-[10px] leading-tight text-[#7c7468] sm:mt-1.5 sm:text-[10.5px] sm:leading-normal">
                A gentle companion for reflection — not a clinical or emergency service.
              </p>
            )}
          </div>
        </section>
      </>
    );
  }
);
CompanionChatWindow.displayName = 'CompanionChatWindow';
