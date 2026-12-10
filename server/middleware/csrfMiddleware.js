const { COOKIE_NAME } = require('../config/jwt');

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function normalizeOrigin(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves the allowlist of trusted browser origins from environment or overrides.
 */
function getAllowedOrigins(explicitOrigins = null) {
  const originSet = new Set();

  if (Array.isArray(explicitOrigins)) {
    for (const entry of explicitOrigins) {
      const normalized = normalizeOrigin(entry);
      if (normalized) originSet.add(normalized);
    }
  }

  const clientUrlOrigin = normalizeOrigin(process.env.CLIENT_URL);
  if (clientUrlOrigin) {
    originSet.add(clientUrlOrigin);
  }

  if (typeof process.env.ALLOWED_ORIGINS === 'string' && process.env.ALLOWED_ORIGINS.trim()) {
    for (const part of process.env.ALLOWED_ORIGINS.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) originSet.add(normalized);
    }
  }

  // Fallback for local Vite dev when no explicit origin is configured
  if (originSet.size === 0 || process.env.NODE_ENV !== 'production') {
    if (!clientUrlOrigin) {
      originSet.add('http://localhost:5173');
    }
  }

  return originSet;
}

function hasBearerAuthHeader(req) {
  const auth = req.headers?.authorization;
  if (typeof auth !== 'string') return false;
  const parts = auth.trim().split(/\s+/);
  return parts.length === 2 && /^Bearer$/i.test(parts[0]) && Boolean(parts[1]);
}

/**
 * Origin / Referer CSRF protection middleware for state-changing requests.
 *
 * - Safe methods (GET, HEAD, OPTIONS) pass through.
 * - Any state-changing request with an explicit untrusted or opaque ('null') Origin is rejected (403).
 * - When Origin is omitted, Referer is validated if present.
 * - When both Origin and Referer are absent:
 *   - Browser-indicated cross-site requests (Sec-Fetch-Site: cross-site) are rejected (403).
 *   - Cookie-authenticated requests without Bearer token are rejected (403) to block CSRF with suppressed Referer.
 *   - Cookie-free non-browser API clients (or Bearer-authenticated CLI calls without an Origin header) are permitted.
 */
function createCsrfOriginProtection({ allowedOrigins: explicitOrigins = null } = {}) {
  const allowedOrigins = getAllowedOrigins(explicitOrigins);

  return function verifyCsrfOrigin(req, res, next) {
    if (!STATE_CHANGING_METHODS.has((req.method || '').toUpperCase())) {
      return next();
    }

    const rawOrigin = req.headers?.origin;
    if (rawOrigin !== undefined) {
      const requestOrigin = normalizeOrigin(rawOrigin);
      if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
        return res.status(403).json({
          success: false,
          code: 'CSRF_ORIGIN_DENIED',
          message: 'Request blocked by CSRF protection: untrusted origin.'
        });
      }
      return next();
    }

    const rawReferer = req.headers?.referer;
    if (rawReferer !== undefined) {
      const refererOrigin = normalizeOrigin(rawReferer);
      if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
        return res.status(403).json({
          success: false,
          code: 'CSRF_ORIGIN_DENIED',
          message: 'Request blocked by CSRF protection: untrusted referer.'
        });
      }
      return next();
    }

    // Reject browser cross-site/none metadata when Origin/Referer are absent
    const secFetchSite = typeof req.headers?.['sec-fetch-site'] === 'string'
      ? req.headers['sec-fetch-site'].trim().toLowerCase()
      : '';

    if (secFetchSite === 'cross-site') {
      return res.status(403).json({
        success: false,
        code: 'CSRF_ORIGIN_DENIED',
        message: 'Request blocked by CSRF protection: cross-site context not allowed.'
      });
    }

    // Cookie-based authentication on unsafe methods requires a verifiable Origin or Referer
    const hasSessionCookie = Boolean(
      req.cookies && typeof req.cookies[COOKIE_NAME] === 'string' && req.cookies[COOKIE_NAME].trim()
    );

    if (hasSessionCookie && !hasBearerAuthHeader(req)) {
      return res.status(403).json({
        success: false,
        code: 'CSRF_ORIGIN_REQUIRED',
        message: 'Request blocked by CSRF protection: missing Origin or Referer header for cookie-authenticated request.'
      });
    }

    return next();
  };
}

module.exports = {
  normalizeOrigin,
  getAllowedOrigins,
  createCsrfOriginProtection,
  verifyCsrfOrigin: createCsrfOriginProtection()
};
