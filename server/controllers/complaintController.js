const Complaint = require('../models/Complaint');
const User = require('../models/User');
const Counter = require('../models/Counter');
const PendingUpload = require('../models/PendingUpload');
const { checkDuplicateInDb } = require('../services/duplicateDetectionService');
const {
  validateImageUpload,
  saveComplaintImage,
  deleteStoredFile,
  extractStorageKeyFromUploadUrl,
  inspectStoredComplaintImage
} = require('../services/storageService');
const {
  ALLOWED_STATUSES,
  ALLOWED_PRIORITIES,
  isValidPriority,
  isTerminalStatus,
  canOfficerManageComplaint,
  validateStatusUpdate
} = require('../services/lifecycleService');
const {
  getDefaultPriorityForCategory,
  normalizeDepartmentName
} = require('../config/departments');

const COMPLAINT_ID_REGEX = /^[A-Za-z0-9-]+$/;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const ALLOWED_LOCATION_SOURCES = new Set(['gps', 'map', 'manual']);

/**
 * Validates coordinates object or JSON string. Returns { lat: null, lng: null } when omitted.
 */
function parseAndValidateCoordinates(rawCoordinates) {
  if (rawCoordinates === undefined || rawCoordinates === null || rawCoordinates === '') {
    return { valid: true, coordinates: { lat: null, lng: null } };
  }

  let parsed = rawCoordinates;
  if (typeof rawCoordinates === 'string') {
    const trimmed = rawCoordinates.trim();
    if (!trimmed || trimmed === 'null') {
      return { valid: true, coordinates: { lat: null, lng: null } };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { valid: false, message: 'Invalid coordinates JSON payload.' };
    }
  }

  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, message: 'Coordinates must be an object with lat and lng.' };
  }

  const { lat, lng } = parsed;
  if ((lat === undefined || lat === null || lat === '') && (lng === undefined || lng === null || lng === '')) {
    return { valid: true, coordinates: { lat: null, lng: null } };
  }

  const numLat = typeof lat === 'number' ? lat : Number(lat);
  const numLng = typeof lng === 'number' ? lng : Number(lng);

  if (
    lat === null ||
    lng === null ||
    lat === '' ||
    lng === '' ||
    !Number.isFinite(numLat) ||
    !Number.isFinite(numLng)
  ) {
    return {
      valid: false,
      message: 'Both latitude and longitude must be valid numbers when coordinates are provided.'
    };
  }

  if (numLat < -90 || numLat > 90 || numLng < -180 || numLng > 180) {
    return {
      valid: false,
      message: 'Invalid coordinates. Latitude must be between -90 and 90 and longitude between -180 and 180.'
    };
  }

  return {
    valid: true,
    coordinates: {
      lat: parseFloat(numLat.toFixed(6)),
      lng: parseFloat(numLng.toFixed(6))
    }
  };
}

/**
 * Validates string image references for NEW complaint submissions.
 * Blocks arbitrary external http(s):// URLs (SSRF risk) and transient blob:/data:/javascript:/file: URLs.
 * Only empty references or application-managed local upload paths (/uploads/complaints/<uuid>.<ext>) are accepted.
 */
