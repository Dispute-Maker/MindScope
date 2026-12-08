export type ScaleQuestionId =
  | 'emotional_state'
  | 'stress_frequency'
  | 'sleep_quality'
  | 'energy_level'
  | 'concentration'
  | 'worry_anxiety'
  | 'emotional_expression'
  | 'social_support'
  | 'daily_impact';

export type QuestionId =
  | ScaleQuestionId
  | 'duration'
  | 'improvement_goal'
  | 'safety_check';

export type SafetyOptionValue =
  | 'safe'
  | 'difficult_thoughts_safe'
  | 'unsafe_or_self_harm';

export interface ScaleOption {
  value: number;
  label: string;
  hint: string;
}

export interface ChoiceOption {
  value: string;
  label: string;
  description?: string;
}

export interface AssessmentQuestion {
  id: QuestionId;
  stepLabel: string;
  prompt: string;
  subtext: string;
  type: 'scale' | 'choice' | 'text' | 'safety';
  required: boolean;
  /** True when 1 = healthier/calmer and 5 = heavier/harder (e.g., stress, worry, daily impact). */
  reverseScored?: boolean;
  scaleOptions?: ScaleOption[];
  choiceOptions?: ChoiceOption[];
  placeholder?: string;
}

export const ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    id: 'emotional_state',
    stepLabel: 'Emotional weather',
    prompt: 'How have you been feeling emotionally lately?',
    subtext: 'Notice your general mood over the past little while, without judging it.',
    type: 'scale',
    required: true,
    scaleOptions: [
      { value: 1, label: 'Very heavy', hint: 'Often low or weighed down' },
      { value: 2, label: 'A bit unsettled', hint: 'More hard days than calm ones' },
      { value: 3, label: 'In between', hint: 'A mix of bright and cloudy moments' },
      { value: 4, label: 'Mostly steady', hint: 'Generally grounded and okay' },
      { value: 5, label: 'Warm and bright', hint: 'Feeling peaceful and uplifted' },
    ],
  },
  {
    id: 'stress_frequency',
    stepLabel: 'Stress & pace',
    prompt: 'How often have you felt stressed or overwhelmed?',
    subtext: 'Think about how frequently life has felt like a little too much at once.',
    type: 'scale',
    required: true,
    reverseScored: true,
    scaleOptions: [
      { value: 1, label: 'Rarely', hint: 'Almost never overwhelmed' },
      { value: 2, label: 'Occasionally', hint: 'Once in a while, easy to recover' },
      { value: 3, label: 'Sometimes', hint: 'A few times a week' },
      { value: 4, label: 'Often', hint: 'Most days feel stretched thin' },
      { value: 5, label: 'Nearly always', hint: 'Carrying constant pressure' },
    ],
  },
  {
    id: 'sleep_quality',
    stepLabel: 'Rest & sleep',
    prompt: 'How would you describe your sleep quality?',
    subtext: 'Consider both falling asleep and how rested you feel in the morning.',
    type: 'scale',
    required: true,
    scaleOptions: [
      { value: 1, label: 'Very restless', hint: 'Hard to sleep or waking tired' },
      { value: 2, label: 'Light & broken', hint: 'Often tossing or short on rest' },
      { value: 3, label: 'Mixed', hint: 'Some good nights, some restless' },
      { value: 4, label: 'Mostly restful', hint: 'Usually waking refreshed' },
      { value: 5, label: 'Deep & restorative', hint: 'Sleeping soundly and well' },
    ],
  },
  {
    id: 'energy_level',
    stepLabel: 'Daily vitality',
    prompt: 'How has your energy level been recently?',
    subtext: 'Notice how much gentle momentum you have for your usual days.',
    type: 'scale',
    required: true,
    scaleOptions: [
      { value: 1, label: 'Very depleted', hint: 'Running close to empty' },
      { value: 2, label: 'Low', hint: 'Tiring easily through the day' },
      { value: 3, label: 'Moderate', hint: 'Enough for essentials, dips later' },
      { value: 4, label: 'Steady', hint: 'Comfortable energy most days' },
      { value: 5, label: 'Vibrant', hint: 'Feeling lively and replenished' },
    ],
  },
  {
    id: 'concentration',
    stepLabel: 'Clarity & focus',
    prompt: 'How easily can you concentrate on everyday activities?',
    subtext: 'Reading, conversations, small tasks, or staying present with what you are doing.',
    type: 'scale',
    required: true,
    scaleOptions: [
      { value: 1, label: 'Very difficult', hint: 'Mind feels foggy or pulled away' },
      { value: 2, label: 'Often distracted', hint: 'Takes extra effort to stay on track' },
      { value: 3, label: 'Manageable', hint: 'Focused in stretches, drifts at times' },
      { value: 4, label: 'Fairly clear', hint: 'Can settle into tasks easily' },
      { value: 5, label: 'Clear & present', hint: 'Easy to engage deeply' },
    ],
  },
  {
    id: 'worry_anxiety',
    stepLabel: 'Quiet mind',
    prompt: 'How often do you experience excessive worry or anxiety?',
    subtext: 'Racing thoughts, restlessness, or anticipating the worst even in calm moments.',
    type: 'scale',
    required: true,
    reverseScored: true,
    scaleOptions: [
      { value: 1, label: 'Rarely', hint: 'Mind feels mostly at ease' },
      { value: 2, label: 'Occasionally', hint: 'Mild moments that pass quickly' },
      { value: 3, label: 'Sometimes', hint: 'Noticeable worry several times a week' },
      { value: 4, label: 'Frequently', hint: 'Hard to quiet racing thoughts' },
      { value: 5, label: 'Almost constantly', hint: 'Persistent tension or unease' },
    ],
  },
  {
    id: 'emotional_expression',
    stepLabel: 'Openness',
    prompt: 'How comfortable do you feel expressing your emotions?',
    subtext: 'Whether through words, writing, or sharing honestly with someone you trust.',
    type: 'scale',
    required: true,
    scaleOptions: [
      { value: 1, label: 'Very guarded', hint: 'Usually keep everything bottled inside' },
      { value: 2, label: 'Hesitant', hint: 'Hard to put feelings into words' },
      { value: 3, label: 'Sometimes open', hint: 'Depends on the feeling or moment' },
      { value: 4, label: 'Mostly comfortable', hint: 'Can share honestly when it matters' },
      { value: 5, label: 'Very open', hint: 'At ease naming and sharing feelings' },
    ],
  },
  {
    id: 'social_support',
    stepLabel: 'Connection',
    prompt: 'How supported do you feel by people around you?',
    subtext: 'Feeling understood, cared for, or knowing someone would listen if you reached out.',
    type: 'scale',
    required: true,
    scaleOptions: [
      { value: 1, label: 'Very alone', hint: 'Feeling disconnected right now' },
      { value: 2, label: 'A little isolated', hint: 'Wish I had more closeness' },
      { value: 3, label: 'Somewhat supported', hint: 'A few people, though not always close' },
      { value: 4, label: 'Well supported', hint: 'People I can lean on' },
      { value: 5, label: 'Deeply supported', hint: 'Surrounded by warmth and care' },
    ],
  },
  {
    id: 'daily_impact',
    stepLabel: 'Everyday rhythm',
    prompt: 'How much have your emotions affected your daily activities?',
    subtext: 'Work, studies, routines, hobbies, or simple everyday enjoyment.',
    type: 'scale',
    required: true,
    reverseScored: true,
    scaleOptions: [
      { value: 1, label: 'Not at all', hint: 'Daily life flows comfortably' },
      { value: 2, label: 'Slightly', hint: 'Small ripples, mostly manageable' },
      { value: 3, label: 'Moderately', hint: 'Some tasks feel noticeably harder' },
      { value: 4, label: 'Significantly', hint: 'Getting in the way of regular routines' },
      { value: 5, label: 'Deeply', hint: 'Making everyday life feel very hard' },
    ],
  },
  {
    id: 'duration',
    stepLabel: 'Timeline',
    prompt: 'How long have you been experiencing these feelings?',
    subtext: 'Choose whichever timeframe feels closest to your recent experience.',
    type: 'choice',
    required: true,
    choiceOptions: [
      { value: 'just_a_few_days', label: 'Just a few days', description: 'A very recent shift' },
      { value: 'one_to_two_weeks', label: 'About 1 to 2 weeks', description: 'Noticeable over the past fortnight' },
      { value: 'about_a_month', label: 'About a month', description: 'Lingering through recent weeks' },
      { value: 'several_months', label: 'Several months', description: 'Part of a longer season' },
      { value: 'more_than_six_months', label: 'Longer than 6 months', description: 'An ongoing pattern over time' },
      { value: 'steady_overall', label: 'I have been feeling mostly steady', description: 'Checking in for mindful reflection' },
    ],
  },
  {
    id: 'improvement_goal',
    stepLabel: 'Gentle intention',
    prompt: 'What is one thing you would like to improve in your life right now?',
    subtext: 'Optional — even a single honest sentence is plenty.',
    type: 'text',
    required: false,
    placeholder: 'For example: sleeping more peacefully, slowing down my evenings, or feeling less stretched thin...',
  },
  {
    id: 'safety_check',
    stepLabel: 'Your safety',
    prompt: 'Before we prepare your reflection, are you feeling safe right now?',
    subtext: 'This question is kept separate from your wellness reflection so we can offer immediate care if you need support right now.',
    type: 'safety',
    required: true,
    choiceOptions: [
      {
        value: 'safe',
        label: 'Yes, I feel safe right now',
        description: 'I am not experiencing thoughts of self-harm.',
      },
      {
        value: 'difficult_thoughts_safe',
        label: 'I have had some heavy thoughts lately, though I am safe right now',
        description: 'I would appreciate seeing supportive resources alongside my reflection.',
      },
      {
        value: 'unsafe_or_self_harm',
        label: 'I am currently feeling unsafe or having thoughts of self-harm',
        description: 'Please show me immediate, compassionate crisis support right away.',
      },
    ],
  },
];

