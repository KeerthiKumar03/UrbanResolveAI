const express = require('express');
const PendingUpload = require('../models/PendingUpload');
const { requireAuth } = require('../middleware/authMiddleware');
const { handleImageUpload } = require('../middleware/uploadMiddleware');
const { saveComplaintImage, deleteStoredFile } = require('../services/storageService');
const { uploadLimiter: defaultUploadLimiter } = require('../middleware/rateLimitMiddleware');

function createUploadRouter({ uploadLimiter = defaultUploadLimiter } = {}) {
  const router = express.Router();

  /**
   * @route   POST /api/uploads/image
   * @desc    Validate and store a single civic complaint image (JPEG, PNG, WebP up to 5 MB)
   *          and track it in PendingUpload for atomic binding/cleanup on complaint submission.
   * @access  Private (Authenticated users, rate-limited)
   */
  router.post(
    '/image',
    uploadLimiter,
    requireAuth,
    handleImageUpload('image', { required: true }),
    async (req, res) => {
      let stored = null;
      try {
        if (!req.file) {
          return res.status(400).json({
            success: false,
            message: 'No image file provided in the "image" field.'
          });
        }

        const uploaderId = req.user ? (req.user._id ? req.user._id.toString() : req.user.id) : null;
        if (!uploaderId) {
          return res.status(401).json({
            success: false,
            message: 'Authentication required.'
          });
        }

        stored = await saveComplaintImage(req.file);

        await PendingUpload.create({
          storageKey: stored.storageKey,
          url: stored.url,
          uploadedBy: uploaderId,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          status: 'pending'
        });

        return res.status(201).json({
          success: true,
          message: 'Image uploaded successfully.',
          image: {
            url: stored.url,
            storageKey: stored.storageKey,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes
          }
        });
      } catch (error) {
        if (stored && stored.storageKey) {
          await deleteStoredFile(stored.storageKey);
        }
        const statusCode = error.statusCode || 500;
        if (statusCode >= 500) {
          console.error('[UploadRoutes] Error storing image:', error.message);
        }
        return res.status(statusCode).json({
          success: false,
          message: statusCode < 500 ? error.message : 'Failed to store uploaded image.'
        });
      }
    }
  );

  return router;
}

const defaultRouter = createUploadRouter();
defaultRouter.createUploadRouter = createUploadRouter;

module.exports = defaultRouter;
