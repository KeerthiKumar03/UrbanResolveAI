/**
 * UrbanResolve AI — Modular Image Storage Service
 *
 * Validates uploaded image magic bytes, normalizes EXIF orientation and strips metadata
 * using Sharp across JPEG, PNG, and WebP, and stores sanitized images safely on local disk.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_INPUT_PIXELS = 64 * 1024 * 1024; // Guard against decompression bombs

const DEFAULT_UPLOADS_ROOT = path.resolve(__dirname, '../uploads');

const STORAGE_KEY_REGEX =
  /^complaints\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;
const LOCAL_UPLOAD_URL_REGEX =
  /^\/uploads\/(complaints\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp))$/i;

const ALLOWED_IMAGE_FORMATS = Object.freeze({
  jpeg: { mime: 'image/jpeg', ext: '.jpg', sharpFormat: 'jpeg' },
  png: { mime: 'image/png', ext: '.png', sharpFormat: 'png' },
  webp: { mime: 'image/webp', ext: '.webp', sharpFormat: 'webp' }
});

const ALLOWED_BROWSER_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

function getUploadsRoot(overrideRoot = null) {
  if (overrideRoot && typeof overrideRoot === 'string' && overrideRoot.trim()) {
    return path.resolve(overrideRoot.trim());
  }
  if (process.env.UPLOADS_DIR && process.env.UPLOADS_DIR.trim()) {
    return path.resolve(process.env.UPLOADS_DIR.trim());
  }
  return DEFAULT_UPLOADS_ROOT;
}

function getComplaintsUploadDir(overrideRoot = null) {
  return path.join(getUploadsRoot(overrideRoot), 'complaints');
}

/**
 * Inspects buffer magic bytes to verify genuine JPEG, PNG, or WebP contents.
 * Never trusts browser-supplied filenames or MIME headers alone.
 */
function detectImageTypeFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return ALLOWED_IMAGE_FORMATS.jpeg;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return ALLOWED_IMAGE_FORMATS.png;
  }

  // WebP: "RIFF" + 4 bytes + "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return ALLOWED_IMAGE_FORMATS.webp;
  }

  return null;
}

/**
 * Inspects whether an image buffer contains EXIF/XMP/IPTC/comment metadata segments.
 */
