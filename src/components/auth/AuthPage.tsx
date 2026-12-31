import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Leaf, LoaderCircle, X } from 'lucide-react';
import { AuthApiError, authNoticeMessage, useAuth } from '../../auth/AuthContext';
import { clearAssessmentDraft } from '../../lib/assessmentDraft';

type AuthMode = 'signin' | 'signup';

function readNotice(): string | null {
  return new URLSearchParams(window.location.search).get('authNotice');
}

function readReturnTo(): string {
  return new URLSearchParams(window.location.search).get('returnTo') ?? '/';
}

export function AuthPage({ mode }: { mode: AuthMode }) {
  const { user, status, signIn, signUp, signOut, refresh } = useAuth();
  const isSignup = mode === 'signup';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [pendingGoogleEmail, setPendingGoogleEmail] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const returnTo = useMemo(readReturnTo, []);
  const notice = authNoticeMessage(readNotice());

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
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  function validate(): string | null {
    const normalizedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail)) {
      return 'Enter a valid email address.';
    }
    if (isSignup && !name.trim()) return 'Enter your name.';
    if (isSignup && name.trim().length > 100) return 'Your name must be 100 characters or fewer.';
    if (isSignup && password.length < 10) return 'Use at least 10 characters for your password.';
    if (!isSignup && !password) return 'Enter your password.';
    if (password.length > 128) return 'Your password must be 128 characters or fewer.';
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setServiceUnavailable(false);
    const validationError = validate();
    if (validationError) {
      setPassword('');
      setError(validationError);
      return;
    }
    setSubmitting(true);
    try {
      const responseNotice = isSignup
        ? (await signUp(name.trim(), email.trim(), password), undefined)
        : await signIn(email.trim(), password);
      const destination = new URL(
        returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/',
        window.location.origin
      );
      if (responseNotice) destination.searchParams.set('authNotice', responseNotice);
      window.location.assign(`${destination.pathname}${destination.search}${destination.hash}`);
    } catch (caught) {
      setPassword('');
      if (caught instanceof AuthApiError && caught.status === 503) {
        setServiceUnavailable(true);
      } else {
        setError(caught instanceof Error ? caught.message : 'We could not sign you in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelGoogleLink() {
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
    const query = new URLSearchParams({ intent, returnTo });
    window.location.assign(`/api/auth/google?${query.toString()}`);
  }

  async function handleSignOut() {
    setWorking(true);
    setError(null);
    try {
      await signOut();
      clearAssessmentDraft();
      window.location.assign('/');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign-out is temporarily unavailable.');
    } finally {
      setWorking(false);
    }
  }

  const switchQuery = new URLSearchParams();
  if (returnTo !== '/') switchQuery.set('returnTo', returnTo);
  const switchQueryString = switchQuery.toString();
  const switchHref = `/${isSignup ? 'signin' : 'signup'}${switchQueryString ? `?${switchQueryString}` : ''}`;

  return (
    <main className="watercolor-paper-grain flex min-h-screen items-center justify-center px-4 py-8 sm:px-6">
      <section
        className="storybook-sheet relative w-full max-w-md overflow-hidden px-6 py-8 sm:px-10 sm:py-10"
        aria-labelledby="auth-heading"
      >
        <a
          href="/"
          className="mb-8 inline-flex items-center gap-2 rounded-full text-[#4d5f39] transition hover:text-[#34442a]"
          aria-label="MindScope home"
        >
          <span className="grid h-9 w-9 place-items-center rounded-full border border-[#72815b]/25 bg-white/55">
            <Leaf size={18} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <span className="font-editorial text-xl text-[#332b25]">MindScope</span>
        </a>

        <h1 id="auth-heading" className="font-editorial text-3xl text-[#332b25]">
          {user ? 'Your account' : isSignup ? 'Create an account' : 'Sign in'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#6b5d54]">
          {user
            ? 'Your quiet space is ready whenever you are.'
            : isSignup
              ? 'A gentle place to return to your reflections.'
              : 'Welcome back to your MindScope space.'}
        </p>

        {notice && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-[#d6b779]/55 bg-[#faf2dc]/80 px-4 py-3 text-sm leading-relaxed text-[#67512e]"
          >
            {notice}
          </div>
        )}
        {serviceUnavailable && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[#c78681]/50 bg-[#f8ece9]/85 px-4 py-3 text-sm leading-relaxed text-[#754845]"
          >
            <p>
              Sign-in is temporarily unavailable. Your session has not been changed. Please try again
              shortly.
            </p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="mt-2 font-semibold text-[#5c6e43] underline underline-offset-2 hover:text-[#34442a]"
            >
              Try again
            </button>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[#c78681]/50 bg-[#f8ece9]/85 px-4 py-3 text-sm leading-relaxed text-[#754845]"
          >
            {error}
          </div>
        )}

        {user ? (
          <div className="mt-7 rounded-2xl border border-[#72815b]/20 bg-white/45 p-4">
            <p className="font-medium text-[#332b25]">{user.name}</p>
            <p className="mt-1 break-all text-sm text-[#6b5d54]">{user.email}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {pendingGoogleEmail ? (
                <button
                  type="button"
                  disabled={working}
                  onClick={() => startGoogle('link')}
                  className="auth-primary-button"
                >
                  Continue linking {pendingGoogleEmail}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={working}
                  onClick={() => startGoogle('link')}
                  className="auth-secondary-button"
                >
                  Link Google account
                </button>
              )}
              <a href="/" className="auth-secondary-button">
                <ArrowLeft size={16} aria-hidden="true" />
                Continue to MindScope
              </a>
              <button
                type="button"
                disabled={working}
                onClick={() => void handleSignOut()}
                className="auth-text-button"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              disabled={submitting || status === 'loading'}
              onClick={() => startGoogle()}
              className="auth-google-button mt-7"
            >
              <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
                <path fill="#4285F4" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.148 5.851l6.508 5.04C41.502 34.648 44 29.702 44 24c0-1.341-.138-2.65-.389-3.917Z" />
                <path fill="#34A853" d="M24 44c5.4 0 9.92-1.79 13.227-4.85l-6.508-5.04c-1.79 1.2-4.08 1.92-6.719 1.92-5.17 0-9.56-3.49-11.13-8.19l-6.69 5.16C9.44 39.6 16.2 44 24 44Z" />
                <path fill="#FBBC05" d="M12.87 27.84a12.08 12.08 0 0 1 0-7.68l-6.69-5.16a20 20 0 0 0 0 18l6.69-5.16Z" />
                <path fill="#EA4335" d="M24 12.08c2.94 0 5.58 1.01 7.66 3l5.73-5.73C33.92 6.02 29.4 4 24 4 16.2 4 9.44 8.4 6.18 15l6.69 5.16c1.57-4.7 5.96-8.08 11.13-8.08Z" />
              </svg>
              Continue with Google
            </button>

            <div className="my-6 flex items-center gap-4 text-xs font-medium text-[#8a7b6e]">
              <span className="h-px flex-1 bg-[#85715e]/20" />
              <span>or</span>
              <span className="h-px flex-1 bg-[#85715e]/20" />
            </div>

            {pendingGoogleEmail && (
              <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-[#d6b779]/55 bg-[#faf2dc]/80 px-4 py-3 text-sm text-[#67512e]">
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
                <label className="auth-label">
                  Name
                  <input
                    autoComplete="name"
                    className="auth-input"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={100}
                    required
                  />
                </label>
              )}
              <label className={`auth-label ${isSignup ? 'mt-4' : ''}`}>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  className="auth-input"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={254}
                  required
                />
              </label>
              <label className="auth-label mt-4">
                Password
                <span className="auth-password-field">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    className="auth-input pr-12"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    maxLength={128}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="auth-password-toggle"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
                {isSignup && (
                  <span className="mt-1 block text-xs font-normal text-[#817368]">
                    Use at least 10 characters.
                  </span>
                )}
              </label>
              <button
                type="submit"
                disabled={submitting || status === 'loading'}
                className="auth-primary-button mt-6 w-full"
              >
                {submitting || status === 'loading' ? (
                  <>
                    <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                    Please wait…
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

        {!user && (
          <p className="mt-7 text-center text-sm text-[#6b5d54]">
            {isSignup ? 'Already have an account?' : 'New to MindScope?'}{' '}
            <a className="font-semibold text-[#5c6e43] underline decoration-[#9ead7d]/70 underline-offset-4 hover:text-[#34442a]" href={switchHref}>
              {isSignup ? 'Sign in' : 'Create an account'}
            </a>
          </p>
        )}
      </section>
    </main>
  );
}
