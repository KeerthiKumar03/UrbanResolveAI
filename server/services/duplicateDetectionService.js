/**
 * UrbanResolve AI - Duplicate Detection Service
 *
 * Evaluates whether an incoming civic complaint represents a duplicate of an existing active complaint.
 *
 * CORE RULES:
 * 1. When both complaints carry valid GPS coordinates:
 *    - Compare Haversine distance against configurable duplicate radius.
 *    - If outside the radius, NEVER fall back to street-name substring matching.
 * 2. Only when GPS coordinates are unavailable or invalid on either complaint:
 *    - Fall back to normalized text proximity matching.
 * 3. Active Status Priority: Resolved and Rejected complaints do NOT block new reports.
 */

const DEFAULT_DUPLICATE_RADIUS_METERS = parseInt(process.env.DUPLICATE_RADIUS_METERS || '100', 10);

function parseCoordNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Validates that a coordinates object has finite numeric lat/lng within geographic bounds.
 */
function hasValidCoordinates(coords) {
  if (!coords || typeof coords !== 'object' || Array.isArray(coords)) {
    return false;
  }
  const lat = parseCoordNumber(coords.lat);
  const lng = parseCoordNumber(coords.lng);

  if (lat === null || lng === null) {
    return false;
  }

  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Calculates distance in meters between two geographical points using the Haversine formula.
 * Returns Infinity when either coordinate pair is missing or invalid.
 */
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  if (
    !hasValidCoordinates({ lat: lat1, lng: lon1 }) ||
    !hasValidCoordinates({ lat: lat2, lng: lon2 })
  ) {
    return Infinity;
  }

  const pLat1 = parseCoordNumber(lat1);
  const pLon1 = parseCoordNumber(lon1);
  const pLat2 = parseCoordNumber(lat2);
  const pLon2 = parseCoordNumber(lon2);

  const R = 6371e3; // Earth's radius in meters
  const phi1 = (pLat1 * Math.PI) / 180;
  const phi2 = (pLat2 * Math.PI) / 180;
  const dPhi = ((pLat2 - pLat1) * Math.PI) / 180;
  const dLambda = ((pLon2 - pLon1) * Math.PI) / 180;

  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

function normalizeLocationText(location) {
  if (typeof location !== 'string') return '';
  return location.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Checks an incoming complaint against an in-memory array of existing complaints.
 */
function checkDuplicate(newComplaint, existingComplaints = [], options = {}) {
  const configuredRadius = Number(options.radiusMeters);
  const radiusMeters =
    Number.isFinite(configuredRadius) && configuredRadius > 0
      ? configuredRadius
      : DEFAULT_DUPLICATE_RADIUS_METERS;

  const newHasGps = hasValidCoordinates(newComplaint?.coordinates);

  const activeComplaints = existingComplaints.filter(
    (c) => c.status && c.status.toLowerCase() !== 'resolved' && c.status.toLowerCase() !== 'rejected'
  );

  for (const existing of activeComplaints) {
    if (existing.category !== newComplaint.category) {
      continue;
    }

    const complaintRefId = existing.complaintId || existing.id;
    const existingHasGps = hasValidCoordinates(existing.coordinates);

    // 1. Authoritative GPS check whenever both complaints have valid coordinates
    if (newHasGps && existingHasGps) {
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

      // Outside configured GPS radius: do NOT fall back to street-name substring matching
      continue;
    }

    // 2. Fallback text proximity check only when valid GPS coordinates are unavailable on either complaint
    const locA = normalizeLocationText(newComplaint?.location);
    const locB = normalizeLocationText(existing.location);

    if (locA.length > 5 && locB.length > 5 && (locB.includes(locA) || locA.includes(locB))) {
      return {
        isDuplicate: true,
        matchedComplaint: existing,
        distanceMeters: null,
        reason: `Found active complaint (${complaintRefId}) with matching location landmark.`
      };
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
 * Checks an incoming complaint against real MongoDB collection.
 */
async function checkDuplicateInDb(newComplaint, ComplaintModel, options = {}) {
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
  hasValidCoordinates,
  DEFAULT_DUPLICATE_RADIUS_METERS
};
