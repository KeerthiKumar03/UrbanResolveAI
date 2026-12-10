/**
 * Centralized JWT & Auth Cookie Configuration
 *
 * Ensures token signing and verification always use the exact same
 * environment-configured secret without hardcoded fallbacks.
 */

const COOKIE_NAME = 'token';
const TOKEN_EXPIRY = process.env.JWT_EXPIRES_IN || '7d';
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

/**
 * Retrieves the JWT signing secret from environment variables.
 * Fails safely with an explicit configuration error if missing or empty.
 */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || typeof secret !== 'string' || !secret.trim()) {
    throw new Error(
      '[AuthConfig] Fatal configuration error: JWT_SECRET environment variable is required and not set.'
    );
  }

  return secret.trim();
}

/**
 * Validates required JWT configuration at server startup.
 */
function assertJwtConfig() {
  const secret = getJwtSecret();
  if (secret === 'your_jwt_secret_key_change_in_production' || secret.length < 16) {
    console.warn(
      '[AuthConfig] Warning: JWT_SECRET appears weak or matches the example placeholder. Use a strong random secret.'
    );
  }
}

/**
 * Returns consistent HttpOnly cookie options for auth session cookies.
 * Production keeps SameSite=None + Secure by default to support split-origin deployments;
 * COOKIE_SAME_SITE ('lax' | 'strict' | 'none') may override this for same-site production setups.
 */
function getCookieOptions() {
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredSameSite = typeof process.env.COOKIE_SAME_SITE === 'string'
    ? process.env.COOKIE_SAME_SITE.trim().toLowerCase()
    : '';
  const allowedSameSite = new Set(['lax', 'strict', 'none']);

  const sameSite = allowedSameSite.has(configuredSameSite)
    ? configuredSameSite
    : (isProduction ? 'none' : 'lax');

  const secure = sameSite === 'none' ? true : isProduction;

  return {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: COOKIE_MAX_AGE,
    path: '/'
  };
}

module.exports = {
  COOKIE_NAME,
  TOKEN_EXPIRY,
  COOKIE_MAX_AGE,
  getJwtSecret,
  assertJwtConfig,
  getCookieOptions
};
