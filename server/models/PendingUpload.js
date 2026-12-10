const mongoose = require('mongoose');

/**
 * Tracks temporary two-step uploaded images before they are bound to a persisted Complaint.
 * Enables atomic ownership locking and concurrency-safe physical file cleanup when submissions fail,
 * are rejected, or are abandoned.
 */
const pendingUploadSchema = new mongoose.Schema(
  {
    storageKey: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    url: {
      type: String,
      required: true,
      trim: true
    },
    uploadedBy: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    mimeType: {
      type: String,
      required: true,
      trim: true
    },
    sizeBytes: {
      type: Number,
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'cleaning'],
      default: 'pending'
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true
    }
  },
  { versionKey: false }
);

const PendingUpload = mongoose.model('PendingUpload', pendingUploadSchema);

module.exports = PendingUpload;
