const mongoose = require('mongoose');

const STATUS_ENUM = [
  'Submitted',
  'Under Verification',
  'Verified',
  'In Progress',
  'Resolved',
  'Rejected'
];

const PRIORITY_ENUM = ['Low', 'Medium', 'High', 'Critical'];

const statusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: STATUS_ENUM,
      required: true
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    changedByName: {
      type: String,
      default: 'System',
      trim: true
    },
    changedByRole: {
      type: String,
      enum: ['citizen', 'officer', 'admin', 'system'],
      default: 'system'
    },
    remarks: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500
    },
    timestamp: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const activityHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    performedByName: {
      type: String,
      default: 'System',
      trim: true
    },
    details: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500
    },
    timestamp: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const complaintSchema = new mongoose.Schema(
  {
    complaintId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true
    },
    userId: {
      type: String,
      default: null,
      trim: true,
      index: true
    },
    title: {
      type: String,
      default: '',
      trim: true
    },
    category: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      default: '',
      trim: true
    },
    location: {
      type: String,
      required: true,
      trim: true
    },
    coordinates: {
      lat: {
        type: Number,
        default: null
      },
      lng: {
        type: Number,
        default: null
      }
    },
    locationSource: {
      type: String,
      enum: ['gps', 'map', 'manual', 'unknown'],
      default: 'unknown'
    },
    imageUrl: {
      type: String,
      default: '',
      trim: true
    },
    imageMetadata: {
      storageKey: {
        type: String,
        default: ''
      },
      mimeType: {
        type: String,
        default: ''
      },
      sizeBytes: {
        type: Number,
        default: null
      }
    },
    status: {
      type: String,
      enum: STATUS_ENUM,
      default: 'Submitted',
      index: true
    },
    priority: {
      type: String,
      enum: PRIORITY_ENUM,
      default: 'Medium',
      index: true
    },
    assignedDepartment: {
      type: String,
      default: '',
      trim: true,
      index: true
    },
    assignedOfficer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    assignedAt: {
      type: Date,
      default: null
    },
    rejectionReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500
    },
    resolutionNotes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    verificationStatus: {
      type: String,
      enum: ['VERIFIED', 'POSSIBLE_DUPLICATE', 'NEEDS_REVIEW'],
      default: 'VERIFIED'
    },
    duplicateOf: {
      type: String,
      default: null,
      trim: true
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: []
    },
    activityHistory: {
      type: [activityHistorySchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

// Query performance indexes for citizen, officer, and admin lifecycle views
complaintSchema.index({ createdAt: -1 });
complaintSchema.index({ status: 1, priority: 1, createdAt: -1 });
complaintSchema.index({ assignedOfficer: 1, status: 1, createdAt: -1 });

// Resolves private authenticated image endpoint for locally stored complaints while preserving legacy records
function resolveResponseImageUrl(complaint) {
  if (!complaint) return '';
  const hasStorageKey = Boolean(
    complaint.imageMetadata &&
      typeof complaint.imageMetadata.storageKey === 'string' &&
      complaint.imageMetadata.storageKey.trim()
  );
  const rawUrl = typeof complaint.imageUrl === 'string' ? complaint.imageUrl.trim() : '';

  if (
    hasStorageKey ||
    rawUrl.startsWith('/uploads/') ||
    rawUrl.startsWith('/api/complaints/')
  ) {
    return `/api/complaints/${complaint.complaintId}/image`;
  }

  return rawUrl;
}

// Method to format complaint for citizen-facing API responses (omits internal staff user IDs)
complaintSchema.methods.toCitizenJSON = function () {
  const safeStatusHistory = Array.isArray(this.statusHistory)
    ? this.statusHistory.map((entry) => ({
        status: entry.status,
        changedByRole: entry.changedByRole || 'system',
        remarks: entry.remarks || '',
        timestamp: entry.timestamp
      }))
    : [];

  return {
    complaintId: this.complaintId,
    id: this.complaintId, // compatibility with frontend components using .id
    category: this.category,
    title: this.title || `${this.category.charAt(0).toUpperCase() + this.category.slice(1)} Issue`,
    description: this.description,
    location: this.location,
    coordinates: this.coordinates,
    locationSource: this.locationSource || 'unknown',
    imageUrl: resolveResponseImageUrl(this),
    status: this.status,
    priority: this.priority || 'Medium',
    assignedDepartment: this.assignedDepartment || '',
    rejectionReason: this.rejectionReason || '',
    resolutionNotes: this.resolutionNotes || '',
    resolvedAt: this.resolvedAt || null,
    verificationStatus: this.verificationStatus,
    duplicateOf: this.duplicateOf,
    statusHistory: safeStatusHistory,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt
  };
};

// Method to format complaint for public tracking responses (strictly non-sensitive, no internal or citizen user data)
complaintSchema.methods.toPublicTrackingJSON = function () {
  const publicStatusHistory = Array.isArray(this.statusHistory)
    ? this.statusHistory.map((entry) => ({
        status: entry.status,
        timestamp: entry.timestamp
      }))
    : [];

  return {
    complaintId: this.complaintId,
    id: this.complaintId,
    category: this.category,
    title: this.title || `${this.category.charAt(0).toUpperCase() + this.category.slice(1)} Issue`,
    location: this.location,
    status: this.status,
    priority: this.priority || 'Medium',
    assignedDepartment: this.assignedDepartment || '',
    rejectionReason: this.status === 'Rejected' ? (this.rejectionReason || '') : '',
    verificationStatus: this.verificationStatus,
    statusHistory: publicStatusHistory,
    resolvedAt: this.resolvedAt || null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt
  };
};

const Complaint = mongoose.model('Complaint', complaintSchema);

module.exports = Complaint;
