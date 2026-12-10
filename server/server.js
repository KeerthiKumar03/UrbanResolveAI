const dotenv = require('dotenv');

// Load environment variables before importing modules that rely on process.env
dotenv.config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const { assertJwtConfig } = require('./config/jwt');
const { startUploadCleanupScheduler } = require('./services/uploadCleanupService');
const { createRateLimiters } = require('./middleware/rateLimitMiddleware');
const {
  getAllowedOrigins,
  createCsrfOriginProtection
} = require('./middleware/csrfMiddleware');
const healthRoutes = require('./routes/healthRoutes');
const departmentRoutes = require('./routes/departmentRoutes');
const { createAuthRouter } = require('./routes/authRoutes');
const { createComplaintRouter } = require('./routes/complaintRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { createUploadRouter } = require('./routes/uploadRoutes');

// Fail safely at startup if required authentication configuration is missing
try {
  assertJwtConfig();
} catch (configError) {
  console.error(configError.message);
  process.exit(1);
}

/**
 * Safely parses Express trust proxy configuration for reverse-proxy IP rate limiting.
 * Uses single hop (1) by default instead of permissive boolean true to prevent X-Forwarded-For spoofing.
 */
function resolveTrustProxy(rawValue) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return 1;
  }
  const normalized = String(rawValue).trim().toLowerCase();
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  const hops = parseInt(normalized, 10);
  if (Number.isFinite(hops) && hops >= 0) {
    return hops;
  }
  return 1;
}

function createApp(options = {}) {
  const app = express();
  const allowedOrigins = getAllowedOrigins(options.allowedOrigins || null);
  const limiters = createRateLimiters(options.rateLimits || {});
  const verifyCsrfOrigin = createCsrfOriginProtection({
    allowedOrigins: Array.from(allowedOrigins)
  });

  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? resolveTrustProxy(process.env.TRUST_PROXY));

  // Security headers compatible with cross-origin SPA assets, API JSON, and Leaflet OSM tiles
  app.use(helmet({
    // Cross-origin <img> loading of authenticated complaint images from CLIENT_URL requires cross-origin CORP
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org'],
        connectSrc: ["'self'", ...Array.from(allowedOrigins)]
      }
    }
  }));

  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests without Origin (server-to-server, same-origin subresources) or explicitly trusted origins
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  }));

  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  // Disable public static serving of complaint evidence files
  app.use('/uploads', (req, res) => {
    return res.status(404).json({
      success: false,
      message: 'Public image access is disabled. Use the authenticated complaint image endpoint.'
    });
  });

  // Apply Origin / Referer CSRF protection on state-changing API requests
  app.use('/api', verifyCsrfOrigin);

  // Routes
  app.use('/api', healthRoutes);
  app.use('/api/departments', departmentRoutes);
  app.use('/api/auth', createAuthRouter({
    loginLimiter: limiters.loginLimiter,
    registerLimiter: limiters.registerLimiter
  }));
  app.use('/api/complaints', createComplaintRouter({
    complaintCreateLimiter: limiters.complaintCreateLimiter,
    trackLimiter: limiters.trackLimiter
  }));
  app.use('/api/admin', adminRoutes);
  app.use('/api/uploads', createUploadRouter({
    uploadLimiter: limiters.uploadLimiter
  }));

  // Root fallback
  app.get('/', (req, res) => {
    res.json({
      project: 'UrbanResolve AI',
      status: 'Backend operational',
      healthCheck: '/api/health'
    });
  });

  // Handle oversized payloads, malformed JSON, and unexpected errors without leaking internals
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({
        success: false,
        message: 'Request payload exceeds the maximum allowed size.'
      });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({
        success: false,
        message: 'Invalid JSON request payload.'
      });
    }
    console.error('[UrbanResolve Server] Unhandled request error:', err ? err.message : 'Unknown error');
    return res.status(500).json({
      success: false,
      message: 'An internal server error occurred.'
    });
  });

  return app;
}

const app = createApp();
const PORT = process.env.PORT || 5000;

if (require.main === module) {
  connectDB();
  startUploadCleanupScheduler();
  app.listen(PORT, () => {
    console.log(`[UrbanResolve Server] Backend running on port ${PORT}`);
    console.log(`[UrbanResolve Server] Health endpoint: http://localhost:${PORT}/api/health`);
  });
}

module.exports = app;
module.exports.createApp = createApp;
module.exports.resolveTrustProxy = resolveTrustProxy;