export interface AssessmentAnswers {
  emotional_state: number | null;
  stress_frequency: number | null;
  sleep_quality: number | null;
  energy_level: number | null;
  concentration: number | null;
  worry_anxiety: number | null;
  emotional_expression: number | null;
  social_support: number | null;
  daily_impact: number | null;
  duration: string;
  improvement_goal: string;
  safety_check: SafetyOptionValue | '';
}

export interface AssessmentSubmissionInput {
  name: string;
  email: string;
  consent: boolean;
  answers: AssessmentAnswers;
}

export interface ReflectionReportSummary {
  introduction: string;
  emotionalWellbeingSummary: string;
  stressAndEmotionalPatterns: string;
  sleepAndEnergyObservations: string;
  concentrationAndDailyLife: string;
  strengths: string[];
  areasForAttention: string[];
  selfCareSuggestions: string[];
  encouragingNextSteps: string;
  disclaimer: string;
}

export const INITIAL_ANSWERS: AssessmentAnswers = {
  emotional_state: null,
  stress_frequency: null,
  sleep_quality: null,
  energy_level: null,
  concentration: null,
  worry_anxiety: null,
  emotional_expression: null,
  social_support: null,
  daily_impact: null,
  duration: '',
  improvement_goal: '',
  safety_check: '',
};

