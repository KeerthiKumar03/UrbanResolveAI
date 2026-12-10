/**
 * UrbanResolve AI — Abandoned Upload Cleanup Service
 *
 * Safely reclaims expired pending upload files on disk without ever deleting
 * images referenced by existing Complaint records or active/concurrent submissions.
 */

const fs = require('fs');
const path = require('path');
const Complaint = require('../models/Complaint');
const PendingUpload = require('../models/PendingUpload');
const {
  getComplaintsUploadDir,
  removeStoredFileWithStatus
} = require('./storageService');

const DEFAULT_ABANDONED_MAX_AGE_MS = 60 * 60 * 1000; // 1 hour
const DEFAULT_PROCESSING_STALE_MS = 2 * 60 * 60 * 1000; // 2 hours
const DEFAULT_CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_BATCH_LIMIT = 100;
const UUID_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

let schedulerHandle = null;
let cleanupInFlight = false;

function parsePositiveInt(rawValue, fallback) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return fallback;
  }
  const parsed = parseInt(String(rawValue), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Checks if any Complaint document references the given storageKey or upload URL.
 */
async function isImageReferencedByComplaint(storageKey, uploadUrl) {
  const safeUrl = uploadUrl || `/uploads/${storageKey}`;
  return Boolean(
    await Complaint.exists({
      $or: [
        { 'imageMetadata.storageKey': storageKey },
        { imageUrl: safeUrl }
      ]
    })
  );
}

/**
 * Performs a single safe cleanup pass for expired PendingUpload records
 * and (optionally) unreferenced orphan files left on disk.
 */
async function cleanupAbandonedUploads(options = {}) {
  if (cleanupInFlight) {
    return {
      skipped: true,
      reason: 'cleanup_already_running',
      deletedFiles: 0,
      missingFiles: 0,
      protectedBound: 0,
      skippedActive: 0,
      orphanDiskDeleted: 0,
      errors: 0
    };
  }

  cleanupInFlight = true;

  const stats = {
    skipped: false,
    deletedFiles: 0,
    missingFiles: 0,
    protectedBound: 0,
    skippedActive: 0,
    orphanDiskDeleted: 0,
    errors: 0
  };

  const maxAgeMs = options.maxAgeMs ?? parsePositiveInt(
    process.env.ABANDONED_UPLOAD_MAX_AGE_MS,
    DEFAULT_ABANDONED_MAX_AGE_MS
  );
  const processingStaleMs = options.processingStaleMs ?? parsePositiveInt(
    process.env.ABANDONED_PROCESSING_MAX_AGE_MS,
    DEFAULT_PROCESSING_STALE_MS
  );
  const batchLimit = options.batchLimit ?? DEFAULT_BATCH_LIMIT;
  const uploadsRoot = options.uploadsRoot || null;
  const includeOrphanDiskScan = options.includeOrphanDiskScan !== false;
  const removeFileFn = options.removeFileFn || removeStoredFileWithStatus;
  const log = options.quiet ? () => {} : (msg) => console.log(msg);
  const warn = options.quiet ? () => {} : (msg) => console.warn(msg);

  try {
    const now = Date.now();
    const pendingCutoff = new Date(now - maxAgeMs);
    const processingCutoff = new Date(now - processingStaleMs);

    // 1. Reclaim expired 'pending' uploads and stale 'processing' locks atomically
    const candidates = await PendingUpload.find({
      $or: [
        { status: 'pending', createdAt: { $lte: pendingCutoff } },
        { status: 'processing', createdAt: { $lte: processingCutoff } }
      ]
    })
      .sort({ createdAt: 1 })
      .limit(batchLimit)
      .lean();

    for (const candidate of candidates) {
      const priorStatus = candidate.status;
      const claimed = await PendingUpload.findOneAndUpdate(
        {
          _id: candidate._id,
          status: priorStatus,
          createdAt: candidate.createdAt
        },
        { $set: { status: 'cleaning' } },
        { new: true }
      );

      if (!claimed) {
        stats.skippedActive += 1;
        continue;
      }

      try {
        // Double-check against Complaint collection before deleting anything
        const referenced = await isImageReferencedByComplaint(claimed.storageKey, claimed.url);
        if (referenced) {
          await PendingUpload.deleteOne({ _id: claimed._id });
          stats.protectedBound += 1;
          log(`[UploadCleanup] Protected complaint-referenced image '${claimed.storageKey}'; cleared stale tracking doc.`);
          continue;
        }

        const removal = await removeFileFn(claimed.storageKey, uploadsRoot);

        if (removal.status === 'deleted') {
          await PendingUpload.deleteOne({ _id: claimed._id });
          stats.deletedFiles += 1;
        } else if (removal.status === 'missing') {
          await PendingUpload.deleteOne({ _id: claimed._id });
          stats.missingFiles += 1;
        } else {
          // Restore prior status on transient filesystem failure so future sweeps retry safely
          await PendingUpload.findByIdAndUpdate(claimed._id, { status: priorStatus }).catch(() => {});
          stats.errors += 1;
          warn(`[UploadCleanup] Failed removing '${claimed.storageKey}': ${removal.error || removal.status}`);
        }
      } catch (itemErr) {
        await PendingUpload.findByIdAndUpdate(claimed._id, { status: priorStatus }).catch(() => {});
        stats.errors += 1;
        warn(`[UploadCleanup] Unexpected error cleaning '${claimed.storageKey}': ${itemErr.message}`);
      }
    }

    // 2. Fallback disk sweep for UUID files left unreferenced (e.g., after crash or legacy TTL purge)
    if (includeOrphanDiskScan) {
      const complaintsDir = getComplaintsUploadDir(uploadsRoot);
      let entries = [];
      try {
        entries = await fs.promises.readdir(complaintsDir, { withFileTypes: true });
      } catch (dirErr) {
        if (dirErr && dirErr.code !== 'ENOENT') {
          stats.errors += 1;
          warn(`[UploadCleanup] Unable to scan upload directory: ${dirErr.message}`);
        }
      }

      for (const entry of entries) {
        if (!entry.isFile() || !UUID_FILENAME_REGEX.test(entry.name)) {
          continue;
        }

        const storageKey = `complaints/${entry.name}`;
        const uploadUrl = `/uploads/${storageKey}`;
        const fullPath = path.join(complaintsDir, entry.name);

        try {
          const fileStat = await fs.promises.stat(fullPath);
          if (now - fileStat.mtimeMs < maxAgeMs) {
            continue;
          }

          const hasPendingDoc = Boolean(await PendingUpload.exists({ storageKey }));
          if (hasPendingDoc) {
            continue;
          }

          const referenced = await isImageReferencedByComplaint(storageKey, uploadUrl);
          if (referenced) {
            stats.protectedBound += 1;
            continue;
          }

          const removal = await removeFileFn(storageKey, uploadsRoot);
          if (removal.status === 'deleted') {
            stats.orphanDiskDeleted += 1;
          } else if (removal.status === 'missing') {
            stats.missingFiles += 1;
          } else {
            stats.errors += 1;
            warn(`[UploadCleanup] Error deleting unreferenced orphan '${storageKey}': ${removal.error || removal.status}`);
          }
        } catch (fsErr) {
          if (!fsErr || fsErr.code !== 'ENOENT') {
            stats.errors += 1;
            warn(`[UploadCleanup] File inspection error for '${storageKey}': ${fsErr ? fsErr.message : 'unknown'}`);
          }
        }
      }
    }

    if (
      stats.deletedFiles > 0 ||
      stats.missingFiles > 0 ||
      stats.orphanDiskDeleted > 0 ||
      stats.errors > 0
    ) {
      log(
        `[UploadCleanup] Sweep complete — deletedExpired=${stats.deletedFiles}, clearedMissing=${stats.missingFiles}, deletedOrphanDisk=${stats.orphanDiskDeleted}, protectedBound=${stats.protectedBound}, errors=${stats.errors}`
      );
    }

    return stats;
  } finally {
    cleanupInFlight = false;
  }
}

/**
 * Starts the periodic abandoned-upload cleanup scheduler (unref'd so shutdown is never blocked).
 */
function startUploadCleanupScheduler(options = {}) {
  if (schedulerHandle) {
    return schedulerHandle;
  }

  const intervalMs = options.intervalMs ?? parsePositiveInt(
    process.env.UPLOAD_CLEANUP_INTERVAL_MS,
    DEFAULT_CLEANUP_INTERVAL_MS
  );

  schedulerHandle = setInterval(() => {
    cleanupAbandonedUploads(options).catch((err) => {
      console.warn('[UploadCleanup] Scheduled sweep warning:', err.message);
    });
  }, intervalMs);

  if (typeof schedulerHandle.unref === 'function') {
    schedulerHandle.unref();
  }

  return schedulerHandle;
}

function stopUploadCleanupScheduler() {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}

module.exports = {
  DEFAULT_ABANDONED_MAX_AGE_MS,
  DEFAULT_PROCESSING_STALE_MS,
  DEFAULT_CLEANUP_INTERVAL_MS,
  cleanupAbandonedUploads,
  startUploadCleanupScheduler,
  stopUploadCleanupScheduler
};