function validateImageReference(rawImageUrl) {
  if (rawImageUrl === undefined || rawImageUrl === null || rawImageUrl === '') {
    return { valid: true, imageUrl: '', storageKey: '' };
  }

  if (typeof rawImageUrl !== 'string') {
    return { valid: false, message: 'Invalid image reference.' };
  }

  const trimmed = rawImageUrl.trim();
  if (!trimmed) {
    return { valid: true, imageUrl: '', storageKey: '' };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('blob:') ||
    lower.startsWith('data:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('file:')
  ) {
    return {
      valid: false,
      message: 'Temporary browser blob or inline URLs are not accepted. Please upload the image file.'
    };
  }

  if (lower.startsWith('http://') || lower.startsWith('https://') || trimmed.startsWith('//')) {
    return {
      valid: false,
      message: 'External image URLs are not permitted. Please upload an image file directly.'
    };
  }

  const storageKey = extractStorageKeyFromUploadUrl(trimmed);
  if (storageKey) {
    return { valid: true, imageUrl: trimmed, storageKey };
  }

  return {
    valid: false,
    message: 'Invalid image reference. Upload the image via /api/uploads/image first.'
  };
}

/**
 * Resolves the safe API-facing image URL for a persisted complaint record.
 * Managed local uploads resolve through the authenticated /api/complaints/:complaintId/image route;
 * legacy http(s) records or empty values remain intact without silent data loss.
 */
function resolveSafeComplaintImageUrl(complaint) {
  if (!complaint) return '';
  const hasStorageKey = Boolean(
    complaint.imageMetadata &&
      typeof complaint.imageMetadata.storageKey === 'string' &&
      complaint.imageMetadata.storageKey.trim()
  );
  const rawUrl = typeof complaint.imageUrl === 'string' ? complaint.imageUrl.trim() : '';

  if (
    hasStorageKey ||
    rawUrl.startsWith('/uploads/') ||
    rawUrl.startsWith('/api/complaints/')
  ) {
    return `/api/complaints/${complaint.complaintId}/image`;
  }

  return rawUrl;
}

/**
 * Validates and builds a MongoDB lookup query from a complaintId or Mongo _id param.
 */
function buildComplaintLookupQuery(rawId) {
  if (!rawId || typeof rawId !== 'string' || !rawId.trim()) {
    return { error: 'Complaint ID is required.' };
  }

  const cleanId = rawId.trim();
  if (cleanId.length > 40 || !COMPLAINT_ID_REGEX.test(cleanId)) {
    return { error: 'Invalid complaint ID format.' };
  }

  const query = {
    $or: [
      { complaintId: cleanId.toUpperCase() },
      { complaintId: cleanId }
    ]
  };

  if (OBJECT_ID_REGEX.test(cleanId)) {
    query.$or.push({ _id: cleanId });
  }

  return { cleanId, query };
}

/**
 * Formats a complaint document (Mongoose doc or lean/legacy object) safely per caller role.
 */
function formatSafeComplaint(c, { includeStaffFields = false } = {}) {
  const safeStatusHistory = Array.isArray(c.statusHistory)
    ? c.statusHistory.map((entry) => ({
        status: entry.status,
        changedByRole: entry.changedByRole || 'system',
        ...(includeStaffFields ? { changedByName: entry.changedByName || 'System' } : {}),
        remarks: entry.remarks || '',
        timestamp: entry.timestamp
      }))
    : [];

  const base = {
    id: c.complaintId,
    complaintId: c.complaintId,
    title: c.title || `${c.category} Issue`,
    category: c.category,
    description: c.description || '',
    location: c.location,
    coordinates: c.coordinates || { lat: null, lng: null },
    locationSource: c.locationSource || 'unknown',
    imageUrl: resolveSafeComplaintImageUrl(c),
    status: c.status || 'Submitted',
    priority: c.priority || 'Medium',
    assignedDepartment: c.assignedDepartment || '',
    rejectionReason: c.rejectionReason || '',
    resolutionNotes: c.resolutionNotes || '',
    resolvedAt: c.resolvedAt || null,
    verificationStatus: c.verificationStatus || 'VERIFIED',
    duplicateOf: c.duplicateOf || null,
    statusHistory: safeStatusHistory,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt
  };

  if (includeStaffFields) {
    let officerInfo = null;
    if (c.assignedOfficer) {
      if (typeof c.assignedOfficer === 'object' && c.assignedOfficer._id) {
        officerInfo = {
          id: c.assignedOfficer._id.toString(),
          name: c.assignedOfficer.name || '',
          email: c.assignedOfficer.email || '',
          department: c.assignedOfficer.department || ''
        };
      } else {
        officerInfo = { id: c.assignedOfficer.toString() };
      }
    }

    base.assignedOfficer = officerInfo;
    base.assignedAt = c.assignedAt || null;
    base.activityHistory = Array.isArray(c.activityHistory)
      ? c.activityHistory.map((entry) => ({
          action: entry.action,
          performedByName: entry.performedByName || 'System',
          details: entry.details || '',
          timestamp: entry.timestamp
        }))
      : [];
  }

  return base;
}

const COMPLAINT_COUNTER_ID = 'complaintId';
const DEFAULT_COUNTER_BASE_SEQ = 1000;
const MAX_COMPLAINT_ID_RETRIES = 5;

/**
 * Computes the highest existing numeric UR-<N> complaint sequence in MongoDB.
 * Used for safe counter initialization without renumbering or scanning chronologically.
 */
async function getMaxExistingComplaintSequence() {
  const docs = await Complaint.find(
    { complaintId: /^UR-\d+$/ },
    { complaintId: 1, _id: 0 }
  ).lean();

  let maxSeq = DEFAULT_COUNTER_BASE_SEQ;
  for (const doc of docs) {
    const parsed = parseInt(doc.complaintId.slice(3), 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return maxSeq;
}

/**
 * Advances the atomic counter up to at least the highest existing UR-<N> sequence.
 */
async function syncCounterWithExistingComplaints() {
  const maxSeq = await getMaxExistingComplaintSequence();
  const synced = await Counter.findOneAndUpdate(
    { _id: COMPLAINT_COUNTER_ID },
    { $max: { seq: maxSeq } },
    { upsert: true, new: true }
  );
  return synced.seq;
}

/**
 * Generates a unique human-friendly complaint ID (UR-1001, UR-1002, ...) atomically via MongoDB Counter.
 * Initializes safely from existing records on first use and handles concurrent callers without races.
 */
async function generateNextComplaintId() {
  // Fast atomic path when counter document already exists
  const incremented = await Counter.findOneAndUpdate(
    { _id: COMPLAINT_COUNTER_ID },
    { $inc: { seq: 1 } },
    { new: true }
  );
  if (incremented) {
    return `UR-${incremented.seq}`;
  }

  // First-time counter initialization seeded safely from existing records
  const baseSeq = await getMaxExistingComplaintSequence();
  try {
    await Counter.create({ _id: COMPLAINT_COUNTER_ID, seq: baseSeq });
  } catch (err) {
    if (!err || err.code !== 11000) {
      throw err;
    }
    // Another concurrent caller initialized the counter first; proceed to atomic increment
  }

  const nextCounter = await Counter.findOneAndUpdate(
    { _id: COMPLAINT_COUNTER_ID },
    { $inc: { seq: 1 } },
    { new: true }
  );
  return `UR-${nextCounter.seq}`;
}

function isComplaintIdDuplicateError(err) {
  if (!err || err.code !== 11000) return false;
  if (err.keyPattern && err.keyPattern.complaintId) return true;
  return typeof err.message === 'string' && err.message.includes('complaintId');
}

/**
 * POST /api/complaints
 * Protected: Creates a new complaint for authenticated user after image, coordinate, duplicate and completeness checks.
 * Ensures unlinked uploaded images are cleaned up cleanly on validation failures, NEEDS_REVIEW, POSSIBLE_DUPLICATE, and DB errors.
 */
const createComplaint = async (req, res) => {
  let storedFile = null;
  let lockedPendingUpload = null;

  const cleanupUnboundImages = async () => {
    if (storedFile && storedFile.storageKey) {
      const bound = await Complaint.exists({ 'imageMetadata.storageKey': storedFile.storageKey });
      if (!bound) {
        await deleteStoredFile(storedFile.storageKey);
      }
      storedFile = null;
    }

    if (lockedPendingUpload && lockedPendingUpload.storageKey) {
      const key = lockedPendingUpload.storageKey;
      const url = lockedPendingUpload.url;
      const bound = await Complaint.exists({
        $or: [
          { 'imageMetadata.storageKey': key },
          ...(url ? [{ imageUrl: url }] : [])
        ]
      });
      if (!bound) {
        await deleteStoredFile(key);
      }
      await PendingUpload.deleteOne({ _id: lockedPendingUpload._id }).catch(() => {});
      lockedPendingUpload = null;
    }
  };

  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const {
      category,
      description = '',
      location,
      coordinates: rawCoordinates,
      locationSource: rawLocationSource,
      imageUrl: rawImageUrl = '',
      title = ''
    } = req.body;

    // Resolve authenticated user ID
    const userId = req.user ? (req.user._id ? req.user._id.toString() : req.user.id) : null;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in to submit a complaint.'
      });
    }

    // 1. Validate & atomically lock any two-step uploaded image reference first so
    //    subsequent validation/NEEDS_REVIEW/duplicate exits can clean it up safely without touching bound files.
    const imageRefCheck = validateImageReference(rawImageUrl);
    if (!req.file && !imageRefCheck.valid) {
      return res.status(400).json({
        success: false,
        message: imageRefCheck.message
      });
    }

    let validatedExistingImage = null;
    if (!req.file && imageRefCheck.storageKey) {
      // Never touch files already belonging to persisted complaints
      const alreadyLinked = await Complaint.exists({
        $or: [
          { 'imageMetadata.storageKey': imageRefCheck.storageKey },
          { imageUrl: imageRefCheck.imageUrl }
        ]
      });
      if (alreadyLinked) {
        return res.status(409).json({
          success: false,
          message: 'This uploaded image is already linked to another complaint. Please upload a new photo.'
        });
      }

      const existingPending = await PendingUpload.findOne({
        storageKey: imageRefCheck.storageKey
      }).lean();

      if (existingPending) {
        if (existingPending.uploadedBy !== userId) {
          return res.status(403).json({
            success: false,
            message: 'Access denied. You do not have permission to attach this uploaded image.'
          });
        }

        const locked = await PendingUpload.findOneAndUpdate(
          {
            storageKey: imageRefCheck.storageKey,
            uploadedBy: userId,
            status: 'pending'
          },
          { $set: { status: 'processing' } },
          { new: true }
        );

        if (!locked) {
          return res.status(409).json({
            success: false,
            message: 'This uploaded image is already being processed or linked to another complaint.'
          });
        }

        lockedPendingUpload = locked;
      }

      const inspected = await inspectStoredComplaintImage(imageRefCheck.storageKey);
      if (!inspected.exists) {
        if (lockedPendingUpload) {
          await PendingUpload.deleteOne({ _id: lockedPendingUpload._id }).catch(() => {});
          lockedPendingUpload = null;
        }
        return res.status(400).json({
          success: false,
          message: 'Uploaded complaint image could not be found or is invalid. Please upload the image again.'
        });
      }

      // If no PendingUpload doc existed (e.g., direct test upload), acquire an exclusive atomic lock row now
      if (!lockedPendingUpload) {
        try {
          lockedPendingUpload = await PendingUpload.create({
            storageKey: inspected.storageKey,
            url: imageRefCheck.imageUrl,
            uploadedBy: userId,
            mimeType: inspected.mimeType,
            sizeBytes: inspected.sizeBytes,
            status: 'processing'
          });
        } catch (lockErr) {
          if (lockErr && lockErr.code === 11000) {
            return res.status(409).json({
              success: false,
              message: 'This uploaded image is already being processed or linked to another complaint.'
            });
          }
          throw lockErr;
        }
      }

      validatedExistingImage = inspected;
    }

    // 2. Validate required complaint fields, coordinates, and optional multipart file
    if (!category || typeof category !== 'string' || !category.trim()) {
      await cleanupUnboundImages();
      return res.status(400).json({
        success: false,
        message: 'Category is required.'
      });
    }

    if (!location || typeof location !== 'string' || !location.trim()) {
      await cleanupUnboundImages();
      return res.status(400).json({
        success: false,
        message: 'Location is required.'
      });
    }

    const coordCheck = parseAndValidateCoordinates(rawCoordinates);
    if (!coordCheck.valid) {
      await cleanupUnboundImages();
      return res.status(400).json({
        success: false,
        message: coordCheck.message
      });
    }

    if (req.file) {
      const fileValidation = validateImageUpload(req.file);
      if (!fileValidation.valid) {
        await cleanupUnboundImages();
        return res.status(fileValidation.statusCode).json({
          success: false,
          message: fileValidation.message
        });
      }
    }

    const cleanCategory = category.trim().toLowerCase();
    const cleanLocation = location.trim();

    let cleanLocationSource = 'unknown';
    if (typeof rawLocationSource === 'string' && ALLOWED_LOCATION_SOURCES.has(rawLocationSource.trim().toLowerCase())) {
      cleanLocationSource = rawLocationSource.trim().toLowerCase();
    } else if (coordCheck.coordinates.lat !== null && coordCheck.coordinates.lng !== null) {
      cleanLocationSource = 'gps';
    } else {
      cleanLocationSource = 'manual';
    }

    // 3. Check for unclear / incomplete location -> NEEDS_REVIEW outcome (cleans up unbound upload)
    if (cleanLocation.length < 5 || cleanLocation.toLowerCase() === 'unclear' || cleanLocation.toLowerCase() === 'somewhere') {
      await cleanupUnboundImages();
      const tempRefId = `REF-${Math.floor(1000 + Math.random() * 9000)}`;
      return res.status(200).json({
        success: true,
        outcome: 'NEEDS_REVIEW',
        verificationStatus: 'NEEDS_REVIEW',
        referenceId: tempRefId,
        message: 'Location is incomplete or requires human review by municipal zonal desk.'
      });
    }

    // 4. Duplicate check using duplicateDetectionService against MongoDB (cleans up unbound upload on match)
    const duplicateCheck = await checkDuplicateInDb(
      {
        category: cleanCategory,
        location: cleanLocation,
        coordinates: coordCheck.coordinates
      },
      Complaint
    );

    if (duplicateCheck.isDuplicate && duplicateCheck.matchedComplaint) {
      await cleanupUnboundImages();
      const existing = duplicateCheck.matchedComplaint;
      return res.status(200).json({
        success: true,
        outcome: 'POSSIBLE_DUPLICATE',
        verificationStatus: 'POSSIBLE_DUPLICATE',
        message: 'A similar report was found near this location.',
        existingComplaint: {
          id: existing.complaintId,
          complaintId: existing.complaintId,
          title: existing.title || `${existing.category} issue`,
          category: existing.category,
          location: existing.location,
          status: existing.status,
          distanceMeters: duplicateCheck.distanceMeters,
          createdAt: existing.createdAt
        }
      });
    }

    // 5. Persist multipart image if attached directly or attach validated uploaded metadata
    let finalImageUrl = imageRefCheck.imageUrl;
    let imageMetadata = { storageKey: '', mimeType: '', sizeBytes: null };
    if (req.file) {
      storedFile = await saveComplaintImage(req.file);
      finalImageUrl = storedFile.url;
      imageMetadata = {
        storageKey: storedFile.storageKey,
        mimeType: storedFile.mimeType,
        sizeBytes: storedFile.sizeBytes
      };
    } else if (validatedExistingImage) {
      imageMetadata = {
        storageKey: validatedExistingImage.storageKey,
        mimeType: validatedExistingImage.mimeType,
        sizeBytes: validatedExistingImage.sizeBytes
      };
    }

    // 6. Create new complaint in MongoDB with atomic ID allocation and bounded collision retry
    const initialPriority = getDefaultPriorityForCategory(cleanCategory);
    const cleanTitle =
      (typeof title === 'string' && title.trim()) ||
      `${cleanCategory.charAt(0).toUpperCase() + cleanCategory.slice(1)} Issue Reported`;
    const cleanDescription = typeof description === 'string' ? description.trim() : '';

    let saved = null;
    for (let attempt = 0; attempt < MAX_COMPLAINT_ID_RETRIES; attempt += 1) {
      const complaintId = await generateNextComplaintId();
      const newComplaint = new Complaint({
        complaintId,
        userId,
        title: cleanTitle,
        category: cleanCategory,
        description: cleanDescription,
        location: cleanLocation,
        coordinates: coordCheck.coordinates,
        locationSource: cleanLocationSource,
        imageUrl: finalImageUrl,
        imageMetadata,
        status: 'Submitted',
        priority: initialPriority,
        verificationStatus: 'VERIFIED',
        statusHistory: [
          {
            status: 'Submitted',
            changedBy: req.user._id || null,
            changedByName: req.user.name || 'Citizen',
            changedByRole: req.user.role || 'citizen',
            remarks: 'Complaint submitted.',
            timestamp: new Date()
          }
        ]
      });

      try {
        saved = await newComplaint.save();
        break;
      } catch (saveError) {
        if (isComplaintIdDuplicateError(saveError) && attempt < MAX_COMPLAINT_ID_RETRIES - 1) {
          await syncCounterWithExistingComplaints();
          continue;
        }
        throw saveError;
      }
    }

    // Release temporary PendingUpload tracking doc now that Complaint owns the file on disk
    if (lockedPendingUpload) {
      await PendingUpload.deleteOne({ _id: lockedPendingUpload._id }).catch(() => {});
      lockedPendingUpload = null;
    }

    return res.status(201).json({
      success: true,
      outcome: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      message: 'Complaint created successfully and accepted for municipal review.',
      complaint: saved.toCitizenJSON()
    });
  } catch (error) {
    await cleanupUnboundImages();
    console.error('[ComplaintController] Error creating complaint:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to submit complaint. Database error occurred.'
    });
  }
};