export const DURATION_LABELS: Record<string, string> = {
  just_a_few_days: 'Just a few days',
  one_to_two_weeks: 'About 1 to 2 weeks',
  about_a_month: 'About a month',
  several_months: 'Several months',
  more_than_six_months: 'Longer than 6 months',
  steady_overall: 'Feeling mostly steady overall',
};

export function getScaleLabel(id: ScaleQuestionId, value: number | null): string {
  if (!value) return '';
  const question = ASSESSMENT_QUESTIONS.find((q) => q.id === id);
  const option = question?.scaleOptions?.find((o) => o.value === value);
  return option ? `${option.label} (${value}/5)` : `${value}/5`;
}

/**
 * Builds a strictly grounded, non-diagnostic reflection strictly from the user's
 * actual submitted answers. Never invents traits or makes clinical claims.
 */
export function buildGroundedReflection(
  name: string,
  answers: AssessmentAnswers
): ReflectionReportSummary {
  const safeName = name.trim() || 'Friend';
  const mood = answers.emotional_state ?? 3;
  const stress = answers.stress_frequency ?? 3;
  const sleep = answers.sleep_quality ?? 3;
  const energy = answers.energy_level ?? 3;
  const focus = answers.concentration ?? 3;
  const worry = answers.worry_anxiety ?? 3;
  const expression = answers.emotional_expression ?? 3;
  const support = answers.social_support ?? 3;
  const impact = answers.daily_impact ?? 3;
  const durationLabel = DURATION_LABELS[answers.duration] || 'recent weeks';
  const goal = answers.improvement_goal.trim();

  // Compute gentle normalized wellness average purely for phrasing selection (never shown as medical score)
  const normalizedValues = [
    mood,
    6 - stress,
    sleep,
    energy,
    focus,
    6 - worry,
    expression,
    support,
    6 - impact,
  ];
  const avgComfort =
    normalizedValues.reduce((sum, v) => sum + v, 0) / normalizedValues.length;

  const introduction = `Dear ${safeName}, thank you for pausing beneath the flowering tree to check in with yourself. Taking even a few quiet minutes to notice how you are genuinely doing is a meaningful act of care.`;

  let emotionalWellbeingSummary = '';
  if (avgComfort >= 3.8) {
    emotionalWellbeingSummary = `Your responses point to a relatively grounded season overall, with your emotional mood described as "${getScaleLabel('emotional_state', mood)}" and your recent timeframe noted as "${durationLabel.toLowerCase()}."`;
  } else if (avgComfort >= 2.7) {
    emotionalWellbeingSummary = `Your responses describe a mixed, human season—some areas feel manageable while others are asking for gentler pacing. You described your recent mood as "${getScaleLabel('emotional_state', mood)}" over "${durationLabel.toLowerCase()}."`;
  } else {
    emotionalWellbeingSummary = `You have been carrying quite a lot lately. You shared that your emotional mood has felt "${getScaleLabel('emotional_state', mood)}" over "${durationLabel.toLowerCase()}," and it makes complete sense to feel stretched when several areas feel heavy at once.`;
  }

  let stressAndEmotionalPatterns = '';
  if (stress >= 4 || worry >= 4) {
    stressAndEmotionalPatterns = `You noted noticeable pressure in your nervous system, rating stress as "${getScaleLabel('stress_frequency', stress)}" and worry as "${getScaleLabel('worry_anxiety', worry)}." When stress and worry stay elevated together, your mind works overtime trying to anticipate what comes next.`;
  } else if (stress <= 2 && worry <= 2) {
    stressAndEmotionalPatterns = `You shared that stress ("${getScaleLabel('stress_frequency', stress)}") and worry ("${getScaleLabel('worry_anxiety', worry)}") have stayed relatively light recently, leaving room for steadier emotional balance.`;
  } else {
    stressAndEmotionalPatterns = `Stress ("${getScaleLabel('stress_frequency', stress)}") and worry ("${getScaleLabel('worry_anxiety', worry)}") appear to ebb and flow for you—present at times, yet not always overwhelming.`;
  }

  let sleepAndEnergyObservations = '';
  if (sleep <= 2 && energy <= 2) {
    sleepAndEnergyObservations = `Both sleep ("${getScaleLabel('sleep_quality', sleep)}") and daily energy ("${getScaleLabel('energy_level', energy)}") were rated on the lower side. When rest is disrupted, even small daily decisions naturally require more effort.`;
  } else if (sleep >= 4 && energy >= 4) {
    sleepAndEnergyObservations = `Restorative sleep ("${getScaleLabel('sleep_quality', sleep)}") and steady vitality ("${getScaleLabel('energy_level', energy)}") stand out as meaningful anchors supporting your day-to-day rhythm.`;
  } else {
    sleepAndEnergyObservations = `You described sleep as "${getScaleLabel('sleep_quality', sleep)}" and energy as "${getScaleLabel('energy_level', energy)}." Paying gentle attention to evening wind-down cues can help bridge any gap between rest and daytime energy.`;
  }

  let concentrationAndDailyLife = '';
  if (focus <= 2 || impact >= 4) {
    concentrationAndDailyLife = `With concentration rated "${getScaleLabel('concentration', focus)}" and emotional impact on everyday life rated "${getScaleLabel('daily_impact', impact)}," your emotions are noticeably coloring your daily routine right now. Breaking tasks into smaller, kinder steps can soften that friction.`;
  } else {
    concentrationAndDailyLife = `You shared that concentration feels "${getScaleLabel('concentration', focus)}" and emotions have affected daily activities at "${getScaleLabel('daily_impact', impact)}." Protecting pockets of unhurried focus can help keep this rhythm steady.`;
  }

  const strengths: string[] = [];
  if (mood >= 4) strengths.push('A warm, steady emotional baseline that you can continue to nurture.');
  if (stress <= 2) strengths.push('A sustainable relationship with everyday stress and pressure.');
  if (sleep >= 4) strengths.push('Restorative sleep habits that support both clarity and resilience.');
  if (energy >= 4) strengths.push('Healthy recent energy levels to carry into the things you care about.');
  if (focus >= 4) strengths.push('Clear focus and presence during everyday activities.');
  if (worry <= 2) strengths.push('A relatively calm mind with space between passing thoughts.');
  if (expression >= 4) strengths.push('Comfort expressing your feelings honestly rather than bottling them up.');
  if (support >= 4) strengths.push('A meaningful sense of support from people in your life.');
  if (impact <= 2) strengths.push('Ability to stay engaged with your regular everyday routines.');
  if (strengths.length === 0) {
    strengths.push('Honest self-awareness—pausing to name how you truly feel is a quiet strength in itself.');
    strengths.push('Willingness to slow down and give yourself a moment of care.');
  }

  const areasForAttention: string[] = [];
  if (mood <= 2) areasForAttention.push('Your emotional mood has felt heavy lately and deserves extra gentleness.');
  if (stress >= 4) areasForAttention.push('Frequent feelings of stress or overwhelm may be signaling a need to lighten your load where possible.');
  if (sleep <= 2) areasForAttention.push('Restless or light sleep may be quietly draining your emotional reserves.');
  if (energy <= 2) areasForAttention.push('Low energy suggests your body and mind may be asking for deeper pauses.');
  if (focus <= 2) areasForAttention.push('Difficulty concentrating can be a natural companion to mental fatigue or worry.');
  if (worry >= 4) areasForAttention.push('Recurring worry or anxiety may benefit from grounding practices or talking things through aloud.');
  if (expression <= 2) areasForAttention.push('Keeping emotions guarded can feel heavy over time—small private outlets like brief journaling can help.');
  if (support <= 2) areasForAttention.push('Feeling under-supported can make hard weeks feel longer; even one low-pressure check-in with someone kind can ease isolation.');
  if (impact >= 4) areasForAttention.push('Emotions have been noticeably affecting daily routines, which is a gentle cue to simplify expectations.');
  if (areasForAttention.length === 0) {
    areasForAttention.push('Maintaining small restorative pauses even during steadier seasons helps protect long-term balance.');
  }

  const selfCareSuggestions: string[] = [];
  if (stress >= 3 || worry >= 3) {
    selfCareSuggestions.push('Return to 3 slow rounds of 4-3-5 breathing (inhale 4, hold 3, exhale 5) whenever your shoulders tighten or thoughts speed up.');
  }
  if (sleep <= 3 || energy <= 3) {
    selfCareSuggestions.push('Try a soft 20-minute screen-free transition before bed—dim light, warm tea, or quiet reading—to signal safety to your nervous system.');
  }
  if (expression <= 3) {
    selfCareSuggestions.push('Spend two unedited minutes writing down three honest words for how today felt, with no need to solve them.');
  }
  if (support <= 3) {
    selfCareSuggestions.push('Consider sending one simple message to a friend or family member you feel comfortable around, just to share a small moment of connection.');
  }
  if (focus <= 3 || impact >= 3) {
    selfCareSuggestions.push('Choose just one gentle priority for the morning and allow smaller tasks to wait without guilt.');
  }
  if (selfCareSuggestions.length < 3) {
    selfCareSuggestions.push('Take a short unhurried walk outdoors without headphones, noticing three natural details—light, breeze, or leaves.');
  }

  const goalClause = goal
    ? ` You mentioned wanting to focus on: "${goal}". Consider taking one tiny, kind step toward that this week rather than trying to change everything overnight.`
    : ' Consider choosing one small, nourishing habit this week—not as another chore, but as a kindness to yourself.';

  const encouragingNextSteps = `Remember that wellbeing is not a test to pass; it shifts like countryside weather.${goalClause} If heavy feelings have lasted for several weeks or feel difficult to carry alone, speaking with a qualified counselor, therapist, or healthcare professional can offer warm, personalized support.`;

  const disclaimer =
    'MindScope is a self-reflection and wellness experience, not a medical or diagnostic service. This reflection summarizes the answers you shared for personal insight only and does not diagnose any condition or replace professional mental healthcare.';

  return {
    introduction,
    emotionalWellbeingSummary,
    stressAndEmotionalPatterns,
    sleepAndEnergyObservations,
    concentrationAndDailyLife,
    strengths,
    areasForAttention,
    selfCareSuggestions,
    encouragingNextSteps,
    disclaimer,
  };
}

