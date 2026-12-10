const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { CATEGORY_IDS } = require('../config/departments');

const jurisdictionSchema = new mongoose.Schema(
  {
    zones: {
      type: [{ type: String, trim: true, maxlength: 100 }],
      default: []
    },
    center: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null }
    },
    radiusMeters: {
      type: Number,
      default: null,
      min: [50, 'Jurisdiction radius must be at least 50 meters'],
      max: [200000, 'Jurisdiction radius cannot exceed 200000 meters']
    }
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters long'],
      maxlength: [100, 'Name cannot exceed 100 characters']
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        'Please provide a valid email address'
      ]
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters long'],
      select: false // Exclude password from query results by default
    },
    role: {
      type: String,
      enum: ['citizen', 'officer', 'admin'],
      default: 'citizen'
    },
    department: {
      type: String,
      default: '',
      trim: true,
      maxlength: [100, 'Department cannot exceed 100 characters']
    },
    // Administrator department scope: empty array preserves central oversight over all departments
    managedDepartments: {
      type: [{ type: String, trim: true, maxlength: 100 }],
      default: []
    },
    // Officer operational fields (defaults preserve full backward compatibility)
    specializations: {
      type: [{ type: String, enum: CATEGORY_IDS }],
      default: []
    },
    jurisdiction: {
      type: jurisdictionSchema,
      default: () => ({
        zones: [],
        center: { lat: null, lng: null },
        radiusMeters: null
      })
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true
    },
    maxActiveWorkload: {
      type: Number,
      default: 10,
      min: [1, 'Maximum active workload must be at least 1'],
      max: [500, 'Maximum active workload cannot exceed 500']
    }
  },
  {
    timestamps: true
  }
);

// Hash password before saving if it has been modified or is new
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) {
    return next();
  }
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Instance method to compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

// Instance method to return safe user object (strictly omitting password)
userSchema.methods.toSafeObject = function () {
  const safe = {
    id: this._id.toString(),
    _id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    department: this.department || '',
    createdAt: this.createdAt,
    updatedAt: this.updatedAt
  };

  if (this.role === 'admin') {
    const managed = Array.isArray(this.managedDepartments) ? [...this.managedDepartments] : [];
    safe.managedDepartments = managed;
    safe.overseesAllDepartments = managed.length === 0;
  }

  if (this.role === 'officer') {
    const j = this.jurisdiction || {};
    const rawLat = j.center?.lat;
    const rawLng = j.center?.lng;
    const hasCenter =
      typeof rawLat === 'number' &&
      typeof rawLng === 'number' &&
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng);

    safe.specializations = Array.isArray(this.specializations) ? [...this.specializations] : [];
    safe.jurisdiction = {
      zones: Array.isArray(j.zones) ? [...j.zones] : [],
      center: hasCenter ? { lat: rawLat, lng: rawLng } : { lat: null, lng: null },
      radiusMeters:
        typeof j.radiusMeters === 'number' && Number.isFinite(j.radiusMeters)
          ? j.radiusMeters
          : null
    };
    safe.isActive = this.isActive !== false;
    safe.isAvailable = this.isAvailable !== false;
    safe.maxActiveWorkload =
      typeof this.maxActiveWorkload === 'number' && Number.isFinite(this.maxActiveWorkload)
        ? this.maxActiveWorkload
        : 10;
  }

  return safe;
};

const User = mongoose.model('User', userSchema);

module.exports = User;
