const User = require('../models/User');
const { isValidCategoryId, normalizeDepartmentName } = require('../config/departments');
const {
  normalizeJurisdiction,
  getOfficerActiveWorkloads
} = require('../services/responsibilityService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

function formatSafeOfficer(u, activeWorkload = 0) {
  return {
    id: u._id.toString(),
    _id: u._id.toString(),
    name: u.name,
    email: u.email,
    role: u.role,
    department: u.department || '',
    specializations: Array.isArray(u.specializations) ? [...u.specializations] : [],
    jurisdiction: normalizeJurisdiction(u.jurisdiction),
    isActive: u.isActive !== false,
    isAvailable: u.isAvailable !== false,
    maxActiveWorkload:
      typeof u.maxActiveWorkload === 'number' && Number.isFinite(u.maxActiveWorkload)
        ? u.maxActiveWorkload
        : 10,
    activeWorkload,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt
  };
}

function formatSafeAdmin(u) {
  const managed = Array.isArray(u.managedDepartments) ? [...u.managedDepartments] : [];
  return {
    id: u._id.toString(),
    _id: u._id.toString(),
    name: u.name,
    email: u.email,
    role: u.role,
    department: u.department || '',
    managedDepartments: managed,
    overseesAllDepartments: managed.length === 0,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt
  };
}

/**
 * Validates optional officer operational fields (specializations, jurisdiction, active/available flags, workload cap).
 */
function validateOfficerOperationalFields({
  specializations,
  jurisdiction,
  isActive,
  isAvailable,
  maxActiveWorkload
}) {
  const parsed = {};

  if (specializations !== undefined) {
    if (!Array.isArray(specializations)) {
      return { valid: false, message: 'Specializations must be an array of category IDs.' };
    }
    if (specializations.length > 20) {
      return { valid: false, message: 'Too many specializations provided.' };
    }
    const cleanSpecs = [];
    const seen = new Set();
    for (const item of specializations) {
      if (typeof item !== 'string' || !isValidCategoryId(item)) {
        return {
          valid: false,
          message: `Invalid specialization category '${String(item)}'.`
        };
      }
      const norm = item.trim().toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        cleanSpecs.push(norm);
      }
    }
    parsed.specializations = cleanSpecs;
  }

  if (jurisdiction !== undefined) {
    if (jurisdiction === null) {
      parsed.jurisdiction = { zones: [], center: { lat: null, lng: null }, radiusMeters: null };
    } else {
      if (typeof jurisdiction !== 'object' || Array.isArray(jurisdiction)) {
        return { valid: false, message: 'Jurisdiction must be an object.' };
      }

      let cleanZones = [];
      if (jurisdiction.zones !== undefined) {
        if (!Array.isArray(jurisdiction.zones)) {
          return { valid: false, message: 'Jurisdiction zones must be an array of zone names.' };
        }
        if (jurisdiction.zones.length > 50) {
          return { valid: false, message: 'Jurisdiction zones cannot exceed 50 entries.' };
        }
        const seenZones = new Set();
        for (const z of jurisdiction.zones) {
          if (typeof z !== 'string') {
            return { valid: false, message: 'Each jurisdiction zone must be a string.' };
          }
          const trimmedZone = z.trim();
          if (!trimmedZone) continue;
          if (trimmedZone.length > 100) {
            return { valid: false, message: 'Each jurisdiction zone cannot exceed 100 characters.' };
          }
          const key = trimmedZone.toLowerCase();
          if (!seenZones.has(key)) {
            seenZones.add(key);
            cleanZones.push(trimmedZone);
          }
        }
      }

      let cleanCenter = { lat: null, lng: null };
      if (jurisdiction.center !== undefined && jurisdiction.center !== null) {
        if (typeof jurisdiction.center !== 'object' || Array.isArray(jurisdiction.center)) {
          return { valid: false, message: 'Jurisdiction center must be an object with lat and lng.' };
        }
        const { lat, lng } = jurisdiction.center;
        const latEmpty = lat === undefined || lat === null || lat === '';
        const lngEmpty = lng === undefined || lng === null || lng === '';
        if (!latEmpty || !lngEmpty) {
          if (latEmpty || lngEmpty) {
            return {
              valid: false,
              message: 'Both latitude and longitude are required when jurisdiction center is specified.'
            };
          }
          const numLat = typeof lat === 'number' ? lat : Number(lat);
          const numLng = typeof lng === 'number' ? lng : Number(lng);
          if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
            return { valid: false, message: 'Jurisdiction center coordinates must be valid numbers.' };
          }
          if (numLat < -90 || numLat > 90 || numLng < -180 || numLng > 180) {
            return {
              valid: false,
              message: 'Jurisdiction center latitude (-90..90) or longitude (-180..180) is out of bounds.'
            };
          }
          cleanCenter = {
            lat: parseFloat(numLat.toFixed(6)),
            lng: parseFloat(numLng.toFixed(6))
          };
        }
      }

      let cleanRadius = null;
      if (
        jurisdiction.radiusMeters !== undefined &&
        jurisdiction.radiusMeters !== null &&
        jurisdiction.radiusMeters !== ''
      ) {
        const numRadius =
          typeof jurisdiction.radiusMeters === 'number'
            ? jurisdiction.radiusMeters
            : Number(jurisdiction.radiusMeters);
        if (!Number.isFinite(numRadius) || numRadius < 50 || numRadius > 200000) {
          return {
            valid: false,
            message: 'Jurisdiction radiusMeters must be a number between 50 and 200000 meters.'
          };
        }
        cleanRadius = Math.round(numRadius);
      }

      parsed.jurisdiction = {
        zones: cleanZones,
        center: cleanCenter,
        radiusMeters: cleanRadius
      };
    }
  }

  if (isActive !== undefined) {
    if (typeof isActive !== 'boolean') {
      return { valid: false, message: 'isActive must be a boolean.' };
    }
    parsed.isActive = isActive;
  }

  if (isAvailable !== undefined) {
    if (typeof isAvailable !== 'boolean') {
      return { valid: false, message: 'isAvailable must be a boolean.' };
    }
    parsed.isAvailable = isAvailable;
  }

  if (maxActiveWorkload !== undefined) {
    const cap =
      typeof maxActiveWorkload === 'number' ? maxActiveWorkload : Number(maxActiveWorkload);
    if (!Number.isInteger(cap) || cap < 1 || cap > 500) {
      return {
        valid: false,
        message: 'maxActiveWorkload must be a whole number between 1 and 500.'
      };
    }
    parsed.maxActiveWorkload = cap;
  }

  return { valid: true, data: parsed };
}