function detectMetadataMarkers(buffer) {
  const detected = detectImageTypeFromBuffer(buffer);
  if (!detected) return { hasMetadataMarkers: false, markers: [] };

  const markers = [];
  if (detected.mime === 'image/jpeg') {
    let offset = 2;
    while (offset + 3 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const segmentLen = buffer.readUInt16BE(offset + 2);
      if (segmentLen < 2) break;
      if (marker === 0xe1) markers.push('JPEG_APP1_EXIF_OR_XMP');
      else if (marker === 0xed) markers.push('JPEG_APP13_IPTC');
      else if (marker === 0xfe) markers.push('JPEG_COM');
      offset += 2 + segmentLen;
    }
  } else if (detected.mime === 'image/png') {
    let offset = 8;
    while (offset + 8 <= buffer.length) {
      const length = buffer.readUInt32BE(offset);
      const chunkType = buffer.subarray(offset + 4, offset + 8).toString('ascii');
      if (chunkType === 'eXIf' || chunkType === 'tEXt' || chunkType === 'zTXt' || chunkType === 'iTXt') {
        markers.push(`PNG_${chunkType}`);
      }
      if (chunkType === 'IEND') break;
      offset += 12 + length;
    }
  } else if (detected.mime === 'image/webp') {
    let offset = 12;
    while (offset + 8 <= buffer.length) {
      const chunkId = buffer.subarray(offset, offset + 4).toString('ascii');
      const chunkSize = buffer.readUInt32LE(offset + 4);
      if (chunkId === 'EXIF' || chunkId === 'XMP ') {
        markers.push(`WEBP_${chunkId.trim()}`);
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  return {
    hasMetadataMarkers: markers.length > 0,
    markers
  };
}

/**
 * Validates an uploaded image buffer and optional declared MIME type.
 */
function validateImageUpload(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    return { valid: false, statusCode: 400, message: 'An image file is required.' };
  }

  if (file.buffer.length > MAX_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      statusCode: 413,
      message: 'Image file exceeds the maximum allowed size of 5 MB.'
    };
  }

  if (file.mimetype && !ALLOWED_BROWSER_MIMES.has(file.mimetype.toLowerCase())) {
    return {
      valid: false,
      statusCode: 400,
      message: 'Unsupported image format. Only JPEG, PNG, and WebP images are allowed.'
    };
  }

  const detected = detectImageTypeFromBuffer(file.buffer);
  if (!detected) {
    return {
      valid: false,
      statusCode: 400,
      message: 'Invalid or corrupted image file. Only valid JPEG, PNG, and WebP files are accepted.'
    };
  }

  return {
    valid: true,
    detected,
    sizeBytes: file.buffer.length
  };
}

/**
 * Auto-rotates image using EXIF Orientation, strips EXIF/GPS/XMP/IPTC metadata,
 * and re-encodes in the original supported format via Sharp.
 */
async function sanitizeAndReencodeImage(buffer, detectedFormat) {
  let metadata;
  try {
    metadata = await sharp(buffer, {
      failOn: 'error',
      limitInputPixels: MAX_INPUT_PIXELS
    }).metadata();
  } catch {
    const err = new Error('Invalid or corrupted image file. Unable to decode image contents.');
    err.statusCode = 400;
    throw err;
  }

  if (!metadata || metadata.format !== detectedFormat.sharpFormat || !metadata.width || !metadata.height) {
    const err = new Error('Image format verification failed during decoding.');
    err.statusCode = 400;
    throw err;
  }

  const encodeWithQuality = async (qualityLevel) => {
    const pipeline = sharp(buffer, {
      failOn: 'error',
      limitInputPixels: MAX_INPUT_PIXELS
    }).rotate(); // Bakes EXIF Orientation tag into pixel matrix before stripping metadata

    if (detectedFormat.sharpFormat === 'jpeg') {
      pipeline.jpeg({ quality: qualityLevel, chromaSubsampling: '4:2:0' });
    } else if (detectedFormat.sharpFormat === 'png') {
      pipeline.png({ compressionLevel: qualityLevel === 88 ? 6 : 9 });
    } else if (detectedFormat.sharpFormat === 'webp') {
      pipeline.webp({ quality: qualityLevel });
    }

    // Omitting .withMetadata() strips EXIF, GPS, IPTC, XMP, and embedded profiles/comments
    return pipeline.toBuffer({ resolveWithObject: true });
  };

  let processed;
  try {
    processed = await encodeWithQuality(88);
    if (processed.data.length > MAX_IMAGE_SIZE_BYTES) {
      processed = await encodeWithQuality(75);
    }
  } catch {
    const err = new Error('Failed to process uploaded image.');
    err.statusCode = 400;
    throw err;
  }

  if (processed.data.length === 0) {
    const err = new Error('Processed image is empty.');
    err.statusCode = 400;
    throw err;
  }

  if (processed.data.length > MAX_IMAGE_SIZE_BYTES) {
    const err = new Error('Processed image exceeds the maximum allowed size of 5 MB.');
    err.statusCode = 413;
    throw err;
  }

  const outputFormat = detectImageTypeFromBuffer(processed.data);
  if (!outputFormat || outputFormat.mime !== detectedFormat.mime) {
    const err = new Error('Processed image output failed format verification.');
    err.statusCode = 500;
    throw err;
  }

  return {
    buffer: processed.data,
    info: processed.info,
    mimeType: outputFormat.mime,
    sizeBytes: processed.data.length
  };
}

/**
 * Extracts a canonical storageKey ('complaints/<uuid>.<ext>') from an internal /uploads URL.
 * Rejects external URLs, traversal segments, and non-UUID paths.
 */
function extractStorageKeyFromUploadUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const match = LOCAL_UPLOAD_URL_REGEX.exec(trimmed);
  return match ? match[1] : null;
}

/**
 * Validates a storageKey format and confines filesystem resolution strictly inside COMPLAINTS_UPLOAD_DIR.
 * Guarantees future image readers / AI workers can never access arbitrary paths or remote URLs.
 */
function resolveStoredImagePath(storageKey, overrideRoot = null) {
  if (typeof storageKey !== 'string') return null;
  const cleanKey = storageKey.trim();
  if (cleanKey.includes('\0') || cleanKey.includes('\\') || !STORAGE_KEY_REGEX.test(cleanKey)) {
    return null;
  }

  const uploadsRoot = getUploadsRoot(overrideRoot);
  const complaintsDir = getComplaintsUploadDir(overrideRoot);
  const resolved = path.resolve(uploadsRoot, cleanKey);
  if (!resolved.startsWith(complaintsDir + path.sep)) {
    return null;
  }

  return resolved;
}

