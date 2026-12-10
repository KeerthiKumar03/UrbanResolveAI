const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '.env') });

// Isolate uploads directory so tests never touch user development uploads
const isolatedUploadsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'urbanresolve_sec_uploads_'));
process.env.UPLOADS_DIR = isolatedUploadsRoot;

// Ensure JWT_SECRET exists in isolated test environments if .env wasn't loaded
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'isolated_test_jwt_secret_for_security_verification_only_32chars';
}

const mongoose = require('mongoose');
const User = require('./models/User');
const Complaint = require('./models/Complaint');
const { getCookieOptions } = require('./config/jwt');
const { createApp } = require('./server');
const {
  validateImageReference,
  resolveSafeComplaintImageUrl
} = require('./controllers/complaintController');
const {
  detectMetadataMarkers,
  resolveStoredImagePath,
  deleteStoredFile,
  saveComplaintImage
} = require('./services/storageService');

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

// Minimal valid JPEG SOI + APP1(EXIF) segment + EOI for metadata marker test
const JPEG_WITH_EXIF_SEGMENT = Buffer.from([
  0xff, 0xd8, // SOI
  0xff, 0xe1, 0x00, 0x08, // APP1 length 8
  0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
  0xff, 0xd9 // EOI
]);

function extractSessionCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  return setCookie.split(';')[0];
}