/**
 * GET /api/complaints/my
 * Protected: Returns list of complaints submitted by the authenticated citizen
 */
const getMyComplaints = async (req, res) => {
  try {
    const userId = req.user._id ? req.user._id.toString() : req.user.id;

    const complaints = await Complaint.find({ userId })
      .sort({ createdAt: -1 })
      .lean();

    const formatted = complaints.map((c) => formatSafeComplaint(c, { includeStaffFields: false }));

    return res.status(200).json({
      success: true,
      count: formatted.length,
      complaints: formatted
    });
  } catch (error) {
    console.error('[ComplaintController] Error fetching personal complaints:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve your complaints from database.'
    });
  }
};

/**
 * GET /api/complaints/track/:complaintId
 * Public: Safe tracking endpoint that returns strictly non-sensitive status info.
 * Never exposes citizen identity, email, coordinates, images, descriptions, user IDs, or internal officer identities.
 */
const trackComplaintPublic = async (req, res) => {
  try {
    const lookup = buildComplaintLookupQuery(req.params.complaintId);
    if (lookup.error) {
      return res.status(400).json({
        success: false,
        message: lookup.error
      });
    }

    const complaint = await Complaint.findOne(lookup.query)
      .select('complaintId title category location status priority assignedDepartment rejectionReason verificationStatus statusHistory resolvedAt createdAt updatedAt -_id')
      .lean();

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${lookup.cleanId}'.`
      });
    }

    const publicStatusHistory = Array.isArray(complaint.statusHistory)
      ? complaint.statusHistory.map((entry) => ({
          status: entry.status,
          timestamp: entry.timestamp
        }))
      : [];

    // Publicly safe tracking format: strictly non-sensitive info only
    return res.status(200).json({
      success: true,
      complaint: {
        id: complaint.complaintId,
        complaintId: complaint.complaintId,
        title: complaint.title || `${complaint.category} Issue`,
        category: complaint.category,
        location: complaint.location,
        status: complaint.status,
        priority: complaint.priority || 'Medium',
        assignedDepartment: complaint.assignedDepartment || '',
        rejectionReason: complaint.status === 'Rejected' ? (complaint.rejectionReason || '') : '',
        verificationStatus: complaint.verificationStatus,
        statusHistory: publicStatusHistory,
        resolvedAt: complaint.resolvedAt || null,
        createdAt: complaint.createdAt,
        updatedAt: complaint.updatedAt
      }
    });
  } catch (error) {
    console.error('[ComplaintController] Error in trackComplaintPublic:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve tracking details.'
    });
  }
};

