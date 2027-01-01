export interface NetlifyFunctionEvent {
  httpMethod?: string;
  path?: string;
  rawPath?: string;
  rawUrl?: string;
  rawQuery?: string;
  rawQueryString?: string;
  requestPath?: string;
  version?: string;
  headers?: Record<string, string | undefined>;
  multiValueHeaders?: Record<string, string[] | undefined>;
  queryStringParameters?: Record<string, string | undefined> | null;
  multiValueQueryStringParameters?: Record<string, string[] | undefined> | null;
  body?: string | Buffer | Record<string, unknown> | null;
  isBase64Encoded?: boolean;
  requestContext?: Record<string, unknown>;
}

const NETLIFY_FUNCTION_PREFIX = '/.netlify/functions/api';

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
 * Normalizes Netlify Function paths (whether proxied from `/api/*` as
 * `/.netlify/functions/api/:splat`, passed through as `/api/...`, or called
 * at the function root) so Express always receives the exact `/api/...` path.
 */
export function normalizeNetlifyApiPath(rawPath: string | undefined): string {
  const input = (rawPath || '/api').split('?')[0]?.split('#')[0] || '/api';
  let candidate = input;

  if (candidate === NETLIFY_FUNCTION_PREFIX || candidate === `${NETLIFY_FUNCTION_PREFIX}/`) {
    return '/api';
  }

  if (candidate.startsWith(`${NETLIFY_FUNCTION_PREFIX}/`)) {
    candidate = candidate.slice(NETLIFY_FUNCTION_PREFIX.length);
  } else if (candidate.startsWith('/api/')) {
    candidate = candidate.slice('/api'.length);
  } else if (candidate === '/api') {
    return '/api';
  }

  // Collapse accidental duplicate `/api/api/...` prefixes
  if (candidate.startsWith('/api/')) {
    candidate = candidate.slice('/api'.length);
  } else if (candidate === '/api') {
    return '/api';
  }

  const sanitized = sanitizeApiSubpath(candidate);
  if (sanitized === null) {
    return '/api/__invalid_path__';
  }
  return sanitized.length > 0 ? `/api/${sanitized}` : '/api';
}

function parseRawQueryIntoMultiValue(
  rawQuery: string
): Record<string, string[]> | null {
  const trimmed = rawQuery.replace(/^\?/, '').trim();
  if (!trimmed) return null;

  const params = new URLSearchParams(trimmed);
  const result: Record<string, string[]> = {};
  for (const [key, value] of params.entries()) {
    if (!Object.prototype.hasOwnProperty.call(result, key)) {
      result[key] = [value];
    } else {
      result[key].push(value);
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

function extractRawQueryFromEvent(event: NetlifyFunctionEvent): string {
  if (typeof event.rawQuery === 'string' && event.rawQuery.trim()) {
    return event.rawQuery.trim();
  }
  if (typeof event.rawQueryString === 'string' && event.rawQueryString.trim()) {
    return event.rawQueryString.trim();
  }
  if (typeof event.rawUrl === 'string' && event.rawUrl.includes('?')) {
    try {
      const parsed = new URL(event.rawUrl);
      return parsed.search.replace(/^\?/, '');
    } catch {
      return '';
    }
  }
  if (typeof event.path === 'string' && event.path.includes('?')) {
    return event.path.slice(event.path.indexOf('?') + 1);
  }
  return '';
}

function getHeaderCaseInsensitive(
  headers: Record<string, string | undefined>,
  name: string
): string | undefined {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

/**
 * Normalizes a Netlify Function event before handing it to `serverless-http` so
 * Express sees consistent `/api/...` routes, OAuth query parameters, and proxy headers.
 */
export function normalizeNetlifyEvent(event: NetlifyFunctionEvent): NetlifyFunctionEvent {
  const normalizedPath = normalizeNetlifyApiPath(
    event.rawPath || event.requestPath || event.path
  );

  const normalizedHeaders: Record<string, string | undefined> = {
    ...(event.headers || {}),
  };

  // Preserve Netlify client IP for rate limiting when X-Forwarded-For is absent
  const nfClientIp = getHeaderCaseInsensitive(normalizedHeaders, 'x-nf-client-connection-ip');
  const forwardedFor = getHeaderCaseInsensitive(normalizedHeaders, 'x-forwarded-for');
  if (nfClientIp && !forwardedFor) {
    normalizedHeaders['x-forwarded-for'] = nfClientIp;
  }

  // Ensure multi-value query params reflect rawQuery when Netlify provides it
  // without populating queryStringParameters (preserving OAuth params cleanly).
  let multiValueQuery = event.multiValueQueryStringParameters ?? undefined;
  const hasStructuredQuery =
    Boolean(multiValueQuery && Object.keys(multiValueQuery).length > 0) ||
    Boolean(
      event.queryStringParameters &&
        Object.keys(event.queryStringParameters).length > 0
    );

  if (!hasStructuredQuery) {
    const rawQuery = extractRawQueryFromEvent(event);
    const parsedMulti = rawQuery ? parseRawQueryIntoMultiValue(rawQuery) : null;
    if (parsedMulti) {
      multiValueQuery = parsedMulti;
    }
  }

  const nextEvent: NetlifyFunctionEvent = {
    ...event,
    headers: normalizedHeaders,
    path: normalizedPath,
    requestPath: normalizedPath,
  };

  if (event.version === '2.0') {
    nextEvent.rawPath = normalizedPath;
    if (typeof nextEvent.rawQueryString !== 'string' || !nextEvent.rawQueryString) {
      const rawQuery = extractRawQueryFromEvent(event);
      if (rawQuery) {
        nextEvent.rawQueryString = rawQuery;
      }
    }
  }

  if (multiValueQuery) {
    nextEvent.multiValueQueryStringParameters = multiValueQuery;
  }

  return nextEvent;
}
