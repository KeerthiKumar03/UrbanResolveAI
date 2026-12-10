const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getJwtSecret, COOKIE_NAME } = require('../config/jwt');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Extracts JWT from HttpOnly cookie or Authorization Bearer header.
 */
function extractToken(req) {
  if (req.cookies && typeof req.cookies[COOKIE_NAME] === 'string' && req.cookies[COOKIE_NAME].trim()) {
    return req.cookies[COOKIE_NAME].trim();
  }

  if (typeof req.headers.authorization === 'string') {
    const parts = req.headers.authorization.split(' ');
    if (parts.length === 2 && /^Bearer$/i.test(parts[0]) && parts[1].trim()) {
      return parts[1].trim();
    }
  }

  return null;
}

/**
 * Middleware to verify JWT and authenticate requests.
 * Extracts token from HttpOnly cookie 'token' or 'Authorization: Bearer <token>' header.
 */
const requireAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in to continue.'
      });
    }

    const jwtSecret = getJwtSecret();

    // Verify token
    let decoded;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch (jwtErr) {
      if (jwtErr.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Your session has expired. Please log in again.'
        });
      }
      return res.status(401).json({
        success: false,
        code: 'TOKEN_INVALID',
        message: 'Invalid authentication token. Please log in again.'
      });
    }

    if (!decoded || typeof decoded.id !== 'string' || !OBJECT_ID_REGEX.test(decoded.id)) {
      return res.status(401).json({
        success: false,
        code: 'TOKEN_INVALID',
        message: 'Invalid authentication token. Please log in again.'
      });
    }

    // Verify user still exists in database
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User account not found or has been deactivated.'
      });
    }

    // Attach user to request
    req.user = user;
    next();
  } catch (error) {
    console.error('[AuthMiddleware] Error during authentication:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Internal authentication error.'
    });
  }
};

/**
 * Optional authentication middleware:
 * Attaches req.user if a valid token is present, but does not block requests if unauthenticated.
 */
const optionalAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);

    if (!token) {
      req.user = null;
      return next();
    }

    try {
      const jwtSecret = getJwtSecret();
      const decoded = jwt.verify(token, jwtSecret);
      if (decoded && typeof decoded.id === 'string' && OBJECT_ID_REGEX.test(decoded.id)) {
        const user = await User.findById(decoded.id).select('-password');
        req.user = user || null;
      } else {
        req.user = null;
      }
    } catch (e) {
      req.user = null;
    }

    next();
  } catch (error) {
    req.user = null;
    next();
  }
};

/**
 * Role-based access control middleware factory.
 * Must run after requireAuth so req.user is populated from the database.
 * Rejects unauthenticated requests with 401 and unauthorized roles with 403.
 */
const requireRole = (...allowedRoles) => {
  const roles = allowedRoles.flat().filter((r) => typeof r === 'string' && r.trim());

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in to continue.'
      });
    }

    const userRole = typeof req.user.role === 'string' ? req.user.role : null;
    if (!userRole || !roles.includes(userRole)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permission to perform this action.'
      });
    }

    next();
  };
};

module.exports = {
  requireAuth,
  optionalAuth,
  requireRole
};
