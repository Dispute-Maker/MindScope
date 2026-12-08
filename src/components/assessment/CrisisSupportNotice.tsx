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
      className="storybook-card storybook-card-rose storybook-card-a mt-5 p-4 text-left sm:mt-6 sm:p-6"
    >
      <SketchFrame variant="card-rose" />

      <div className="relative z-10 flex items-start gap-2.5 sm:gap-3">
        <HeartHandshake
          className="mt-0.5 h-5 w-5 shrink-0 text-[#9c5b57]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <h3 className="font-editorial text-lg font-medium text-[#332b25]">
            {isImmediate
              ? 'You do not have to carry this alone — support is available right now'
              : 'Thank you for being honest about how heavy things have felt'}
          </h3>

          <p className="text-sm leading-relaxed text-[#4f433b]">
            {isImmediate
              ? 'If you are feeling unsafe or having thoughts of harming yourself, please pause here and reach out to someone who can be with you right now — a trusted friend, a family member, or a trained crisis counselor. If you are in immediate physical danger, please call your local emergency services (such as 911, 112, or 999) right away.'
              : 'Even when you feel safe right now, heavy thoughts deserve real human care. Consider letting a trusted friend, family member, or healthcare professional know how you have been feeling, or reaching out to a free, confidential listening line below.'}
          </p>

          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <div className="storybook-card storybook-card-a border-[#9c5b57]/32 bg-[#fffdf9]/95 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#8c4e4a]">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>US &amp; Canada</span>
              </div>
              <p className="mt-1 text-sm font-medium text-[#332b25]">
                Call or text{' '}
                <a
                  href="tel:988"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  988
                </a>
              </p>
              <p className="mt-0.5 text-xs text-[#66594f]">
                Suicide &amp; Crisis Lifeline · Free, confidential, 24/7. Or text HOME to 741741.
              </p>
            </div>

            <div className="storybook-card storybook-card-b border-[#9c5b57]/32 bg-[#fffdf9]/95 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#8c4e4a]">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>United Kingdom</span>
              </div>
              <p className="mt-1 text-sm font-medium text-[#332b25]">
                Call{' '}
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
              <p className="mt-0.5 text-xs text-[#66594f]">
                NHS Mental Health (111) or Samaritans (116 123) · Free, 24/7.
              </p>
            </div>

            <div className="storybook-card storybook-card-c border-[#9c5b57]/32 bg-[#fffdf9]/95 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#8c4e4a]">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>India</span>
              </div>
              <p className="mt-1 text-sm font-medium text-[#332b25]">
                Call{' '}
                <a
                  href="tel:14416"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  14416
                </a>{' '}
                or{' '}
                <a
                  href="tel:18005990019"
                  className="tabular-nums font-semibold text-[#7a3f3b] underline decoration-[#9c5b57]/55 underline-offset-2 hover:text-[#5e2d2a]"
                >
                  1800-599-0019
                </a>
              </p>
              <p className="mt-0.5 text-xs text-[#66594f]">
                Tele-MANAS (14416) &amp; Kiran Mental Health Helpline · Free, 24/7.
              </p>
            </div>

            <div className="storybook-card storybook-card-d border-[#9c5b57]/32 bg-[#fffdf9]/95 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#8c4e4a]">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Worldwide Directory</span>
              </div>
              <a
                href="https://findahelpline.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="nav-scribble-link mt-1 inline-flex items-center gap-1 text-sm font-semibold text-[#8c4e4a] hover:text-[#6e3a36]"
              >
                findahelpline.com
              </a>
              <p className="mt-0.5 text-xs text-[#66594f]">
                Find free, confidential crisis support in your country right now.
              </p>
            </div>
          </div>

          <p className="pt-1 text-xs leading-relaxed text-[#6b5d54]">
            MindScope is a gentle self-reflection space, not an emergency or clinical service. Reaching out to a real person who can support you today matters deeply.
          </p>
        </div>
      </div>
    </div>
  );
};
