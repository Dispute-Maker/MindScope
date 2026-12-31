import type { IncomingMessage } from 'node:http';

const INTERNAL_PATH_PARAM = '__path';

function sanitizeApiSubpath(raw: string): string | null {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }

  const normalized = decoded.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!normalized) return '';

  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((segment) => segment === '.' || segment === '..')) {
    return null;
  }
  return segments.join('/');
}

/**
 * Normalizes incoming Vercel serverless rewrite URLs so Express always receives
 * the exact original `/api/...` pathname and query string (e.g. OAuth `intent`,
 * `returnTo`, `state`, `code`, and `error`).
 */
export function normalizeVercelApiUrl(req: Pick<IncomingMessage, 'url'>): string {
  const rawUrl = req.url || '/api';
  const parsed = new URL(rawUrl, 'https://mindscope.invalid');
  const queryPathValues = parsed.searchParams.getAll(INTERNAL_PATH_PARAM);

  let pathname = parsed.pathname;
  const isEntryPointPath =
    pathname === '/api' || pathname === '/api/index' || pathname === '/api/index.ts';

  if (queryPathValues.length > 0 && isEntryPointPath) {
    const joined = queryPathValues.join('/');
    const sanitized = sanitizeApiSubpath(joined);
    parsed.searchParams.delete(INTERNAL_PATH_PARAM);
    if (sanitized === null) {
      pathname = '/api/__invalid_path__';
    } else if (sanitized.length > 0) {
      pathname = `/api/${sanitized}`;
    } else {
      pathname = '/api';
    }
  } else {
    parsed.searchParams.delete(INTERNAL_PATH_PARAM);
    if (pathname === '/api/index' || pathname === '/api/index.ts') {
      pathname = '/api';
    }
  }

  if (pathname.startsWith('/api/api/')) {
    pathname = pathname.replace(/^\/api\/api\//, '/api/');
  }

  const search = parsed.searchParams.toString();
  const normalizedUrl = search ? `${pathname}?${search}` : pathname;
  req.url = normalizedUrl;

  const queryContainer = (req as { query?: Record<string, unknown> }).query;
  if (queryContainer && typeof queryContainer === 'object' && INTERNAL_PATH_PARAM in queryContainer) {
    delete queryContainer[INTERNAL_PATH_PARAM];
  }

  return normalizedUrl;
}
