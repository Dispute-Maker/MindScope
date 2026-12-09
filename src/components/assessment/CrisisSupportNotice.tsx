import React from 'react';
import { HeartHandshake, Phone, ExternalLink } from 'lucide-react';
import type { SafetyOptionValue } from '../../lib/assessmentData';
import { SketchFrame } from '../ui/ScribbleChrome';

interface CrisisSupportNoticeProps {
  level: Exclude<SafetyOptionValue, 'safe' | ''>;
}

/**
 * Immediate, compassionate, non-judgmental crisis guidance shown whenever a visitor
 * indicates thoughts of self-harm or feeling unsafe. Never diagnoses and never waits
 * for email delivery.
 */
export const CrisisSupportNotice: React.FC<CrisisSupportNoticeProps> = ({ level }) => {
  const isImmediate = level === 'unsafe_or_self_harm';

  return (
    <div
      role="alert"
      className="storybook-card storybook-card-rose storybook-card-a mt-3 p-3 text-left sm:mt-3 sm:p-3"
    >
      <SketchFrame variant="card-rose" />

      <div className="relative z-10 flex items-start sm:gap-2">
        <HeartHandshake
          className="mt-0.5 hidden h-4 w-4 shrink-0 text-[#9c5b57] sm:block"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-2 sm:space-y-1.5">
          <h3 className="font-editorial flex items-center gap-1.5 text-[14.5px]/snug font-medium text-[#332b25] sm:block sm:text-[14px]/snug">
            <HeartHandshake
              className="h-4 w-4 shrink-0 text-[#9c5b57] sm:hidden"
              aria-hidden="true"
            />
            <span>
              {isImmediate
                ? 'Support is available right now'
                : 'Real support is here for you'}
            </span>
          </h3>

          <p className="text-[11.5px] leading-snug text-[#4f433b] sm:text-[11.5px] sm:leading-snug">
            {isImmediate
              ? 'Reach out to someone you trust or a free 24/7 helpline below. In immediate danger, call 911, 112, or 999.'
              : 'Heavy thoughts deserve care. Reach out to someone you trust or a free, confidential helpline below.'}
          </p>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5 sm:gap-1.5 sm:pt-0">
            <div className="storybook-card storybook-card-a border-[#9c5b57]/32 bg-[#fffdf9]/95 p-2 sm:p-2">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#8c4e4a] sm:gap-1.5 sm:text-[10.5px]">
                <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>US &amp; Canada</span>
              </div>
              <p className="mt-0.5 text-[12px]/tight font-medium text-[#332b25] sm:text-[12px]/tight">
                Call/text{' '}
                <a
                  href="tel:988"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  988
                </a>
              </p>
              <p className="mt-0.5 text-[10px]/tight text-[#66594f] sm:text-[10px]/tight">
                24/7 · Text HOME to 741741
              </p>
            </div>

            <div className="storybook-card storybook-card-b border-[#9c5b57]/32 bg-[#fffdf9]/95 p-2 sm:p-2">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#8c4e4a] sm:gap-1.5 sm:text-[10.5px]">
                <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>UK</span>
              </div>
              <p className="mt-0.5 text-[12px]/tight font-medium text-[#332b25] sm:text-[12px]/tight">
                <a
                  href="tel:111"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  111
                </a>{' '}
                or{' '}
                <a
                  href="tel:116123"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  116 123
                </a>
              </p>
              <p className="mt-0.5 text-[10px]/tight text-[#66594f] sm:text-[10px]/tight">
                NHS / Samaritans · 24/7
              </p>
            </div>

            <div className="storybook-card storybook-card-c border-[#9c5b57]/32 bg-[#fffdf9]/95 p-2 sm:p-2">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#8c4e4a] sm:gap-1.5 sm:text-[10.5px]">
                <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>India</span>
              </div>
              <p className="mt-0.5 text-[12px]/tight font-medium text-[#332b25] sm:text-[12px]/tight">
                <a
                  href="tel:14416"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  14416
                </a>{' '}
                ·{' '}
                <a
                  href="tel:18005990019"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  1800-599-0019
                </a>
              </p>
              <p className="mt-0.5 text-[10px]/tight text-[#66594f] sm:text-[10px]/tight">
                Tele-MANAS &amp; Kiran · 24/7
              </p>
            </div>

            <div className="storybook-card storybook-card-d border-[#9c5b57]/32 bg-[#fffdf9]/95 p-2 sm:p-2">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#8c4e4a] sm:gap-1.5 sm:text-[10.5px]">
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Worldwide</span>
              </div>
              <a
                href="https://findahelpline.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="nav-scribble-link mt-0.5 inline-flex max-w-full items-center gap-1 text-[11.5px]/tight font-semibold break-all text-[#8c4e4a] hover:text-[#6e3a36] sm:text-[12px]/tight sm:break-normal"
              >
                findahelpline.com
              </a>
              <p className="mt-0.5 text-[10px]/tight text-[#66594f] sm:text-[10px]/tight">
                Free helplines by country
              </p>
            </div>
          </div>

          <p className="pt-0.5 text-[10px] leading-snug text-[#6b5d54] sm:pt-0 sm:text-[10px] sm:leading-snug">
            MindScope isn&apos;t an emergency service — please reach out to a real person.
          </p>
        </div>
      </div>
    </div>
  );
};
