const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dotenv = require('dotenv');
const sharp = require('sharp');

dotenv.config({ path: path.resolve(__dirname, '.env') });

// Complete isolation: temp uploads root + isolated MongoDB database
const isolatedUploadsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'urbanresolve_phase2_uploads_'));
process.env.UPLOADS_DIR = isolatedUploadsRoot;

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'isolated_test_jwt_secret_for_image_cleanup_phase2_32chars';
}

const mongoose = require('mongoose');
const User = require('./models/User');
const Complaint = require('./models/Complaint');
const PendingUpload = require('./models/PendingUpload');
const { createApp } = require('./server');
const {
  detectMetadataMarkers,
  resolveStoredImagePath,
  saveComplaintImage,
  getComplaintsUploadDir
} = require('./services/storageService');
const {
  cleanupAbandonedUploads,
  startUploadCleanupScheduler,
  stopUploadCleanupScheduler
} = require('./services/uploadCleanupService');

function extractSessionCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  return setCookie.split(';')[0];
}

function buildRawPatternBuffer(width, height) {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      // Asymmetric left/right/top/bottom colors so orientation changes are unambiguous
      buf[idx] = x < width / 2 ? 220 : 30;
      buf[idx + 1] = y < height / 2 ? 180 : 40;
      buf[idx + 2] = 90;
    }
  }
  return buf;
}

