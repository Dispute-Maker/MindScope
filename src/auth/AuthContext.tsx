import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { LoaderCircle } from 'lucide-react';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  hasGoogleLinked?: boolean;
  hasPassword?: boolean;
}

type AuthStatus = 'loading' | 'ready' | 'unavailable';

export class AuthApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.code = code;
  }
}

interface AuthResponse {
  success: boolean;
  user?: AuthUser | null;
  error?: string;
  code?: string;
  notice?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  refresh: () => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | undefined>;
  signOut: () => Promise<void>;
  updateProfile: (name: string) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function authRequest(path: string, body?: Record<string, string>): Promise<AuthResponse> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AuthApiError(
      'Sign-in is temporarily unavailable. Check your connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  let result: AuthResponse = { success: false };
  try {
    result = (await response.json()) as AuthResponse;
  } catch {
    if (!response.ok) {
      throw new AuthApiError(
        'Sign-in is temporarily unavailable. Please try again later.',
        response.status,
        'SERVICE_UNAVAILABLE'
      );
    }
  }
  if (!response.ok || !result.success) {
    throw new AuthApiError(
      result.error || 'We could not complete that request. Please try again.',
      response.status,
      result.code
    );
  }
  return result;
}

export function authNoticeMessage(notice: string | null): string | null {
  switch (notice) {
    case 'google-link-required':
      return 'A MindScope account already uses this Google email. Sign in to that account to link Google safely.';
    case 'google-link-sign-in':
      return 'Sign in to your existing MindScope account before linking Google.';
    case 'google-link-conflict':
    case 'google-account-conflict':
      return 'That Google account is already linked elsewhere. Your existing account and content were not changed.';
    case 'google-email-mismatch':
      return 'The Google email does not match this MindScope account, so it was not linked.';
    case 'google-cancelled':
      return 'Google sign-in was cancelled. You can try again whenever you are ready.';
    case 'google-unavailable':
      return 'Google sign-in is not configured yet. You can use email and password for now.';
    case 'google-error':
      return 'Google sign-in did not complete. Please try again or use email and password.';
    case 'google-linked':
      return 'Google is now linked to your existing MindScope account.';
    case 'session-expired':
      return 'Your session has expired. Please sign in again to continue.';
    default:
      return null;
  }
}

export function sanitizeLocalPath(target: string | null | undefined): string {
  if (!target || !target.startsWith('/') || target.startsWith('//') || target.includes('\\')) {
    return '/';
  }
  try {
    const parsed = new URL(target, window.location.origin);
    return parsed.origin === window.location.origin
      ? `${parsed.pathname}${parsed.search}${parsed.hash}`
      : '/';
  } catch {
    return '/';
  }
}

export function navigateApp(path: string, options: { replace?: boolean } = {}): void {
  const safePath = sanitizeLocalPath(path);
  if (options.replace) {
    window.history.replaceState(null, '', safePath);
  } else {
    window.history.pushState(null, '', safePath);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function signInUrl(returnTo?: string, notice?: string): string {
  const currentLocation =
    `${window.location.pathname}${window.location.search}${window.location.hash}` || '/';
  const safeTarget = sanitizeLocalPath(returnTo ?? currentLocation);
  const query = new URLSearchParams({ returnTo: safeTarget });
  if (notice) query.set('authNotice', notice);
  return `/signin?${query.toString()}`;
}

export function redirectToSignIn(returnTo?: string, notice?: string): void {
  navigateApp(signInUrl(returnTo, notice), { replace: true });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const refresh = useCallback(async () => {
    setStatus('loading');
    try {
      const response = await authRequest('/api/auth/me');
      setUser(response.user ?? null);
      setStatus('ready');
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 503) {
        setStatus('unavailable');
        return;
      }
      setStatus('ready');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const response = await authRequest('/api/auth/signup', { name, email, password });
    setUser(response.user ?? null);
    setStatus('ready');
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await authRequest('/api/auth/signin', { email, password });
    setUser(response.user ?? null);
    setStatus('ready');
    return response.notice;
  }, []);

  const signOut = useCallback(async () => {
    await authRequest('/api/auth/logout', {});
    setUser(null);
    setStatus('ready');
  }, []);

  const updateProfile = useCallback(async (name: string) => {
    const response = await authRequest('/api/auth/profile', { name });
    if (!response.user) {
      throw new AuthApiError('Could not update your profile right now.', 500, 'PROFILE_UPDATE_FAILED');
    }
    setUser(response.user);
    setStatus('ready');
    return response.user;
  }, []);

  const value = useMemo(
    () => ({ user, status, refresh, signUp, signIn, signOut, updateProfile }),
    [user, status, refresh, signUp, signIn, signOut, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider.');
  return context;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, status, refresh } = useAuth();

  useEffect(() => {
    if (status !== 'ready' || user) return;
    redirectToSignIn();
  }, [status, user]);

  if (status === 'unavailable') {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-6 text-center">
        <div role="status" className="storybook-sheet p-8 text-[#5c5047]">
          <p>
            Sign-in is temporarily unavailable. Your session has not been changed. Please try again
            shortly.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={() => void refresh()} className="auth-primary-button">
              Try again
            </button>
            <a href="/" className="auth-secondary-button">
              MindScope home
            </a>
          </div>
        </div>
      </main>
    );
  }
  if (status === 'loading') {
    return (
      <main className="watercolor-paper-grain flex min-h-screen items-center justify-center px-6">
        <div
          role="status"
          className="storybook-sheet flex items-center gap-3 px-6 py-5 text-sm text-[#5c5047]"
        >
          <LoaderCircle className="h-4 w-4 animate-spin text-[#5e6f49]" aria-hidden="true" />
          <span>Checking your session…</span>
        </div>
      </main>
    );
  }
  if (!user) return null;
  return children;
}
