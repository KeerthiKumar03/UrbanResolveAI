const express = require('express');
const router = express.Router();
const {
  register,
  login,
  logout,
  getMe
} = require('../controllers/authController');
const { requireAuth } = require('../middleware/authMiddleware');

/**
 * @route   POST /api/auth/register
 * @desc    Public citizen registration
 * @access  Public
 */
router.post('/register', register);

/**
 * @route   POST /api/auth/login
 * @desc    Citizen login & credential verification
 * @access  Public
 */
router.post('/login', login);

/**
 * @route   POST /api/auth/logout
 * @desc    Clear auth cookie & session
 * @access  Public
 */
router.post('/logout', logout);

/**
 * @route   GET /api/auth/me
 * @desc    Get currently logged in citizen profile
 * @access  Private (JWT protected)
 */
router.get('/me', requireAuth, getMe);

module.exports = router;
