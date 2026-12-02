/**
 * UrbanResolve AI - Duplicate Detection Service
 * 
 * Evaluates whether an incoming civic complaint represents a duplicate of an existing active complaint.
 * 
 * CORE RULES:
 * 1. Primary Signal: Geographic proximity (configurable threshold, default 50-100 meters).
 * 2. Secondary Signals: Issue category, description similarity, complaint status, time elapsed.
 * 3. Status Priority: Prioritizes active/open complaints. A 'Resolved' complaint does NOT block a new complaint
 *    because the same issue (e.g. pothole or garbage accumulation) may have recurred.
 */

// Configurable threshold (meters) - default 100 meters
const DEFAULT_DUPLICATE_RADIUS_METERS = parseInt(process.env.DUPLICATE_RADIUS_METERS || '100', 10);

/**
 * Calculates distance in meters between two geographical points using Haversine formula
 */
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) return Infinity;
  if (lat1 === null || lon1 === null || lat2 === null || lon2 === null) return Infinity;

  const R = 6371e3; // Earth's radius in metres
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Checks an incoming complaint against an in-memory array of complaints
 * 
 * @param {Object} newComplaint - Incoming complaint data { category, location, coordinates: { lat, lng }, ... }
 * @param {Array} existingComplaints - List of existing complaints
 * @param {Object} options - Configurable options { radiusMeters: 100 }
 * @returns {Object} { isDuplicate: boolean, matchedComplaint: Object|null, distanceMeters: number|null, reason: string }
 */
function checkDuplicate(newComplaint, existingComplaints = [], options = {}) {
  const radiusMeters = options.radiusMeters || DEFAULT_DUPLICATE_RADIUS_METERS;

  // Filter ONLY active/open complaints (Resolved complaints do NOT block new reports)
  const activeComplaints = existingComplaints.filter(
    (c) => c.status && c.status.toLowerCase() !== 'resolved' && c.status.toLowerCase() !== 'rejected'
  );

  for (const existing of activeComplaints) {
    // Category must match to be considered a duplicate civic issue
    if (existing.category !== newComplaint.category) {
      continue;
    }

    const complaintRefId = existing.complaintId || existing.id;

    // 1. Proximity check via coordinates
    if (newComplaint.coordinates && existing.coordinates) {
      const distance = calculateDistanceMeters(
        newComplaint.coordinates.lat,
        newComplaint.coordinates.lng,
        existing.coordinates.lat,
        existing.coordinates.lng
      );

      if (distance <= radiusMeters) {
        return {
          isDuplicate: true,
          matchedComplaint: existing,
          distanceMeters: Math.round(distance),
          reason: `Found active complaint (${complaintRefId}) of same category within ${Math.round(distance)}m.`
        };
      }
    }

    // 2. Text proximity check (matching street or landmark)
    if (newComplaint.location && existing.location) {
      const locA = newComplaint.location.toLowerCase().trim();
      const locB = existing.location.toLowerCase().trim();

      if (locA.length > 5 && (locB.includes(locA) || locA.includes(locB))) {
        return {
          isDuplicate: true,
          matchedComplaint: existing,
          distanceMeters: null,
          reason: `Found active complaint (${complaintRefId}) with matching location landmark.`
        };
      }
    }
  }

  return {
    isDuplicate: false,
    matchedComplaint: null,
    distanceMeters: null,
    reason: 'No matching active complaints nearby.'
  };
}

/**
 * Checks an incoming complaint against real MongoDB collection
 * 
 * @param {Object} newComplaint - Incoming complaint data
 * @param {Model} ComplaintModel - Mongoose Complaint model
 * @param {Object} options - Configurable options { radiusMeters: 100 }
 * @returns {Promise<Object>} { isDuplicate: boolean, matchedComplaint: Object|null, distanceMeters: number|null, reason: string }
 */
async function checkDuplicateInDb(newComplaint, ComplaintModel, options = {}) {
  // Query only active complaints of the same category
  const activeComplaints = await ComplaintModel.find({
    status: { $nin: ['Resolved', 'Rejected'] },
    category: newComplaint.category
  }).lean();

  return checkDuplicate(newComplaint, activeComplaints, options);
}

module.exports = {
  checkDuplicate,
  checkDuplicateInDb,
  calculateDistanceMeters,
  DEFAULT_DUPLICATE_RADIUS_METERS
};