async function runTests() {
  console.log('=== PHASE 3A.1 SECURITY HARDENING VERIFICATION ===\n');
  const createdStorageKeys = [];
  const isolatedDbName = `urbanresolve_security_test_${Date.now()}`;
  const baseUri = (process.env.MONGODB_URI || 'mongodb://localhost:27017/urbanresolve').replace(/\/[^/?]+(\?.*)?$/, '');
  const isolatedUri = `${baseUri}/${isolatedDbName}`;

  let httpServer = null;

  try {
    // -------------------------------------------------------------------------
    // PART 1: Pure unit assertions (SSRF validation, storage containment, EXIF marker scan, cookie config)
    // -------------------------------------------------------------------------
    console.log('1. Verifying pure helper validations...');

    // SSRF & URL rejection on new complaints
    for (const badUrl of [
      'http://169.254.169.254/latest/meta-data/',
      'https://evil.example.com/pothole.jpg',
      '//evil.example.com/pothole.jpg',
      'blob:http://localhost:5173/123',
      'data:image/png;base64,AAAA',
      'javascript:alert(1)',
      'file:///etc/passwd',
      '/uploads/complaints/../../.env',
      '/uploads/complaints/not-a-uuid.jpg'
    ]) {
      const check = validateImageReference(badUrl);
      assert.strictEqual(check.valid, false, `Expected external/unsafe URL to be rejected: ${badUrl}`);
    }

    const validUuid = crypto.randomUUID();
    const validLocalCheck = validateImageReference(`/uploads/complaints/${validUuid}.png`);
    assert.strictEqual(validLocalCheck.valid, true);
    assert.strictEqual(validLocalCheck.storageKey, `complaints/${validUuid}.png`);
    assert.strictEqual(validateImageReference('').valid, true);

    // Path confinement
    assert.strictEqual(resolveStoredImagePath('../server.js'), null);
    assert.strictEqual(resolveStoredImagePath('complaints\\test.png'), null);
    assert.strictEqual(resolveStoredImagePath(`complaints/${validUuid}.png`) !== null, true);

    // EXIF marker inspection helper
    const exifInspection = detectMetadataMarkers(JPEG_WITH_EXIF_SEGMENT);
    assert.strictEqual(exifInspection.hasMetadataMarkers, true);
    assert(exifInspection.markers.includes('JPEG_APP1_EXIF_OR_XMP'));
    assert.strictEqual(detectMetadataMarkers(TINY_PNG_BUFFER).hasMetadataMarkers, false);

    // Cookie security options across environments
    const prevEnv = process.env.NODE_ENV;
    const prevSameSite = process.env.COOKIE_SAME_SITE;
    process.env.NODE_ENV = 'development';
    delete process.env.COOKIE_SAME_SITE;
    const devOpts = getCookieOptions();
    assert.strictEqual(devOpts.httpOnly, true);
    assert.strictEqual(devOpts.sameSite, 'lax');
    assert.strictEqual(devOpts.secure, false);

    process.env.NODE_ENV = 'production';
    const prodOpts = getCookieOptions();
    assert.strictEqual(prodOpts.httpOnly, true);
    assert.strictEqual(prodOpts.sameSite, 'none');
    assert.strictEqual(prodOpts.secure, true);

    process.env.COOKIE_SAME_SITE = 'strict';
    const strictProdOpts = getCookieOptions();
    assert.strictEqual(strictProdOpts.sameSite, 'strict');
    assert.strictEqual(strictProdOpts.secure, true);

    process.env.NODE_ENV = prevEnv;
    if (prevSameSite === undefined) delete process.env.COOKIE_SAME_SITE;
    else process.env.COOKIE_SAME_SITE = prevSameSite;

    // Legacy compatibility formatting helper
    assert.strictEqual(
      resolveSafeComplaintImageUrl({
        complaintId: 'UR-9991',
        imageUrl: 'https://legacy.example/img.jpg',
        imageMetadata: { storageKey: '' }
      }),
      'https://legacy.example/img.jpg'
    );
    assert.strictEqual(
      resolveSafeComplaintImageUrl({
        complaintId: 'UR-9992',
        imageUrl: `/uploads/complaints/${validUuid}.png`,
        imageMetadata: { storageKey: '' }
      }),
      '/api/complaints/UR-9992/image'
    );

    console.log('   Pure unit checks passed.\n');

    // -------------------------------------------------------------------------
    // PART 2: Isolated Express + MongoDB Integration Suite
    // -------------------------------------------------------------------------
    console.log(`2. Connecting to isolated test DB (${isolatedDbName})...`);
    await mongoose.connect(isolatedUri);

    const app = createApp({
      allowedOrigins: ['http://localhost:5173'],
      rateLimits: {
        login: { windowMs: 60000, max: 3 },
        register: { windowMs: 60000, max: 3 },
        upload: { windowMs: 60000, max: 3 },
        complaintCreate: { windowMs: 60000, max: 3 },
        track: { windowMs: 60000, max: 3 }
      }
    });

    httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = httpServer.address().port;
    const BASE = `http://127.0.0.1:${port}`;
    const API = `${BASE}/api`;
    console.log(`   Isolated test server listening on ${BASE}\n`);

    // -------------------------------------------------------------------------
    // 2A. Security Headers & Payload Size Limits
    // -------------------------------------------------------------------------
    console.log('3. Testing Helmet security headers and payload size limit...');
    const healthRes = await fetch(`${API}/health`);
    assert.strictEqual(healthRes.status, 200);
    assert.strictEqual(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.strictEqual(healthRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.strictEqual(healthRes.headers.get('x-powered-by'), null);
    assert(healthRes.headers.get('content-security-policy'));

    const bigPayloadRes = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'http://localhost:5173',
        'X-Forwarded-For': '203.0.113.1'
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(150 * 1024) })
    });
    assert.strictEqual(bigPayloadRes.status, 413);
    console.log('   Helmet headers and 100kb JSON payload limit enforced (413).\n');

    // -------------------------------------------------------------------------
    // 2B. Setup Users (Owner Citizen, Other Citizen, Assigned Officer, Unassigned Officer, Admin)
    // -------------------------------------------------------------------------
    console.log('4. Creating isolated test users...');
    const ownerUser = await User.create({
      name: 'Owner Citizen',
      email: 'owner@test.local',
      password: 'Password123!',
      role: 'citizen'
    });
    const otherCitizen = await User.create({
      name: 'Other Citizen',
      email: 'other@test.local',
      password: 'Password123!',
      role: 'citizen'
    });
    const assignedOfficer = await User.create({
      name: 'Assigned Officer',
      email: 'assigned.officer@test.local',
      password: 'Password123!',
      role: 'officer',
      department: 'Roads'
    });
    const unassignedOfficer = await User.create({
      name: 'Other Officer',
      email: 'other.officer@test.local',
      password: 'Password123!',
      role: 'officer',
      department: 'Sanitation'
    });
    const adminUser = await User.create({
      name: 'Admin User',
      email: 'admin@test.local',
      password: 'Password123!',
      role: 'admin'
    });

    async function signIn(email, ip) {
      const r = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'http://localhost:5173',
          'X-Forwarded-For': ip
        },
        body: JSON.stringify({ email, password: 'Password123!' })
      });
      const d = await r.json();
      assert.strictEqual(r.status, 200, `Login failed for ${email}: ${JSON.stringify(d)}`);
      return { token: d.token, cookie: extractSessionCookie(r) };
    }

    const ownerAuth = await signIn(ownerUser.email, '198.51.100.10');
    const otherAuth = await signIn(otherCitizen.email, '198.51.100.11');
    const assignedAuth = await signIn(assignedOfficer.email, '198.51.100.12');
    const unassignedAuth = await signIn(unassignedOfficer.email, '198.51.100.13');
    const adminAuth = await signIn(adminUser.email, '198.51.100.14');
    console.log('   All 5 test accounts authenticated cleanly.\n');

    // -------------------------------------------------------------------------
    // 2C. CSRF / Origin Protection
    // -------------------------------------------------------------------------
    console.log('5. Testing CSRF / Origin validation on state-changing routes...');

    // Untrusted Origin with valid session cookie -> 403
    const evilOriginRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': ownerAuth.cookie,
        'Origin': 'https://evil-attacker.example'
      },
      body: JSON.stringify({ category: 'pothole', location: 'Main Street Zone 1' })
    });
    assert.strictEqual(evilOriginRes.status, 403);
    assert.strictEqual((await evilOriginRes.json()).code, 'CSRF_ORIGIN_DENIED');

    // Opaque null Origin -> 403
    const nullOriginRes = await fetch(`${API}/auth/logout`, {
      method: 'POST',
      headers: {
        'Cookie': ownerAuth.cookie,
        'Origin': 'null'
      }
    });
    assert.strictEqual(nullOriginRes.status, 403);

    // Untrusted Referer without Origin -> 403
    const badRefererRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': ownerAuth.cookie,
        'Referer': 'https://phishing.example/form'
      },
      body: JSON.stringify({ category: 'pothole', location: 'Main Street Zone 1' })
    });
    assert.strictEqual(badRefererRes.status, 403);

    // Cookie-authenticated unsafe request missing BOTH Origin and Referer -> 403
    const missingOriginCookieRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': ownerAuth.cookie
      },
      body: JSON.stringify({ category: 'pothole', location: 'Main Street Zone 1' })
    });
    assert.strictEqual(missingOriginCookieRes.status, 403);
    assert.strictEqual((await missingOriginCookieRes.json()).code, 'CSRF_ORIGIN_REQUIRED');

    // Legitimate non-browser Bearer request without Origin -> allowed (tested cleanly via /auth/me check + complaint later)
    const bearerComplaintRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${ownerAuth.token}`,
        'X-Forwarded-For': '198.51.100.20'
      },
      body: JSON.stringify({
        category: 'streetlight',
        location: 'Bearer API Road Sector 9',
        title: 'Dark junction lamp'
      })
    });
    assert.strictEqual(bearerComplaintRes.status, 201);
    console.log('   CSRF Origin/Referer validation passed for browser cookies and Bearer CLI clients.\n');

    // -------------------------------------------------------------------------
    // 2D. SSRF Rejection + Real Upload + Private Authorized Image Serving
    // -------------------------------------------------------------------------
    console.log('6. Testing SSRF URL rejection, two-step upload metadata linking, and private image RBAC...');

    // External imageUrl rejected on new complaint
    const ssrfRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': ownerAuth.cookie,
        'Origin': 'http://localhost:5173',
        'X-Forwarded-For': '198.51.100.21'
      },
      body: JSON.stringify({
        category: 'pothole',
        location: 'SSRF Test Avenue 101',
        imageUrl: 'https://evil.example/payload.jpg'
      })
    });
    assert.strictEqual(ssrfRes.status, 400);

    // Non-existent managed upload reference rejected
    const fakeLocalRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': ownerAuth.cookie,
        'Origin': 'http://localhost:5173',
        'X-Forwarded-For': '198.51.100.22'
      },
      body: JSON.stringify({
        category: 'pothole',
        location: 'Missing Image Road 202',
        imageUrl: `/uploads/complaints/${crypto.randomUUID()}.png`
      })
    });
    assert.strictEqual(fakeLocalRes.status, 400);

    // Upload genuine PNG with allowed Origin + Cookie
    const form = new FormData();
    form.append('image', new Blob([TINY_PNG_BUFFER], { type: 'image/png' }), 'evidence.png');
    const uploadRes = await fetch(`${API}/uploads/image`, {
      method: 'POST',
      headers: {
        'Cookie': ownerAuth.cookie,
        'Origin': 'http://localhost:5173',
        'X-Forwarded-For': '198.51.100.23'
      },
      body: form
    });
    const uploadData = await uploadRes.json();
    assert.strictEqual(uploadRes.status, 201, `Upload failed: ${JSON.stringify(uploadData)}`);
    createdStorageKeys.push(uploadData.image.storageKey);

    // Public static /uploads MUST be disabled
    const publicStaticRes = await fetch(`${BASE}${uploadData.image.url}`);
    assert.strictEqual(publicStaticRes.status, 404);

    // Create complaint referencing uploaded image
    const createRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': ownerAuth.cookie,
        'Origin': 'http://localhost:5173',
        'X-Forwarded-For': '198.51.100.23'
      },
      body: JSON.stringify({
        category: 'pothole',
        location: 'MG Road Junction Zone 4',
        coordinates: { lat: 12.9716, lng: 77.5946 },
        locationSource: 'gps',
        imageUrl: uploadData.image.url
      })
    });
    const createData = await createRes.json();
    assert.strictEqual(createRes.status, 201, `Create failed: ${JSON.stringify(createData)}`);
    const cid = createData.complaint.complaintId;
    assert.strictEqual(createData.complaint.imageUrl, `/api/complaints/${cid}/image`);

    // Verify imageMetadata was persisted cleanly on two-step upload (matching sanitized Sharp output)
    const dbComplaint = await Complaint.findOne({ complaintId: cid }).lean();
    assert.strictEqual(dbComplaint.imageMetadata.storageKey, uploadData.image.storageKey);
    assert.strictEqual(dbComplaint.imageMetadata.mimeType, 'image/png');
    assert.strictEqual(dbComplaint.imageMetadata.sizeBytes, uploadData.image.sizeBytes);
    assert(dbComplaint.imageMetadata.sizeBytes > 0);

    // Another citizen tries to reuse the same upload URL -> 409
    const hijackRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': otherAuth.cookie,
        'Origin': 'http://localhost:5173',
        'X-Forwarded-For': '198.51.100.24'
      },
      body: JSON.stringify({
        category: 'garbage',
        location: 'Distinct Unrelated Alley 88',
        imageUrl: uploadData.image.url
      })
    });
    assert.strictEqual(hijackRes.status, 409);

    // Admin assigns complaint to assignedOfficer
    const assignRes = await fetch(`${API}/complaints/${cid}/assign`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': adminAuth.cookie,
        'Origin': 'http://localhost:5173'
      },
      body: JSON.stringify({ officerId: assignedOfficer._id.toString(), department: 'Roads' })
    });
    assert.strictEqual(assignRes.status, 200);

    // Private image authorization matrix:
    const imgEndpoint = `${API}/complaints/${cid}/image`;

    // Unauthenticated -> 401
    assert.strictEqual((await fetch(imgEndpoint)).status, 401);
    // Other citizen -> 403
    assert.strictEqual((await fetch(imgEndpoint, { headers: { Cookie: otherAuth.cookie } })).status, 403);
    // Unassigned officer -> 403
    assert.strictEqual((await fetch(imgEndpoint, { headers: { Cookie: unassignedAuth.cookie } })).status, 403);

    // Owner citizen -> 200 + strict headers + exact bytes
    const ownerImgRes = await fetch(imgEndpoint, { headers: { Cookie: ownerAuth.cookie } });
    assert.strictEqual(ownerImgRes.status, 200);
    assert.strictEqual(ownerImgRes.headers.get('content-type'), 'image/png');
    assert.strictEqual(ownerImgRes.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(ownerImgRes.headers.get('content-security-policy'), "default-src 'none'");
    assert.strictEqual(ownerImgRes.headers.get('cache-control'), 'private, no-store');
    const fetchedBuf = Buffer.from(await ownerImgRes.arrayBuffer());
    const storedDiskBuf = fs.readFileSync(resolveStoredImagePath(uploadData.image.storageKey));
    assert(fetchedBuf.equals(storedDiskBuf), 'Served image bytes do not match stored sanitized image file');

    // Assigned officer -> 200
    assert.strictEqual((await fetch(imgEndpoint, { headers: { Cookie: assignedAuth.cookie } })).status, 200);
    // Admin -> 200
    assert.strictEqual((await fetch(imgEndpoint, { headers: { Cookie: adminAuth.cookie } })).status, 200);

    // Public tracking must NOT expose private image data
    const trackRes = await fetch(`${API}/complaints/track/${cid}`, {
      headers: { 'X-Forwarded-For': '198.51.100.30' }
    });
    const trackData = await trackRes.json();
    assert.strictEqual(trackRes.status, 200);
    assert.strictEqual(trackData.complaint.imageUrl, undefined);
    assert.strictEqual(trackData.complaint.imageMetadata, undefined);
    assert.strictEqual(trackData.complaint.coordinates, undefined);
    console.log('   Private image authorization, headers, public tracking privacy, and upload binding passed.\n');

    // -------------------------------------------------------------------------
    // 2E. Legacy DB Record Compatibility
    // -------------------------------------------------------------------------
    console.log('7. Testing legacy complaint image compatibility...');
    const legacyStored = await saveComplaintImage({
      buffer: TINY_PNG_BUFFER,
      mimetype: 'image/png'
    });
    createdStorageKeys.push(legacyStored.storageKey);

    await Complaint.create({
      complaintId: 'UR-LEGACY-LOCAL',
      userId: ownerUser._id.toString(),
      category: 'drainage',
      location: 'Legacy Canal Street 12',
      imageUrl: legacyStored.url, // Stored as /uploads/complaints/... without imageMetadata
      status: 'Submitted'
    });

    await Complaint.create({
      complaintId: 'UR-LEGACY-EXT',
      userId: ownerUser._id.toString(),
      category: 'garbage',
      location: 'Legacy External URL Street 15',
      imageUrl: 'https://legacy-cdn.example/photo.jpg',
      status: 'Submitted'
    });

    const legLocalGet = await fetch(`${API}/complaints/UR-LEGACY-LOCAL`, {
      headers: { Cookie: ownerAuth.cookie }
    });
    assert.strictEqual(legLocalGet.status, 200);
    const legLocalBody = await legLocalGet.json();
    assert.strictEqual(legLocalBody.complaint.imageUrl, '/api/complaints/UR-LEGACY-LOCAL/image');

    const legLocalImg = await fetch(`${API}/complaints/UR-LEGACY-LOCAL/image`, {
      headers: { Cookie: ownerAuth.cookie }
    });
    assert.strictEqual(legLocalImg.status, 200);

    const legExtGet = await fetch(`${API}/complaints/UR-LEGACY-EXT`, {
      headers: { Cookie: ownerAuth.cookie }
    });
    const legExtBody = await legExtGet.json();
    assert.strictEqual(legExtBody.complaint.imageUrl, 'https://legacy-cdn.example/photo.jpg');

    // Never fetches external URLs from backend image route
    const legExtImg = await fetch(`${API}/complaints/UR-LEGACY-EXT/image`, {
      headers: { Cookie: ownerAuth.cookie }
    });
    assert.strictEqual(legExtImg.status, 404);
    console.log('   Legacy record compatibility checks passed.\n');

    // -------------------------------------------------------------------------
    // 2F. Rate Limiting Enforcement Across All 5 Endpoints + Proxy IP Isolation
    // -------------------------------------------------------------------------
    console.log('8. Testing rate limiting across login, register, upload, create, and track...');

    // Login limit = 3 for isolated test IP 203.0.113.50
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.50' },
        body: JSON.stringify({ email: ownerUser.email, password: 'WrongPassword!' })
      });
      assert.strictEqual(r.status, 401);
    }
    const loginBlocked = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.50' },
      body: JSON.stringify({ email: ownerUser.email, password: 'WrongPassword!' })
    });
    assert.strictEqual(loginBlocked.status, 429);
    assert.strictEqual((await loginBlocked.json()).code, 'LOGIN_RATE_LIMIT_EXCEEDED');

    // Different IP is unaffected (verifies safe reverse-proxy IP isolation)
    const otherIpLogin = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.51' },
      body: JSON.stringify({ email: ownerUser.email, password: 'Password123!' })
    });
    assert.strictEqual(otherIpLogin.status, 200);

    // Register limit = 3
    for (let i = 0; i < 3; i++) {
      await fetch(`${API}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.60' },
        body: JSON.stringify({ name: 'Test User', email: 'bad-email', password: 'Password123!' })
      });
    }
    const regBlocked = await fetch(`${API}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.60' },
      body: JSON.stringify({ name: 'Test User', email: 'bad-email', password: 'Password123!' })
    });
    assert.strictEqual(regBlocked.status, 429);
    assert.strictEqual((await regBlocked.json()).code, 'REGISTER_RATE_LIMIT_EXCEEDED');

    // Upload limit = 3
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${API}/uploads/image`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${ownerAuth.token}`, 'X-Forwarded-For': '203.0.113.70' }
      });
      assert.strictEqual(r.status, 400); // Missing file still counts toward upload quota
    }
    const uploadBlocked = await fetch(`${API}/uploads/image`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${ownerAuth.token}`, 'X-Forwarded-For': '203.0.113.70' }
    });
    assert.strictEqual(uploadBlocked.status, 429);
    assert.strictEqual((await uploadBlocked.json()).code, 'UPLOAD_RATE_LIMIT_EXCEEDED');

    // Complaint create limit = 3
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${API}/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${ownerAuth.token}`,
          'X-Forwarded-For': '203.0.113.80'
        },
        body: JSON.stringify({})
      });
      assert.strictEqual(r.status, 400);
    }
    const createBlocked = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${ownerAuth.token}`,
        'X-Forwarded-For': '203.0.113.80'
      },
      body: JSON.stringify({})
    });
    assert.strictEqual(createBlocked.status, 429);
    assert.strictEqual((await createBlocked.json()).code, 'COMPLAINT_CREATE_RATE_LIMIT_EXCEEDED');

    // Public tracking limit = 3
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${API}/complaints/track/${cid}`, {
        headers: { 'X-Forwarded-For': '203.0.113.90' }
      });
      assert.strictEqual(r.status, 200);
    }
    const trackBlocked = await fetch(`${API}/complaints/track/${cid}`, {
      headers: { 'X-Forwarded-For': '203.0.113.90' }
    });
    assert.strictEqual(trackBlocked.status, 429);
    assert.strictEqual((await trackBlocked.json()).code, 'TRACK_RATE_LIMIT_EXCEEDED');

    // Ordinary authenticated reads remain unrestricted across many requests
    for (let i = 0; i < 8; i++) {
      const r = await fetch(`${API}/complaints/my`, {
        headers: { Cookie: ownerAuth.cookie, 'X-Forwarded-For': '203.0.113.95' }
      });
      assert.strictEqual(r.status, 200);
    }

    console.log('   All 5 endpoint rate limiters & reverse proxy IP isolation verified.\n');
    console.log('PHASE_3A_1_SECURITY_HARDENING_PASSED');
  } finally {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    for (const key of createdStorageKeys) {
      await deleteStoredFile(key);
    }
    fs.rmSync(isolatedUploadsRoot, { recursive: true, force: true });
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }
}

runTests().catch((err) => {
  console.error('\nSECURITY TEST FAILURE:', err);
  process.exit(1);
});
