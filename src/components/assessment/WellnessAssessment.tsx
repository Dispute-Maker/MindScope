import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Leaf,
  Loader2,
  Mail,
  RotateCcw,
} from 'lucide-react';
import {
  ASSESSMENT_QUESTIONS,
  INITIAL_ANSWERS,
  type AssessmentAnswers,
  type SafetyOptionValue,
  type ScaleQuestionId,
} from '../../lib/assessmentData';
import {
  clearAssessmentDraft,
  loadAssessmentDraft,
  saveAssessmentDraft,
} from '../../lib/assessmentDraft';
import { CrisisSupportNotice } from './CrisisSupportNotice';
import { SketchCornerSprig, SketchDivider, SketchFrame } from '../ui/ScribbleChrome';
import { navigateApp, redirectToSignIn, useAuth } from '../../auth/AuthContext';

type SubmissionStatus = 'idle' | 'submitting' | 'success' | 'error';
type EmailDeliveryStatus = 'sent' | 'pending' | 'not_configured' | 'failed';

function resolveEmailDeliveryStatus(data: {
  deliveredToWebhook?: unknown;
  emailDeliveryStatus?: unknown;
  webhookResponse?: unknown;
}): EmailDeliveryStatus {
  if (data.emailDeliveryStatus === 'not_configured') {
    return 'not_configured';
  }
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

const OPTION_SHAPE_CLASSES = [
  'storybook-option-a',
  'storybook-option-b',
  'storybook-option-c',
] as const;

export const WellnessAssessment: React.FC = React.memo(() => {
  const { user, status: authStatus, refresh: refreshAuth } = useAuth();
  const initialDraftRef = useRef<ReturnType<typeof loadAssessmentDraft> | undefined>(undefined);
  if (initialDraftRef.current === undefined) {
    initialDraftRef.current = loadAssessmentDraft();
  }
  const initialDraft = initialDraftRef.current;

  // Steps 0..11 = 11 questions + 1 dedicated safety check-in; Step 12 = Account confirmation & Consent
  const totalSteps = ASSESSMENT_QUESTIONS.length + 1;
  const [stepIndex, setStepIndex] = useState(initialDraft?.stepIndex ?? 0);
  const [answers, setAnswers] = useState<AssessmentAnswers>(
    initialDraft?.answers ?? INITIAL_ANSWERS
  );
  const [consent, setConsent] = useState(initialDraft?.consent ?? false);
  const [restoredAfterAuth, setRestoredAfterAuth] = useState(
    Boolean(initialDraft?.awaitingAuthSubmit)
  );
  const [authUnavailableNotice, setAuthUnavailableNotice] = useState(false);

  const [validationError, setValidationError] = useState('');
  const [submissionStatus, setSubmissionStatus] = useState<SubmissionStatus>('idle');
  const [submissionError, setSubmissionError] = useState('');
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [reducedMotion, setReducedMotion] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const submittingRef = useRef(false);
  const autoSubmitTriggeredRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (user || authStatus === 'ready') {
      setAuthUnavailableNotice(false);
    }
  }, [user, authStatus]);

  // Continuously preserve in-progress answers so navigating to Sign In / Sign Up never loses them
  useEffect(() => {
    if (submissionStatus === 'success') return;
    saveAssessmentDraft({
      stepIndex,
      answers,
      name: user?.name ?? '',
      email: user?.email ?? '',
      consent,
      awaitingAuthSubmit: Boolean(!user && restoredAfterAuth),
    });
  }, [stepIndex, answers, consent, submissionStatus, user, restoredAfterAuth]);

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

  const isStepAnswered = useCallback(
    (index: number): boolean => {
      if (index >= ASSESSMENT_QUESTIONS.length) {
        return consent;
      }
      const q = ASSESSMENT_QUESTIONS[index];
      if (!q.required) return true;
      const val = answers[q.id];
      if (typeof val === 'number') return val >= 1 && val <= 5;
      if (typeof val === 'string') return val.trim().length > 0;
      return false;
    },
    [answers, consent]
  );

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

  const findFirstUnansweredStep = useCallback((): number => {
    for (let i = 0; i < ASSESSMENT_QUESTIONS.length; i += 1) {
      if (!isStepAnswered(i)) return i;
    }
    return -1;
  }, [isStepAnswered]);

  const arePriorStepsAnswered = (targetIndex: number): boolean => {
    for (let i = 0; i < targetIndex; i += 1) {
      if (!isStepAnswered(i)) return false;
    }
    return true;
  };

  const submitAssessment = useCallback(async () => {
    if (submittingRef.current || submissionStatus === 'submitting') return;

    const missingStep = findFirstUnansweredStep();
    if (missingStep !== -1) {
      setStepIndex(missingStep);
      setSubmissionStatus('idle');
      setSubmissionError('');
      setValidationError('Please answer this reflection question before generating your report.');
      return;
    }

    if (!consent) {
      setValidationError(
        'Please confirm the consent checkbox so we can prepare and email your personalized reflection.'
      );
      return;
    }

    // Require sign-in ONLY when the user requests their wellness report
    if (!user) {
      saveAssessmentDraft({
        stepIndex: ASSESSMENT_QUESTIONS.length,
        answers,
        name: '',
        email: '',
        consent,
        awaitingAuthSubmit: true,
      });
      setRestoredAfterAuth(true);
      setValidationError('');
      if (authStatus === 'unavailable') {
        setAuthUnavailableNotice(true);
        return;
      }
      if (authStatus === 'loading') {
        setValidationError('Checking your account status — please click again in a moment.');
        return;
      }
      redirectToSignIn('/#scene-assessment');
      return;
    }

    setAuthUnavailableNotice(false);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSubmissionStatus('error');
      setSubmissionError(
        'You appear to be offline right now. Your answers are safely preserved — please reconnect and retry.'
      );
      return;
    }

    submittingRef.current = true;
    setValidationError('');
    setSubmissionError('');
    setRestoredAfterAuth(false);
    setSubmissionStatus('submitting');
    ensureCardTopVisible();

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
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          consent,
          answers,
          ...(savedRecordId ? { existingRecordId: savedRecordId } : {}),
        }),
        signal: controller.signal,
      });

      if (response.status === 401) {
        autoSubmitTriggeredRef.current = false;
        saveAssessmentDraft({
          stepIndex: ASSESSMENT_QUESTIONS.length,
          answers,
          name: '',
          email: '',
          consent,
          awaitingAuthSubmit: true,
        });
        setRestoredAfterAuth(true);
        setSubmissionStatus('idle');
        redirectToSignIn('/#scene-assessment');
        return;
      }

      const data = (await response.json().catch(() => null)) as {
        success?: boolean;
        recordId?: string;
        accountEmail?: string;
        deliveredToWebhook?: boolean;
        emailDeliveryStatus?: string;
        error?: string;
        webhookResponse?: unknown;
      } | null;

      if (!mountedRef.current) return;

      if (typeof data?.recordId === 'string' && data.recordId) {
        setSavedRecordId(data.recordId);
      }

      const deliveryStatus = data ? resolveEmailDeliveryStatus(data) : 'failed';
      const confirmedSuccess =
        response.ok &&
        data?.success === true &&
        data.deliveredToWebhook === true &&
        deliveryStatus === 'sent';

      if (!confirmedSuccess) {
        setSubmissionStatus('error');
        setSubmissionError(
          data?.error ||
            (response.status === 429
              ? 'Our reflection service is briefly busy. Your answers are safely preserved — please try again in a minute.'
              : data?.emailDeliveryStatus === 'not_configured'
                ? 'Report delivery is not configured right now. Your answers are safely saved — please retry once delivery is enabled.'
                : 'We could not confirm that your wellness reflection was sent. Your answers are safely preserved — please retry.')
        );
        return;
      }

      clearAssessmentDraft();
      setSubmittedEmail(
        typeof data.accountEmail === 'string' && data.accountEmail.trim()
          ? data.accountEmail.trim()
          : user.email
      );
      setSubmissionStatus('success');
      ensureCardTopVisible();
    } catch (err) {
      if (!mountedRef.current) return;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort && !timedOut) return;

      setSubmissionStatus('error');
      setSubmissionError(
        timedOut
          ? 'Preparing your reflection took a little too long. Your answers are safely preserved — please retry.'
          : 'The connection was interrupted before your reflection could be confirmed. Your answers are safely preserved — please retry.'
      );
    } finally {
      window.clearTimeout(timeoutId);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      submittingRef.current = false;
    }
  }, [answers, authStatus, consent, findFirstUnansweredStep, savedRecordId, submissionStatus, user]);

  // Automatically submit once after a signed-out user finishes logging in with preserved answers
  useEffect(() => {
    if (
      autoSubmitTriggeredRef.current ||
      !restoredAfterAuth ||
      authStatus !== 'ready' ||
      !user ||
      submissionStatus !== 'idle' ||
      !consent ||
      findFirstUnansweredStep() !== -1
    ) {
      return;
    }
    autoSubmitTriggeredRef.current = true;
    saveAssessmentDraft({
      stepIndex: ASSESSMENT_QUESTIONS.length,
      answers,
      name: user.name,
      email: user.email,
      consent,
      awaitingAuthSubmit: false,
    });
    void submitAssessment();
  }, [
    answers,
    authStatus,
    consent,
    findFirstUnansweredStep,
    restoredAfterAuth,
    submissionStatus,
    submitAssessment,
    user,
  ]);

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
    autoSubmitTriggeredRef.current = false;
    clearAssessmentDraft();
    setAnswers(INITIAL_ANSWERS);
    setConsent(false);
    setRestoredAfterAuth(false);
    setAuthUnavailableNotice(false);
    setStepIndex(0);
    setValidationError('');
    setSubmissionError('');
    setSavedRecordId(null);
    setSubmittedEmail('');
    setSubmissionStatus('idle');
  };

  const handleReturnToDashboard = () => {
    handleReset();
    navigateApp('/');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  };

  // LOADING STATE — dedicated calm preparation experience while Activepieces processes the report
  if (submissionStatus === 'submitting') {
    return (
      <div
        ref={cardRef}
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="storybook-sheet mx-auto w-full max-w-xl scroll-mt-16 px-5 py-10 text-center sm:max-w-[560px] sm:scroll-mt-20 sm:px-8 sm:py-14"
      >
        <SketchFrame variant="folio" />
        <SketchCornerSprig
          variant="leaf"
          className="absolute top-3 right-3 h-7 w-8 opacity-55 sm:h-9 sm:w-10"
        />

        <div className="relative z-10 flex flex-col items-center">
          <div className="relative flex h-20 w-20 items-center justify-center sm:h-24 sm:w-24">
            <div
              aria-hidden="true"
              className={`absolute inset-0 rounded-full bg-gradient-to-br from-[#dce6cb]/80 via-[#f7f0df]/75 to-[#f3d9d3]/75 ${
                reducedMotion ? '' : 'animate-pulse'
              }`}
            />
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-[#68794F]/35 bg-[#FFFCF5]/95 text-[#4f613b] shadow-[2px_3px_0_rgba(94,111,73,0.14)] sm:h-16 sm:w-16">
              <Loader2
                className={`h-6 w-6 sm:h-7 sm:w-7 ${reducedMotion ? '' : 'animate-spin'}`}
                aria-hidden="true"
              />
            </div>
          </div>

          <p className="font-handwritten mt-5 text-base font-semibold text-[#6b5d52] sm:text-lg">
            Taking a gentle moment
          </p>

          <h2 className="font-editorial mt-1 text-xl leading-snug font-normal text-[#332b25] sm:text-[1.6rem]">
            MindScope is preparing your reflection...
          </h2>

          <p className="mt-2.5 max-w-sm text-xs leading-relaxed text-[#66594f] sm:text-sm">
            We&apos;re crafting your personalized reflection and sending it to your email. Please keep this page open for just a moment.
          </p>

          <div className="mt-5 inline-flex items-center gap-1.5" aria-hidden="true">
            <span
              className={`h-2 w-2 rounded-full bg-[#68794F] ${reducedMotion ? '' : 'animate-chat-dot'}`}
            />
            <span
              className={`h-2 w-2 rounded-full bg-[#93a476] ${reducedMotion ? '' : 'animate-chat-dot'}`}
              style={reducedMotion ? undefined : { animationDelay: '180ms' }}
            />
            <span
              className={`h-2 w-2 rounded-full bg-[#D8A6A0] ${reducedMotion ? '' : 'animate-chat-dot'}`}
              style={reducedMotion ? undefined : { animationDelay: '360ms' }}
            />
          </div>
        </div>
      </div>
    );
  }

  // CONFIRMED SUCCESS SCREEN — only rendered after Activepieces confirms delivery
  if (submissionStatus === 'success') {
    const confirmedEmail = submittedEmail || user?.email || '';

    return (
      <div
        ref={cardRef}
        role="status"
        aria-live="polite"
        className="storybook-sheet mx-auto w-full max-w-xl scroll-mt-16 px-5 py-8 text-center sm:max-w-[560px] sm:scroll-mt-20 sm:px-8 sm:py-10"
      >
        <SketchFrame variant="folio" />
        <SketchCornerSprig
          variant="blossom"
          className="absolute top-3 right-3 h-7 w-8 opacity-70 sm:h-9 sm:w-10"
        />

        <div className="relative z-10 flex flex-col items-center">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-[#546840]/35 bg-gradient-to-br from-[#e6f0da] via-[#eef5e6] to-[#faf5e8] text-[#455a30] shadow-[2.5px_3.5px_0_rgba(77,99,56,0.18)] sm:h-[72px] sm:w-[72px]">
            <CheckCircle2 className="h-8 w-8 sm:h-9 sm:w-9" aria-hidden="true" />
          </div>

          <p className="font-handwritten mt-4 text-base font-semibold text-[#5e6f49] sm:text-lg">
            MindScope · Wellness Reflection
          </p>

          <h2 className="font-editorial mt-1 text-[22px] leading-snug font-normal text-[#2f2822] sm:text-[1.75rem]">
            Your wellness reflection is ready!
          </h2>

          <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[#4f443c] sm:text-[15px]">
            Your personalized MindScope reflection has been sent to{' '}
            <span className="font-semibold text-[#2d3b1f] break-all">{confirmedEmail}</span>.
          </p>

          {safetyLevel && safetyLevel !== 'safe' && (
            <div className="mt-4 w-full text-left">
              <CrisisSupportNotice level={safetyLevel} />
            </div>
          )}

          <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#5e6f49]/25 bg-[#f2f6eb]/85 px-3.5 py-2 text-xs text-[#435334] sm:text-[13px]">
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Check your inbox (and spam folder just in case).</span>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleReturnToDashboard}
              className="btn-storybook btn-storybook-sage btn-shape-a min-h-[40px] gap-1.5 px-5 py-2 text-sm font-medium"
            >
              Return to Dashboard
            </button>
            <a
              href="/reports"
              onClick={(e) => {
                e.preventDefault();
                navigateApp('/reports');
              }}
              className="btn-storybook btn-storybook-ghost btn-shape-c min-h-[40px] gap-1.5 px-4 py-2 text-sm font-medium"
            >
              View saved reports
            </a>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="mt-3 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#6b5d54] underline underline-offset-2 transition-colors hover:text-[#332b25]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Begin another reflection</span>
          </button>

          <p className="mt-5 max-w-md text-[10px] leading-snug text-[#8a7d72] sm:text-[10.5px]">
            MindScope is a self-reflection and wellness space, not a medical or diagnostic service. It does not replace professional mental healthcare.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div ref={cardRef} className="storybook-sheet mx-auto w-full max-w-2xl scroll-mt-16 px-3.5 py-3.5 sm:max-w-[590px] sm:scroll-mt-20 sm:px-7 sm:py-5">
      <SketchFrame variant="folio" />
      <SketchCornerSprig
        variant="leaf"
        className="absolute top-2.5 right-3 hidden h-8 w-9 opacity-60 sm:block sm:top-3 sm:right-3.5"
      />

      <div className="relative z-10">
        {/* Illustrated stepping-stone progress path */}
        <div className="mb-3 sm:mb-4">
          <div className="flex items-center justify-between gap-2 pr-0 text-[11px] text-[#736559] sm:gap-3 sm:pr-10 sm:text-xs">
            <span className="truncate">
              {isDetailsStep
                ? 'Final step · Your reflection delivery'
                : currentQuestion?.stepLabel}
            </span>
            <span className="font-handwritten shrink-0 text-sm font-semibold tabular-nums text-[#5d5045] sm:text-[15px]">
              Step {stepIndex + 1} of {totalSteps}
            </span>
          </div>

          <div
            className="mt-1.5 flex items-center gap-1 sm:mt-1.5 sm:gap-1.5"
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
                  className={`storybook-stone h-2 flex-1 border-[1.3px] sm:h-2 ${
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
              <h2 className="font-editorial text-[17px] font-normal leading-snug text-[#332b25] sm:text-[1.35rem] sm:leading-snug">
                {currentQuestion.prompt}
              </h2>
              <p className="mt-1 text-[11.5px] leading-snug text-[#66594f] sm:mt-1 sm:text-[13px] sm:leading-snug">
                {currentQuestion.subtext}
              </p>

              {/* 1-5 SCALE QUESTION */}
              {currentQuestion.type === 'scale' && currentQuestion.scaleOptions && (
                <fieldset className="mt-3 sm:mt-3.5">
                  <legend className="sr-only">{currentQuestion.prompt}</legend>
                  <div className="space-y-1.5 sm:space-y-2">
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
                          className={`storybook-option ${shapeClass} flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left sm:min-h-[44px] sm:gap-3 sm:px-4 sm:py-2 ${
                            selected
                              ? 'border-[#5e6f49] bg-[#eef2e6] text-[#2c251f] shadow-[2px_2.5px_0_rgba(94,111,73,0.2)] sm:shadow-[2.5px_3px_0_rgba(94,111,73,0.2)]'
                              : 'border-[#706052]/30 bg-[#fdfbf6]/86 text-[#3f352e] hover:border-[#706052]/54 hover:bg-[#f7f2e8]'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                            <span
                              className={`font-handwritten flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px_5px_8px_6px/6px_8px_5px_7px] border-[1.3px] text-sm font-bold tabular-nums transition-colors sm:h-7 sm:w-7 sm:rounded-[8px_6px_9px_6px/6px_9px_6px_8px] sm:border-[1.4px] sm:text-[15px] ${
                                selected
                                  ? 'border-[#445233] bg-[#5e6f49] text-[#fbf9f4] shadow-[1px_1.5px_0_rgba(68,82,51,0.24)]'
                                  : 'border-[#706052]/34 bg-[#efe8da] text-[#55493f]'
                              }`}
                            >
                              {option.value}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-medium leading-tight sm:text-[13.5px] sm:leading-tight">
                                {option.label}
                              </div>
                              <div className="text-[10.5px] leading-tight text-[#73665b] sm:text-[11.5px] sm:leading-tight">
                                {option.hint}
                              </div>
                            </div>
                          </div>

                          {selected && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[#5e6f49] sm:h-4 sm:w-4" aria-hidden="true" />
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
                  <fieldset className="mt-3 sm:mt-3.5">
                    <legend className="sr-only">{currentQuestion.prompt}</legend>
                    <div className="space-y-1.5 sm:space-y-1.5">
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
                            className={`storybook-option ${shapeClass} flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left sm:min-h-[42px] sm:gap-3 sm:px-4 sm:py-2 ${
                              selected
                                ? currentQuestion.id === 'safety_check' && option.value !== 'safe'
                                  ? 'border-[#9c5b57] bg-[#f8eae7] text-[#2c251f] shadow-[2px_2.5px_0_rgba(156,91,87,0.2)] sm:shadow-[2.5px_3px_0_rgba(156,91,87,0.2)]'
                                  : 'border-[#5e6f49] bg-[#eef2e6] text-[#2c251f] shadow-[2px_2.5px_0_rgba(94,111,73,0.2)] sm:shadow-[2.5px_3px_0_rgba(94,111,73,0.2)]'
                                : 'border-[#706052]/30 bg-[#fdfbf6]/86 text-[#3f352e] hover:border-[#706052]/54 hover:bg-[#f7f2e8]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-medium leading-tight sm:text-[13.5px] sm:leading-tight">
                                {option.label}
                              </div>
                              {option.description && (
                                <div className="mt-0.5 text-[10.5px] leading-snug text-[#73665b] sm:text-[11.5px] sm:leading-tight">
                                  {option.description}
                                </div>
                              )}
                            </div>
                            {selected && (
                              <Check
                                className={`h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 ${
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
              <div className="mt-2.5 sm:mt-4">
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
                  className="storybook-input h-[78px] w-full px-2.5 py-1.5 text-[12px] leading-snug text-[#332b25] placeholder:text-[11.5px] placeholder:text-[#96897d] sm:h-[104px] sm:px-3.5 sm:py-2.5 sm:text-[13.5px] sm:leading-relaxed sm:placeholder:text-[13.5px]"
                />
                <p className="mt-1 text-[10.5px] text-[#7e7166] sm:mt-1.5 sm:text-[11px]">
                  Optional — leave blank if you prefer.
                </p>
              </div>
            )}
          </div>
        ) : (
          /* FINAL STEP: AUTHENTICATED ACCOUNT DELIVERY & CONSENT */
          <div>
            <h2 className="font-editorial text-[17px] font-normal leading-snug text-[#332b25] sm:text-[1.35rem] sm:leading-snug">
              Ready for your personalized reflection?
            </h2>
            <p className="mt-1 text-[11.5px] leading-snug text-[#66594f] sm:text-[12.5px]">
              {user
                ? 'Your MindScope reflection will be prepared and emailed directly to your account.'
                : 'Your answers are safely saved. Click Generate Wellness Report to sign in or create an account and receive your report.'}
            </p>

            {safetyLevel && safetyLevel !== 'safe' && (
              <CrisisSupportNotice level={safetyLevel} />
            )}

            <div className="mt-3 space-y-2.5 sm:mt-3.5">
              {user ? (
                <div className="storybook-card storybook-card-sage storybook-card-a flex items-center gap-3 px-3.5 py-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#5e6f49]/30 bg-[#FFFCF5] text-[#4d5f39]">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-editorial text-sm font-medium text-[#2c251f] sm:text-[15px]">
                      {user.name}
                    </p>
                    <p className="truncate text-xs text-[#4f5d3e]">{user.email}</p>
                  </div>
                </div>
              ) : (
                <div className="storybook-card storybook-card-b flex items-center gap-3 px-3.5 py-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#72604f]/25 bg-[#FFFCF5] text-[#5e6f49]">
                    <Leaf className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="text-xs leading-relaxed text-[#4f443c] sm:text-[12.5px]">
                    After signing in, we&apos;ll automatically generate and send your report to your verified account email.
                  </p>
                </div>
              )}

              <div className="pt-0.5">
                <label
                  htmlFor="mindscope-consent"
                  className={`storybook-option storybook-option-c flex cursor-pointer items-start gap-2 p-2.5 sm:gap-2.5 sm:p-3 ${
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
                  <span className="text-[11px] leading-snug text-[#52463d] sm:text-[12px]">
                    I agree to receive my MindScope reflection by email and understand it is for self-reflection only, not medical or clinical advice.
                  </span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Preserve answers notice when sign-in service is temporarily unavailable */}
        {authUnavailableNotice && (
          <div
            role="alert"
            className="storybook-card storybook-card-rose storybook-card-b mt-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs text-[#783f3b] sm:mt-3.5 sm:px-3.5 sm:text-[12.5px]"
          >
            <span>
              Your answers are safely saved on this page. Sign-in is temporarily unavailable —
              please try again shortly.
            </span>
            <button
              type="button"
              onClick={() => void refreshAuth()}
              className="shrink-0 font-semibold text-[#4d5f39] underline underline-offset-2 hover:text-[#2f3b24]"
            >
              Try again
            </button>
          </div>
        )}

        {/* Inline validation message */}
        {validationError && (
          <div
            role="alert"
            className="storybook-card storybook-card-rose storybook-card-b mt-3 flex items-start gap-2 px-3 py-2 text-xs text-[#7f433f] sm:mt-3.5 sm:px-3.5 sm:text-[13px]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Friendly error state with preserved answers & explicit retry button */}
        {submissionStatus === 'error' && submissionError && (
          <div
            role="alert"
            className="storybook-card storybook-card-rose storybook-card-c mt-3 p-3 text-xs text-[#783f3b] sm:mt-3.5 sm:p-3.5 sm:text-[13px]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="flex-1 space-y-1.5">
                <p className="font-medium">Unable to generate your reflection right now</p>
                <p className="text-[11px] leading-relaxed text-[#6b4642] sm:text-xs">{submissionError}</p>
                <button
                  type="button"
                  onClick={() => void submitAssessment()}
                  className="btn-storybook btn-storybook-secondary btn-shape-c mt-1 min-h-[32px] gap-1.5 px-3 py-1 text-xs font-medium"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Navigation footer with hand-drawn ink divider */}
        <div className="mt-3.5 pt-1 sm:mt-4 sm:pt-1">
          <SketchDivider className="mb-2.5 sm:mb-3" />
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={stepIndex === 0}
              className={`btn-storybook btn-storybook-ghost btn-shape-c min-h-[34px] shrink-0 gap-1 px-2.5 py-1.5 text-xs font-medium sm:min-h-[38px] sm:gap-1.5 sm:px-4 sm:py-1.5 sm:text-[13px] ${
                stepIndex === 0 ? 'pointer-events-none opacity-0' : ''
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </button>

            {!isDetailsStep ? (
              <button
                type="submit"
                className="btn-storybook btn-storybook-sage btn-shape-a min-h-[34px] gap-1 px-3.5 py-1.5 text-xs font-medium sm:min-h-[38px] sm:gap-1.5 sm:px-5 sm:py-1.5 sm:text-[13px]"
              >
                {currentQuestion?.id === 'improvement_goal' && !answers.improvement_goal.trim()
                  ? 'Skip & continue'
                  : 'Continue'}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submittingRef.current}
                className="btn-storybook btn-storybook-rose btn-shape-a min-h-[36px] gap-1.5 px-4 py-1.5 text-xs font-medium sm:min-h-[40px] sm:px-5 sm:py-2 sm:text-[13px]"
              >
                {submissionStatus === 'error' ? 'Retry Wellness Report' : 'Generate Wellness Report'}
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
