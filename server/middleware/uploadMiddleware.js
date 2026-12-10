const multer = require('multer');
const { MAX_IMAGE_SIZE_BYTES } = require('../services/storageService');

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1
  }
});

/**
 * Express middleware wrapper around multer.single('image') that handles
 * multipart/form-data when present (passing JSON requests through cleanly when optional)
 * and returns clean JSON errors on size/field violations.
 */
function handleImageUpload(fieldName = 'image', { required = true } = {}) {
  const singleMiddleware = memoryUpload.single(fieldName);

  return (req, res, next) => {
    const contentType = req.headers['content-type'] || '';
    const isMultipart = contentType.toLowerCase().includes('multipart/form-data');

    if (!isMultipart) {
      if (required) {
        return res.status(400).json({
          success: false,
          message: 'Multipart form-data with an image file is required.'
        });
      }
      return next();
    }

    singleMiddleware(req, res, (err) => {
      if (!err) {
        return next();
      }

      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            success: false,
            message: 'Image file exceeds the maximum allowed size of 5 MB.'
          });
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return res.status(400).json({
            success: false,
            message: `Only a single image file in the '${fieldName}' field is permitted.`
          });
        }
        return res.status(400).json({
          success: false,
          message: 'Invalid file upload request.'
        });
      }

      return res.status(400).json({
        success: false,
        message: err.message || 'File upload failed.'
      });
    });
  };
}

module.exports = {
  handleImageUpload
};