/**
 * GET /api/complaints/:complaintId
 * Protected: Returns complaint details strictly to owner citizen, assigned officer, or admin.
 */
const getComplaintById = async (req, res) => {
  try {
    const lookup = buildComplaintLookupQuery(req.params.complaintId);
    if (lookup.error) {
      return res.status(400).json({
        success: false,
        message: lookup.error
      });
    }

    const complaint = await Complaint.findOne(lookup.query)
      .populate('assignedOfficer', 'name email department role')
      .lean();

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${lookup.cleanId}'.`
      });
    }

    // Backend Authorization: Owner citizen, Admin, or Assigned Officer only
    const currentUserId = req.user ? (req.user._id ? req.user._id.toString() : req.user.id) : null;
    const isOwner = Boolean(complaint.userId && currentUserId && complaint.userId === currentUserId);
    const isAdmin = Boolean(req.user && req.user.role === 'admin');
    const isAssignedOfficer = canOfficerManageComplaint(req.user, complaint);

    if (!isOwner && !isAdmin && !isAssignedOfficer) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permission to access private details of this complaint.'
      });
    }

    const includeStaffFields = isAdmin || isAssignedOfficer;

    return res.status(200).json({
      success: true,
      complaint: formatSafeComplaint(complaint, { includeStaffFields })
    });
  } catch (error) {
    console.error('[ComplaintController] Error fetching complaint by ID:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve complaint from database.'
    });
  }
};