/**
 * GET /api/admin/officers
 * Admin only: Returns officer accounts with operational metadata and live active workload counts.
 */
const getOfficers = async (req, res) => {
  try {
    const { department, active, available, specialization } = req.query;
    const filter = { role: 'officer' };

    if (department !== undefined) {
      if (typeof department !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Invalid department filter.'
        });
      }
      const cleanDept = department.trim();
      if (cleanDept) {
        filter.department = cleanDept;
      }
    }

    if (active !== undefined) {
      if (active !== 'true' && active !== 'false') {
        return res.status(400).json({
          success: false,
          message: "Invalid active filter. Use 'true' or 'false'."
        });
      }
      // Backward compatibility: legacy records lacking isActive are treated as active
      filter.isActive = active === 'true' ? { $ne: false } : false;
    }

    if (available !== undefined) {
      if (available !== 'true' && available !== 'false') {
        return res.status(400).json({
          success: false,
          message: "Invalid available filter. Use 'true' or 'false'."
        });
      }
      filter.isAvailable = available === 'true' ? { $ne: false } : false;
    }

    if (specialization !== undefined) {
      if (typeof specialization !== 'string' || !isValidCategoryId(specialization)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid specialization category filter.'
        });
      }
      filter.specializations = specialization.trim().toLowerCase();
    }

    const officers = await User.find(filter)
      .select('-password')
      .sort({ name: 1 })
      .lean();

    const officerIds = officers.map((o) => o._id);
    const workloadMap = await getOfficerActiveWorkloads(officerIds);

    const formatted = officers.map((u) =>
      formatSafeOfficer(u, workloadMap.get(u._id.toString()) || 0)
    );

    return res.status(200).json({
      success: true,
      count: formatted.length,
      officers: formatted
    });
  } catch (error) {
    console.error('[AdminController] Error listing officers:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve officers.'
    });
  }
};

