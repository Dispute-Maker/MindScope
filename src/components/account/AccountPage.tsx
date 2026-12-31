import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  Leaf,
  LoaderCircle,
  LogOut,
  Mail,
  Settings,
  ShieldCheck,
  User,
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
import { StorybookSprigDivider } from '../storybook/NatureElements';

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

function SubtleLeafCorner({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 96"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
    >
      <path
        d="M12 88 C36 62, 66 36, 108 16"
        stroke="rgba(94, 111, 73, 0.28)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M34 65 C30 46, 40 31, 56 26 C55 44, 46 58, 34 65 Z"
        fill="rgba(158, 173, 125, 0.2)"
        stroke="rgba(94, 111, 73, 0.26)"
        strokeWidth="1.1"
      />
      <path
        d="M61 45 C68 28, 84 20, 99 22 C90 38, 76 47, 61 45 Z"
        fill="rgba(158, 173, 125, 0.16)"
        stroke="rgba(94, 111, 73, 0.24)"
        strokeWidth="1.1"
      />
      <path
        d="M44 63 C62 60, 79 65, 92 75 C73 79, 55 75, 44 63 Z"
        fill="rgba(232, 195, 190, 0.24)"
        stroke="rgba(156, 91, 87, 0.22)"
        strokeWidth="1.05"
      />
    </svg>
  );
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
  const [artworkFailed, setArtworkFailed] = useState(false);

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

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'friend';
  const heading =
    mode === 'profile'
      ? `Welcome, ${firstName}`
      : mode === 'settings'
        ? 'Account Settings'
        : mode === 'assessments'
          ? 'Your reflections'
          : 'Your reports';

  return (
    <main className="auth-page-backdrop watercolor-paper-grain min-h-[100svh] px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-3xl">
        {/* Clean top return bar & section switcher */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 px-1">
          <a
            href="/"
            onClick={(event) => {
              event.preventDefault();
              navigateApp('/');
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 text-sm font-medium text-[#4d5f39] transition-colors hover:text-[#2f3d21]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to MindScope</span>
          </a>

          <nav
            className="flex items-center gap-1 rounded-xl border border-[#72604f]/15 bg-[#fbf8f1]/80 p-1 shadow-[0_1px_3px_rgba(62,50,40,0.06)]"
            aria-label="Account navigation"
          >
            <a
              href="/profile"
              onClick={(event) => {
                event.preventDefault();
                navigateApp('/profile');
              }}
              className={`min-h-[34px] rounded-lg px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                mode === 'profile'
                  ? 'bg-[#e6eed8] text-[#2f3d21]'
                  : 'text-[#6b5d54] hover:text-[#2f3d21]'
              }`}
            >
              My Profile
            </a>
            <a
              href="/settings"
              onClick={(event) => {
                event.preventDefault();
                navigateApp('/settings');
              }}
              className={`min-h-[34px] rounded-lg px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                mode === 'settings'
                  ? 'bg-[#e6eed8] text-[#2f3d21]'
                  : 'text-[#6b5d54] hover:text-[#2f3d21]'
              }`}
            >
              Settings
            </a>
          </nav>
        </div>

        {authNotice && (
          <p
            role="status"
            className="mb-5 rounded-2xl border border-[#d6b779]/55 bg-[#faf2dc]/90 px-4 py-3 text-sm text-[#67512e]"
          >
            {authNotice}
          </p>
        )}

        {/* ================================================================
            MY PROFILE — warm, personal watercolor profile layout
            ================================================================ */}
        {mode === 'profile' && user && (
          <div className="space-y-6">
            <section className="storybook-sheet relative overflow-hidden p-6 sm:p-9">
              <SubtleLeafCorner className="absolute -top-2 -right-3 h-24 w-32 opacity-75 sm:h-28 sm:w-36" />

              <div className="relative flex flex-col items-center gap-5 text-center sm:flex-row sm:items-center sm:gap-7 sm:text-left">
                <div className="relative shrink-0">
                  <div
                    aria-hidden="true"
                    className="absolute -inset-2 rounded-full bg-gradient-to-br from-[#dce6cb]/70 via-[#f6eedb]/65 to-[#f1d9d3]/65 blur-[2px]"
                  />
                  <UserAvatar
                    name={user.name}
                    email={user.email}
                    avatarUrl={user.avatarUrl}
                    size="2xl"
                    className="relative border-2 border-[#fbf9f4] ring-1 ring-[#5e6f49]/35"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="font-handwritten text-xl text-[#5e6f49]">Your quiet corner</p>
                  <h1 className="font-editorial mt-0.5 text-[28px] leading-tight text-[#2c251f] sm:text-[34px]">
                    {user.name}
                  </h1>
                  <div className="mt-2 flex flex-col items-center gap-1 text-sm text-[#6b5d54] sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                    <span className="break-all">{user.email}</span>
                    <span aria-hidden="true" className="hidden text-[#9a8b7d] sm:inline">
                      ·
                    </span>
                    <span className="text-[#5a6946]">
                      {accountMethodLabel(user.hasGoogleLinked, user.hasPassword)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-7 flex justify-center sm:justify-start" aria-hidden="true">
                <StorybookSprigDivider className="h-5 w-44 opacity-70 sm:w-56" />
              </div>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#5c5047]">
                Your reflections, saved reports, and companion conversations stay private to your account. Take things at your own gentle pace whenever you return.
              </p>
            </section>

            {/* Personal reflection & settings cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              <a
                href="/assessments"
                onClick={(event) => {
                  event.preventDefault();
                  navigateApp('/assessments');
                }}
                className="group flex flex-col justify-between rounded-[22px] border border-[#72815b]/22 bg-gradient-to-br from-[#fbf9f3]/95 via-[#f4f6ee]/92 to-[#edf2e3]/88 p-6 shadow-[0_6px_18px_-14px_rgba(62,50,40,0.2)] transition-transform duration-150 ease-out hover:-translate-y-0.5"
              >
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#e4ecd6] text-[#4d5f39]">
                    <BookOpen size={19} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <h2 className="font-editorial mt-4 text-xl text-[#2c251f]">Your reflections</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#6b5d54]">
                    Revisit the answers from your past MindScope reflection check-ins.
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#4d5f39]">
                  <span>View reflections</span>
                  <ArrowRight
                    size={15}
                    className="transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </a>

              <a
                href="/reports"
                onClick={(event) => {
                  event.preventDefault();
                  navigateApp('/reports');
                }}
                className="group flex flex-col justify-between rounded-[22px] border border-[#c78681]/24 bg-gradient-to-br from-[#fcf9f4]/95 via-[#f9f1ed]/92 to-[#f6e8e3]/88 p-6 shadow-[0_6px_18px_-14px_rgba(62,50,40,0.2)] transition-transform duration-150 ease-out hover:-translate-y-0.5"
              >
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#f3dfd9] text-[#8b4f4a]">
                    <FileText size={19} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <h2 className="font-editorial mt-4 text-xl text-[#2c251f]">Your reports</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#6b5d54]">
                    Read your personalized non-diagnostic wellness summaries anytime.
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#8b4f4a]">
                  <span>View reports</span>
                  <ArrowRight
                    size={15}
                    className="transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#72604f]/15 bg-[#fbf8f1]/82 px-5 py-4">
              <a
                href="/settings"
                onClick={(event) => {
                  event.preventDefault();
                  navigateApp('/settings');
                }}
                className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#4d5f39] hover:text-[#2f3d21]"
              >
                <Settings size={16} aria-hidden="true" />
                <span>Manage Account Settings</span>
              </a>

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
            </div>
            {signOutError && (
              <p role="alert" className="text-sm text-[#754845]">
                {signOutError}
              </p>
            )}
          </div>
        )}

        {/* ================================================================
            ACCOUNT SETTINGS — separate cards + storybook About MindScope
            ================================================================ */}
        {mode === 'settings' && user && (
          <div className="space-y-6">
            <header className="px-1">
              <h1 className="font-editorial text-[30px] leading-tight text-[#2c251f] sm:text-[34px]">
                {heading}
              </h1>
              <p className="mt-1.5 text-sm text-[#6b5d54]">
                Manage your personal details, sign-in options, and learn more about MindScope.
              </p>
            </header>

            {/* Card 1: Personal information */}
            <section
              aria-labelledby="settings-personal-heading"
              className="storybook-sheet relative overflow-hidden p-6 sm:p-8"
            >
              <SubtleLeafCorner className="absolute -top-3 -right-4 h-20 w-28 opacity-55" />
              <div className="relative">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e7eedb] text-[#4d5f39]">
                    <User size={19} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <div>
                    <h2
                      id="settings-personal-heading"
                      className="font-editorial text-xl text-[#2c251f]"
                    >
                      Personal information
                    </h2>
                    <p className="text-sm text-[#6b5d54]">
                      Update how your name appears in MindScope.
                    </p>
                  </div>
                </div>

                <form onSubmit={(event) => void handleProfileSave(event)} noValidate className="mt-6">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="settings-display-name" className="auth-label">
                        Display name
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
                    </div>

                    <div>
                      <label htmlFor="settings-email" className="auth-label">
                        Email address
                      </label>
                      <input
                        id="settings-email"
                        type="email"
                        value={user.email}
                        disabled
                        readOnly
                        className="auth-input"
                      />
                    </div>
                  </div>

                  {nameError && (
                    <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs text-[#9c4c47]">
                      <AlertCircle size={14} aria-hidden="true" />
                      <span>{nameError}</span>
                    </p>
                  )}
                  {saveMessage && (
                    <p role="status" className="mt-3 flex items-center gap-1.5 text-xs text-[#3b5723]">
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>{saveMessage}</span>
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={savingProfile || displayName.trim() === user.name}
                      className="auth-primary-button cursor-pointer"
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
                  </div>
                </form>
              </div>
            </section>

            {/* Card 2: Connected Google account */}
            <section
              aria-labelledby="settings-google-heading"
              className="storybook-sheet p-6 sm:p-8"
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f1ebdc] text-[#5c5047]">
                    <ShieldCheck size={19} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <div>
                    <h2
                      id="settings-google-heading"
                      className="font-editorial text-xl text-[#2c251f]"
                    >
                      Connected Google account
                    </h2>
                    <p className="mt-1 text-sm text-[#6b5d54]">
                      {user.hasGoogleLinked
                        ? `Linked to ${user.email}. Your Google profile picture refreshes automatically when you sign in.`
                        : 'Link your Google account for quick, password-free sign-in and automatic profile picture sync.'}
                    </p>
                    <p className="mt-2 text-xs font-medium text-[#5a6946]">
                      {accountMethodLabel(user.hasGoogleLinked, user.hasPassword)}
                    </p>
                  </div>
                </div>

                {user.hasGoogleLinked ? (
                  <div className="flex shrink-0 items-center gap-2 text-sm font-medium text-[#3b5723]">
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Connected</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={linkingGoogle}
                    onClick={handleLinkGoogle}
                    className="auth-google-button w-full shrink-0 cursor-pointer sm:w-auto sm:px-5"
                  >
                    {linkingGoogle ? (
                      <>
                        <LoaderCircle size={16} className="animate-spin text-[#5e6f49]" aria-hidden="true" />
                        <span>Connecting…</span>
                      </>
                    ) : (
                      <>
                        <svg aria-hidden="true" viewBox="0 0 48 48" className="h-4 w-4 shrink-0">
                          <path fill="#4285F4" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.148 5.851l6.508 5.04C41.502 34.648 44 29.702 44 24c0-1.341-.138-2.65-.389-3.917Z" />
                          <path fill="#34A853" d="M24 44c5.4 0 9.92-1.79 13.227-4.85l-6.508-5.04c-1.79 1.2-4.08 1.92-6.719 1.92-5.17 0-9.56-3.49-11.13-8.19l-6.69 5.16C9.44 39.6 16.2 44 24 44Z" />
                          <path fill="#FBBC05" d="M12.87 27.84a12.08 12.08 0 0 1 0-7.68l-6.69-5.16a20 20 0 0 0 0 18l6.69-5.16Z" />
                          <path fill="#EA4335" d="M24 12.08c2.94 0 5.58 1.01 7.66 3l5.73-5.73C33.92 6.02 29.4 4 24 4 16.2 4 9.44 8.4 6.18 15l6.69 5.16c1.57-4.7 5.96-8.08 11.13-8.08Z" />
                        </svg>
                        <span>Link Google account</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </section>

            {/* Card 3: About MindScope — storybook note from Khushi & Sheru */}
            <section
              aria-labelledby="settings-about-heading"
              className="storybook-sheet relative overflow-hidden p-6 sm:p-8"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#eef4e5]/70 via-[#fbf8f1]/40 to-[#f7e7e1]/65"
              />
              <SubtleLeafCorner className="absolute -bottom-3 -left-3 h-24 w-32 rotate-180 opacity-50" />

              <div className="relative grid items-center gap-7 md:grid-cols-12">
                <div className="order-2 md:order-1 md:col-span-7">
                  <p className="font-handwritten text-xl text-[#5e6f49]">About MindScope</p>
                  <h2
                    id="settings-about-heading"
                    className="font-editorial mt-1 text-2xl leading-snug text-[#2c251f] sm:text-[26px]"
                  >
                    A little note from Khushi 🌿
                  </h2>

                  <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#4b4139]">
                    <p>
                      “Hi! I’m Khushi, and this is my little corner of the internet.
                    </p>
                    <p>
                      MindScope was created to give you a gentle space to pause, understand your thoughts and reflect on how you feel.
                    </p>
                    <p>
                      With my little companion Sheru by my side, I’m here to listen, encourage reflection and remind you that it’s okay to take things one day at a time.
                    </p>
                    <p>
                      You don’t have to have everything figured out. This is a space to simply be yourself.
                    </p>
                    <p className="font-medium text-[#3b332c]">
                      I’m glad you’re here. 💛”
                    </p>
                  </div>
                </div>

                <div className="order-1 flex justify-center md:order-2 md:col-span-5">
                  {!artworkFailed ? (
                    <div className="flex w-full max-w-[230px] items-center justify-center rounded-2xl bg-[#fffdf8]/65 p-4 shadow-[0_8px_22px_-16px_rgba(62,50,40,0.22)]">
                      <img
                        src="/khushi-and-puppy.png"
                        alt="Khushi sitting peacefully with her puppy Sheru"
                        referrerPolicy="no-referrer"
                        onError={() => setArtworkFailed(true)}
                        className="h-auto w-full object-contain drop-shadow-[0_8px_16px_rgba(74,60,48,0.1)]"
                      />
                    </div>
                  ) : (
                    <div className="flex h-40 w-full max-w-[230px] items-center justify-center rounded-2xl bg-[#fffdf8]/65 text-[#5e6f49]">
                      <Leaf size={36} strokeWidth={1.4} aria-hidden="true" />
                    </div>
                  )}
                </div>
              </div>

              {/* Contact section */}
              <div className="relative mt-7 border-t border-[#72604f]/15 pt-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-editorial text-lg text-[#2c251f]">
                      Have a question or feedback?
                    </h3>
                    <p className="mt-0.5 text-sm text-[#6b5d54]">
                      For enquiries, suggestions or general support, contact us at:
                    </p>
                  </div>
                  <a
                    href="mailto:officialdispute@gmail.com"
                    className="inline-flex min-h-[40px] w-fit items-center gap-2 rounded-xl border border-[#5e6f49]/25 bg-[#fbf9f4]/90 px-4 py-2 text-sm font-semibold text-[#41532f] transition-colors hover:bg-[#e7eedb]"
                  >
                    <Mail size={15} aria-hidden="true" />
                    <span>officialdispute@gmail.com</span>
                  </a>
                </div>
              </div>
            </section>

            {/* Quiet sign-out footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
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
                <p role="alert" className="text-sm text-[#754845]">
                  {signOutError}
                </p>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            ASSESSMENTS & REPORTS HISTORY
            ================================================================ */}
        {(mode === 'assessments' || mode === 'reports') && (
          <section className="storybook-sheet relative px-5 py-7 sm:px-9 sm:py-9">
            <h1 className="font-editorial text-3xl text-[#2c251f]">{heading}</h1>

            {loading && (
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
        )}
      </div>
    </main>
  );
}