export interface WebsiteReflectionSnapshot {
  currentWellbeing: string;
  goingWell: string;
  gentleNextStep: string;
  disclaimer: string;
}

export const WEBSITE_REFLECTION_DISCLAIMER =
  'MindScope is a self-reflection and wellness experience, not a medical or diagnostic service. This brief summary reflects the answers you shared for personal insight only and does not diagnose any condition or replace professional mental healthcare.';

function getScaleOptionShortLabel(id: ScaleQuestionId, value: number | null): string | null {
  if (value === null || value < 1 || value > 5) return null;
  const question = ASSESSMENT_QUESTIONS.find((q) => q.id === id);
  const option = question?.scaleOptions?.find((o) => o.value === value);
  return option ? option.label.toLowerCase() : null;
}

/**
 * Builds a concise 3-card on-site snapshot strictly from the user's actual submitted
 * answers (no repeated observations, no invented positives, no clinical labels).
 * The full detailed reflection continues to be delivered separately via email.
 */
export function buildWebsiteSnapshot(
  answers: AssessmentAnswers
): WebsiteReflectionSnapshot {
  const mood = answers.emotional_state;
  const stress = answers.stress_frequency;
  const sleep = answers.sleep_quality;
  const energy = answers.energy_level;
  const focus = answers.concentration;
  const worry = answers.worry_anxiety;
  const expression = answers.emotional_expression;
  const support = answers.social_support;
  const impact = answers.daily_impact;
  const durationLabel = answers.duration ? DURATION_LABELS[answers.duration] : '';
  const goal = answers.improvement_goal.trim();

  // Compute normalized comfort ONLY from actually provided answers (never fabricate defaults)
  const normalizedEntries: Array<{ key: ScaleQuestionId; score: number }> = [];
  if (mood !== null) normalizedEntries.push({ key: 'emotional_state', score: mood });
  if (stress !== null) normalizedEntries.push({ key: 'stress_frequency', score: 6 - stress });
  if (sleep !== null) normalizedEntries.push({ key: 'sleep_quality', score: sleep });
  if (energy !== null) normalizedEntries.push({ key: 'energy_level', score: energy });
  if (focus !== null) normalizedEntries.push({ key: 'concentration', score: focus });
  if (worry !== null) normalizedEntries.push({ key: 'worry_anxiety', score: 6 - worry });
  if (expression !== null) normalizedEntries.push({ key: 'emotional_expression', score: expression });
  if (support !== null) normalizedEntries.push({ key: 'social_support', score: support });
  if (impact !== null) normalizedEntries.push({ key: 'daily_impact', score: 6 - impact });

  const avgComfort =
    normalizedEntries.length > 0
      ? normalizedEntries.reduce((sum, item) => sum + item.score, 0) / normalizedEntries.length
      : null;

  // CARD 1 — Your Current Well-being (1–2 brief sentences)
  const moodWord = getScaleOptionShortLabel('emotional_state', mood);
  const durationPhrase =
    durationLabel && answers.duration !== 'steady_overall'
      ? ` over ${durationLabel.toLowerCase()}`
      : '';

  let currentWellbeing =
    'Thank you for taking a quiet moment to check in honestly with how you are feeling today.';

  if (avgComfort !== null) {
    if (avgComfort >= 3.8) {
      const moodPart = moodWord
        ? `describing your mood as "${moodWord}"${durationPhrase}`
        : durationLabel
          ? `reflecting on ${durationLabel.toLowerCase()}`
          : 'with a calm emotional baseline';
      currentWellbeing = `You appear to be in a fairly steady season overall, ${moodPart}.`;
      if ((stress !== null && stress >= 4) || (worry !== null && worry >= 4)) {
        currentWellbeing += ' Even so, pockets of stress or worry have been asking for gentler pacing.';
      } else if ((sleep !== null && sleep <= 2) || (energy !== null && energy <= 2)) {
        currentWellbeing += ' Protecting a little extra rest could help keep this steadiness replenished.';
      }
    } else if (avgComfort >= 2.7) {
      currentWellbeing =
        'Your check-in reflects a mixed season, where some parts of your week feel manageable while others feel stretched.';
      if (moodWord) {
        currentWellbeing += ` You described your recent mood as "${moodWord}"${durationPhrase}.`;
      } else if (durationPhrase) {
        currentWellbeing += ` These feelings have been present${durationPhrase}.`;
      }
    } else {
      const moodClause = moodWord
        ? `, describing your mood as "${moodWord}"${durationPhrase}`
        : durationPhrase;
      currentWellbeing = `You have been carrying quite a lot lately${moodClause}. When several areas feel heavy at once, everyday routines naturally take more energy.`;
    }
  }

  // CARD 2 — Something Going Well (ONE genuine positive strictly backed by real answers)
  const positiveMessages: Record<ScaleQuestionId, string> = {
    social_support:
      'You feel genuinely supported by people around you, which is a warm anchor to lean on.',
    emotional_state:
      'Your recent emotional baseline feels grounded, giving you a steady foundation to build on.',
    sleep_quality:
      'Your sleep has been mostly restful lately, quietly supporting your clarity and resilience.',
    energy_level:
      'You have steady recent energy helping carry you through your everyday rhythm.',
    concentration:
      'Your focus feels clear and present, making it easier to settle into everyday moments.',
    emotional_expression:
      'You feel comfortable expressing your emotions honestly rather than keeping them bottled up.',
    stress_frequency:
      'Everyday stress has stayed relatively light lately, leaving welcome breathing room in your week.',
    worry_anxiety:
      'Your mind has felt mostly at ease, with helpful space between passing worries.',
    daily_impact:
      'Your daily routines have stayed fairly steady, showing quiet resilience day to day.',
  };

  const positivePriority: ScaleQuestionId[] = [
    'social_support',
    'sleep_quality',
    'emotional_expression',
    'concentration',
    'energy_level',
    'stress_frequency',
    'worry_anxiety',
    'daily_impact',
    'emotional_state',
  ];

  // Pick the highest genuinely positive answer (score 5 first, then score 4)
  const strongPositives = normalizedEntries
    .filter((entry) => entry.score >= 4)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return positivePriority.indexOf(a.key) - positivePriority.indexOf(b.key);
    });

  let goingWell = '';
  if (strongPositives.length > 0) {
    goingWell = positiveMessages[strongPositives[0].key];
  } else {
    // Only if no 4–5 strengths exist, look honestly for a steady moderate anchor (score === 3)
    const moderateMessages: Partial<Record<ScaleQuestionId, string>> = {
      social_support:
        'You have some supportive connection around you—a gentle reminder that you do not have to carry everything alone.',
      daily_impact:
        'Even through a heavier stretch, you are still keeping parts of your daily routine moving forward.',
      emotional_expression:
        'You are able to open up about your feelings in moments when it matters, which helps ease emotional weight.',
      concentration:
        'You are still finding workable stretches of focus despite everything on your mind.',
      sleep_quality:
        'You still have some restful nights in the mix to help restore your balance.',
      energy_level:
        'You still have enough steady momentum for your essentials as you pace your days.',
    };

    const moderateAnchor = positivePriority.find((key) =>
      normalizedEntries.some((entry) => entry.key === key && entry.score === 3 && moderateMessages[key])
    );

    if (moderateAnchor && moderateMessages[moderateAnchor]) {
      goingWell = moderateMessages[moderateAnchor]!;
    } else {
      goingWell =
        'Even in a heavy stretch, you paused to check in honestly with yourself—naming what you feel is a meaningful act of care.';
    }
  }

  // CARD 3 — One Gentle Next Step (ONE practical suggestion from goal or top need area)
  let gentleNextStep =
    'Protect one unhurried ten-minute pause this week—perhaps a quiet walk without screens—to keep your balance nourished.';

  if (goal.length > 0) {
    const compactGoal =
      goal.length > 105 ? `${goal.slice(0, 102).trimEnd()}…` : goal;
    gentleNextStep = `You mentioned wanting to focus on "${compactGoal}". Pick one tiny, five-minute step toward it this week rather than trying to change everything at once.`;
  } else {
    const carePriority: ScaleQuestionId[] = [
      'stress_frequency',
      'worry_anxiety',
      'sleep_quality',
      'energy_level',
      'daily_impact',
      'concentration',
      'social_support',
      'emotional_expression',
      'emotional_state',
    ];

    const careSuggestions: Record<ScaleQuestionId, string> = {
      stress_frequency:
        'Try three slow rounds of guided breathing whenever your shoulders tighten to help soften everyday pressure.',
      worry_anxiety:
        'When thoughts start racing, pause for three slow breaths and gently name three calm things you can see around you.',
      sleep_quality:
        'Try a quiet 20-minute screen-free wind-down tonight—dim light, warm tea, or calm reading—to invite deeper rest.',
      energy_level:
        'Give yourself permission for one unhurried 10-minute pause today with no tasks or screens so your energy can replenish.',
      daily_impact:
        'Choose just one gentle priority for tomorrow morning and let smaller tasks wait without guilt.',
      concentration:
        'Break your next task into one small 10-minute step so your mind does not have to hold everything at once.',
      social_support:
        'Consider sending one simple, low-pressure message to someone kind just to share a small moment of connection.',
      emotional_expression:
        'Spend two private minutes jotting down three honest words for how today felt, with no need to solve them.',
      emotional_state:
        'Keep your pace extra gentle today, and consider talking things through with someone you trust if heavy days keep lingering.',
    };

    const strainedAreas = normalizedEntries
      .filter((entry) => entry.score <= 3)
      .sort((a, b) => {
        if (a.score !== b.score) return a.score - b.score;
        return carePriority.indexOf(a.key) - carePriority.indexOf(b.key);
      });

    if (strainedAreas.length > 0) {
      gentleNextStep = careSuggestions[strainedAreas[0].key];
    }
  }

  return {
    currentWellbeing,
    goingWell,
    gentleNextStep,
    disclaimer: WEBSITE_REFLECTION_DISCLAIMER,
  };
}

