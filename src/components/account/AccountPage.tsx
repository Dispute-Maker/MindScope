import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  LoaderCircle,
  LogOut,
  Settings,
} from 'lucide-react';
import {
  authNoticeMessage,
  navigateApp,
  redirectToSignIn,
  useAuth,
} from '../../auth/AuthContext';
import { clearAssessmentDraft } from '../../lib/assessmentDraft';
import {
  ASSESSMENT_QUESTIONS,
  DURATION_LABELS,
  getScaleLabel,
  type AssessmentAnswers,
  type ReflectionReportSummary,
  type ScaleQuestionId,
} from '../../lib/assessmentData';
import { UserAvatar } from '../auth/UserAvatar';

type AccountPageMode = 'profile' | 'settings' | 'assessments' | 'reports';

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

function accountMethodLabel(hasGoogleLinked?: boolean, hasPassword?: boolean): string {
  if (hasGoogleLinked && hasPassword) return 'Google and email & password';
  if (hasGoogleLinked) return 'Signed in with Google';
  if (hasPassword) return 'Email and password';
  return 'MindScope member';
}

export function AccountPage({ mode }: { mode: AccountPageMode }) {
  const { user, signOut, updateProfile } = useAuth();
  const [assessments, setAssessments] = useState<AssessmentHistoryItem[]>([]);
  const [reports, setReports] = useState<ReportHistoryItem[]>([]);
  const [loading, setLoading] = useState(mode === 'assessments' || mode === 'reports');
  const [error, setError] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const [displayName, setDisplayName] = useState(user?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [linkingGoogle, setLinkingGoogle] = useState(false);

  const authNotice = authNoticeMessage(new URLSearchParams(window.location.search).get('authNotice'));

  useEffect(() => {
    setDisplayName(user?.name ?? '');
  }, [user?.name]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
      clearAssessmentDraft();
      navigateApp('/', { replace: true });
    } catch {
      setSignOutError('Sign-out is temporarily unavailable. Please try again.');
    } finally {
      setSigningOut(false);
    }
  }

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingProfile) return;
    setNameError(null);
    setSaveMessage(null);
    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameError('Please enter your display name.');
      return;
    }
    if (trimmed.length > 100) {
      setNameError('Display name must be 100 characters or fewer.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile(trimmed);
      setSaveMessage('Your display name has been updated.');
    } catch (caught) {
      setNameError(
        caught instanceof Error ? caught.message : 'Could not update your profile right now.'
      );
    } finally {
      setSavingProfile(false);
    }
  }

  function handleLinkGoogle() {
    if (linkingGoogle) return;
    setLinkingGoogle(true);
    const query = new URLSearchParams({ intent: 'link', returnTo: '/settings' });
    window.location.assign(`/api/auth/google?${query.toString()}`);
  }

  useEffect(() => {
    if (mode !== 'assessments' && mode !== 'reports') {
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const endpoint = mode === 'assessments' ? '/api/assessments' : '/api/reports';

    void fetch(endpoint, { credentials: 'same-origin', signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json().catch(() => null)) as HistoryResponse | null;
        if (response.status === 401) {
          redirectToSignIn(undefined, 'session-expired');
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
      ? 'My Profile'
      : mode === 'settings'
        ? 'Account Settings'
        : mode === 'assessments'
          ? 'Your reflections'
          : 'Your reports';

  return (
    <main className="auth-page-backdrop watercolor-paper-grain min-h-[100svh] px-4 py-8 sm:px-6 sm:py-12">
      <section className="storybook-sheet relative mx-auto w-full max-w-3xl px-5 py-7 sm:px-9 sm:py-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href="/"
            onClick={(event) => {
              event.preventDefault();
              navigateApp('/');
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#4d5f39] hover:underline"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            MindScope home
          </a>

          <nav className="flex flex-wrap items-center gap-3 text-sm" aria-label="Account navigation">
            <a
              href="/profile"
              onClick={(event) => {
                event.preventDefault();
                navigateApp('/profile');
              }}
              className={`font-medium transition-colors hover:text-[#2f3d21] ${
                mode === 'profile' ? 'text-[#2f3d21] underline underline-offset-4' : 'text-[#6b5d54]'
              }`}
            >
              Profile
            </a>
            <a
              href="/settings"
              onClick={(event) => {
                event.preventDefault();
                navigateApp('/settings');
              }}
              className={`font-medium transition-colors hover:text-[#2f3d21] ${
                mode === 'settings' ? 'text-[#2f3d21] underline underline-offset-4' : 'text-[#6b5d54]'
              }`}
            >
              Settings
            </a>
          </nav>
        </div>

        <h1 className="font-editorial mt-6 text-3xl text-[#2c251f]">{heading}</h1>

        {authNotice && (
          <p
            role="status"
            className="mt-4 rounded-xl border border-[#d6b779]/55 bg-[#faf2dc]/85 px-4 py-3 text-sm text-[#67512e]"
          >
            {authNotice}
          </p>
        )}

        {mode === 'profile' && user && (
          <div className="mt-6">
            <div className="flex flex-col gap-5 rounded-2xl border border-[#72815b]/20 bg-white/55 p-6 sm:flex-row sm:items-center">
              <UserAvatar
                name={user.name}
                email={user.email}
                avatarUrl={user.avatarUrl}
                size="xl"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-editorial text-2xl text-[#2c251f]">{user.name}</p>
                <p className="mt-0.5 break-all text-sm text-[#6b5d54]">{user.email}</p>
                <p className="mt-2 text-xs text-[#7d7065]">
                  {accountMethodLabel(user.hasGoogleLinked, user.hasPassword)}
                </p>
              </div>
            </div>

            <nav className="mt-5 flex flex-wrap gap-3" aria-label="Personal account records">
              <a
                href="/assessments"
                onClick={(event) => {
                  event.preventDefault();
                  navigateApp('/assessments');
                }}
                className="auth-secondary-button"
              >
                <FileText size={16} aria-hidden="true" />
                <span>View reflections</span>
              </a>
              <a
                href="/reports"
                onClick={(event) => {
                  event.preventDefault();
                  navigateApp('/reports');
                }}
                className="auth-secondary-button"
              >
                <FileText size={16} aria-hidden="true" />
                <span>View reports</span>
              </a>
              <a
                href="/settings"
                onClick={(event) => {
                  event.preventDefault();
                  navigateApp('/settings');
                }}
                className="auth-secondary-button"
              >
                <Settings size={16} aria-hidden="true" />
                <span>Account Settings</span>
              </a>
            </nav>

            <div className="mt-7 border-t border-[#72604f]/15 pt-5">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="auth-text-button inline-flex cursor-pointer items-center gap-2"
              >
                {signingOut ? (
                  <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut size={16} aria-hidden="true" />
                )}
                <span>{signingOut ? 'Logging out…' : 'Log out'}</span>
              </button>
              {signOutError && (
                <p role="alert" className="mt-2 text-sm text-[#754845]">
                  {signOutError}
                </p>
              )}
            </div>
          </div>
        )}

        {mode === 'settings' && user && (
          <div className="mt-6 space-y-6">
            <form
              onSubmit={(event) => void handleProfileSave(event)}
              noValidate
              className="rounded-2xl border border-[#72815b]/20 bg-white/55 p-6"
            >
              <h2 className="font-editorial text-xl text-[#2c251f]">Display name</h2>
              <p className="mt-1 text-sm text-[#6b5d54]">
                This name appears in your account menu and profile.
              </p>

              <div className="mt-4 max-w-md">
                <label htmlFor="settings-display-name" className="auth-label">
                  Name
                </label>
                <input
                  id="settings-display-name"
                  type="text"
                  autoComplete="name"
                  disabled={savingProfile}
                  maxLength={100}
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    if (nameError) setNameError(null);
                    if (saveMessage) setSaveMessage(null);
                  }}
                  aria-invalid={Boolean(nameError)}
                  className={`auth-input ${nameError ? 'auth-input-error' : ''}`}
                />
                {nameError && (
                  <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs text-[#9c4c47]">
                    <AlertCircle size={14} aria-hidden="true" />
                    <span>{nameError}</span>
                  </p>
                )}
                {saveMessage && (
                  <p role="status" className="mt-2 flex items-center gap-1.5 text-xs text-[#3b5723]">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>{saveMessage}</span>
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={savingProfile || displayName.trim() === user.name}
                className="auth-primary-button mt-5 cursor-pointer"
              >
                {savingProfile ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <span>Save changes</span>
                )}
              </button>
            </form>

            <div className="rounded-2xl border border-[#72815b]/20 bg-white/55 p-6">
              <h2 className="font-editorial text-xl text-[#2c251f]">Sign-in methods</h2>
              <p className="mt-1 text-sm text-[#6b5d54]">{user.email}</p>
              <p className="mt-2 text-sm text-[#4a4037]">
                {accountMethodLabel(user.hasGoogleLinked, user.hasPassword)}
              </p>

              {!user.hasGoogleLinked && (
                <button
                  type="button"
                  disabled={linkingGoogle}
                  onClick={handleLinkGoogle}
                  className="auth-secondary-button mt-4 cursor-pointer"
                >
                  {linkingGoogle ? (
                    <>
                      <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                      <span>Connecting to Google…</span>
                    </>
                  ) : (
                    <span>Link Google account</span>
                  )}
                </button>
              )}
            </div>

            <div className="border-t border-[#72604f]/15 pt-5">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="auth-text-button inline-flex cursor-pointer items-center gap-2"
              >
                {signingOut ? (
                  <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut size={16} aria-hidden="true" />
                )}
                <span>{signingOut ? 'Logging out…' : 'Log out'}</span>
              </button>
              {signOutError && (
                <p role="alert" className="mt-2 text-sm text-[#754845]">
                  {signOutError}
                </p>
              )}
            </div>
          </div>
        )}

        {(mode === 'assessments' || mode === 'reports') && loading && (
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
