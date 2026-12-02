const Complaint = require('../models/Complaint');
const { checkDuplicateInDb } = require('../services/duplicateDetectionService');

/**
 * Helper to generate collision-safe human-friendly complaint ID: UR-1001, UR-1002, etc.
 */
async function generateNextComplaintId() {
  const latest = await Complaint.findOne({}, { complaintId: 1 })
    .sort({ createdAt: -1 })
    .lean();

  let nextNumber = 1001;
  if (latest && latest.complaintId && latest.complaintId.startsWith('UR-')) {
    const parsed = parseInt(latest.complaintId.replace('UR-', ''), 10);
    if (!isNaN(parsed) && parsed >= 1000) {
      nextNumber = parsed + 1;
    }
  } else {
    const count = await Complaint.countDocuments();
    nextNumber = 1001 + count;
  }

  // Ensure unique ID in case of concurrency
  let candidateId = `UR-${nextNumber}`;
  let exists = await Complaint.exists({ complaintId: candidateId });
  while (exists) {
    nextNumber += 1;
    candidateId = `UR-${nextNumber}`;
    exists = await Complaint.exists({ complaintId: candidateId });
  }

  return candidateId;
}

/**
 * POST /api/complaints
 * Protected: Creates a new complaint for authenticated user after automated duplicate and completeness checks
 */
