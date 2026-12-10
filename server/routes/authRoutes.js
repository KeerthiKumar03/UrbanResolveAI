const express = require('express');
const {
  register,
  login,
  logout,
  getMe
} = require('../controllers/authController');
const { requireAuth } = require('../middleware/authMiddleware');
const {
  loginLimiter: defaultLoginLimiter,
  registerLimiter: defaultRegisterLimiter
} = require('../middleware/rateLimitMiddleware');

function createAuthRouter({
  loginLimiter = defaultLoginLimiter,
  registerLimiter = defaultRegisterLimiter
} = {}) {
  const router = express.Router();

  /**
   * @route   POST /api/auth/register
   * @desc    Public citizen registration
   * @access  Public (Rate-limited)
   */
  router.post('/register', registerLimiter, register);

  /**
   * @route   POST /api/auth/login
   * @desc    Citizen/officer/admin login & credential verification
   * @access  Public (Rate-limited)
   */
  router.post('/login', loginLimiter, login);

  /**
   * @route   POST /api/auth/logout
   * @desc    Clear auth cookie & session
   * @access  Public
   */
  router.post('/logout', logout);

  /**
   * @route   GET /api/auth/me
   * @desc    Get currently logged in user profile
   * @access  Private (JWT protected)
   */
  router.get('/me', requireAuth, getMe);

  return router;
}

const defaultRouter = createAuthRouter();
defaultRouter.createAuthRouter = createAuthRouter;

module.exports = defaultRouter;
