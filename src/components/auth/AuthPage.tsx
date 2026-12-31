import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Leaf,
  LoaderCircle,
  X,
} from 'lucide-react';
import {
  AuthApiError,
  authNoticeMessage,
  navigateApp,
  sanitizeLocalPath,
  useAuth,
} from '../../auth/AuthContext';
import { clearAssessmentDraft } from '../../lib/assessmentDraft';
import { UserAvatar } from './UserAvatar';

type AuthMode = 'signin' | 'signup';
type FieldName = 'name' | 'email' | 'password';
type FieldErrors = Partial<Record<FieldName, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const SIGNED_IN_RELEVANT_NOTICES = new Set([
  'google-linked',
  'google-link-conflict',
  'google-account-conflict',
  'google-email-mismatch',
]);

function readNotice(): string | null {
  return new URLSearchParams(window.location.search).get('authNotice');
}

function readReturnTo(): string {
  return sanitizeLocalPath(new URLSearchParams(window.location.search).get('returnTo'));
}

function resolveSignedInDestination(rawReturnTo: string): string {
  const safePath = sanitizeLocalPath(rawReturnTo);
  try {
    const parsed = new URL(safePath, window.location.origin);
    const cleanPathname = parsed.pathname.replace(/\/+$/, '') || '/';
    if (cleanPathname === '/signin' || cleanPathname === '/signup') {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

function validateField(
  field: FieldName,
  values: { name: string; email: string; password: string },
  isSignup: boolean
): string | undefined {
  if (field === 'name' && isSignup) {
    const trimmed = values.name.trim();
    if (!trimmed) return 'Please enter your name.';
    if (trimmed.length > 100) return 'Your name must be 100 characters or fewer.';
  }
  if (field === 'email') {
    const trimmed = values.email.trim();
    if (!trimmed) return 'Please enter your email address.';
    if (!EMAIL_PATTERN.test(trimmed)) return 'Please enter a valid email address.';
  }
  if (field === 'password') {
    if (!values.password) return 'Please enter your password.';
    if (isSignup && values.password.length < 10) {
      return 'Use at least 10 characters for your password.';
    }
    if (values.password.length > 128) return 'Your password must be 128 characters or fewer.';
  }
  return undefined;
}

export function AuthPage({ mode }: { mode: AuthMode }) {
  const { user, status, signIn, signUp, signOut, refresh } = useAuth();
  const [activeMode, setActiveMode] = useState<AuthMode>(mode);
  const isSignup = activeMode === 'signup';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});

  const [submitting, setSubmitting] = useState(false);
  const [googleRedirecting, setGoogleRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [pendingGoogleEmail, setPendingGoogleEmail] = useState<string | null>(null);
  const [linkStatusChecked, setLinkStatusChecked] = useState(false);
  const [working, setWorking] = useState(false);
  const [artworkFailed, setArtworkFailed] = useState(false);

  const submittingRef = useRef(false);
  const returnTo = useMemo(readReturnTo, []);
  const noticeKey = useMemo(readNotice, []);
  const notice = authNoticeMessage(noticeKey);
  const isSignedInRelevantNotice = Boolean(
    noticeKey && SIGNED_IN_RELEVANT_NOTICES.has(noticeKey)
  );
  const shouldStayWhileSignedIn = Boolean(
    user && linkStatusChecked && (pendingGoogleEmail || isSignedInRelevantNotice)
  );
  const shouldAutoRedirect = Boolean(
    user &&
      status === 'ready' &&
      linkStatusChecked &&
      !pendingGoogleEmail &&
      !isSignedInRelevantNotice &&
      !submitting &&
      !googleRedirecting &&
      !working
  );
  const visibleNotice = user ? (isSignedInRelevantNotice ? notice : null) : notice;
  const isBusy = submitting || googleRedirecting || status === 'loading';

  useEffect(() => {
    setActiveMode(mode);
  }, [mode]);

  useEffect(() => {
    if (status === 'unavailable') setServiceUnavailable(true);
    else if (status === 'ready') setServiceUnavailable(false);
  }, [status]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/google/link/status', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as { pending?: boolean; email?: string | null };
      })
      .then((result) => {
        if (!cancelled && result?.pending && result.email) setPendingGoogleEmail(result.email);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLinkStatusChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!shouldAutoRedirect || submittingRef.current) return;
    navigateApp(resolveSignedInDestination(returnTo), { replace: true });
  }, [returnTo, shouldAutoRedirect]);

  function switchMode(nextMode: AuthMode) {
    if (nextMode === activeMode || submitting || googleRedirecting) return;
    setActiveMode(nextMode);
    setError(null);
    setFieldErrors({});
    setTouched({});
    setShowPassword(false);

    const nextParams = new URLSearchParams(window.location.search);
    nextParams.delete('authNotice');
    const query = nextParams.toString();
    window.history.replaceState(null, '', `/${nextMode}${query ? `?${query}` : ''}`);
  }

  function validateAll(): FieldErrors {
    const values = { name, email, password };
    const next: FieldErrors = {};
    const fields: FieldName[] = isSignup ? ['name', 'email', 'password'] : ['email', 'password'];
    for (const field of fields) {
      const message = validateField(field, values, isSignup);
      if (message) next[field] = message;
    }
    return next;
  }

  function handleFieldBlur(field: FieldName) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const message = validateField(field, { name, email, password }, isSignup);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  }

  function handleFieldChange(field: FieldName, value: string) {
    if (field === 'name') setName(value);
    if (field === 'email') setEmail(value);
    if (field === 'password') setPassword(value);
    if (error) setError(null);

    if (touched[field] || fieldErrors[field]) {
      const nextValues = {
        name: field === 'name' ? value : name,
        email: field === 'email' ? value : email,
        password: field === 'password' ? value : password,
      };
      const message = validateField(field, nextValues, isSignup);
      setFieldErrors((prev) => {
        const next = { ...prev };
        if (message) next[field] = message;
        else delete next[field];
        return next;
      });
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || googleRedirecting || status === 'loading') return;

    setError(null);
    setServiceUnavailable(false);
    const nextErrors = validateAll();
    setTouched({ name: true, email: true, password: true });
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const responseNotice = isSignup
        ? (await signUp(name.trim(), email.trim(), password), undefined)
        : await signIn(email.trim(), password);
      const destination = new URL(sanitizeLocalPath(returnTo), window.location.origin);
      if (responseNotice) destination.searchParams.set('authNotice', responseNotice);
      navigateApp(`${destination.pathname}${destination.search}${destination.hash}`, {
        replace: true,
      });
    } catch (caught) {
      if (caught instanceof AuthApiError && caught.status === 401) {
        setPassword('');
      }
      if (caught instanceof AuthApiError && caught.status === 503) {
        setServiceUnavailable(true);
      } else {
        setError(
          caught instanceof Error ? caught.message : 'We could not sign you in. Please try again.'
        );
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function cancelGoogleLink() {
    if (working) return;
    setWorking(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/google/link/cancel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) throw new Error('Google linking could not be cancelled. Please try again.');
      setPendingGoogleEmail(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Please try again.');
    } finally {
      setWorking(false);
    }
  }

  function startGoogle(intent: 'login' | 'link' = 'login') {
    if (googleRedirecting || submitting || working) return;
    setError(null);
    setGoogleRedirecting(true);
    const query = new URLSearchParams({ intent, returnTo: sanitizeLocalPath(returnTo) });
    window.location.assign(`/api/auth/google?${query.toString()}`);
  }

  async function handleSignOut() {
    if (working) return;
    setWorking(true);
    setError(null);
    try {
      await signOut();
      clearAssessmentDraft();
      navigateApp('/', { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign-out is temporarily unavailable.');
    } finally {
      setWorking(false);
    }
  }

  const isSuccessNotice = noticeKey === 'google-linked';

  return (
    <main className="auth-page-backdrop watercolor-paper-grain flex min-h-[100svh] items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
      <div className="storybook-sheet relative grid w-full max-w-[940px] overflow-hidden lg:grid-cols-12">
        {/* Warm watercolor welcome panel (desktop) featuring existing Khushi & puppy artwork */}
        <aside className="hidden flex-col justify-between border-r border-[#7e6d5d]/14 bg-gradient-to-br from-[#eef3e6]/85 via-[#f7f2e6]/90 to-[#f4e7e2]/75 p-9 lg:col-span-5 lg:flex">
          <div>
            <a
              href="/"
              onClick={(event) => {
                event.preventDefault();
                navigateApp('/');
              }}
              className="inline-flex items-center gap-2 text-[#4d5f39] transition-colors hover:text-[#2f3d21]"
              aria-label="MindScope home"
            >
              <span className="grid h-9 w-9 place-items-center rounded-full border border-[#72815b]/30 bg-white/70">
                <Leaf size={18} strokeWidth={1.65} aria-hidden="true" />
              </span>
              <span className="font-editorial text-xl text-[#2d2620]">MindScope</span>
            </a>

            <h2 className="font-editorial mt-9 text-[30px] leading-[1.2] text-[#2c251f]">
              A quiet space to pause and check in.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5c5047]">
              Sign in to chat with Khushi, save your personal reflections, and revisit your reports whenever you need a calm moment.
            </p>
          </div>

          <div className="mt-8 flex flex-col items-center">
            {!artworkFailed ? (
              <div className="relative flex w-full max-w-[260px] items-center justify-center bg-transparent p-2">
                <img
                  src="/khushi-and-puppy.png"
                  alt="Khushi sitting peacefully with her puppy"
                  referrerPolicy="no-referrer"
                  onError={() => setArtworkFailed(true)}
                  className="h-auto w-full object-contain drop-shadow-[0_10px_20px_rgba(74,60,48,0.12)]"
                />
              </div>
            ) : (
              <div className="flex h-40 w-full items-center justify-center rounded-2xl bg-[#fbf8f1]/55 text-[#5e6f49]">
                <Leaf size={36} strokeWidth={1.4} aria-hidden="true" />
              </div>
            )}
            <p className="font-handwritten mt-4 text-center text-lg text-[#6a5b4e]">
              Your reflections stay private to your account.
            </p>
          </div>
        </aside>

        {/* Authentication form column */}
        <section
          className="relative flex flex-col justify-center px-6 py-8 sm:px-10 sm:py-10 lg:col-span-7 lg:px-12 lg:py-11"
          aria-labelledby="auth-heading"
        >
          <div className="mb-6 flex items-center justify-between lg:mb-5">
            <a
              href="/"
              onClick={(event) => {
                event.preventDefault();
                navigateApp('/');
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4d5f39] transition-colors hover:text-[#2f3d21]"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back to MindScope</span>
            </a>
          </div>

          <h1 id="auth-heading" className="font-editorial text-[28px] leading-tight text-[#2c251f] sm:text-[32px]">
            {user
              ? shouldStayWhileSignedIn
                ? 'You are signed in'
                : 'Taking you to MindScope…'
              : isSignup
                ? 'Create your account'
                : 'Welcome back'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6b5d54]">
            {user
              ? shouldStayWhileSignedIn
                ? 'Your calm space is ready whenever you are.'
                : 'Opening your calm space right where you left off.'
              : isSignup
                ? 'Start your gentle reflection space in just a moment.'
                : 'Sign in to continue your reflections and chats with Khushi.'}
          </p>

          {visibleNotice && (
            <div
              role="status"
              className={`mt-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                isSuccessNotice
                  ? 'border-[#8fa572]/50 bg-[#eef4e5]/85 text-[#374a24]'
                  : 'border-[#d6b779]/55 bg-[#faf2dc]/85 text-[#67512e]'
              }`}
            >
              {isSuccessNotice ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{visibleNotice}</span>
            </div>
          )}

          {serviceUnavailable && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#c78681]/50 bg-[#f8ece9]/90 px-4 py-3 text-sm leading-relaxed text-[#754845]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p>
                  Sign-in is temporarily unavailable. Your session has not been changed. Please try again shortly.
                </p>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="mt-1.5 font-semibold text-[#5c6e43] underline underline-offset-2 hover:text-[#34442a]"
                >
                  Try again
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#c78681]/50 bg-[#f8ece9]/90 px-4 py-3 text-sm leading-relaxed text-[#754845]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {user && !shouldStayWhileSignedIn ? (
            <div
              role="status"
              className="mt-7 flex items-center gap-3 rounded-2xl border border-[#72815b]/20 bg-white/55 p-5 text-sm text-[#5c5047]"
            >
              <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-[#5e6f49]" aria-hidden="true" />
              <span>Redirecting you back to MindScope…</span>
            </div>
          ) : user ? (
            <div className="mt-7 rounded-2xl border border-[#72815b]/20 bg-white/55 p-5">
              <div className="flex items-center gap-3.5">
                <UserAvatar
                  name={user.name}
                  email={user.email}
                  avatarUrl={user.avatarUrl}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-editorial text-xl text-[#2d2620]">{user.name}</p>
                  <p className="truncate text-sm text-[#6b5d54]">{user.email}</p>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <a
                  href="/"
                  onClick={(event) => {
                    event.preventDefault();
                    navigateApp('/');
                  }}
                  className="auth-primary-button"
                >
                  Continue to MindScope
                </a>
                <a
                  href="/profile"
                  onClick={(event) => {
                    event.preventDefault();
                    navigateApp('/profile');
                  }}
                  className="auth-secondary-button"
                >
                  My Profile
                </a>
                {pendingGoogleEmail ? (
                  <button
                    type="button"
                    disabled={working || googleRedirecting}
                    onClick={() => startGoogle('link')}
                    className="auth-secondary-button"
                  >
                    {googleRedirecting ? (
                      <>
                        <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                        <span>Connecting…</span>
                      </>
                    ) : (
                      <span>Link {pendingGoogleEmail}</span>
                    )}
                  </button>
                ) : !user.hasGoogleLinked ? (
                  <button
                    type="button"
                    disabled={working || googleRedirecting}
                    onClick={() => startGoogle('link')}
                    className="auth-secondary-button"
                  >
                    {googleRedirecting ? (
                      <>
                        <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                        <span>Connecting…</span>
                      </>
                    ) : (
                      <span>Link Google</span>
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void handleSignOut()}
                  className="auth-text-button"
                >
                  {working ? 'Logging out…' : 'Log out'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Interactive Sign in / Create account segmented switcher */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="mt-6 grid grid-cols-2 gap-1 rounded-xl border border-[#72604f]/15 bg-[#eee7d8]/75 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isSignup}
                  disabled={submitting || googleRedirecting}
                  onClick={() => switchMode('signin')}
                  className={`min-h-[38px] cursor-pointer rounded-lg px-3 text-sm font-semibold transition-all duration-150 ${
                    !isSignup
                      ? 'bg-[#fbf9f4] text-[#2d2620] shadow-[0_1px_3px_rgba(62,50,40,0.12)]'
                      : 'text-[#6c5e52] hover:text-[#2d2620]'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isSignup}
                  disabled={submitting || googleRedirecting}
                  onClick={() => switchMode('signup')}
                  className={`min-h-[38px] cursor-pointer rounded-lg px-3 text-sm font-semibold transition-all duration-150 ${
                    isSignup
                      ? 'bg-[#fbf9f4] text-[#2d2620] shadow-[0_1px_3px_rgba(62,50,40,0.12)]'
                      : 'text-[#6c5e52] hover:text-[#2d2620]'
                  }`}
                >
                  Create account
                </button>
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => startGoogle()}
                className="auth-google-button mt-5 cursor-pointer"
              >
                {googleRedirecting ? (
                  <>
                    <LoaderCircle size={18} className="animate-spin text-[#5e6f49]" aria-hidden="true" />
                    <span>Connecting to Google…</span>
                  </>
                ) : (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5 shrink-0">
                      <path
                        fill="#4285F4"
                        d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.148 5.851l6.508 5.04C41.502 34.648 44 29.702 44 24c0-1.341-.138-2.65-.389-3.917Z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 44c5.4 0 9.92-1.79 13.227-4.85l-6.508-5.04c-1.79 1.2-4.08 1.92-6.719 1.92-5.17 0-9.56-3.49-11.13-8.19l-6.69 5.16C9.44 39.6 16.2 44 24 44Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M12.87 27.84a12.08 12.08 0 0 1 0-7.68l-6.69-5.16a20 20 0 0 0 0 18l6.69-5.16Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M24 12.08c2.94 0 5.58 1.01 7.66 3l5.73-5.73C33.92 6.02 29.4 4 24 4 16.2 4 9.44 8.4 6.18 15l6.69 5.16c1.57-4.7 5.96-8.08 11.13-8.08Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              <div className="my-5 flex items-center gap-4 text-xs font-medium text-[#8a7b6e]">
                <span className="h-px flex-1 bg-[#85715e]/20" />
                <span>or use email</span>
                <span className="h-px flex-1 bg-[#85715e]/20" />
              </div>

              {pendingGoogleEmail && (
                <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-[#d6b779]/55 bg-[#faf2dc]/85 px-4 py-3 text-sm text-[#67512e]">
                  <p>
                    Sign in to the existing account for <strong>{pendingGoogleEmail}</strong> to link
                    Google safely.
                  </p>
                  <button
                    type="button"
                    onClick={() => void cancelGoogleLink()}
                    disabled={working}
                    className="shrink-0 rounded p-1 hover:bg-black/5"
                    aria-label="Cancel Google linking"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              )}

              <form onSubmit={(event) => void handleSubmit(event)} noValidate>
                {isSignup && (
                  <div>
                    <label htmlFor="auth-name" className="auth-label">
                      Name
                    </label>
                    <input
                      id="auth-name"
                      autoComplete="name"
                      placeholder="Your name"
                      disabled={isBusy}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
                      className={`auth-input ${fieldErrors.name ? 'auth-input-error' : ''}`}
                      value={name}
                      onChange={(event) => handleFieldChange('name', event.target.value)}
                      onBlur={() => handleFieldBlur('name')}
                      maxLength={100}
                      required
                    />
                    {fieldErrors.name && (
                      <p id="auth-name-error" role="alert" className="mt-1.5 text-xs text-[#9c4c47]">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>
                )}

                <div className={isSignup ? 'mt-4' : ''}>
                  <label htmlFor="auth-email" className="auth-label">
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    disabled={isBusy}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                    className={`auth-input ${fieldErrors.email ? 'auth-input-error' : ''}`}
                    value={email}
                    onChange={(event) => handleFieldChange('email', event.target.value)}
                    onBlur={() => handleFieldBlur('email')}
                    maxLength={254}
                    required
                  />
                  {fieldErrors.email && (
                    <p id="auth-email-error" role="alert" className="mt-1.5 text-xs text-[#9c4c47]">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div className="mt-4">
                  <label htmlFor="auth-password" className="auth-label">
                    Password
                  </label>
                  <div className="auth-password-field">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isSignup ? 'new-password' : 'current-password'}
                      placeholder={isSignup ? 'At least 10 characters' : 'Enter your password'}
                      disabled={isBusy}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={
                        fieldErrors.password
                          ? 'auth-password-error'
                          : isSignup
                            ? 'auth-password-hint'
                            : undefined
                      }
                      className={`auth-input auth-password-input ${fieldErrors.password ? 'auth-input-error' : ''}`}
                      value={password}
                      onChange={(event) => handleFieldChange('password', event.target.value)}
                      onBlur={() => handleFieldBlur('password')}
                      maxLength={128}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      disabled={isBusy}
                      className="auth-password-toggle cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {fieldErrors.password ? (
                    <p id="auth-password-error" role="alert" className="mt-1.5 text-xs text-[#9c4c47]">
                      {fieldErrors.password}
                    </p>
                  ) : isSignup ? (
                    <p id="auth-password-hint" className="mt-1.5 text-xs text-[#7d7065]">
                      Use at least 10 characters to keep your reflections private.
                    </p>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="auth-primary-button mt-6 w-full cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                      <span>{isSignup ? 'Creating account…' : 'Signing in…'}</span>
                    </>
                  ) : status === 'loading' ? (
                    <>
                      <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                      <span>Checking session…</span>
                    </>
                  ) : isSignup ? (
                    'Create account'
                  ) : (
                    'Sign in'
                  )}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
