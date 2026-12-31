import { useEffect, useState } from 'react';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { redirectToSignIn, useAuth } from '../../auth/AuthContext';
import { clearAssessmentDraft } from '../../lib/assessmentDraft';
import {
  ASSESSMENT_QUESTIONS,
  DURATION_LABELS,
  getScaleLabel,
  type AssessmentAnswers,
  type ReflectionReportSummary,
  type ScaleQuestionId,
} from '../../lib/assessmentData';

type AccountPageMode = 'profile' | 'assessments' | 'reports';

interface AssessmentHistoryItem {
  id: string;
  createdAt: string;
  answers: AssessmentAnswers;
}

interface ReportHistoryItem {
  id: string;
  createdAt: string;
  reflection: ReflectionReportSummary;
}

interface HistoryResponse {
  success?: boolean;
  assessments?: AssessmentHistoryItem[];
  reports?: ReportHistoryItem[];
  error?: string;
}

const answerLabels: Record<string, string> = {
  safe: 'Feeling safe',
  difficult_thoughts_safe: 'Difficult thoughts, but feeling safe',
  unsafe_or_self_harm: 'Would like immediate support',
};

function displayAnswer(
  id: string,
  value: number | string | null,
  type: string
): string {
  if (value === null || value === '') return 'Not provided';
  if (id === 'duration' && typeof value === 'string') return DURATION_LABELS[value] ?? value;
  if (id === 'safety_check' && typeof value === 'string') return answerLabels[value] ?? value;
  if (type === 'scale' && typeof value === 'number') {
    return `${value} · ${getScaleLabel(id as ScaleQuestionId, value)}`;
  }
  return String(value);
}

export function AccountPage({ mode }: { mode: AccountPageMode }) {
  const { user, signOut } = useAuth();
  const [assessments, setAssessments] = useState<AssessmentHistoryItem[]>([]);
  const [reports, setReports] = useState<ReportHistoryItem[]>([]);
  const [loading, setLoading] = useState(mode !== 'profile');
  const [error, setError] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  async function handleSignOut() {
    setSignOutError(null);
    try {
      await signOut();
      clearAssessmentDraft();
      window.location.assign('/');
    } catch {
      setSignOutError('Sign-out is temporarily unavailable. Please try again.');
    }
  }

  useEffect(() => {
    if (mode === 'profile') return;
    const controller = new AbortController();
    const endpoint = mode === 'assessments' ? '/api/assessments' : '/api/reports';

    void fetch(endpoint, { credentials: 'same-origin', signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json().catch(() => null)) as HistoryResponse | null;
        if (response.status === 401) {
          redirectToSignIn();
          return;
        }
        if (!response.ok || !result?.success) {
          setError(result?.error ?? 'Your account history is temporarily unavailable.');
          return;
        }
        if (mode === 'assessments') setAssessments(result.assessments ?? []);
        else setReports(result.reports ?? []);
      })
      .catch((caught: unknown) => {
        if (caught instanceof Error && caught.name === 'AbortError') return;
        setError('Your account history is temporarily unavailable. Please try again shortly.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [mode]);

  const heading =
    mode === 'profile'
      ? 'Your account'
      : mode === 'assessments'
        ? 'Your reflections'
        : 'Your reports';

  return (
    <main className="watercolor-paper-grain min-h-screen px-4 py-8 sm:px-6 sm:py-12">
      <section className="storybook-sheet relative mx-auto w-full max-w-3xl px-5 py-7 sm:px-9 sm:py-9">
        <a
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-[#4d5f39] hover:underline"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          MindScope home
        </a>
        <h1 className="font-editorial mt-6 text-3xl text-[#332b25]">{heading}</h1>

        {mode === 'profile' && user && (
          <div className="mt-5">
            <p className="text-sm leading-relaxed text-[#6b5d54]">
              Your reflections and on-page reports are private to your account.
            </p>
            <div className="mt-5 rounded-2xl border border-[#72815b]/20 bg-white/55 p-5">
              <p className="font-editorial text-xl text-[#332b25]">{user.name}</p>
              <p className="mt-1 break-all text-sm text-[#6b5d54]">{user.email}</p>
              <nav className="mt-5 flex flex-wrap gap-3" aria-label="Personal account records">
                <a href="/assessments" className="auth-secondary-button">
                  View assessments
                </a>
                <a href="/reports" className="auth-secondary-button">
                  View reports
                </a>
              </nav>
            </div>
            <button type="button" onClick={() => void handleSignOut()} className="auth-text-button mt-5">
              Sign out
            </button>
            {signOutError && (
              <p role="alert" className="mt-3 text-sm text-[#754845]">
                {signOutError}
              </p>
            )}
          </div>
        )}

        {mode !== 'profile' && loading && (
          <p role="status" className="mt-6 flex items-center gap-2 text-sm text-[#6b5d54]">
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading your private history…
          </p>
        )}
        {error && (
          <p role="alert" className="mt-6 rounded-xl bg-[#f8ece9] px-4 py-3 text-sm text-[#754845]">
            {error}
          </p>
        )}

        {mode === 'assessments' && !loading && !error && (
          <div className="mt-6 space-y-4">
            {assessments.length === 0 ? (
              <p className="text-sm text-[#6b5d54]">Your completed reflections will appear here.</p>
            ) : (
              assessments.map((assessment) => (
                <details
                  key={assessment.id}
                  className="rounded-2xl border border-[#72815b]/20 bg-white/55 p-4"
                >
                  <summary className="cursor-pointer font-medium text-[#332b25]">
                    Reflection · {new Date(assessment.createdAt).toLocaleDateString()}
                  </summary>
                  <dl className="mt-4 space-y-3">
                    {ASSESSMENT_QUESTIONS.map((question) => (
                      <div key={question.id}>
                        <dt className="text-xs font-semibold text-[#5c5047]">{question.prompt}</dt>
                        <dd className="mt-0.5 text-sm text-[#332b25]">
                          {displayAnswer(
                            question.id,
                            assessment.answers[question.id],
                            question.type
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ))
            )}
          </div>
        )}

        {mode === 'reports' && !loading && !error && (
          <div className="mt-6 space-y-4">
            {reports.length === 0 ? (
              <p className="text-sm text-[#6b5d54]">Your on-page report summaries will appear here.</p>
            ) : (
              reports.map((report) => (
                <article
                  key={report.id}
                  className="rounded-2xl border border-[#72815b]/20 bg-white/55 p-5"
                >
                  <h2 className="font-editorial text-lg text-[#332b25]">
                    Report · {new Date(report.createdAt).toLocaleDateString()}
                  </h2>
                  <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#4a4037]">
                    <p>{report.reflection.introduction}</p>
                    <p>{report.reflection.emotionalWellbeingSummary}</p>
                    <p>{report.reflection.stressAndEmotionalPatterns}</p>
                    <p>{report.reflection.sleepAndEnergyObservations}</p>
                    <p>{report.reflection.concentrationAndDailyLife}</p>
                    <p>{report.reflection.encouragingNextSteps}</p>
                    <div>
                      <h3 className="font-semibold">Strengths</h3>
                      <ul className="list-inside list-disc">
                        {report.reflection.strengths.map((item) => <li key={item}>{item}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h3 className="font-semibold">Gentle next steps</h3>
                      <ul className="list-inside list-disc">
                        {report.reflection.selfCareSuggestions.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <p className="text-xs text-[#6b5d54]">{report.reflection.disclaimer}</p>
                  </div>
                </article>
              ))
            )}
          </div>
        )}
      </section>
    </main>
  );
}
