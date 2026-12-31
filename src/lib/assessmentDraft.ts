import {
  ASSESSMENT_QUESTIONS,
  DURATION_LABELS,
  INITIAL_ANSWERS,
  type AssessmentAnswers,
  type SafetyOptionValue,
  type ScaleQuestionId,
} from './assessmentData.ts';

export const ASSESSMENT_DRAFT_STORAGE_KEY = 'mindscope_assessment_draft_v1';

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

export interface AssessmentDraft {
  stepIndex: number;
  answers: AssessmentAnswers;
  name: string;
  email: string;
  consent: boolean;
  awaitingAuthSubmit: boolean;
}

export function sanitizeAssessmentDraft(raw: unknown): AssessmentDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const rawAnswers = record.answers;
  if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
    return null;
  }

  const answerRecord = rawAnswers as Record<string, unknown>;
  const answers: AssessmentAnswers = { ...INITIAL_ANSWERS };

  for (const id of SCALE_IDS) {
    const value = answerRecord[id];
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5) {
      answers[id] = value;
    } else {
      answers[id] = null;
    }
  }

  const duration = typeof answerRecord.duration === 'string' ? answerRecord.duration.trim() : '';
  answers.duration = Object.prototype.hasOwnProperty.call(DURATION_LABELS, duration)
    ? duration
    : '';

  answers.improvement_goal =
    typeof answerRecord.improvement_goal === 'string'
      ? answerRecord.improvement_goal.slice(0, 1200)
      : '';

  const safetyCheck =
    typeof answerRecord.safety_check === 'string' ? answerRecord.safety_check.trim() : '';
  answers.safety_check = VALID_SAFETY_VALUES.has(safetyCheck as SafetyOptionValue)
    ? (safetyCheck as SafetyOptionValue)
    : '';

  const maxStepIndex = ASSESSMENT_QUESTIONS.length;
  const rawStep = typeof record.stepIndex === 'number' ? Math.trunc(record.stepIndex) : 0;
  const stepIndex = Math.max(0, Math.min(maxStepIndex, Number.isFinite(rawStep) ? rawStep : 0));

  const name = typeof record.name === 'string' ? record.name.slice(0, 100) : '';
  const email = typeof record.email === 'string' ? record.email.slice(0, 160) : '';
  const consent = record.consent === true;
  const awaitingAuthSubmit = record.awaitingAuthSubmit === true;

  return {
    stepIndex,
    answers,
    name,
    email,
    consent,
    awaitingAuthSubmit,
  };
}

export function hasAnyDraftContent(draft: AssessmentDraft): boolean {
  if (draft.stepIndex > 0 || draft.name.trim() || draft.email.trim() || draft.consent) {
    return true;
  }
  if (draft.answers.duration || draft.answers.improvement_goal.trim() || draft.answers.safety_check) {
    return true;
  }
  return SCALE_IDS.some((id) => draft.answers[id] !== null);
}

export function loadAssessmentDraft(): AssessmentDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const serialized = window.sessionStorage.getItem(ASSESSMENT_DRAFT_STORAGE_KEY);
    if (!serialized) return null;
    const parsed: unknown = JSON.parse(serialized);
    return sanitizeAssessmentDraft(parsed);
  } catch {
    return null;
  }
}

export function saveAssessmentDraft(draft: AssessmentDraft): void {
  if (typeof window === 'undefined') return;
  try {
    if (!hasAnyDraftContent(draft) && !draft.awaitingAuthSubmit) {
      window.sessionStorage.removeItem(ASSESSMENT_DRAFT_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(ASSESSMENT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
}

export function clearAssessmentDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ASSESSMENT_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors gracefully
  }
}