const createComplaint = async (req, res) => {
  try {
    const {
      category,
      description = '',
      location,
      coordinates,
      imageUrl = '',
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

    // 1. Validate required fields
    if (!category || typeof category !== 'string' || !category.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Category is required.'
      });
    }

    if (!location || typeof location !== 'string' || !location.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Location is required.'
      });
    }

    const cleanCategory = category.trim().toLowerCase();
    const cleanLocation = location.trim();

    // 2. Check for unclear / incomplete location -> NEEDS_REVIEW outcome
    if (cleanLocation.length < 5 || cleanLocation.toLowerCase() === 'unclear' || cleanLocation.toLowerCase() === 'somewhere') {
      const tempRefId = `REF-${Math.floor(1000 + Math.random() * 9000)}`;
      return res.status(200).json({
        success: true,
        outcome: 'NEEDS_REVIEW',
        verificationStatus: 'NEEDS_REVIEW',
        referenceId: tempRefId,
        message: 'Location is incomplete or requires human review by municipal zonal desk.'
      });
    }

    // 3. Duplicate check using existing duplicateDetectionService against MongoDB
    const duplicateCheck = await checkDuplicateInDb(
      {
        category: cleanCategory,
        location: cleanLocation,
        coordinates
      },
      Complaint
    );

    if (duplicateCheck.isDuplicate && duplicateCheck.matchedComplaint) {
      const existing = duplicateCheck.matchedComplaint;
      // Do NOT create another duplicate complaint automatically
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

    // 4. Create new complaint in MongoDB bound to authenticated citizen
    const complaintId = await generateNextComplaintId();

    const newComplaint = new Complaint({
      complaintId,
      userId,
      title: title.trim() || `${cleanCategory.charAt(0).toUpperCase() + cleanCategory.slice(1)} Issue Reported`,
      category: cleanCategory,
      description: description.trim(),
      location: cleanLocation,
      coordinates: coordinates && typeof coordinates.lat === 'number' && typeof coordinates.lng === 'number'
        ? { lat: coordinates.lat, lng: coordinates.lng }
        : { lat: null, lng: null },
      imageUrl: imageUrl || '',
      status: 'Submitted',
      verificationStatus: 'VERIFIED'
    });

    const saved = await newComplaint.save();

    return res.status(201).json({
      success: true,
      outcome: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      message: 'Complaint created successfully and accepted for municipal review.',
      complaint: saved.toCitizenJSON()
    });
  } catch (error) {
    console.error('[ComplaintController] Error creating complaint:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to submit complaint. Database error occurred.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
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

    const formatted = complaints.map((c) => ({
      id: c.complaintId,
      complaintId: c.complaintId,
      title: c.title || `${c.category} Issue`,
      category: c.category,
      description: c.description,
      location: c.location,
      coordinates: c.coordinates,
      imageUrl: c.imageUrl,
      status: c.status,
      verificationStatus: c.verificationStatus,
      duplicateOf: c.duplicateOf,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    }));

    return res.status(200).json({
      success: true,
      count: formatted.length,
      complaints: formatted
    });
  } catch (error) {
    console.error('[ComplaintController] Error fetching personal complaints:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve your complaints from database.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * GET /api/complaints/track/:complaintId
 * Public: Safe tracking endpoint that returns strictly non-sensitive status info
 * Never exposes citizen identity, email, or user IDs.
 */
const trackComplaintPublic = async (req, res) => {
  try {
    const { complaintId } = req.params;

    if (!complaintId) {
      return res.status(400).json({
        success: false,
        message: 'Complaint ID is required for tracking.'
      });
    }

    const cleanId = complaintId.trim();
    const query = {
      $or: [
        { complaintId: cleanId.toUpperCase() },
        { complaintId: cleanId }
      ]
    };

    if (/^[0-9a-fA-F]{24}$/.test(cleanId)) {
      query.$or.push({ _id: cleanId });
    }

    const complaint = await Complaint.findOne(query).lean();

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${cleanId}'.`
      });
    }

    // Publicly safe tracking format: limited non-sensitive info
    return res.status(200).json({
      success: true,
      complaint: {
        id: complaint.complaintId,
        complaintId: complaint.complaintId,
        title: complaint.title || `${complaint.category} Issue`,
        category: complaint.category,
        location: complaint.location,
        status: complaint.status,
        verificationStatus: complaint.verificationStatus,
        createdAt: complaint.createdAt,
        updatedAt: complaint.updatedAt
      }
    });
  } catch (error) {
    console.error('[ComplaintController] Error in trackComplaintPublic:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve tracking details.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * GET /api/complaints/:complaintId
 * Protected: Returns private complaint details with ownership verification
 */
const getComplaintById = async (req, res) => {
  try {
    const { complaintId } = req.params;

    if (!complaintId) {
      return res.status(400).json({
        success: false,
        message: 'Complaint ID is required.'
      });
    }

    const cleanId = complaintId.trim();
    const query = {
      $or: [
        { complaintId: cleanId.toUpperCase() },
        { complaintId: cleanId }
      ]
    };

    if (/^[0-9a-fA-F]{24}$/.test(cleanId)) {
      query.$or.push({ _id: cleanId });
    }

    const complaint = await Complaint.findOne(query).lean();

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: `Complaint not found with ID '${cleanId}'.`
      });
    }

    // Backend Authorization: Verify ownership
    const currentUserId = req.user ? (req.user._id ? req.user._id.toString() : req.user.id) : null;
    const isOwner = complaint.userId && currentUserId && complaint.userId === currentUserId;
    const isStaff = req.user && (req.user.role === 'admin' || req.user.role === 'officer');
    
    // For complaints created before authentication (userId is null), permit authenticated user
    const isLegacyComplaint = !complaint.userId;

    if (!isOwner && !isStaff && !isLegacyComplaint) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permission to access private details of this complaint.'
      });
    }

    return res.status(200).json({
      success: true,
      complaint: {
        id: complaint.complaintId,
        complaintId: complaint.complaintId,
        title: complaint.title || `${complaint.category} Issue`,
        category: complaint.category,
        description: complaint.description,
        location: complaint.location,
        coordinates: complaint.coordinates,
        imageUrl: complaint.imageUrl,
        status: complaint.status,
        verificationStatus: complaint.verificationStatus,
        duplicateOf: complaint.duplicateOf,
        createdAt: complaint.createdAt,
        updatedAt: complaint.updatedAt
      }
    });
  } catch (error) {
    console.error('[ComplaintController] Error fetching complaint by ID:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve complaint from database.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * GET /api/complaints
 * General complaints list: never exposes userId or private personal data
 */
const getComplaints = async (req, res) => {
  try {
    const { category, status } = req.query;
    const filter = {};

    if (category) {
      filter.category = category.toLowerCase().trim();
    }
    if (status) {
      filter.status = status;
    }

    const complaints = await Complaint.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    // Sanitized: safe to disclose, no userId or citizen personal data
    const formatted = complaints.map((c) => ({
      id: c.complaintId,
      complaintId: c.complaintId,
      title: c.title || `${c.category} Issue`,
      category: c.category,
      description: c.description,
      location: c.location,
      coordinates: c.coordinates,
      imageUrl: c.imageUrl,
      status: c.status,
      verificationStatus: c.verificationStatus,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    }));

    return res.status(200).json({
      success: true,
      count: formatted.length,
      complaints: formatted
    });
  } catch (error) {
    console.error('[ComplaintController] Error fetching complaints:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve complaints from database.',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

module.exports = {
  createComplaint,
  getMyComplaints,
  trackComplaintPublic,
  getComplaintById,
  getComplaints
};
