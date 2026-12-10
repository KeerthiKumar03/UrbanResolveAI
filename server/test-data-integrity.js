const assert = require('assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '.env') });

// Isolate uploads directory so tests never touch user development uploads
const isolatedUploadsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'urbanresolve_int_uploads_'));
process.env.UPLOADS_DIR = isolatedUploadsRoot;

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'isolated_test_jwt_secret_for_data_integrity_only_32chars';
}

const mongoose = require('mongoose');
const User = require('./models/User');
const Complaint = require('./models/Complaint');
const Counter = require('./models/Counter');
const PendingUpload = require('./models/PendingUpload');
const { createApp } = require('./server');
const {
  checkDuplicate,
  calculateDistanceMeters,
  hasValidCoordinates
} = require('./services/duplicateDetectionService');
const {
  resolveStoredImagePath,
  deleteStoredFile
} = require('./services/storageService');

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function extractSessionCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  return setCookie.split(';')[0];
}

function fileExistsOnDisk(storageKey) {
  const p = resolveStoredImagePath(storageKey);
  return Boolean(p && fs.existsSync(p));
}

async function runTests() {
  console.log('=== PHASE 3A.2 DATA INTEGRITY & WORKFLOW VERIFICATION ===\n');
  const createdStorageKeys = [];
  const isolatedDbName = `urbanresolve_integrity_test_${Date.now()}`;
  const baseUri = (process.env.MONGODB_URI || 'mongodb://localhost:27017/urbanresolve').replace(/\/[^/?]+(\?.*)?$/, '');
  const isolatedUri = `${baseUri}/${isolatedDbName}`;

  let httpServer = null;

  try {
    // -------------------------------------------------------------------------
    // PART 1: Duplicate Detection Unit Tests
    // -------------------------------------------------------------------------
    console.log('1. Testing duplicateDetectionService rules...');

    const existingGpsComplaint = {
      complaintId: 'UR-5001',
      category: 'pothole',
      location: 'MG Road Main Arterial Junction',
      coordinates: { lat: 12.9716, lng: 77.5946 },
      status: 'Submitted'
    };

    // Nearby valid GPS coordinates (~25m away) -> duplicate
    const nearCheck = checkDuplicate(
      {
        category: 'pothole',
        location: 'Completely Different Landmark Name',
        coordinates: { lat: 12.9718, lng: 77.5947 }
      },
      [existingGpsComplaint]
    );
    assert.strictEqual(nearCheck.isDuplicate, true, 'Expected nearby GPS coordinates to match as duplicate');
    assert.strictEqual(nearCheck.matchedComplaint.complaintId, 'UR-5001');
    assert(nearCheck.distanceMeters <= 100);

    // Distant valid GPS coordinates (~1.6km away) EVEN ON IDENTICAL STREET -> NOT duplicate!
    const distantSameStreetCheck = checkDuplicate(
      {
        category: 'pothole',
        location: 'MG Road Main Arterial Junction',
        coordinates: { lat: 12.9860, lng: 77.5946 }
      },
      [existingGpsComplaint]
    );
    assert.strictEqual(
      distantSameStreetCheck.isDuplicate,
      false,
      'Distant GPS coordinates outside radius MUST NOT fall back to street-name substring matching'
    );

    // Missing coordinates on incoming complaint -> falls back safely to normalized text matching
    const missingCoordsMatch = checkDuplicate(
      {
        category: 'pothole',
        location: '  mg road main   arterial junction ',
        coordinates: { lat: null, lng: null }
      },
      [existingGpsComplaint]
    );
    assert.strictEqual(missingCoordsMatch.isDuplicate, true);
    assert.strictEqual(missingCoordsMatch.distanceMeters, null);

    // Missing coordinates + distinct street -> not duplicate
    const missingCoordsDistinct = checkDuplicate(
      {
        category: 'pothole',
        location: 'Indiranagar 100ft Cross',
        coordinates: null
      },
      [existingGpsComplaint]
    );
    assert.strictEqual(missingCoordsDistinct.isDuplicate, false);

    // Invalid coordinates handled cleanly without throwing or NaN distance
    assert.strictEqual(hasValidCoordinates({ lat: 'abc', lng: 'xyz' }), false);
    assert.strictEqual(hasValidCoordinates({ lat: 95, lng: 77.5 }), false);
    assert.strictEqual(hasValidCoordinates({ lat: 12.9, lng: NaN }), false);
    assert.strictEqual(hasValidCoordinates({ lat: null, lng: null }), false);
    assert.strictEqual(calculateDistanceMeters(95, 77, 12.9, 77.5), Infinity);
    assert.strictEqual(calculateDistanceMeters('bad', 77, 12.9, 77.5), Infinity);

    const invalidCoordsFallback = checkDuplicate(
      {
        category: 'pothole',
        location: 'Unrelated Far Cross Road',
        coordinates: { lat: 'not-a-number', lng: 77.5 }
      },
      [existingGpsComplaint]
    );
    assert.strictEqual(invalidCoordsFallback.isDuplicate, false);

    console.log('   Duplicate detection tests (near GPS, distant GPS same street, missing, invalid) passed.\n');

    // -------------------------------------------------------------------------
    // PART 2: Frontend Duplicate-Screen UX Static Assertions
    // -------------------------------------------------------------------------
    console.log('2. Verifying duplicate-screen UX in client/src/pages/ReportIssuePage.jsx...');
    const reportPageSource = fs.readFileSync(
      path.resolve(__dirname, '../client/src/pages/ReportIssuePage.jsx'),
      'utf8'
    );
    const dupStart = reportPageSource.indexOf("verificationStage === 'duplicate'");
    const dupEnd = reportPageSource.indexOf("verificationStage === 'needs_review'");
    assert(dupStart !== -1 && dupEnd > dupStart, 'Could not locate duplicate screen section');
    const duplicateSection = reportPageSource.slice(dupStart, dupEnd);

    assert(
      duplicateSection.includes('/track?id=${encodeURIComponent('),
      'Duplicate screen should link to public /track?id= page'
    );
    assert(
      !duplicateSection.includes('/complaints/'),
      'Duplicate screen must not link to private citizen /complaints/:id page'
    );
    assert(
      !duplicateSection.includes('Confirm Location') && !reportPageSource.includes('addedInfoSuccess'),
      'Non-functional duplicate-screen Confirm Location fake button/state must be removed'
    );
    console.log('   Duplicate-screen UX checks passed.\n');

    // -------------------------------------------------------------------------
    // PART 3: Isolated Live Server & MongoDB Tests
    // -------------------------------------------------------------------------
    console.log(`3. Starting isolated Express + MongoDB (${isolatedDbName})...`);
    await mongoose.connect(isolatedUri);

    const app = createApp({
      allowedOrigins: ['http://localhost:5173'],
      rateLimits: {
        login: { windowMs: 60000, max: 100 },
        register: { windowMs: 60000, max: 100 },
        upload: { windowMs: 60000, max: 100 },
        complaintCreate: { windowMs: 60000, max: 100 },
        track: { windowMs: 60000, max: 100 }
      }
    });

    httpServer = http.createServer(app);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const port = httpServer.address().port;
    const API = `http://127.0.0.1:${port}/api`;
    console.log(`   Listening on http://127.0.0.1:${port}\n`);

    const citizen = await User.create({
      name: 'Integrity Citizen',
      email: 'citizen.integrity@test.local',
      password: 'Password123!',
      role: 'citizen'
    });
    const officer = await User.create({
      name: 'Integrity Officer',
      email: 'officer.integrity@test.local',
      password: 'Password123!',
      role: 'officer',
      department: 'Roads'
    });
    const admin = await User.create({
      name: 'Integrity Admin',
      email: 'admin.integrity@test.local',
      password: 'Password123!',
      role: 'admin'
    });

    async function signIn(email) {
      const r = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ email, password: 'Password123!' })
      });
      const d = await r.json();
      assert.strictEqual(r.status, 200);
      return { token: d.token, cookie: extractSessionCookie(r) };
    }

    const citizenAuth = await signIn(citizen.email);
    const officerAuth = await signIn(officer.email);
    const adminAuth = await signIn(admin.email);

    async function uploadTestImage(authCookie) {
      const form = new FormData();
      form.append('image', new Blob([TINY_PNG_BUFFER], { type: 'image/png' }), 'test.png');
      const r = await fetch(`${API}/uploads/image`, {
        method: 'POST',
        headers: { Cookie: authCookie, Origin: 'http://localhost:5173' },
        body: form
      });
      const d = await r.json();
      assert.strictEqual(r.status, 201, `Upload failed: ${JSON.stringify(d)}`);
      createdStorageKeys.push(d.image.storageKey);
      return d.image;
    }

    // -------------------------------------------------------------------------
    // PART 4: Atomic Complaint ID Generation With Pre-Existing Records & Concurrency
    // -------------------------------------------------------------------------
    console.log('4. Testing safe counter initialization & concurrent complaint ID uniqueness...');

    // Seed pre-existing records WITHOUT a Counter doc (non-contiguous IDs)
    await Complaint.create([
      { complaintId: 'UR-1001', userId: citizen._id.toString(), category: 'drainage', location: 'Seed Street 1', status: 'Resolved' },
      { complaintId: 'UR-1005', userId: citizen._id.toString(), category: 'garbage', location: 'Seed Street 5', status: 'Resolved' },
      { complaintId: 'UR-1012', userId: citizen._id.toString(), category: 'streetlight', location: 'Seed Street 12', status: 'Resolved' }
    ]);
    assert.strictEqual(await Counter.countDocuments(), 0);

    // Fire 10 concurrent complaint submissions simultaneously
    const concurrentResponses = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        fetch(`${API}/complaints`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: citizenAuth.cookie,
            Origin: 'http://localhost:5173'
          },
          body: JSON.stringify({
            category: 'pothole',
            location: `Concurrent Avenue Block ${idx + 1}`,
            coordinates: { lat: 13.0 + idx * 0.01, lng: 77.6 + idx * 0.01 }
          })
        }).then((r) => r.json().then((body) => ({ status: r.status, body })))
      )
    );

    const createdIds = concurrentResponses.map((r) => {
      assert.strictEqual(r.status, 201, `Expected 201 under concurrency, got ${r.status}: ${JSON.stringify(r.body)}`);
      return r.body.complaint.complaintId;
    });

    assert.strictEqual(new Set(createdIds).size, 10, `Expected 10 unique IDs, got ${createdIds.join(', ')}`);
    for (let seq = 1013; seq <= 1022; seq++) {
      assert(createdIds.includes(`UR-${seq}`), `Expected UR-${seq} in concurrent IDs: ${createdIds.join(', ')}`);
    }
    // Pre-existing seeded IDs remain untouched
    assert(await Complaint.exists({ complaintId: 'UR-1001' }));
    assert(await Complaint.exists({ complaintId: 'UR-1005' }));
    assert(await Complaint.exists({ complaintId: 'UR-1012' }));

    // Test bounded duplicate-key collision retry if an out-of-band UR-1023 exists ahead of Counter
    await Complaint.create({
      complaintId: 'UR-1023',
      userId: citizen._id.toString(),
      category: 'water_leak',
      location: 'Collision Seed Road 99',
      status: 'Submitted'
    });
    const collisionRetryRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: 'drainage',
        location: 'Post-Collision Street 100',
        coordinates: { lat: 14.5, lng: 78.5 }
      })
    });
    assert.strictEqual(collisionRetryRes.status, 201);
    const collisionRetryBody = await collisionRetryRes.json();
    assert.strictEqual(collisionRetryBody.complaint.complaintId, 'UR-1024');
    console.log(`   Concurrent IDs (${createdIds.sort().join(', ')}) and collision retry -> UR-1024 passed.\n`);

    // -------------------------------------------------------------------------
    // PART 5: Image Upload Cleanup Across All Failure Scenarios & Race Conditions
    // -------------------------------------------------------------------------
    console.log('5. Testing upload cleanup across NEEDS_REVIEW, POSSIBLE_DUPLICATE, validation, DB failure & races...');

    // 5a. Baseline persisted complaint with valid uploaded image
    const validUpload = await uploadTestImage(citizenAuth.cookie);
    assert.strictEqual(fileExistsOnDisk(validUpload.storageKey), true);

    const anchorRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: 'pothole',
        location: 'Clean Civic Anchor Boulevard',
        coordinates: { lat: 12.91, lng: 77.61 },
        imageUrl: validUpload.url
      })
    });
    const anchorBody = await anchorRes.json();
    assert.strictEqual(anchorRes.status, 201);
    const anchorId = anchorBody.complaint.complaintId;
    assert.strictEqual(fileExistsOnDisk(validUpload.storageKey), true, 'Valid complaint image must persist on disk');
    assert.strictEqual(await PendingUpload.countDocuments({ storageKey: validUpload.storageKey }), 0);

    const anchorDb = await Complaint.findOne({ complaintId: anchorId }).lean();
    assert.strictEqual(anchorDb.imageMetadata.storageKey, validUpload.storageKey);
    assert.strictEqual(anchorDb.imageMetadata.mimeType, 'image/png');
    assert.strictEqual(anchorDb.imageMetadata.sizeBytes, validUpload.sizeBytes);
    assert(anchorDb.imageMetadata.sizeBytes > 0);

    // 5b. POSSIBLE_DUPLICATE cleans up newly uploaded image WITHOUT affecting existing complaint image
    const dupUpload = await uploadTestImage(citizenAuth.cookie);
    assert.strictEqual(fileExistsOnDisk(dupUpload.storageKey), true);
    const dupSubmitRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: 'pothole',
        location: 'Near Clean Civic Anchor',
        coordinates: { lat: 12.9102, lng: 77.6101 }, // within 100m of anchor
        imageUrl: dupUpload.url
      })
    });
    const dupSubmitBody = await dupSubmitRes.json();
    assert.strictEqual(dupSubmitRes.status, 200);
    assert.strictEqual(dupSubmitBody.outcome, 'POSSIBLE_DUPLICATE');
    assert.strictEqual(fileExistsOnDisk(dupUpload.storageKey), false, 'Duplicate upload MUST be cleaned up');
    assert.strictEqual(fileExistsOnDisk(validUpload.storageKey), true, 'Existing complaint image MUST remain intact');

    // Distant GPS on SAME street name does NOT trigger duplicate and preserves new complaint
    const distantUpload = await uploadTestImage(citizenAuth.cookie);
    const distantRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: 'pothole',
        location: 'Clean Civic Anchor Boulevard',
        coordinates: { lat: 12.93, lng: 77.61 }, // >2km away on same street
        imageUrl: distantUpload.url
      })
    });
    assert.strictEqual(distantRes.status, 201);
    assert.strictEqual(fileExistsOnDisk(distantUpload.storageKey), true);

    // 5c. NEEDS_REVIEW cleans up newly uploaded image
    const reviewUpload = await uploadTestImage(citizenAuth.cookie);
    const reviewRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: 'garbage',
        location: 'abc',
        imageUrl: reviewUpload.url
      })
    });
    const reviewBody = await reviewRes.json();
    assert.strictEqual(reviewRes.status, 200);
    assert.strictEqual(reviewBody.outcome, 'NEEDS_REVIEW');
    assert.strictEqual(fileExistsOnDisk(reviewUpload.storageKey), false, 'NEEDS_REVIEW upload MUST be cleaned up');

    // 5d. Failed validation (400 missing category / invalid coordinates) cleans up newly uploaded image
    const invalidFieldUpload = await uploadTestImage(citizenAuth.cookie);
    const invalidFieldRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: '',
        location: 'Valid Road Sector 7',
        imageUrl: invalidFieldUpload.url
      })
    });
    assert.strictEqual(invalidFieldRes.status, 400);
    assert.strictEqual(fileExistsOnDisk(invalidFieldUpload.storageKey), false, 'Failed validation upload MUST be cleaned up');

    // 5e. Simulated DB persistence error (500) cleans up newly uploaded image
    const dbErrUpload = await uploadTestImage(citizenAuth.cookie);
    const origSave = Complaint.prototype.save;
    Complaint.prototype.save = async function failingSave() {
      throw new Error('Simulated transient Mongo write error');
    };
    try {
      const dbFailRes = await fetch(`${API}/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: citizenAuth.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({
          category: 'tree_hazard',
          location: 'DB Failure Cleanup Lane 44',
          coordinates: { lat: 15.1, lng: 76.2 },
          imageUrl: dbErrUpload.url
        })
      });
      assert.strictEqual(dbFailRes.status, 500);
      assert.strictEqual(fileExistsOnDisk(dbErrUpload.storageKey), false, 'DB persistence failure upload MUST be cleaned up');
    } finally {
      Complaint.prototype.save = origSave;
    }

    // 5f. Attempt referencing existing complaint's image with bad validation NEVER deletes existing image
    const replayExistingRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: '',
        location: 'unclear',
        imageUrl: validUpload.url
      })
    });
    assert.strictEqual(replayExistingRes.status, 409);
    assert.strictEqual(fileExistsOnDisk(validUpload.storageKey), true, 'Existing complaint image MUST NEVER be deleted');

    // 5g. Concurrent submissions sharing the same pending two-step imageUrl
    const raceUpload = await uploadTestImage(citizenAuth.cookie);
    const [race1, race2] = await Promise.all([
      fetch(`${API}/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: citizenAuth.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({
          category: 'water_leak',
          location: 'Concurrency Image Street 1A',
          coordinates: { lat: 16.01, lng: 79.01 },
          imageUrl: raceUpload.url
        })
      }),
      fetch(`${API}/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: citizenAuth.cookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({
          category: 'water_leak',
          location: 'Concurrency Image Street 2B',
          coordinates: { lat: 16.51, lng: 79.51 },
          imageUrl: raceUpload.url
        })
      })
    ]);
    const raceStatuses = [race1.status, race2.status].sort();
    assert.deepStrictEqual(raceStatuses, [201, 409], `Expected one 201 and one 409, got ${raceStatuses}`);
    assert.strictEqual(fileExistsOnDisk(raceUpload.storageKey), true, 'Winning concurrent image MUST remain on disk');

    console.log('   All upload cleanup, metadata, protection, and concurrency checks passed.\n');

    // -------------------------------------------------------------------------
    // PART 6: Citizen, Officer, Admin & Public Tracking Workflow Verification
    // -------------------------------------------------------------------------
    console.log('6. Verifying Citizen, Officer, Admin & Public Tracking workflows...');

    const myRes = await fetch(`${API}/complaints/my`, { headers: { Cookie: citizenAuth.cookie } });
    assert.strictEqual(myRes.status, 200);
    const myBody = await myRes.json();
    assert(myBody.complaints.some((c) => c.complaintId === anchorId));

    // Admin assigns anchor complaint to officer
    const assignRes = await fetch(`${API}/complaints/${anchorId}/assign`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({ officerId: officer._id.toString(), department: 'Roads', remarks: 'Dispatch team' })
    });
    assert.strictEqual(assignRes.status, 200);

    // Admin updates priority
    const prioRes = await fetch(`${API}/complaints/${anchorId}/priority`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({ priority: 'Critical', remarks: 'Arterial road hazard' })
    });
    assert.strictEqual(prioRes.status, 200);

    // Assigned officer transitions complaint & views image
    const officerImgRes = await fetch(`${API}/complaints/${anchorId}/image`, {
      headers: { Cookie: officerAuth.cookie }
    });
    assert.strictEqual(officerImgRes.status, 200);

    const verifyRes = await fetch(`${API}/complaints/${anchorId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: officerAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({ status: 'Verified', remarks: 'Verified site hazard' })
    });
    assert.strictEqual(verifyRes.status, 200);

    const statusRes = await fetch(`${API}/complaints/${anchorId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: officerAuth.cookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({ status: 'In Progress', remarks: 'Repair crew on site' })
    });
    assert.strictEqual(statusRes.status, 200);

    // Public tracking returns safe fields only
    const trackRes = await fetch(`${API}/complaints/track/${anchorId}`);
    const trackBody = await trackRes.json();
    assert.strictEqual(trackRes.status, 200);
    assert.strictEqual(trackBody.complaint.status, 'In Progress');
    assert.strictEqual(trackBody.complaint.imageUrl, undefined);

    console.log('   Citizen, Officer, Admin & Public Tracking workflows passed.\n');
    console.log('PHASE_3A_2_DATA_INTEGRITY_PASSED');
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
  console.error('\nDATA INTEGRITY TEST FAILURE:', err);
  process.exit(1);
});