async function runTests() {
  console.log('=== PHASE 2: IMAGE SECURITY (SHARP) & ABANDONED UPLOAD CLEANUP VERIFICATION ===\n');

  const isolatedDbName = `urbanresolve_phase2_test_${Date.now()}`;
  const baseUri = (process.env.MONGODB_URI || 'mongodb://localhost:27017/urbanresolve').replace(/\/[^/?]+(\?.*)?$/, '');
  const isolatedUri = `${baseUri}/${isolatedDbName}`;
  let httpServer = null;

  try {
    // -------------------------------------------------------------------------
    // PART 1: Sharp EXIF Metadata Removal, Orientation Normalization & Format Integrity
    // -------------------------------------------------------------------------
    console.log('1. Testing EXIF/GPS metadata removal and orientation normalization (JPEG, PNG, WebP)...');

    const rawPixels60x30 = buildRawPatternBuffer(60, 30);

    // 1a. Portrait JPEG stored sideways (60x30) with EXIF Orientation=6 + camera/GPS metadata
    const dirtyPortraitJpeg = await sharp(rawPixels60x30, {
      raw: { width: 60, height: 30, channels: 3 }
    })
      .withMetadata({
        orientation: 6,
        exif: {
          IFD0: { Make: 'TestPhoneCorp', Model: 'PixelTest9', ImageDescription: 'Private citizen camera note' },
          IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 58/1 15/1', GPSLongitudeRef: 'E', GPSLongitude: '77/1 35/1 40/1' }
        }
      })
      .jpeg({ quality: 92 })
      .toBuffer();

    const dirtyJpegMeta = await sharp(dirtyPortraitJpeg).metadata();
    assert.strictEqual(dirtyJpegMeta.format, 'jpeg');
    assert.strictEqual(dirtyJpegMeta.width, 60);
    assert.strictEqual(dirtyJpegMeta.height, 30);
    assert.strictEqual(dirtyJpegMeta.orientation, 6);
    assert(Buffer.isBuffer(dirtyJpegMeta.exif) && dirtyJpegMeta.exif.length > 0, 'Input JPEG must carry real EXIF buffer');
    assert.strictEqual(detectMetadataMarkers(dirtyPortraitJpeg).hasMetadataMarkers, true);

    const savedJpeg = await saveComplaintImage({ buffer: dirtyPortraitJpeg, mimetype: 'image/jpeg' });
    assert.strictEqual(savedJpeg.mimeType, 'image/jpeg');
    assert(savedJpeg.filename.endsWith('.jpg'));
    const cleanJpegBuf = fs.readFileSync(resolveStoredImagePath(savedJpeg.storageKey));
    const cleanJpegMeta = await sharp(cleanJpegBuf).metadata();

    assert.strictEqual(cleanJpegMeta.format, 'jpeg');
    // Oriented 60x30 rotated by EXIF Orientation=6 -> upright 30x60 portrait dimensions!
    assert.strictEqual(cleanJpegMeta.width, 30, 'Portrait width must become 30 after EXIF rotation');
    assert.strictEqual(cleanJpegMeta.height, 60, 'Portrait height must become 60 after EXIF rotation');
    assert.strictEqual(cleanJpegMeta.orientation, undefined, 'EXIF orientation tag must be stripped');
    assert.strictEqual(cleanJpegMeta.exif, undefined, 'EXIF payload must be stripped');
    assert.strictEqual(cleanJpegMeta.xmp, undefined, 'XMP payload must be stripped');
    assert.strictEqual(cleanJpegMeta.iptc, undefined, 'IPTC payload must be stripped');
    assert.strictEqual(detectMetadataMarkers(cleanJpegBuf).hasMetadataMarkers, false, 'Zero metadata markers should remain');
    const decodedJpegRaw = await sharp(cleanJpegBuf).raw().toBuffer();
    assert(decodedJpegRaw.length > 0, 'Processed JPEG must decode cleanly');

    // 1b. PNG with EXIF + comments metadata (48x32)
    const rawPixels48x32 = buildRawPatternBuffer(48, 32);
    const dirtyPng = await sharp(rawPixels48x32, {
      raw: { width: 48, height: 32, channels: 3 }
    })
      .withMetadata({
        exif: { IFD0: { Make: 'TestPngCam', Software: 'SensitiveDeviceOS' } }
      })
      .png()
      .toBuffer();

    const dirtyPngMeta = await sharp(dirtyPng).metadata();
    assert(Buffer.isBuffer(dirtyPngMeta.exif) && dirtyPngMeta.exif.length > 0, 'Input PNG must carry EXIF chunk');

    const savedPng = await saveComplaintImage({ buffer: dirtyPng, mimetype: 'image/png' });
    assert.strictEqual(savedPng.mimeType, 'image/png');
    assert(savedPng.filename.endsWith('.png'));
    const cleanPngBuf = fs.readFileSync(resolveStoredImagePath(savedPng.storageKey));
    const cleanPngMeta = await sharp(cleanPngBuf).metadata();

    assert.strictEqual(cleanPngMeta.format, 'png');
    assert.strictEqual(cleanPngMeta.width, 48);
    assert.strictEqual(cleanPngMeta.height, 32);
    assert.strictEqual(cleanPngMeta.exif, undefined, 'PNG EXIF chunk must be stripped');
    assert.strictEqual(cleanPngMeta.xmp, undefined);
    assert.strictEqual(detectMetadataMarkers(cleanPngBuf).hasMetadataMarkers, false);
    const decodedPngRaw = await sharp(cleanPngBuf).raw().toBuffer();
    assert.strictEqual(decodedPngRaw.length, 48 * 32 * 3);

    // 1c. WebP with EXIF metadata (50x40)
    const rawPixels50x40 = buildRawPatternBuffer(50, 40);
    const dirtyWebp = await sharp(rawPixels50x40, {
      raw: { width: 50, height: 40, channels: 3 }
    })
      .withMetadata({
        exif: { IFD0: { Make: 'TestWebpCam' } }
      })
      .webp({ quality: 90 })
      .toBuffer();

    const dirtyWebpMeta = await sharp(dirtyWebp).metadata();
    assert(Buffer.isBuffer(dirtyWebpMeta.exif) && dirtyWebpMeta.exif.length > 0, 'Input WebP must carry EXIF chunk');

    const savedWebp = await saveComplaintImage({ buffer: dirtyWebp, mimetype: 'image/webp' });
    assert.strictEqual(savedWebp.mimeType, 'image/webp');
    assert(savedWebp.filename.endsWith('.webp'));
    const cleanWebpBuf = fs.readFileSync(resolveStoredImagePath(savedWebp.storageKey));
    const cleanWebpMeta = await sharp(cleanWebpBuf).metadata();

    assert.strictEqual(cleanWebpMeta.format, 'webp');
    assert.strictEqual(cleanWebpMeta.width, 50);
    assert.strictEqual(cleanWebpMeta.height, 40);
    assert.strictEqual(cleanWebpMeta.exif, undefined, 'WebP EXIF chunk must be stripped');
    assert.strictEqual(cleanWebpMeta.xmp, undefined);
    assert.strictEqual(detectMetadataMarkers(cleanWebpBuf).hasMetadataMarkers, false);
    const decodedWebpRaw = await sharp(cleanWebpBuf).raw().toBuffer();
    assert(decodedWebpRaw.length > 0);

    // 1d. Corrupted image pretending to have JPEG magic bytes must reject cleanly (400)
    await assert.rejects(
      () => saveComplaintImage({
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
        mimetype: 'image/jpeg'
      }),
      (err) => err && err.statusCode === 400
    );

    console.log('   JPEG/PNG/WebP Sharp re-encoding, EXIF stripping, portrait orientation, and integrity passed.\n');

    // -------------------------------------------------------------------------
    // PART 2: Live HTTP Upload -> Submission -> Private Streaming & Abandoned Cleanup
    // -------------------------------------------------------------------------
    console.log(`2. Starting isolated Express + MongoDB (${isolatedDbName})...`);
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
      name: 'Phase2 Citizen',
      email: 'phase2.citizen@test.local',
      password: 'Password123!',
      role: 'citizen'
    });

    const loginRes = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: citizen.email, password: 'Password123!' })
    });
    assert.strictEqual(loginRes.status, 200);
    const citizenCookie = extractSessionCookie(loginRes);

    async function uploadViaHttp(buf, mime, filename) {
      const form = new FormData();
      form.append('image', new Blob([buf], { type: mime }), filename);
      const r = await fetch(`${API}/uploads/image`, {
        method: 'POST',
        headers: { Cookie: citizenCookie, Origin: 'http://localhost:5173' },
        body: form
      });
      const d = await r.json();
      assert.strictEqual(r.status, 201, `Upload failed: ${JSON.stringify(d)}`);
      return d.image;
    }

    // 2a. Full upload -> submit -> private image stream returns metadata-free upright JPEG
    console.log('3. Testing live upload + submission + private streaming of sanitized portrait JPEG...');
    const uploadedPortrait = await uploadViaHttp(dirtyPortraitJpeg, 'image/jpeg', 'portrait.jpg');

    const submitRes = await fetch(`${API}/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenCookie,
        Origin: 'http://localhost:5173'
      },
      body: JSON.stringify({
        category: 'pothole',
        location: 'Phase2 Sanitized Boulevard 10',
        coordinates: { lat: 12.9716, lng: 77.5946 },
        imageUrl: uploadedPortrait.url
      })
    });
    const submitBody = await submitRes.json();
    assert.strictEqual(submitRes.status, 201);
    const complaintId = submitBody.complaint.complaintId;

    const streamedImgRes = await fetch(`${API}/complaints/${complaintId}/image`, {
      headers: { Cookie: citizenCookie }
    });
    assert.strictEqual(streamedImgRes.status, 200);
    assert.strictEqual(streamedImgRes.headers.get('content-type'), 'image/jpeg');
    const streamedBytes = Buffer.from(await streamedImgRes.arrayBuffer());
    const streamedMeta = await sharp(streamedBytes).metadata();
    assert.strictEqual(streamedMeta.width, 30);
    assert.strictEqual(streamedMeta.height, 60);
    assert.strictEqual(streamedMeta.exif, undefined);
    assert.strictEqual(streamedMeta.orientation, undefined);
    console.log('   Live upload & private streaming preserve sanitized upright JPEG.\n');

    // 2b. Expired abandoned PendingUpload cleanup vs Fresh upload preservation
    console.log('4. Testing abandoned upload cleanup, Complaint protection, FS errors & active safety...');

    const abandonedUpload = await uploadViaHttp(dirtyPng, 'image/png', 'abandoned.png');
    const freshUpload = await uploadViaHttp(dirtyWebp, 'image/webp', 'fresh.webp');

    const abandonedPath = resolveStoredImagePath(abandonedUpload.storageKey);
    const freshPath = resolveStoredImagePath(freshUpload.storageKey);
    assert.strictEqual(fs.existsSync(abandonedPath), true);
    assert.strictEqual(fs.existsSync(freshPath), true);

    // Backdate abandoned PendingUpload to 2 hours ago
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await PendingUpload.updateOne(
      { storageKey: abandonedUpload.storageKey },
      { $set: { createdAt: twoHoursAgo } }
    );

    // Create an orphan file directly on disk (no PendingUpload doc) older than 2 hours
    const orphanFilename = `${crypto.randomUUID()}.jpg`;
    const orphanDiskPath = path.join(getComplaintsUploadDir(), orphanFilename);
    fs.writeFileSync(orphanDiskPath, cleanJpegBuf);
    fs.utimesSync(orphanDiskPath, twoHoursAgo, twoHoursAgo);

    // Artificially create a stale PendingUpload pointing to the ALREADY-BOUND complaint image!
    // Cleanup MUST protect the bound image file on disk!
    await PendingUpload.create({
      storageKey: uploadedPortrait.storageKey,
      url: uploadedPortrait.url,
      uploadedBy: citizen._id.toString(),
      mimeType: uploadedPortrait.mimeType,
      sizeBytes: uploadedPortrait.sizeBytes,
      status: 'pending',
      createdAt: twoHoursAgo
    });

    // Missing physical file case (ENOENT): expired PendingUpload whose file vanished externally
    const missingStorageKey = `complaints/${crypto.randomUUID()}.png`;
    await PendingUpload.create({
      storageKey: missingStorageKey,
      url: `/uploads/${missingStorageKey}`,
      uploadedBy: citizen._id.toString(),
      mimeType: 'image/png',
      sizeBytes: 123,
      status: 'pending',
      createdAt: twoHoursAgo
    });

    // Active 'processing' lock (fresh) MUST NOT be deleted
    const activeProcessingUpload = await uploadViaHttp(dirtyPng, 'image/png', 'active-proc.png');
    await PendingUpload.updateOne(
      { storageKey: activeProcessingUpload.storageKey },
      { $set: { status: 'processing' } }
    );
    const activeProcessingPath = resolveStoredImagePath(activeProcessingUpload.storageKey);

    const sweep1 = await cleanupAbandonedUploads({
      maxAgeMs: 60 * 60 * 1000,
      quiet: true
    });

    assert.strictEqual(sweep1.deletedFiles, 1, 'Expected 1 expired PendingUpload deleted from disk');
    assert.strictEqual(sweep1.missingFiles, 1, 'Expected 1 missing ENOENT tracking row cleared safely');
    assert.strictEqual(sweep1.protectedBound, 1, 'Expected 1 Complaint-bound image protected');
    assert.strictEqual(sweep1.orphanDiskDeleted, 1, 'Expected 1 unreferenced expired orphan disk file removed');
    assert.strictEqual(sweep1.errors, 0);

    // Verify exact disk state after sweep1
    assert.strictEqual(fs.existsSync(abandonedPath), false, 'Abandoned expired file must be removed');
    assert.strictEqual(fs.existsSync(orphanDiskPath), false, 'Unreferenced expired orphan disk file must be removed');
    assert.strictEqual(fs.existsSync(freshPath), true, 'Fresh pending upload must remain on disk');
    assert.strictEqual(fs.existsSync(activeProcessingPath), true, 'Active processing upload must remain on disk');
    assert.strictEqual(
      fs.existsSync(resolveStoredImagePath(uploadedPortrait.storageKey)),
      true,
      'Complaint-referenced file MUST NEVER be deleted'
    );
    assert.strictEqual(await PendingUpload.countDocuments({ storageKey: abandonedUpload.storageKey }), 0);
    assert.strictEqual(await PendingUpload.countDocuments({ storageKey: missingStorageKey }), 0);
    assert.strictEqual(await PendingUpload.countDocuments({ storageKey: uploadedPortrait.storageKey }), 0);

    // Verify idempotency: running cleanup repeatedly causes zero errors and zero duplicate deletions
    const sweep2 = await cleanupAbandonedUploads({
      maxAgeMs: 60 * 60 * 1000,
      quiet: true
    });
    assert.strictEqual(sweep2.deletedFiles, 0);
    assert.strictEqual(sweep2.missingFiles, 0);
    assert.strictEqual(sweep2.orphanDiskDeleted, 0);
    assert.strictEqual(sweep2.errors, 0);

    // 2c. Filesystem error resilience test: error leaves tracking doc safe as 'pending' for retry
    const fsErrUpload = await uploadViaHttp(dirtyPng, 'image/png', 'fserr.png');
    await PendingUpload.updateOne(
      { storageKey: fsErrUpload.storageKey },
      { $set: { createdAt: twoHoursAgo } }
    );
    const fsErrPath = resolveStoredImagePath(fsErrUpload.storageKey);

    const errSweep = await cleanupAbandonedUploads({
      maxAgeMs: 60 * 60 * 1000,
      includeOrphanDiskScan: false,
      quiet: true,
      removeFileFn: async () => ({ status: 'error', error: 'Simulated EACCES permission denied' })
    });
    assert.strictEqual(errSweep.errors, 1);
    assert.strictEqual(fs.existsSync(fsErrPath), true);
    const recoveredDoc = await PendingUpload.findOne({ storageKey: fsErrUpload.storageKey }).lean();
    assert(recoveredDoc && recoveredDoc.status === 'pending', 'Failed cleanup must restore status to pending for retry');

    // Retry with working FS succeeds cleanly
    const retrySweep = await cleanupAbandonedUploads({
      maxAgeMs: 60 * 60 * 1000,
      quiet: true
    });
    assert.strictEqual(retrySweep.deletedFiles, 1);
    assert.strictEqual(fs.existsSync(fsErrPath), false);

    // 2d. Concurrent cleanup vs live complaint submission safety test
    const raceUpload = await uploadViaHttp(dirtyPortraitJpeg, 'image/jpeg', 'concurrent.jpg');
    await PendingUpload.updateOne(
      { storageKey: raceUpload.storageKey },
      { $set: { createdAt: twoHoursAgo } }
    );

    const [concurrentCleanup, concurrentSubmit] = await Promise.all([
      cleanupAbandonedUploads({ maxAgeMs: 60 * 60 * 1000, includeOrphanDiskScan: false, quiet: true }),
      fetch(`${API}/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: citizenCookie,
          Origin: 'http://localhost:5173'
        },
        body: JSON.stringify({
          category: 'garbage',
          location: 'Concurrent Cleanup Corner 55',
          coordinates: { lat: 14.12, lng: 78.34 },
          imageUrl: raceUpload.url
        })
      })
    ]);

    // Either complaint submission won (201, file stays on disk bound to complaint)
    // OR cleanup expired the 2-hour-old upload first (400/409, zero partial orphan left).
    if (concurrentSubmit.status === 201) {
      assert.strictEqual(
        fs.existsSync(resolveStoredImagePath(raceUpload.storageKey)),
        true,
        'If concurrent submission won, the bound complaint image MUST NOT be deleted by cleanup'
      );
    } else {
      assert([400, 409].includes(concurrentSubmit.status), `Unexpected status ${concurrentSubmit.status}`);
      assert.strictEqual(concurrentCleanup.deletedFiles, 1);
      assert.strictEqual(fs.existsSync(resolveStoredImagePath(raceUpload.storageKey)), false);
    }

    // 2e. Verify scheduler starts and stops cleanly without leaking handles
    const handle = startUploadCleanupScheduler({ intervalMs: 60000, quiet: true });
    assert(handle !== null);
    stopUploadCleanupScheduler();

    console.log('   Abandoned upload cleanup, protection, FS errors, idempotency, and concurrency passed.\n');
    console.log('PHASE_2_IMAGE_SECURITY_CLEANUP_PASSED');
  } finally {
    stopUploadCleanupScheduler();
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    fs.rmSync(isolatedUploadsRoot, { recursive: true, force: true });
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }
}

runTests().catch((err) => {
  console.error('\nPHASE 2 IMAGE SECURITY TEST FAILURE:', err);
  process.exit(1);
});