/**
 * GET /api/complaints/:complaintId/image
 * Protected: Streams locally stored complaint image strictly to owner citizen, assigned officer, or admin.
 * Never fetches external URLs and enforces nosniff + restrictive CSP headers.
 */
const getComplaintImage = async (req, res) => {
  try {
    const lookup = buildComplaintLookupQuery(req.params.complaintId);
    if (lookup.error) {
      return res.status(400).json({
        success: false,
        message: lookup.error
      });
    }

    const complaint = await Complaint.findOne(lookup.query)
      .select('complaintId userId assignedOfficer imageUrl imageMetadata')
      .lean();

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${lookup.cleanId}'.`
      });
    }

    const currentUserId = req.user ? (req.user._id ? req.user._id.toString() : req.user.id) : null;
    const isOwner = Boolean(complaint.userId && currentUserId && complaint.userId === currentUserId);
    const isAdmin = Boolean(req.user && req.user.role === 'admin');
    const isAssignedOfficer = canOfficerManageComplaint(req.user, complaint);

    if (!isOwner && !isAdmin && !isAssignedOfficer) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permission to view this complaint image.'
      });
    }

    const candidateStorageKey =
      (complaint.imageMetadata && typeof complaint.imageMetadata.storageKey === 'string' && complaint.imageMetadata.storageKey.trim()) ||
      extractStorageKeyFromUploadUrl(complaint.imageUrl);

    if (!candidateStorageKey) {
      return res.status(404).json({
        success: false,
        message: 'Complaint image not found.'
      });
    }

    const inspected = await inspectStoredComplaintImage(candidateStorageKey);
    if (!inspected.exists) {
      return res.status(404).json({
        success: false,
        message: 'Complaint image file not found.'
      });
    }

    res.setHeader('Content-Type', inspected.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${inspected.filename}"`);

    return res.sendFile(inspected.filePath, (err) => {
      if (err && !res.headersSent) {
        console.error('[ComplaintController] Error streaming complaint image:', err.message);
        res.status(err.statusCode === 404 ? 404 : 500).json({
          success: false,
          message: 'Failed to serve complaint image.'
        });
      }
    });
  } catch (error) {
    console.error('[ComplaintController] Error retrieving complaint image:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve complaint image.'
    });
  }
};

