const API_BASE_URL = (import.meta.env && import.meta.env.VITE_API_URL) || 'http://localhost:5000/api';
const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

/**
 * Resolves stored complaint image URLs cleanly across Vite dev and production.
 * Supports authenticated /api/complaints/:complaintId/image URLs and preserves legacy http(s) records,
 * while blocking transient/unsafe blob:, data:, javascript:, and file: URLs.
 */
export function resolveImageUrl(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') {
    return '';
  }

  const trimmed = imageUrl.trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('blob:') ||
    lower.startsWith('data:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('file:')
  ) {
    return '';
  }

  if (trimmed.startsWith('/api/complaints/') || trimmed.startsWith('/api/uploads/') || trimmed.startsWith('/uploads/')) {
    return `${BACKEND_ORIGIN}${trimmed}`;
  }

  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return trimmed;
  }

  return '';
}

export function formatLocationSourceLabel(source) {
  switch (source) {
    case 'gps':
      return 'GPS Captured';
    case 'map':
      return 'Map Pin Selected';
    case 'manual':
      return 'Manual Address';
    default:
      return null;
  }
}
