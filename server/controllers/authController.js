const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getJwtSecret, TOKEN_EXPIRY, COOKIE_NAME, getCookieOptions } = require('../config/jwt');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Helper to generate JWT token
 */
function generateToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
      name: user.name
    },
    getJwtSecret(),
    { expiresIn: TOKEN_EXPIRY }
  );
}

/**
 * Helper to set HttpOnly auth cookie
 */
function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, getCookieOptions());
}

/**
 * POST /api/auth/register
 * Public citizen registration endpoint
 */
const register = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const { name, email, password } = req.body;

    // 1. Validation: Required fields & bounds matching User schema
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Full name is required.'
      });
    }

    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Full name must be between 2 and 100 characters long.'
      });
    }

    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    if (typeof password !== 'string' || !password.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Password is required.'
      });
    }

    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password must be between 6 and 128 characters long.'
      });
    }

    // 2. Duplicate email check
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists. Please sign in.'
      });
    }

    // 3. Create user (Enforce citizen role for public registration)
    const newUser = new User({
      name: cleanName,
      email: cleanEmail,
      password: password,
      role: 'citizen' // Public registration strictly creates citizen accounts
    });

    const savedUser = await newUser.save();

    // 4. Generate JWT & set HttpOnly cookie
    const token = generateToken(savedUser);
    setAuthCookie(res, token);

    return res.status(201).json({
      success: true,
      message: 'Citizen account created successfully.',
      token,
      user: savedUser.toSafeObject()
    });
  } catch (error) {
    console.error('[AuthController] Error in register:', error.message);
    // MongoDB duplicate key error check (E11000)
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.'
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Registration failed due to a server error. Please try again.'
    });
  }
};

/**
 * POST /api/auth/login
 * Real credential verification endpoint
 */
const login = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const { email, password } = req.body;

    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    if (password.length > 128) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    // Find user with password included explicitly
    const user = await User.findOne({ email: cleanEmail }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    // Compare bcrypt password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    // Generate JWT & set HttpOnly cookie
    const token = generateToken(user);
    setAuthCookie(res, token);

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully.',
      token,
      user: user.toSafeObject()
    });
  } catch (error) {
    console.error('[AuthController] Error in login:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Login failed due to a server error. Please try again.'
    });
  }
};

/**
 * POST /api/auth/logout
 * Clears authentication session & cookie
 */
const logout = async (req, res) => {
  try {
    const { maxAge, ...clearOptions } = getCookieOptions();
    res.clearCookie(COOKIE_NAME, clearOptions);

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.'
    });
  } catch (error) {
    console.error('[AuthController] Error in logout:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to log out cleanly.'
    });
  }
};

/**
 * GET /api/auth/me
 * Retrieves authenticated user's profile
 */
const getMe = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      user: req.user.toSafeObject()
    });
  } catch (error) {
    console.error('[AuthController] Error in getMe:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve user profile.'
    });
  }
};

module.exports = {
  register,
  login,
  logout,
  getMe
};
