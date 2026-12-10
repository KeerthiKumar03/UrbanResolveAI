/**
 * UrbanResolve AI — Departmental & Officer Operational Helpers
 *
 * Provides department responsibility resolution (for future AI routing),
 * officer active workload calculation from live non-terminal Complaint records,
 * and backward-compatible normalization for User operational fields.
 */

const mongoose = require('mongoose');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const { normalizeDepartmentName } = require('../config/departments');

function normalizeJurisdiction(rawJurisdiction) {
  const zones = Array.isArray(rawJurisdiction?.zones)
    ? rawJurisdiction.zones.filter((z) => typeof z === 'string' && z.trim()).map((z) => z.trim())
    : [];

  const rawLat = rawJurisdiction?.center?.lat;
  const rawLng = rawJurisdiction?.center?.lng;
  const hasCenter =
    typeof rawLat === 'number' &&
    typeof rawLng === 'number' &&
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng);

  const radius =
    typeof rawJurisdiction?.radiusMeters === 'number' &&
    Number.isFinite(rawJurisdiction.radiusMeters) &&
    rawJurisdiction.radiusMeters > 0
      ? rawJurisdiction.radiusMeters
      : null;

  return {
    zones,
    center: hasCenter ? { lat: rawLat, lng: rawLng } : { lat: null, lng: null },
    radiusMeters: radius
  };
}

/**
 * Calculates live non-terminal complaint counts grouped by assignedOfficer ID.
 */
async function getOfficerActiveWorkloads(officerIds = null, ComplaintModel = Complaint) {
  const matchStage = {
    status: { $nin: ['Resolved', 'Rejected'] },
    assignedOfficer: { $ne: null }
  };

  if (Array.isArray(officerIds)) {
    const validIds = officerIds
      .map((id) => {
        try {
          return typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    if (validIds.length === 0) {
      return new Map();
    }
    matchStage.assignedOfficer = { $in: validIds };
  }

  const rows = await ComplaintModel.aggregate([
    { $match: matchStage },
    { $group: { _id: '$assignedOfficer', count: { $sum: 1 } } }
  ]);

  const map = new Map();
  for (const row of rows) {
    if (row._id) {
      map.set(row._id.toString(), row.count);
    }
  }
  return map;
}

/**
 * Identifies responsible administrator(s) for a target department:
 * 1. Departmental administrators whose managedDepartments includes the canonical/normalized department.
 * 2. Fallback to central administrators (managedDepartments empty/unset) when no departmental admin exists.
 * 3. Returns CENTRAL_ADMIN_REVIEW_QUEUE if no eligible administrator accounts are configured.
 */
async function findResponsibleAdminsForDepartment(departmentName, UserModel = User) {
  const normalizedDepartment = normalizeDepartmentName(departmentName);
  if (!normalizedDepartment) {
    return {
      mode: 'CENTRAL_ADMIN_REVIEW_QUEUE',
      department: '',
      admins: []
    };
  }

  const allAdmins = await UserModel.find({ role: 'admin' })
    .select('_id name email role department managedDepartments')
    .sort({ createdAt: 1 })
    .lean();

  const departmentalAdmins = [];
  const centralAdmins = [];

  for (const admin of allAdmins) {
    const managed = Array.isArray(admin.managedDepartments)
      ? admin.managedDepartments
          .map((d) => normalizeDepartmentName(d))
          .filter(Boolean)
      : [];

    if (managed.length === 0) {
      centralAdmins.push({
        id: admin._id.toString(),
        name: admin.name,
        email: admin.email,
        managedDepartments: [],
        overseesAllDepartments: true
      });
    } else if (
      managed.some((d) => d.toLowerCase() === normalizedDepartment.toLowerCase())
    ) {
      departmentalAdmins.push({
        id: admin._id.toString(),
        name: admin.name,
        email: admin.email,
        managedDepartments: managed,
        overseesAllDepartments: false
      });
    }
  }

  if (departmentalAdmins.length > 0) {
    return {
      mode: 'DEPARTMENT_ADMIN',
      department: normalizedDepartment,
      admins: departmentalAdmins
    };
  }

  if (centralAdmins.length > 0) {
    return {
      mode: 'CENTRAL_ADMIN_FALLBACK',
      department: normalizedDepartment,
      admins: centralAdmins
    };
  }

  return {
    mode: 'CENTRAL_ADMIN_REVIEW_QUEUE',
    department: normalizedDepartment,
    admins: []
  };
}

module.exports = {
  normalizeJurisdiction,
  getOfficerActiveWorkloads,
  findResponsibleAdminsForDepartment
};
