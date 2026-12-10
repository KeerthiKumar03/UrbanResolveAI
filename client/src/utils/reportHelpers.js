export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

const ALLOWED_EXTENSION_PATTERN = /\.(jpe?g|png|webp)$/i;

export function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return '';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateImageFileClient(file) {
  if (!file) {
    return { valid: false, message: 'Please select a photo of the problem before submitting.' };
  }

  const mime = (file.type || '').toLowerCase().trim();
  const hasAllowedMime = mime ? ALLOWED_IMAGE_MIME_TYPES.has(mime) : false;
  const hasAllowedExt = typeof file.name === 'string' && ALLOWED_EXTENSION_PATTERN.test(file.name);

  if (!hasAllowedMime && !(mime === '' && hasAllowedExt)) {
    return {
      valid: false,
      message: 'Unsupported image format. Please choose a JPEG, PNG, or WebP file.'
    };
  }

  if (mime && !hasAllowedMime) {
    return {
      valid: false,
      message: 'Unsupported image format. Only JPEG, PNG, and WebP images are accepted.'
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      message: 'The selected image file is empty.'
    };
  }

  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      message: `Image exceeds the 5 MB size limit (${formatFileSize(file.size)} selected).`
    };
  }

  return { valid: true, message: '' };
}

export function isValidCoordinatePair(coords) {
  if (!coords || typeof coords !== 'object') return false;
  const { lat, lng } = coords;
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function getGeolocationErrorMessage(error) {
  if (!error) {
    return 'Unable to detect your location. Please retry GPS, drop a pin on the map, or type the address manually.';
  }

  switch (error.code) {
    case 1: // PERMISSION_DENIED
      return 'Location permission was denied. Allow location access in your browser and click Retry, or pick a spot on the map / enter the address manually.';
    case 2: // POSITION_UNAVAILABLE
      return 'Your device could not determine a GPS position right now. Click Retry or pick the location on the map / enter the address manually.';
    case 3: // TIMEOUT
      return 'GPS location request timed out. Click Retry or pick the location on the map / enter the address manually.';
    default:
      return error.message || 'Unable to retrieve GPS coordinates. Enter the address manually or pick a spot on the map.';
  }
}
