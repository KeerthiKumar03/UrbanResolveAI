const mongoose = require('mongoose');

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
    imageUrl: {
      type: String,
      default: '',
      trim: true
    },
    status: {
      type: String,
      enum: ['Submitted', 'Under Verification', 'Verified', 'In Progress', 'Resolved', 'Rejected'],
      default: 'Submitted',
      index: true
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
    }
  },
  {
    timestamps: true
  }
);

// Method to format complaint for citizen-facing API responses
complaintSchema.methods.toCitizenJSON = function () {
  return {
    complaintId: this.complaintId,
    id: this.complaintId, // compatibility with frontend components using .id
    category: this.category,
    title: this.title || `${this.category.charAt(0).toUpperCase() + this.category.slice(1)} Issue`,
    description: this.description,
    location: this.location,
    coordinates: this.coordinates,
    imageUrl: this.imageUrl,
    status: this.status,
    verificationStatus: this.verificationStatus,
    duplicateOf: this.duplicateOf,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt
  };
};

// Method to format complaint for public tracking responses (strictly non-sensitive, no personal citizen data)
complaintSchema.methods.toPublicTrackingJSON = function () {
  return {
    complaintId: this.complaintId,
    id: this.complaintId,
    category: this.category,
    title: this.title || `${this.category.charAt(0).toUpperCase() + this.category.slice(1)} Issue`,
    location: this.location,
    status: this.status,
    verificationStatus: this.verificationStatus,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt
  };
};

const Complaint = mongoose.model('Complaint', complaintSchema);

module.exports = Complaint;