/**
 * POST /api/admin/users
 * Admin only: Securely creates an officer account with hashed password and optional operational config.
 */
const createOfficerUser = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const {
      name,
      email,
      password,
      department = '',
      role,
      specializations,
      jurisdiction,
      isActive,
      isAvailable,
      maxActiveWorkload
    } = req.body;

    // Only officer accounts may be created via this admin endpoint
    if (role !== undefined && role !== 'officer') {
      return res.status(400).json({
        success: false,
        message: 'Only officer accounts can be created through this endpoint.'
      });
    }

    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Officer name is required.'
      });
    }

    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 100 characters long.'
      });
    }

    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    if (typeof password !== 'string' || !password.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Password is required.'
      });
    }

    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Password must be between 6 and 128 characters long.'
      });
    }

    if (typeof department !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Department must be a string.'
      });
    }

    const cleanDepartment = normalizeDepartmentName(department);
    if (cleanDepartment.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Department cannot exceed 100 characters.'
      });
    }

    const opCheck = validateOfficerOperationalFields({
      specializations,
      jurisdiction,
      isActive,
      isAvailable,
      maxActiveWorkload
    });

    if (!opCheck.valid) {
      return res.status(400).json({
        success: false,
        message: opCheck.message
      });
    }

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.'
      });
    }

    const newOfficer = new User({
      name: cleanName,
      email: cleanEmail,
      password,
      role: 'officer',
      department: cleanDepartment,
      ...opCheck.data
    });

    const saved = await newOfficer.save();

    return res.status(201).json({
      success: true,
      message: 'Officer account created successfully.',
      user: {
        ...saved.toSafeObject(),
        activeWorkload: 0
      }
    });
  } catch (error) {
    console.error('[AdminController] Error creating officer user:', error.message);
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.'
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Failed to create officer account.'
    });
  }
};

/**
 * PATCH /api/admin/officers/:officerId
 * Admin only: Updates an officer's department, specializations, jurisdiction, status, availability, or workload cap.
 */
const updateOfficerProfile = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const { officerId } = req.params;
    if (!officerId || !OBJECT_ID_REGEX.test(officerId.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Valid officerId is required.'
      });
    }

    const officer = await User.findById(officerId.trim()).select('-password');
    if (!officer) {
      return res.status(404).json({
        success: false,
        message: 'Officer account not found.'
      });
    }

    if (officer.role !== 'officer') {
      return res.status(400).json({
        success: false,
        message: 'Target account does not have the officer role.'
      });
    }

    const {
      department,
      specializations,
      jurisdiction,
      isActive,
      isAvailable,
      maxActiveWorkload
    } = req.body;

    if (department !== undefined) {
      if (typeof department !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Department must be a string.'
        });
      }
      const cleanDept = normalizeDepartmentName(department);
      if (cleanDept.length > 100) {
        return res.status(400).json({
          success: false,
          message: 'Department cannot exceed 100 characters.'
        });
      }
      officer.department = cleanDept;
    }

    const opCheck = validateOfficerOperationalFields({
      specializations,
      jurisdiction,
      isActive,
      isAvailable,
      maxActiveWorkload
    });

    if (!opCheck.valid) {
      return res.status(400).json({
        success: false,
        message: opCheck.message
      });
    }

    if (opCheck.data.specializations !== undefined) {
      officer.specializations = opCheck.data.specializations;
    }
    if (opCheck.data.jurisdiction !== undefined) {
      officer.jurisdiction = opCheck.data.jurisdiction;
    }
    if (opCheck.data.isActive !== undefined) {
      officer.isActive = opCheck.data.isActive;
    }
    if (opCheck.data.isAvailable !== undefined) {
      officer.isAvailable = opCheck.data.isAvailable;
    }
    if (opCheck.data.maxActiveWorkload !== undefined) {
      officer.maxActiveWorkload = opCheck.data.maxActiveWorkload;
    }

    const saved = await officer.save();
    const workloadMap = await getOfficerActiveWorkloads([saved._id]);
    const activeWorkload = workloadMap.get(saved._id.toString()) || 0;

    return res.status(200).json({
      success: true,
      message: 'Officer profile updated successfully.',
      officer: formatSafeOfficer(saved, activeWorkload)
    });
  } catch (error) {
    console.error('[AdminController] Error updating officer profile:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update officer configuration.'
    });
  }
};