/**
 * GET /api/complaints
 * Protected:
 * - Citizens: their own complaints only.
 * - Officers: complaints assigned to them only.
 * - Admins: all complaints.
 */
const getComplaints = async (req, res) => {
  try {
    const { category, status, priority, department, unassigned } = req.query;
    const filter = {};

    const currentUserId = req.user ? (req.user._id ? req.user._id.toString() : req.user.id) : null;
    const userRole = req.user ? req.user.role : null;

    if (!currentUserId || !userRole) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in to continue.'
      });
    }

    if (userRole === 'admin') {
      // Admin can inspect all complaints and optionally filter for unassigned ones
      if (unassigned === 'true') {
        filter.$or = [{ assignedOfficer: null }, { assignedOfficer: { $exists: false } }];
      }
    } else if (userRole === 'officer') {
      // Officers see only complaints assigned to them
      filter.assignedOfficer = req.user._id;
    } else {
      // Citizens see only their own complaints
      filter.userId = currentUserId;
    }

    if (category !== undefined) {
      if (typeof category !== 'string' || !category.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Invalid category filter.'
        });
      }
      filter.category = category.toLowerCase().trim();
    }

    if (status !== undefined) {
      if (typeof status !== 'string' || !ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid status filter.'
        });
      }
      filter.status = status;
    }

    if (priority !== undefined) {
      if (typeof priority !== 'string' || !ALLOWED_PRIORITIES.includes(priority)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid priority filter.'
        });
      }
      if (priority === 'Medium') {
        // Backward compatible with legacy records missing priority field
        filter.$and = filter.$and || [];
        filter.$and.push({
          $or: [{ priority: 'Medium' }, { priority: { $exists: false } }, { priority: null }]
        });
      } else {
        filter.priority = priority;
      }
    }

    if (department !== undefined) {
      if (typeof department !== 'string' || !department.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Invalid department filter.'
        });
      }
      filter.assignedDepartment = department.trim();
    }

    const includeStaffFields = userRole === 'admin' || userRole === 'officer';

    let query = Complaint.find(filter).sort({ createdAt: -1 });
    if (includeStaffFields) {
      query = query.populate('assignedOfficer', 'name email department role');
    }

    const complaints = await query.lean();
    const formatted = complaints.map((c) => formatSafeComplaint(c, { includeStaffFields }));

    return res.status(200).json({
      success: true,
      count: formatted.length,
      complaints: formatted
    });
  } catch (error) {
    console.error('[ComplaintController] Error fetching complaints:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve complaints from database.'
    });
  }
};

/**
 * PATCH /api/complaints/:complaintId/status
 * Admin & Assigned Officer only: Updates complaint status according to lifecycle transition rules.
 */
