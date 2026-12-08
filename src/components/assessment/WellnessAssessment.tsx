import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Mail,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import {
  ASSESSMENT_QUESTIONS,
  INITIAL_ANSWERS,
  buildWebsiteSnapshot,
  type AssessmentAnswers,
  type ReflectionReportSummary,
  type SafetyOptionValue,
  type ScaleQuestionId,
} from '../../lib/assessmentData';
import { CrisisSupportNotice } from './CrisisSupportNotice';
import { SketchCornerSprig, SketchDivider, SketchFrame } from '../ui/ScribbleChrome';

type SubmissionStatus = 'idle' | 'submitting' | 'success' | 'error';
type EmailDeliveryStatus = 'sent' | 'pending' | 'failed';

function resolveEmailDeliveryStatus(data: {
  deliveredToWebhook?: unknown;
  webhookResponse?: unknown;
}): EmailDeliveryStatus {
  if (data.deliveredToWebhook !== true) {
    return 'failed';
  }

  const webhook =
    data.webhookResponse && typeof data.webhookResponse === 'object'
      ? (data.webhookResponse as Record<string, unknown>)
      : null;

  if (webhook) {
    const rawStatus =
      typeof webhook.status === 'string' ? webhook.status.trim().toLowerCase() : '';
    if (
      webhook.emailSent === false ||
      webhook.success === false ||
      rawStatus === 'failed' ||
      rawStatus === 'error'
    ) {
      return 'failed';
    }
    if (rawStatus === 'pending' || rawStatus === 'queued' || rawStatus === 'processing') {
      return 'pending';
    }
  }

  return 'sent';
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OPTION_SHAPE_CLASSES = [
  'storybook-option-a',
  'storybook-option-b',
  'storybook-option-c',
] as const;

export const WellnessAssessment: React.FC = React.memo(() => {
  // Steps 0..11 = 11 questions + 1 dedicated safety check-in; Step 12 = Name, Email & Consent
  const totalSteps = ASSESSMENT_QUESTIONS.length + 1;
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<AssessmentAnswers>(INITIAL_ANSWERS);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);

  const [validationError, setValidationError] = useState('');
  const [submissionStatus, setSubmissionStatus] = useState<SubmissionStatus>('idle');
  const [submissionError, setSubmissionError] = useState('');
  const [reflectionSummary, setReflectionSummary] = useState<ReflectionReportSummary | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [emailDeliveryStatus, setEmailDeliveryStatus] = useState<EmailDeliveryStatus>('pending');
  const [isRetryingEmail, setIsRetryingEmail] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const submittingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const isDetailsStep = stepIndex === ASSESSMENT_QUESTIONS.length;
  const currentQuestion = !isDetailsStep ? ASSESSMENT_QUESTIONS[stepIndex] : null;
  const safetyLevel = answers.safety_check;

  const ensureCardTopVisible = () => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.top < 76) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const isStepAnswered = (index: number): boolean => {
    if (index >= ASSESSMENT_QUESTIONS.length) {
      return name.trim().length > 0 && EMAIL_PATTERN.test(email.trim()) && consent;
    }
    const q = ASSESSMENT_QUESTIONS[index];
    if (!q.required) return true;
    const val = answers[q.id];
    if (typeof val === 'number') return val >= 1 && val <= 5;
    if (typeof val === 'string') return val.trim().length > 0;
    return false;
  };

  const handleScaleSelect = (id: ScaleQuestionId, value: number) => {
    setAnswers((prev) => ({ ...prev, [id]: value }));
    setValidationError('');
  };

  const handleChoiceSelect = (id: 'duration' | 'safety_check', value: string) => {
    if (id === 'safety_check') {
      setAnswers((prev) => ({ ...prev, safety_check: value as SafetyOptionValue }));
    } else {
      setAnswers((prev) => ({ ...prev, duration: value }));
    }
    setValidationError('');
  };

  const handleNext = () => {
    if (!currentQuestion) return;
    if (currentQuestion.required && !isStepAnswered(stepIndex)) {
      setValidationError('Please choose whichever response feels closest before moving forward.');
      return;
    }
    setValidationError('');
    setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1));
    ensureCardTopVisible();
  };

  const handlePrevious = () => {
    setValidationError('');
    setSubmissionError('');
    setStepIndex((prev) => Math.max(0, prev - 1));
    ensureCardTopVisible();
  };

  const findFirstUnansweredStep = (): number => {
    for (let i = 0; i < ASSESSMENT_QUESTIONS.length; i += 1) {
      if (!isStepAnswered(i)) return i;
    }
    return -1;
  };

  const arePriorStepsAnswered = (targetIndex: number): boolean => {
    for (let i = 0; i < targetIndex; i += 1) {
      if (!isStepAnswered(i)) return false;
    }
    return true;
  };

  const submitAssessment = async (isEmailRetry = false) => {
    if (submittingRef.current || submissionStatus === 'submitting') return;

    const missingStep = findFirstUnansweredStep();
    if (missingStep !== -1) {
      setStepIndex(missingStep);
      setSubmissionStatus('idle');
      setSubmissionError('');
      setValidationError('Please answer this reflection question before submitting your check-in.');
      return;
    }

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setValidationError('Please share your name so we can address your reflection warmly.');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setValidationError('Please enter a valid email address so your reflection can reach your inbox.');
      return;
    }
    if (!consent) {
      setValidationError(
        'Please confirm the consent checkbox so we can prepare and email your personalized reflection.'
      );
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (isEmailRetry) {
        setEmailDeliveryStatus('failed');
      } else {
        setSubmissionStatus('error');
        setSubmissionError(
          'You appear to be offline right now. Your answers are safely preserved — please reconnect and try sending again.'
        );
      }
      return;
    }

    submittingRef.current = true;
    setValidationError('');
    setSubmissionError('');
    if (isEmailRetry) {
      setIsRetryingEmail(true);
    } else {
      setSubmissionStatus('submitting');
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 50_000);

    try {
      const response = await fetch('/api/assessment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          consent,
          answers,
        }),
        signal: controller.signal,
      });

      const data = await response.json().catch(() => null);
      if (!mountedRef.current) return;

      if (!response.ok || !data?.success) {
        if (isEmailRetry) {
          setEmailDeliveryStatus('failed');
        } else {
          setSubmissionStatus('error');
          setSubmissionError(
            data?.error ||
              (response.status === 429
                ? 'Too many submissions in a short window. Your answers are preserved — please wait a few minutes and try again.'
                : 'We could not confirm delivery of your reflection just now. Your answers are preserved below so you can try again safely.')
          );
        }
        return;
      }

      setReflectionSummary(data.reflection || null);
      setSubmittedEmail(trimmedEmail);
      setEmailDeliveryStatus(resolveEmailDeliveryStatus(data));
      setSubmissionStatus('success');
    } catch (err) {
      if (!mountedRef.current) return;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort && !timedOut) return;

      if (isEmailRetry) {
        setEmailDeliveryStatus('failed');
      } else {
        setSubmissionStatus('error');
        setSubmissionError(
          timedOut
            ? 'The report delivery service took a little too long to respond. Your answers are safely preserved — please try sending again.'
            : 'It looks like the connection was interrupted before your reflection could be sent. Your answers are safely preserved — please try again.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      submittingRef.current = false;
      if (mountedRef.current) {
        setIsRetryingEmail(false);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDetailsStep) {
      void submitAssessment();
    } else {
      handleNext();
    }
  };

  const handleReset = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    submittingRef.current = false;
    setAnswers(INITIAL_ANSWERS);
    setName('');
    setEmail('');
    setConsent(false);
    setStepIndex(0);
    setValidationError('');
    setSubmissionError('');
    setReflectionSummary(null);
    setSubmittedEmail('');
    setEmailDeliveryStatus('pending');
    setIsRetryingEmail(false);
    setSubmissionStatus('idle');
  };

  // SUCCESS COMPLETION STATE (Concise 3-card on-site snapshot; full report is delivered via email)
  if (submissionStatus === 'success') {
    const snapshot = buildWebsiteSnapshot(answers);
    const registeredEmail = submittedEmail || email.trim();

    return (
      <div ref={cardRef} className="storybook-sheet mx-auto w-full max-w-xl scroll-mt-24 px-4 py-6 sm:px-8 sm:py-8">
        <SketchFrame variant="folio" />
        <SketchCornerSprig
          variant="blossom"
          className="absolute top-3 right-3 h-9 w-11 opacity-70 sm:top-4 sm:right-4 sm:h-10 sm:w-12"
        />

        <div className="relative z-10">
          <div className="text-center">
            <p className="font-handwritten text-base font-semibold tracking-wide text-[#6b5d52]">
              MindScope · Check-in Snapshot
            </p>

            <h2 className="font-editorial mt-1 text-2xl font-normal text-[#332b25] sm:text-[1.7rem]">
              Your little moment of self-discovery is complete.
            </h2>
          </div>

          {/* Preserve immediate compassionate support prominently if safety concern was indicated */}
          {safetyLevel && safetyLevel !== 'safe' && (
            <CrisisSupportNotice level={safetyLevel} />
          )}

          {/* Three compact editorial insight cards grounded strictly in actual responses */}
          <div className="mt-5 space-y-3">
            <article className="storybook-card storybook-card-sage storybook-card-a px-4 py-3.5 sm:px-5 sm:py-4">
              <h3 className="font-editorial text-[15px] font-medium text-[#2f3b24]">
                Your Current Well-being
              </h3>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[#463d34]">
                {snapshot.currentWellbeing}
              </p>
            </article>

            <article className="storybook-card storybook-card-b px-4 py-3.5 sm:px-5 sm:py-4">
              <h3 className="font-editorial text-[15px] font-medium text-[#332b25]">
                Something Going Well
              </h3>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[#4a4037]">
                {snapshot.goingWell}
              </p>
            </article>

            <article className="storybook-card storybook-card-rose storybook-card-c px-4 py-3.5 sm:px-5 sm:py-4">
              <h3 className="font-editorial text-[15px] font-medium text-[#5f3532]">
                One Gentle Next Step
              </h3>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[#4d3f3a]">
                {snapshot.gentleNextStep}
              </p>
            </article>
          </div>

          {/* Dedicated Personal Report Email Notification — strictly reflects actual delivery status */}
          <div
            role="status"
            aria-live="polite"
            className={`relative mt-5 overflow-hidden rounded-[18px_12px_20px_14px/13px_18px_12px_16px] border-[1.6px] px-4 py-4 sm:px-5 sm:py-4.5 ${
              emailDeliveryStatus === 'sent'
                ? 'border-[#4d6338]/50 bg-gradient-to-br from-[#e6f0da] via-[#eef5e6] to-[#faf5e8] shadow-[3px_4px_0_rgba(77,99,56,0.18),0_10px_22px_-12px_rgba(62,80,45,0.26)]'
                : emailDeliveryStatus === 'pending'
                  ? 'border-[#706052]/38 bg-gradient-to-br from-[#f6efe2] to-[#fbf7ef] shadow-[2.5px_3.5px_0_rgba(86,71,58,0.13)]'
                  : 'border-[#9c5b57]/50 bg-gradient-to-br from-[#faeae6] to-[#fdf4f1] shadow-[2.5px_3.5px_0_rgba(156,91,87,0.16)]'
            }`}
          >
            <SketchFrame
              variant={emailDeliveryStatus === 'failed' ? 'card-rose' : 'card-a'}
              strokeColor={
                emailDeliveryStatus === 'sent'
                  ? 'rgba(77, 99, 56, 0.34)'
                  : emailDeliveryStatus === 'pending'
                    ? 'rgba(112, 96, 82, 0.28)'
                    : 'rgba(156, 91, 87, 0.38)'
              }
            />
            {emailDeliveryStatus === 'sent' && (
              <SketchCornerSprig
                variant="leaf"
                className="absolute -top-0.5 right-1.5 h-8 w-10 opacity-55"
              />
            )}

            <div className="relative z-10 flex items-start gap-3 sm:gap-3.5">
              <span
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px_9px_14px_10px/10px_13px_9px_12px] border-[1.5px] ${
                  emailDeliveryStatus === 'sent'
                    ? 'border-[#3f532c] bg-[#576d42] text-[#fbfaf5] shadow-[2px_2.5px_0_rgba(63,83,44,0.28)]'
                    : emailDeliveryStatus === 'pending'
                      ? 'border-[#706052]/35 bg-[#fdfbf6] text-[#6a5c50] shadow-[1.5px_2px_0_rgba(86,71,58,0.12)]'
                      : 'border-[#8a4c48] bg-[#9c5b57] text-[#fdf8f6] shadow-[2px_2.5px_0_rgba(138,76,72,0.25)]'
                }`}
                aria-hidden="true"
              >
                {emailDeliveryStatus === 'failed' ? (
                  <AlertCircle className="h-4.5 w-4.5" />
                ) : (
                  <Mail className="h-4.5 w-4.5" />
                )}
              </span>

              <div className="min-w-0 flex-1 pr-1 sm:pr-4">
                <h3
                  className={`font-editorial text-[17px] font-medium leading-snug tracking-[-0.01em] ${
                    emailDeliveryStatus === 'sent'
                      ? 'text-[#253419]'
                      : emailDeliveryStatus === 'pending'
                        ? 'text-[#3a312a]'
                        : 'text-[#6c3330]'
                  }`}
                >
                  {emailDeliveryStatus === 'sent'
                    ? 'Check your mail'
                    : emailDeliveryStatus === 'pending'
                      ? 'Preparing your personal report'
                      : 'Unable to confirm email delivery'}
                </h3>

                <p className="mt-1 text-[12.5px] leading-relaxed text-[#423b33] sm:text-[13.5px]">
                  {emailDeliveryStatus === 'sent'
                    ? "We've sent your personalized wellness report to your registered email address. Take a moment to read it for more insights and gentle self-care suggestions. 🌿"
                    : emailDeliveryStatus === 'pending'
                      ? 'Your personalized wellness report is currently being prepared and will arrive in your inbox shortly.'
                      : "Your on-site summary is ready above, though we couldn't confirm that the full report email was sent. Please try submitting again shortly."}
                </p>

                {registeredEmail && (
                  <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-[9px_6px_10px_7px/7px_9px_6px_8px] border border-[#5e6f49]/30 bg-[#fbfaf5]/88 px-2.5 py-1 text-[11.5px] font-medium text-[#465635] shadow-[1px_1.5px_0_rgba(77,99,56,0.1)]">
                    <span className="shrink-0 opacity-80">
                      {emailDeliveryStatus === 'sent'
                        ? 'Sent to'
                        : emailDeliveryStatus === 'pending'
                          ? 'Destination'
                          : 'Registered email'}
                    </span>
                    <span className="truncate font-semibold text-[#29221d]">{registeredEmail}</span>
                  </p>
                )}
                {emailDeliveryStatus === 'failed' && (
                  <div className="mt-3">
                    <button
                      type="button"
                      disabled={isRetryingEmail}
                      onClick={() => void submitAssessment(true)}
                      className="btn-storybook btn-storybook-secondary btn-shape-c min-h-[36px] gap-1.5 px-3.5 py-1.5 text-xs font-medium"
                    >
                      {isRetryingEmail ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          Retrying email delivery...
                        </>
                      ) : (
                        'Retry email delivery'
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={handleReset}
              className="btn-storybook btn-storybook-ink btn-shape-b min-h-[42px] gap-2 px-5 py-2 text-sm font-medium"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Begin another reflection
            </button>
          </div>

          <p className="mt-5 text-center text-[11px] leading-relaxed text-[#8a7d72]">
            {reflectionSummary?.disclaimer || snapshot.disclaimer}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div ref={cardRef} className="storybook-sheet mx-auto w-full max-w-2xl scroll-mt-24 px-4 py-6 sm:px-10 sm:py-10">
      <SketchFrame variant="folio" />
      <SketchCornerSprig
        variant="leaf"
        className="absolute top-2.5 right-3 hidden h-9 w-11 opacity-60 sm:block sm:top-3.5 sm:right-4"
      />

      <div className="relative z-10">
        {/* Illustrated stepping-stone progress path */}
        <div className="mb-6 sm:mb-7">
          <div className="flex items-center justify-between gap-3 pr-0 text-xs text-[#736559] sm:pr-12">
            <span>
              {isDetailsStep
                ? 'Final step · Your reflection delivery'
                : currentQuestion?.stepLabel}
            </span>
            <span className="font-handwritten shrink-0 text-base font-semibold tabular-nums text-[#5d5045]">
              Step {stepIndex + 1} of {totalSteps}
            </span>
          </div>

          <div
            className="mt-2.5 flex items-center gap-1 sm:gap-2"
            role="progressbar"
            aria-valuenow={stepIndex + 1}
            aria-valuemin={1}
            aria-valuemax={totalSteps}
            aria-label="Reflection progress"
          >
            {Array.from({ length: totalSteps }).map((_, idx) => {
              const isCurrent = idx === stepIndex;
              const isCompleted = idx < stepIndex && isStepAnswered(idx);
              const canJump = idx <= stepIndex || arePriorStepsAnswered(idx);

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!canJump}
                  onClick={() => {
                    if (canJump) {
                      setValidationError('');
                      setStepIndex(idx);
                    }
                  }}
                  aria-label={`Go to step ${idx + 1}`}
                  className={`storybook-stone h-2.5 flex-1 border-[1.3px] ${
                    isCurrent
                      ? 'scale-y-115 border-[#7d4542]/75 bg-[#9c5b57] shadow-[1px_1.5px_0_rgba(125,69,66,0.22)]'
                      : isCompleted
                        ? 'border-[#546441]/55 bg-[#93a476]'
                        : 'border-[#706052]/24 bg-[#dfd6c7]/75'
                  } ${canJump ? 'cursor-pointer hover:-translate-y-0.5 hover:opacity-95' : 'cursor-default'}`}
                />
              );
            })}
          </div>
        </div>

        <form onSubmit={handleFormSubmit} noValidate>
          {!isDetailsStep && currentQuestion ? (
            <div>
              <h2 className="font-editorial text-2xl font-normal leading-snug text-[#332b25] sm:text-[1.75rem]">
                {currentQuestion.prompt}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#66594f] sm:text-[15px]">
                {currentQuestion.subtext}
              </p>

              {/* 1-5 SCALE QUESTION */}
              {currentQuestion.type === 'scale' && currentQuestion.scaleOptions && (
                <fieldset className="mt-6">
                  <legend className="sr-only">{currentQuestion.prompt}</legend>
                  <div className="space-y-3">
                    {currentQuestion.scaleOptions.map((option, idx) => {
                      const selected =
                        answers[currentQuestion.id as ScaleQuestionId] === option.value;
                      const shapeClass = OPTION_SHAPE_CLASSES[idx % OPTION_SHAPE_CLASSES.length];
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() =>
                            handleScaleSelect(currentQuestion.id as ScaleQuestionId, option.value)
                          }
                          aria-pressed={selected}
                          className={`storybook-option ${shapeClass} flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-left sm:gap-4 sm:px-5 ${
                            selected
                              ? 'border-[#5e6f49] bg-[#eef2e6] text-[#2c251f] shadow-[2.5px_3px_0_rgba(94,111,73,0.2)]'
                              : 'border-[#706052]/30 bg-[#fdfbf6]/86 text-[#3f352e] hover:border-[#706052]/54 hover:bg-[#f7f2e8]'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-3.5">
                            <span
                              className={`font-handwritten flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px_6px_10px_7px/7px_10px_6px_9px] border-[1.4px] text-lg font-bold tabular-nums transition-colors ${
                                selected
                                  ? 'border-[#445233] bg-[#5e6f49] text-[#fbf9f4] shadow-[1px_1.5px_0_rgba(68,82,51,0.24)]'
                                  : 'border-[#706052]/34 bg-[#efe8da] text-[#55493f]'
                              }`}
                            >
                              {option.value}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-medium sm:text-[15px]">
                                {option.label}
                              </div>
                              <div className="text-xs text-[#73665b]">{option.hint}</div>
                            </div>
                          </div>

                          {selected && (
                            <Check className="h-4 w-4 shrink-0 text-[#5e6f49]" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {/* MULTIPLE CHOICE (DURATION OR DEDICATED SAFETY CHECK) */}
              {(currentQuestion.type === 'choice' || currentQuestion.type === 'safety') &&
                currentQuestion.choiceOptions && (
                  <fieldset className="mt-6">
                    <legend className="sr-only">{currentQuestion.prompt}</legend>
                    <div className="space-y-3">
                      {currentQuestion.choiceOptions.map((option, idx) => {
                        const currentVal =
                          currentQuestion.id === 'safety_check'
                            ? answers.safety_check
                            : answers.duration;
                        const selected = currentVal === option.value;
                        const shapeClass = OPTION_SHAPE_CLASSES[idx % OPTION_SHAPE_CLASSES.length];

                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() =>
                              handleChoiceSelect(
                                currentQuestion.id as 'duration' | 'safety_check',
                                option.value
                              )
                            }
                            aria-pressed={selected}
                            className={`storybook-option ${shapeClass} flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-left sm:gap-4 sm:px-5 sm:py-3.5 ${
                              selected
                                ? currentQuestion.id === 'safety_check' && option.value !== 'safe'
                                  ? 'border-[#9c5b57] bg-[#f8eae7] text-[#2c251f] shadow-[2.5px_3px_0_rgba(156,91,87,0.2)]'
                                  : 'border-[#5e6f49] bg-[#eef2e6] text-[#2c251f] shadow-[2.5px_3px_0_rgba(94,111,73,0.2)]'
                                : 'border-[#706052]/30 bg-[#fdfbf6]/86 text-[#3f352e] hover:border-[#706052]/54 hover:bg-[#f7f2e8]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium sm:text-[15px]">
                                {option.label}
                              </div>
                              {option.description && (
                                <div className="mt-0.5 text-xs text-[#73665b]">
                                  {option.description}
                                </div>
                              )}
                            </div>
                            {selected && (
                              <Check
                                className={`h-4 w-4 shrink-0 ${
                                  currentQuestion.id === 'safety_check' && option.value !== 'safe'
                                    ? 'text-[#9c5b57]'
                                    : 'text-[#62724c]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

            {/* IMMEDIATE COMPASSIONATE SAFETY GUIDANCE — Never waits for email */}
            {currentQuestion.id === 'safety_check' &&
              safetyLevel &&
              safetyLevel !== 'safe' && (
                <CrisisSupportNotice level={safetyLevel} />
              )}

            {/* OPTIONAL OPEN TEXT REFLECTION (Q11) */}
            {currentQuestion.type === 'text' && (
              <div className="mt-6">
                <label htmlFor="mindscope-goal" className="sr-only">
                  {currentQuestion.prompt}
                </label>
                <textarea
                  id="mindscope-goal"
                  rows={4}
                  maxLength={1200}
                  value={answers.improvement_goal}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, improvement_goal: e.target.value }))
                  }
                  placeholder={currentQuestion.placeholder}
                  className="storybook-input w-full px-3.5 py-3 text-[16px] leading-relaxed text-[#332b25] placeholder:text-[#96897d] sm:px-4 sm:py-3.5 sm:text-[15px]"
                />
                <p className="mt-2 text-xs text-[#7e7166]">
                  Optional — you are welcome to leave this blank or share whatever comes to mind.
                </p>
              </div>
            )}
          </div>
        ) : (
          /* FINAL STEP: PERSONAL INFORMATION & CONSENT */
          <div>
            <h2 className="font-editorial text-2xl font-normal leading-snug text-[#332b25] sm:text-[1.75rem]">
              Where should we send your personalized reflection?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#66594f] sm:text-[15px]">
              We will craft a thoughtful, non-diagnostic wellness reflection based on the answers you shared and send it gently to your inbox.
            </p>

            {safetyLevel && safetyLevel !== 'safe' && (
              <CrisisSupportNotice level={safetyLevel} />
            )}

            <div className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="mindscope-name"
                  className="block text-sm font-medium text-[#3d332c]"
                >
                  Your first name or preferred name
                </label>
                <input
                  id="mindscope-name"
                  type="text"
                  autoComplete="given-name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setValidationError('');
                  }}
                  placeholder="How should we greet you?"
                  className="storybook-input mt-1.5 min-h-[46px] w-full px-3.5 py-2.5 text-[16px] text-[#332b25] placeholder:text-[#96897d] sm:px-4 sm:text-[15px]"
                />
              </div>

              <div>
                <label
                  htmlFor="mindscope-email"
                  className="block text-sm font-medium text-[#3d332c]"
                >
                  Email address
                </label>
                <input
                  id="mindscope-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setValidationError('');
                  }}
                  placeholder="you@example.com"
                  className="storybook-input mt-1.5 min-h-[46px] w-full px-3.5 py-2.5 text-[16px] text-[#332b25] placeholder:text-[#96897d] sm:px-4 sm:text-[15px]"
                />
              </div>

              <div className="pt-2">
                <label
                  htmlFor="mindscope-consent"
                  className={`storybook-option storybook-option-c flex cursor-pointer items-start gap-3 p-3.5 sm:gap-3.5 sm:p-4 ${
                    consent
                      ? 'border-[#5e6f49]/65 bg-[#eef2e6]/88 shadow-[2px_2.5px_0_rgba(94,111,73,0.15)]'
                      : 'border-[#706052]/30 bg-[#f8f3ea]/88 hover:border-[#706052]/50'
                  }`}
                >
                  <span className="relative mt-0.5 inline-flex shrink-0">
                    <input
                      id="mindscope-consent"
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => {
                        setConsent(e.target.checked);
                        setValidationError('');
                      }}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`storybook-checkbox-box peer-focus-visible:outline-2 peer-focus-visible:outline-dashed peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#9c5b57] ${
                        consent ? 'storybook-checkbox-box-checked' : ''
                      }`}
                    >
                      <Check
                        className={`h-3.5 w-3.5 stroke-[3.2] transition-all duration-150 ${
                          consent ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
                        }`}
                      />
                    </span>
                  </span>
                  <span className="text-xs leading-relaxed text-[#52463d] sm:text-[13px]">
                    I agree that my name, email address, and reflection answers may be processed to generate and email my personalized MindScope wellness report. I understand that MindScope is for personal self-reflection only and is not a clinical diagnosis or medical service.
                  </span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Inline validation message */}
        {validationError && (
          <div
            role="alert"
            className="storybook-card storybook-card-rose storybook-card-b mt-5 flex items-start gap-2.5 px-4 py-3 text-sm text-[#7f433f]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Honest network / webhook error state with safe retry */}
        {submissionStatus === 'error' && submissionError && (
          <div
            role="alert"
            className="storybook-card storybook-card-rose storybook-card-c mt-5 p-4 text-sm text-[#783f3b]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-2">
                <p className="font-medium">Unable to send your reflection right now</p>
                <p className="text-xs leading-relaxed text-[#6b4642]">{submissionError}</p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation footer with hand-drawn ink divider */}
        <div className="mt-7 pt-2 sm:mt-8">
          <SketchDivider className="mb-4 sm:mb-5" />
          <div className="flex items-center justify-between gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={stepIndex === 0 || submissionStatus === 'submitting'}
              className={`btn-storybook btn-storybook-ghost btn-shape-c min-h-[44px] shrink-0 gap-1.5 px-3 py-2 text-sm font-medium sm:gap-2 sm:px-4 ${
                stepIndex === 0 ? 'pointer-events-none opacity-0' : ''
              }`}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </button>

            {!isDetailsStep ? (
              <button
                type="submit"
                className="btn-storybook btn-storybook-sage btn-shape-a min-h-[44px] gap-1.5 px-4 py-2.5 text-sm font-medium sm:gap-2 sm:px-6"
              >
                {currentQuestion?.id === 'improvement_goal' && !answers.improvement_goal.trim()
                  ? 'Skip & continue'
                  : 'Continue'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submissionStatus === 'submitting'}
                className="btn-storybook btn-storybook-rose btn-shape-a min-h-[44px] gap-1.5 px-4 py-2.5 text-sm font-medium sm:gap-2 sm:px-6"
              >
                {submissionStatus === 'submitting' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Sending...
                  </>
                ) : submissionStatus === 'error' ? (
                  'Try sending again'
                ) : (
                  'Receive my reflection'
                )}
              </button>
            )}
          </div>
        </div>
      </form>
      </div>
    </div>
  );
});
WellnessAssessment.displayName = 'WellnessAssessment';
