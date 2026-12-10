const { rateLimit } = require('express-rate-limit');

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

function parsePositiveInt(rawValue, fallback) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return fallback;
  }
  const parsed = parseInt(String(rawValue), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Builds a uniform Express Rate Limit middleware with consistent JSON 429 payloads.
 */
function buildEndpointLimiter({ windowMs, max, code, message, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: (req, res, next, options) => {
      const resetTime = req.rateLimit?.resetTime;
      const retryAfterSeconds = resetTime
        ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
        : Math.ceil(options.windowMs / 1000);

      return res.status(options.statusCode || 429).json({
        success: false,
        code,
        message,
        retryAfterSeconds
      });
    }
  });
}

/**
 * Creates configured rate limiters for security-sensitive endpoints.
 * Optional overrides allow isolated testing of exact thresholds without altering production defaults.
 */
function createRateLimiters(overrides = {}) {
  const loginCfg = overrides.login || {};
  const registerCfg = overrides.register || {};
  const uploadCfg = overrides.upload || {};
  const complaintCreateCfg = overrides.complaintCreate || {};
  const trackCfg = overrides.track || {};

  return {
    loginLimiter: buildEndpointLimiter({
      windowMs: parsePositiveInt(loginCfg.windowMs ?? process.env.RATE_LIMIT_LOGIN_WINDOW_MS, FIFTEEN_MINUTES_MS),
      max: parsePositiveInt(loginCfg.max ?? process.env.RATE_LIMIT_LOGIN_MAX, 15),
      code: 'LOGIN_RATE_LIMIT_EXCEEDED',
      message: 'Too many login attempts. Please wait before trying again.'
    }),
    registerLimiter: buildEndpointLimiter({
      windowMs: parsePositiveInt(registerCfg.windowMs ?? process.env.RATE_LIMIT_REGISTER_WINDOW_MS, ONE_HOUR_MS),
      max: parsePositiveInt(registerCfg.max ?? process.env.RATE_LIMIT_REGISTER_MAX, 10),
      code: 'REGISTER_RATE_LIMIT_EXCEEDED',
      message: 'Too many registration attempts from this IP. Please try again later.'
    }),
    uploadLimiter: buildEndpointLimiter({
      windowMs: parsePositiveInt(uploadCfg.windowMs ?? process.env.RATE_LIMIT_UPLOAD_WINDOW_MS, FIFTEEN_MINUTES_MS),
      max: parsePositiveInt(uploadCfg.max ?? process.env.RATE_LIMIT_UPLOAD_MAX, 25),
      code: 'UPLOAD_RATE_LIMIT_EXCEEDED',
      message: 'Image upload limit exceeded. Please wait before uploading more files.'
    }),
    complaintCreateLimiter: buildEndpointLimiter({
      windowMs: parsePositiveInt(complaintCreateCfg.windowMs ?? process.env.RATE_LIMIT_COMPLAINT_WINDOW_MS, FIFTEEN_MINUTES_MS),
      max: parsePositiveInt(complaintCreateCfg.max ?? process.env.RATE_LIMIT_COMPLAINT_MAX, 20),
      code: 'COMPLAINT_CREATE_RATE_LIMIT_EXCEEDED',
      message: 'Too many complaint submissions received. Please wait before submitting another report.'
    }),
    trackLimiter: buildEndpointLimiter({
      windowMs: parsePositiveInt(trackCfg.windowMs ?? process.env.RATE_LIMIT_TRACK_WINDOW_MS, FIFTEEN_MINUTES_MS),
      max: parsePositiveInt(trackCfg.max ?? process.env.RATE_LIMIT_TRACK_MAX, 60),
      code: 'TRACK_RATE_LIMIT_EXCEEDED',
      message: 'Too many tracking requests. Please slow down and try again shortly.'
    })
  };
}

const defaultLimiters = createRateLimiters();

module.exports = {
  ...defaultLimiters,
  createRateLimiters
};
