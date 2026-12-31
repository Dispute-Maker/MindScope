import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ASSESSMENT_DRAFT_STORAGE_KEY,
  clearAssessmentDraft,
  hasAnyDraftContent,
  loadAssessmentDraft,
  sanitizeAssessmentDraft,
  saveAssessmentDraft,
} from './assessmentDraft.ts';
import { ASSESSMENT_QUESTIONS, INITIAL_ANSWERS } from './assessmentData.ts';

function withMockSessionStorage(run: (store: Map<string, string>) => void): void {
  const store = new Map<string, string>();
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window: unknown }).window = {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  };
  try {
    run(store);
  } finally {
    if (previousWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window: unknown }).window = previousWindow;
    }
  }
}

test('sanitizeAssessmentDraft preserves valid completed answers and clamps step bounds', () => {
  const draft = sanitizeAssessmentDraft({
    stepIndex: 99,
    name: 'Khushi',
    email: 'khushi@example.test',
    consent: true,
    awaitingAuthSubmit: true,
    answers: {
      emotional_state: 4,
      stress_frequency: 2,
      sleep_quality: 5,
      energy_level: 3,
      concentration: 4,
      worry_anxiety: 2,
      emotional_expression: 4,
      social_support: 5,
      daily_impact: 2,
      duration: 'about_a_month',
      improvement_goal: 'More restful mornings',
      safety_check: 'safe',
    },
  });

  assert.ok(draft);
  assert.equal(draft.stepIndex, ASSESSMENT_QUESTIONS.length);
  assert.equal(draft.name, 'Khushi');
  assert.equal(draft.email, 'khushi@example.test');
  assert.equal(draft.consent, true);
  assert.equal(draft.awaitingAuthSubmit, true);
  assert.equal(draft.answers.emotional_state, 4);
  assert.equal(draft.answers.duration, 'about_a_month');
  assert.equal(draft.answers.improvement_goal, 'More restful mornings');
  assert.equal(draft.answers.safety_check, 'safe');
});

test('sanitizeAssessmentDraft rejects malformed or out-of-range fields safely', () => {
  assert.equal(sanitizeAssessmentDraft(null), null);
  assert.equal(sanitizeAssessmentDraft({ answers: [] }), null);

  const sanitized = sanitizeAssessmentDraft({
    stepIndex: -5,
    name: 'x'.repeat(250),
    email: 'y'.repeat(300),
    consent: 'yes',
    awaitingAuthSubmit: 1,
    answers: {
      emotional_state: 9,
      stress_frequency: 2.5,
      sleep_quality: '4',
      energy_level: 3,
      duration: 'invalid_duration',
      improvement_goal: 'g'.repeat(1500),
      safety_check: 'unknown_option',
    },
  });

  assert.ok(sanitized);
  assert.equal(sanitized.stepIndex, 0);
  assert.equal(sanitized.name.length, 100);
  assert.equal(sanitized.email.length, 160);
  assert.equal(sanitized.consent, false);
  assert.equal(sanitized.awaitingAuthSubmit, false);
  assert.equal(sanitized.answers.emotional_state, null);
  assert.equal(sanitized.answers.stress_frequency, null);
  assert.equal(sanitized.answers.sleep_quality, null);
  assert.equal(sanitized.answers.energy_level, 3);
  assert.equal(sanitized.answers.duration, '');
  assert.equal(sanitized.answers.improvement_goal.length, 1200);
  assert.equal(sanitized.answers.safety_check, '');
});

test('draft round-trips through sessionStorage for signed-out redirect and clears on reset/submit', () => {
  withMockSessionStorage((store) => {
    const emptyDraft = {
      stepIndex: 0,
      answers: { ...INITIAL_ANSWERS },
      name: '',
      email: '',
      consent: false,
      awaitingAuthSubmit: false,
    };
    assert.equal(hasAnyDraftContent(emptyDraft), false);
    saveAssessmentDraft(emptyDraft);
    assert.equal(store.has(ASSESSMENT_DRAFT_STORAGE_KEY), false);

    saveAssessmentDraft({
      stepIndex: ASSESSMENT_QUESTIONS.length,
      answers: {
        ...INITIAL_ANSWERS,
        emotional_state: 3,
        stress_frequency: 4,
        duration: 'about_a_month',
        improvement_goal: 'Evening walks',
        safety_check: 'safe',
      },
      name: 'Guest Tester',
      email: 'guest@example.test',
      consent: true,
      awaitingAuthSubmit: true,
    });

    const restored = loadAssessmentDraft();
    assert.ok(restored);
    assert.equal(restored.stepIndex, ASSESSMENT_QUESTIONS.length);
    assert.equal(restored.awaitingAuthSubmit, true);
    assert.equal(restored.answers.emotional_state, 3);
    assert.equal(restored.answers.stress_frequency, 4);
    assert.equal(restored.answers.duration, 'about_a_month');
    assert.equal(restored.answers.improvement_goal, 'Evening walks');
    assert.equal(restored.answers.safety_check, 'safe');
    assert.equal(restored.name, 'Guest Tester');
    assert.equal(restored.email, 'guest@example.test');
    assert.equal(restored.consent, true);

    clearAssessmentDraft();
    assert.equal(loadAssessmentDraft(), null);
  });
});