const updateComplaintStatus = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const lookup = buildComplaintLookupQuery(req.params.complaintId);
    if (lookup.error) {
      return res.status(400).json({
        success: false,
        message: lookup.error
      });
    }

    const { status, remarks = '', resolutionNotes = '', adminOverrideAssignment = false } = req.body;

    if (typeof status !== 'string' || !status.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Target status is required.'
      });
    }

    if (remarks !== undefined && typeof remarks !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Remarks must be a string.'
      });
    }

    if (resolutionNotes !== undefined && typeof resolutionNotes !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Resolution notes must be a string.'
      });
    }

    const cleanRemarks = (remarks || '').trim();
    const cleanResolutionNotes = (resolutionNotes || '').trim();

    if (cleanRemarks.length > 500) {
      return res.status(400).json({
        success: false,
        message: 'Remarks cannot exceed 500 characters.'
      });
    }

    if (cleanResolutionNotes.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Resolution notes cannot exceed 1000 characters.'
      });
    }

    const complaint = await Complaint.findOne(lookup.query);
    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${lookup.cleanId}'.`
      });
    }

    const validation = validateStatusUpdate({
      user: req.user,
      complaint,
      nextStatus: status.trim(),
      remarks: cleanRemarks,
      adminOverrideAssignment: req.user.role === 'admin' && adminOverrideAssignment === true
    });

    if (!validation.valid) {
      return res.status(validation.statusCode).json({
        success: false,
        message: validation.reason
      });
    }

    const nextStatus = status.trim();
    const now = new Date();

    complaint.status = nextStatus;

    if (nextStatus === 'Rejected') {
      complaint.rejectionReason = cleanRemarks;
    }

    if (nextStatus === 'Resolved') {
      complaint.resolvedAt = now;
      if (cleanResolutionNotes) {
        complaint.resolutionNotes = cleanResolutionNotes;
      } else if (cleanRemarks) {
        complaint.resolutionNotes = cleanRemarks;
      }
    }

    complaint.statusHistory = Array.isArray(complaint.statusHistory) ? complaint.statusHistory : [];
    complaint.statusHistory.push({
      status: nextStatus,
      changedBy: req.user._id,
      changedByName: req.user.name || req.user.role,
      changedByRole: req.user.role,
      remarks: cleanRemarks || (nextStatus === 'Resolved' ? cleanResolutionNotes : ''),
      timestamp: now
    });

    await complaint.save();
    await complaint.populate('assignedOfficer', 'name email department role');

    return res.status(200).json({
      success: true,
      message: `Complaint status updated to '${nextStatus}'.`,
      complaint: formatSafeComplaint(complaint, { includeStaffFields: true })
    });
  } catch (error) {
    console.error('[ComplaintController] Error updating complaint status:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update complaint status.'
    });
  }
};

/**
 * PATCH /api/complaints/:complaintId/assign
 * Admin only: Assigns an existing officer and department to a complaint and records activityHistory.
 */