/**
 * GET /api/admin/admins
 * Admin only: Lists administrator accounts with managedDepartments responsibility metadata.
 */
const getAdmins = async (req, res) => {
  try {
    const admins = await User.find({ role: 'admin' })
      .select('-password')
      .sort({ createdAt: 1 })
      .lean();

    const formatted = admins.map(formatSafeAdmin);
    return res.status(200).json({
      success: true,
      count: formatted.length,
      admins: formatted
    });
  } catch (error) {
    console.error('[AdminController] Error listing admins:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve administrators.'
    });
  }
};

/**
 * PATCH /api/admin/admins/:adminId/departments
 * Admin only: Configures which municipal departments an administrator manages
 * (empty array preserves/restores central oversight across all departments).
 */
const updateAdminDepartments = async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request payload.'
      });
    }

    const { adminId } = req.params;
    if (!adminId || !OBJECT_ID_REGEX.test(adminId.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Valid adminId is required.'
      });
    }

    const { managedDepartments } = req.body;
    if (!Array.isArray(managedDepartments)) {
      return res.status(400).json({
        success: false,
        message: 'managedDepartments must be an array of department names.'
      });
    }

    if (managedDepartments.length > 20) {
      return res.status(400).json({
        success: false,
        message: 'managedDepartments cannot exceed 20 entries.'
      });
    }

    const cleanDepartments = [];
    const seen = new Set();
    for (const dept of managedDepartments) {
      if (typeof dept !== 'string' || !dept.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Each department in managedDepartments must be a non-empty string.'
        });
      }
      const normalized = normalizeDepartmentName(dept);
      if (normalized.length > 100) {
        return res.status(400).json({
          success: false,
          message: 'Department name cannot exceed 100 characters.'
        });
      }
      const lower = normalized.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        cleanDepartments.push(normalized);
      }
    }

    const targetAdmin = await User.findById(adminId.trim()).select('-password');
    if (!targetAdmin) {
      return res.status(404).json({
        success: false,
        message: 'Administrator account not found.'
      });
    }

    if (targetAdmin.role !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'Target account does not have the admin role.'
      });
    }

    targetAdmin.managedDepartments = cleanDepartments;
    const saved = await targetAdmin.save();

    return res.status(200).json({
      success: true,
      message: cleanDepartments.length === 0
        ? 'Administrator configured for central oversight across all departments.'
        : 'Administrator departmental responsibilities updated.',
      admin: formatSafeAdmin(saved)
    });
  } catch (error) {
    console.error('[AdminController] Error updating admin departments:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update administrator departments.'
    });
  }
};

module.exports = {
  getOfficers,
  createOfficerUser,
  updateOfficerProfile,
  getAdmins,
  updateAdminDepartments,
  validateOfficerOperationalFields
};
