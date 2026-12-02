/**
 * UrbanResolve AI - Location Verification Service (Architecture Preparation)
 * 
 * Prepares the architectural interface for external location imagery (e.g. Google Street View
 * or Google Maps Platform Static Street View API).
 * 
 * POLICY & GUIDELINES (docs/PROJECT_RULES.md - Rule #9):
 * 1. External imagery must be treated ONLY as supporting evidence for location context,
 *    street infrastructure landmarks, and historical reference.
 * 2. External imagery NEVER guarantees or proves whether a temporary civic defect (such as
 *    a recent water leak, freshly formed pothole, or garbage dump) currently exists, as
 *    imagery may be months or years older than the citizen's report.
 * 3. Never fabricate fake Street View queries or results.
 */

/**
 * Metadata schema contract for external location imagery
 */
const LocationImageryMetadata = {
  imageryAvailability: false,
  imageryDate: null,
  approximateLocation: '',
  verificationSource: 'None (External service not configured)',
  notes: 'External imagery integration pending in subsequent phase'
};

/**
 * Inspects location evidence for an incoming complaint.
 * In Stage 1 / development phase, this returns a neutral, non-blocking supporting structure.
 * 
 * @param {Object} locationData - { coordinates: { lat, lng }, address: string }
 * @returns {Promise<Object>} Metadata object adhering to LocationImageryMetadata
 */
async function inspectLocationEvidence(locationData) {
  const hasCoordinates = Boolean(
    locationData?.coordinates?.lat && locationData?.coordinates?.lng
  );

  // If Google Maps / Street View API key is not configured, return honest fallback
  if (!process.env.GOOGLE_MAPS_API_KEY) {
    return {
      imageryAvailability: false,
      imageryDate: null,
      approximateLocation: locationData?.address || (hasCoordinates ? `${locationData.coordinates.lat}, ${locationData.coordinates.lng}` : 'Unknown'),
      verificationSource: 'Pending Google Street View Integration',
      isSupportingEvidence: true,
      notes: 'No external imagery queried. Verification proceeds with citizen photographic evidence.'
    };
  }

  // Future integration placeholder:
  // When GOOGLE_MAPS_API_KEY is configured in future phases, the service will query:
  // https://maps.googleapis.com/maps/api/streetview/metadata?location=...&key=...
  // to fetch metadata (pano_id, date, status).
  return {
    imageryAvailability: false,
    imageryDate: null,
    approximateLocation: locationData?.address || 'Configured Location',
    verificationSource: 'Google Maps Platform (Future Phase)',
    isSupportingEvidence: true,
    notes: 'Integration ready for API key configuration.'
  };
}

module.exports = {
  inspectLocationEvidence,
  LocationImageryMetadata
};