const assignComplaint = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const lookup = buildComplaintLookupQuery(req.params.complaintId);
    if (lookup.error) {
      return res.status(400).json({
        success: false,
        message: lookup.error
      });
    }

    const { officerId, department, remarks = '' } = req.body;

    if (typeof officerId !== 'string' || !OBJECT_ID_REGEX.test(officerId.trim())) {
      return res.status(400).json({
        success: false,
        message: 'A valid officerId is required.'
      });
    }

    if (department !== undefined && typeof department !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Department must be a string.'
      });
    }

    if (remarks !== undefined && typeof remarks !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Remarks must be a string.'
      });
    }

    const cleanRemarks = (remarks || '').trim();
    if (cleanRemarks.length > 300) {
      return res.status(400).json({
        success: false,
        message: 'Remarks cannot exceed 300 characters.'
      });
    }

    const complaint = await Complaint.findOne(lookup.query);
    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${lookup.cleanId}'.`
      });
    }

    if (isTerminalStatus(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot assign or reassign a complaint in terminal status '${complaint.status}'.`
      });
    }

    const officer = await User.findById(officerId.trim()).select('-password');
    if (!officer) {
      return res.status(404).json({
        success: false,
        message: 'Target officer account not found.'
      });
    }

    if (officer.role !== 'officer') {
      return res.status(400).json({
        success: false,
        message: 'Target user does not have the officer role.'
      });
    }

    if (officer.isActive === false) {
      return res.status(400).json({
        success: false,
        message: 'Cannot assign complaint to an inactive officer account.'
      });
    }

    const rawDept = typeof department === 'string' && department.trim()
      ? department
      : (officer.department || '');
    const cleanDepartment = normalizeDepartmentName(rawDept);

    if (!cleanDepartment) {
      return res.status(400).json({
        success: false,
        message: 'Department is required when assigning a complaint.'
      });
    }

    if (cleanDepartment.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Department cannot exceed 100 characters.'
      });
    }

    const wasAssigned = Boolean(complaint.assignedOfficer);
    const now = new Date();

    complaint.assignedOfficer = officer._id;
    complaint.assignedDepartment = cleanDepartment;
    complaint.assignedBy = req.user._id;
    complaint.assignedAt = now;

    complaint.activityHistory = Array.isArray(complaint.activityHistory) ? complaint.activityHistory : [];
    complaint.activityHistory.push({
      action: wasAssigned ? 'REASSIGNED' : 'ASSIGNED',
      performedBy: req.user._id,
      performedByName: req.user.name || 'Admin',
      details: `Assigned to ${officer.name} (${cleanDepartment})${cleanRemarks ? ` — ${cleanRemarks}` : ''}`,
      timestamp: now
    });

    await complaint.save();
    await complaint.populate('assignedOfficer', 'name email department role');

    return res.status(200).json({
      success: true,
      message: `Complaint assigned to ${officer.name} (${cleanDepartment}).`,
      complaint: formatSafeComplaint(complaint, { includeStaffFields: true })
    });
  } catch (error) {
    console.error('[ComplaintController] Error assigning complaint:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to assign complaint.'
    });
  }
};

/**
 * PATCH /api/complaints/:complaintId/priority
 * Admin only: Updates complaint priority and records activityHistory.
 */
const updateComplaintPriority = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const lookup = buildComplaintLookupQuery(req.params.complaintId);
    if (lookup.error) {
      return res.status(400).json({
        success: false,
        message: lookup.error
      });
    }

    const { priority, remarks = '' } = req.body;

    if (!isValidPriority(priority)) {
      return res.status(400).json({
        success: false,
        message: `Invalid priority. Allowed values: ${ALLOWED_PRIORITIES.join(', ')}.`
      });
    }

    if (remarks !== undefined && typeof remarks !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Remarks must be a string.'
      });
    }

    const cleanRemarks = (remarks || '').trim();
    if (cleanRemarks.length > 300) {
      return res.status(400).json({
        success: false,
        message: 'Remarks cannot exceed 300 characters.'
      });
    }

    const complaint = await Complaint.findOne(lookup.query);
    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${lookup.cleanId}'.`
      });
    }

    if (isTerminalStatus(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot update priority for a complaint in terminal status '${complaint.status}'.`
      });
    }

    const previousPriority = complaint.priority || 'Medium';

    if (previousPriority !== priority) {
      complaint.priority = priority;
      complaint.activityHistory = Array.isArray(complaint.activityHistory) ? complaint.activityHistory : [];
      complaint.activityHistory.push({
        action: 'PRIORITY_CHANGED',
        performedBy: req.user._id,
        performedByName: req.user.name || 'Admin',
        details: `Priority changed from ${previousPriority} to ${priority}${cleanRemarks ? ` — ${cleanRemarks}` : ''}`,
        timestamp: new Date()
      });

      await complaint.save();
    }

    await complaint.populate('assignedOfficer', 'name email department role');

    return res.status(200).json({
      success: true,
      message: previousPriority === priority
        ? `Complaint priority is already '${priority}'.`
        : `Complaint priority updated from '${previousPriority}' to '${priority}'.`,
      complaint: formatSafeComplaint(complaint, { includeStaffFields: true })
    });
  } catch (error) {
    console.error('[ComplaintController] Error updating complaint priority:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update complaint priority.'
    });
  }
};

/**
 * GET /api/complaints/stats/summary
 * Admin only: Returns aggregate counts by status, priority, category, department, and unassigned complaints.
 */
const getComplaintStatsSummary = async (req, res) => {
  try {
    const [result] = await Complaint.aggregate([
      {
        $facet: {
          total: [{ $count: 'count' }],
          byStatus: [
            { $group: { _id: { $ifNull: ['$status', 'Submitted'] }, count: { $sum: 1 } } }
          ],
          byPriority: [
            { $group: { _id: { $ifNull: ['$priority', 'Medium'] }, count: { $sum: 1 } } }
          ],
          byCategory: [
            { $group: { _id: { $ifNull: ['$category', 'other'] }, count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } }
          ],
          byDepartment: [
            {
              $group: {
                _id: {
                  $cond: [
                    { $or: [{ $eq: ['$assignedDepartment', null] }, { $eq: ['$assignedDepartment', ''] }] },
                    'Unassigned',
                    '$assignedDepartment'
                  ]
                },
                count: { $sum: 1 }
              }
            },
            { $sort: { count: -1, _id: 1 } }
          ],
          unassigned: [
            {
              $match: {
                $or: [{ assignedOfficer: null }, { assignedOfficer: { $exists: false } }]
              }
            },
            { $count: 'count' }
          ]
        }
      }
    ]);

    const byStatus = {};
    for (const s of ALLOWED_STATUSES) {
      byStatus[s] = 0;
    }
    for (const row of result?.byStatus || []) {
      if (row._id) byStatus[row._id] = row.count;
    }

    const byPriority = {};
    for (const p of ALLOWED_PRIORITIES) {
      byPriority[p] = 0;
    }
    for (const row of result?.byPriority || []) {
      if (row._id) byPriority[row._id] = row.count;
    }

    const byCategory = {};
    for (const row of result?.byCategory || []) {
      byCategory[row._id] = row.count;
    }

    const byDepartment = {};
    for (const row of result?.byDepartment || []) {
      byDepartment[row._id] = row.count;
    }

    const total = result?.total?.[0]?.count || 0;
    const unassigned = result?.unassigned?.[0]?.count || 0;

    return res.status(200).json({
      success: true,
      stats: {
        total,
        unassigned,
        byStatus,
        byPriority,
        byCategory,
        byDepartment
      }
    });
  } catch (error) {
    console.error('[ComplaintController] Error computing stats summary:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve complaint statistics.'
    });
  }
};

module.exports = {
  createComplaint,
  getMyComplaints,
  trackComplaintPublic,
  getComplaintById,
  getComplaintImage,
  getComplaints,
  updateComplaintStatus,
  assignComplaint,
  updateComplaintPriority,
  getComplaintStatsSummary,
  validateImageReference,
  resolveSafeComplaintImageUrl,
  generateNextComplaintId,
  syncCounterWithExistingComplaints
};