/**
 * Checks if a managed storageKey exists on disk as a genuine allowed image file.
 */
async function inspectStoredComplaintImage(storageKey, overrideRoot = null) {
  const resolvedPath = resolveStoredImagePath(storageKey, overrideRoot);
  if (!resolvedPath) {
    return { exists: false };
  }

  try {
    const stat = await fs.promises.stat(resolvedPath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_IMAGE_SIZE_BYTES) {
      return { exists: false };
    }

    const handle = await fs.promises.open(resolvedPath, 'r');
    try {
      const headerBuffer = Buffer.alloc(16);
      const { bytesRead } = await handle.read(headerBuffer, 0, 16, 0);
      const detected = detectImageTypeFromBuffer(headerBuffer.subarray(0, bytesRead));
      if (!detected) {
        return { exists: false };
      }

      return {
        exists: true,
        storageKey: storageKey.trim(),
        filePath: resolvedPath,
        filename: path.basename(resolvedPath),
        mimeType: detected.mime,
        sizeBytes: stat.size
      };
    } finally {
      await handle.close();
    }
  } catch {
    return { exists: false };
  }
}

/**
 * Validates, auto-orients, strips metadata via Sharp, and safely writes the sanitized image buffer.
 */
async function saveComplaintImage(file, options = {}) {
  const validation = validateImageUpload(file);
  if (!validation.valid) {
    const err = new Error(validation.message);
    err.statusCode = validation.statusCode;
    throw err;
  }

  const sanitized = await sanitizeAndReencodeImage(file.buffer, validation.detected);

  const complaintsDir = getComplaintsUploadDir(options.uploadsRoot || null);
  await fs.promises.mkdir(complaintsDir, { recursive: true });

  const safeFilename = `${crypto.randomUUID()}${validation.detected.ext}`;
  const targetPath = path.resolve(complaintsDir, safeFilename);

  // Path traversal defense-in-depth
  if (!targetPath.startsWith(complaintsDir + path.sep)) {
    throw new Error('Unsafe upload destination path.');
  }

  await fs.promises.writeFile(targetPath, sanitized.buffer, { flag: 'wx' });

  return {
    storageKey: `complaints/${safeFilename}`,
    filename: safeFilename,
    mimeType: sanitized.mimeType,
    sizeBytes: sanitized.sizeBytes,
    width: sanitized.info.width,
    height: sanitized.info.height,
    url: `/uploads/complaints/${safeFilename}`
  };
}

/**
 * Safely deletes a stored file and returns an explicit outcome status.
 */
async function removeStoredFileWithStatus(storageKey, overrideRoot = null) {
  const resolved = resolveStoredImagePath(storageKey, overrideRoot);
  if (!resolved) {
    return { status: 'invalid' };
  }
  try {
    await fs.promises.unlink(resolved);
    return { status: 'deleted', filePath: resolved };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { status: 'missing', filePath: resolved };
    }
    return {
      status: 'error',
      filePath: resolved,
      error: err ? err.message : 'Unknown filesystem unlink error'
    };
  }
}

/**
 * Safely deletes a stored complaint image by storageKey (used for rollback).
 */
async function deleteStoredFile(storageKey, overrideRoot = null) {
  const result = await removeStoredFileWithStatus(storageKey, overrideRoot);
  if (result.status === 'error') {
    console.warn('[StorageService] Cleanup warning:', result.error);
  }
  return result;
}

module.exports = {
  MAX_IMAGE_SIZE_BYTES,
  ALLOWED_IMAGE_FORMATS,
  STORAGE_KEY_REGEX,
  LOCAL_UPLOAD_URL_REGEX,
  detectImageTypeFromBuffer,
  detectMetadataMarkers,
  validateImageUpload,
  sanitizeAndReencodeImage,
  extractStorageKeyFromUploadUrl,
  resolveStoredImagePath,
  inspectStoredComplaintImage,
  saveComplaintImage,
  removeStoredFileWithStatus,
  deleteStoredFile,
  getUploadsRoot,
  getComplaintsUploadDir
};
