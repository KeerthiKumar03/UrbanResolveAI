/**
 * Admin Service & Validation Helpers
 *
 * Integrates with backend /api/complaints and /api/admin endpoints using HttpOnly cookies.
 */

import { CIVIC_CATEGORIES } from './mockData';
import {
  OFFICER_ALLOWED_STATUSES,
  OFFICER_ALLOWED_PRIORITIES,
  getAllowedNextStatusesForOfficer,
  hasAssignmentPrerequisite
} from './officerService';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const ADMIN_ALLOWED_STATUSES = OFFICER_ALLOWED_STATUSES;
export const ADMIN_ALLOWED_PRIORITIES = OFFICER_ALLOWED_PRIORITIES;

export const MUNICIPAL_DEPARTMENTS = Object.freeze(
  Array.from(new Set(CIVIC_CATEGORIES.map((cat) => cat.department)))
);

export const PRIORITY_WEIGHT = Object.freeze({
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1
});

export function getAllowedNextStatusesForAdmin(currentStatus) {
  return getAllowedNextStatusesForOfficer(currentStatus);
}

export function validateAssignmentForm({ officerId, department, officers = [] }) {
  if (!officerId || typeof officerId !== 'string' || !officerId.trim()) {
    return { valid: false, message: 'Please select an officer for assignment.' };
  }

  const matchedOfficer = officers.find((o) => (o.id || o._id) === officerId.trim());
  if (!matchedOfficer) {
    return { valid: false, message: 'Selected user was not found in the verified officers list.' };
  }

  if (matchedOfficer.role && matchedOfficer.role !== 'officer') {
    return { valid: false, message: 'Selected user does not hold the officer role.' };
  }

  const cleanDepartment = typeof department === 'string' ? department.trim() : '';
  if (!cleanDepartment) {
    return { valid: false, message: 'Please select or enter a municipal department.' };
  }

  if (cleanDepartment.length > 100) {
    return { valid: false, message: 'Department name cannot exceed 100 characters.' };
  }

  return { valid: true, message: '', officer: matchedOfficer, department: cleanDepartment };
}

export function validatePriorityForm({ priority }) {
  if (!ADMIN_ALLOWED_PRIORITIES.includes(priority)) {
    return {
      valid: false,
      message: `Priority must be one of: ${ADMIN_ALLOWED_PRIORITIES.join(', ')}.`
    };
  }
  return { valid: true, message: '' };
}

export function validateAdminStatusForm({
  complaint,
  nextStatus,
  remarks = '',
  resolutionNotes = '',
  adminOverrideAssignment = false
}) {
  if (!complaint) {
    return { valid: false, message: 'Complaint record is not loaded.' };
  }

  const allowedNext = getAllowedNextStatusesForAdmin(complaint.status);
  if (allowedNext.length === 0) {
    return {
      valid: false,
      message: `Complaints in '${complaint.status}' status cannot be transitioned further.`
    };
  }

  if (!nextStatus || !allowedNext.includes(nextStatus)) {
    return {
      valid: false,
      message: `Transition from '${complaint.status}' to '${nextStatus || 'selected status'}' is not permitted.`
    };
  }

  if (
    (nextStatus === 'In Progress' || nextStatus === 'Resolved') &&
    !hasAssignmentPrerequisite(complaint) &&
    !adminOverrideAssignment
  ) {
    return {
      valid: false,
      message: `Assign an officer/department first or enable admin override before moving to '${nextStatus}'.`
    };
  }

  const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';
  const cleanResolution = typeof resolutionNotes === 'string' ? resolutionNotes.trim() : '';

  if (nextStatus === 'Rejected' && !cleanRemarks) {
    return {
      valid: false,
      message: 'Rejection remarks are required when rejecting a complaint.'
    };
  }

  if (cleanRemarks.length > 500) {
    return { valid: false, message: 'Remarks cannot exceed 500 characters.' };
  }

  if (cleanResolution.length > 1000) {
    return { valid: false, message: 'Resolution notes cannot exceed 1000 characters.' };
  }

  return { valid: true, message: '' };
}

export function validateCreateOfficerForm({
  name,
  email,
  department,
  password,
  maxActiveWorkload = 10
}) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanDept = typeof department === 'string' ? department.trim() : '';
  const rawPass = typeof password === 'string' ? password : '';

  if (cleanName.length < 2 || cleanName.length > 100) {
    return { valid: false, message: 'Full name must be between 2 and 100 characters.' };
  }

  if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { valid: false, message: 'Please provide a valid email address.' };
  }

  if (!cleanDept || cleanDept.length > 100) {
    return { valid: false, message: 'Please provide a department (1–100 characters).' };
  }

  if (!rawPass.trim() || rawPass.length < 6 || rawPass.length > 128) {
    return { valid: false, message: 'Initial password must be between 6 and 128 characters.' };
  }

  const cap = typeof maxActiveWorkload === 'number' ? maxActiveWorkload : Number(maxActiveWorkload);
  if (!Number.isInteger(cap) || cap < 1 || cap > 500) {
    return { valid: false, message: 'Maximum active workload must be a whole number between 1 and 500.' };
  }

  return { valid: true, message: '' };
}

export function validateOfficerOperationalForm({
  department,
  specializations = [],
  zonesText = '',
  centerLat = '',
  centerLng = '',
  radiusMeters = '',
  isActive = true,
  isAvailable = true,
  maxActiveWorkload = 10
}) {
  const cleanDept = typeof department === 'string' ? department.trim() : '';
  if (!cleanDept || cleanDept.length > 100) {
    return { valid: false, message: 'Department must be between 1 and 100 characters.' };
  }

  const cleanSpecs = Array.isArray(specializations)
    ? Array.from(new Set(specializations.map((s) => String(s).trim().toLowerCase()).filter(Boolean)))
    : [];

  const cleanZones = typeof zonesText === 'string'
    ? Array.from(
        new Set(
          zonesText
            .split(',')
            .map((z) => z.trim())
            .filter(Boolean)
        )
      )
    : [];

  if (cleanZones.some((z) => z.length > 100)) {
    return { valid: false, message: 'Each zone name cannot exceed 100 characters.' };
  }

  const latStr = centerLat === null || centerLat === undefined ? '' : String(centerLat).trim();
  const lngStr = centerLng === null || centerLng === undefined ? '' : String(centerLng).trim();

  let center = { lat: null, lng: null };
  if (latStr !== '' || lngStr !== '') {
    if (latStr === '' || lngStr === '') {
      return { valid: false, message: 'Provide both latitude and longitude, or leave both blank.' };
    }
    const numLat = Number(latStr);
    const numLng = Number(lngStr);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
      return { valid: false, message: 'Center latitude and longitude must be valid numbers.' };
    }
    if (numLat < -90 || numLat > 90 || numLng < -180 || numLng > 180) {
      return { valid: false, message: 'Center latitude (-90..90) or longitude (-180..180) is out of range.' };
    }
    center = { lat: parseFloat(numLat.toFixed(6)), lng: parseFloat(numLng.toFixed(6)) };
  }

  const radStr = radiusMeters === null || radiusMeters === undefined ? '' : String(radiusMeters).trim();
  let cleanRadius = null;
  if (radStr !== '') {
    const numRad = Number(radStr);
    if (!Number.isFinite(numRad) || numRad < 50 || numRad > 200000) {
      return { valid: false, message: 'Service radius must be between 50 and 200,000 meters.' };
    }
    cleanRadius = Math.round(numRad);
  }

  const cap = typeof maxActiveWorkload === 'number' ? maxActiveWorkload : Number(maxActiveWorkload);
  if (!Number.isInteger(cap) || cap < 1 || cap > 500) {
    return { valid: false, message: 'Maximum active workload must be a whole number between 1 and 500.' };
  }

  return {
    valid: true,
    message: '',
    payload: {
      department: cleanDept,
      specializations: cleanSpecs,
      jurisdiction: {
        zones: cleanZones,
        center,
        radiusMeters: cleanRadius
      },
      isActive: Boolean(isActive),
      isAvailable: Boolean(isAvailable),
      maxActiveWorkload: cap
    }
  };
}

async function parseJsonResponse(res, fallbackError) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    const err = new Error(data.message || `${fallbackError} (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function fetchAdminStatsSummary() {
  const res = await fetch(`${API_BASE_URL}/complaints/stats/summary`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include'
  });
  const data = await parseJsonResponse(res, 'Failed to load complaint statistics');
  return data.stats;
}

export async function fetchAllComplaintsAdmin() {
  const res = await fetch(`${API_BASE_URL}/complaints`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include'
  });
  const data = await parseJsonResponse(res, 'Failed to load complaints');
  return Array.isArray(data.complaints) ? data.complaints : [];
}

export async function fetchAdminComplaintById(complaintId) {
  const cleanId = complaintId.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/complaints/${encodeURIComponent(cleanId)}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include'
  });
  const data = await parseJsonResponse(res, 'Failed to load complaint details');
  return data.complaint;
}

export async function assignComplaintAdmin(complaintId, { officerId, department, remarks = '' }) {
  const cleanId = complaintId.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/complaints/${encodeURIComponent(cleanId)}/assign`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      officerId,
      department: department.trim(),
      remarks: remarks.trim()
    })
  });
  return parseJsonResponse(res, 'Failed to assign complaint');
}

export async function updateComplaintPriorityAdmin(complaintId, { priority, remarks = '' }) {
  const cleanId = complaintId.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/complaints/${encodeURIComponent(cleanId)}/priority`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      priority,
      remarks: remarks.trim()
    })
  });
  return parseJsonResponse(res, 'Failed to update complaint priority');
}

export async function updateComplaintStatusAdmin(
  complaintId,
  { status, remarks = '', resolutionNotes = '', adminOverrideAssignment = false }
) {
  const cleanId = complaintId.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/complaints/${encodeURIComponent(cleanId)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      status,
      remarks: remarks.trim(),
      resolutionNotes: resolutionNotes.trim(),
      adminOverrideAssignment: Boolean(adminOverrideAssignment)
    })
  });
  return parseJsonResponse(res, 'Failed to update complaint status');
}

export async function fetchAdminOfficers(department = '', options = {}) {
  const params = new URLSearchParams();
  if (department && department.trim()) {
    params.set('department', department.trim());
  }
  if (options.active !== undefined) {
    params.set('active', String(options.active));
  }
  if (options.available !== undefined) {
    params.set('available', String(options.available));
  }
  const qs = params.toString();
  const res = await fetch(`${API_BASE_URL}/admin/officers${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include'
  });
  const data = await parseJsonResponse(res, 'Failed to load officers');
  return Array.isArray(data.officers) ? data.officers : [];
}

export async function createOfficerAccount({
  name,
  email,
  department,
  password,
  specializations,
  jurisdiction,
  isActive,
  isAvailable,
  maxActiveWorkload
}) {
  const body = {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    department: department.trim(),
    password,
    role: 'officer'
  };
  if (Array.isArray(specializations)) body.specializations = specializations;
  if (jurisdiction) body.jurisdiction = jurisdiction;
  if (typeof isActive === 'boolean') body.isActive = isActive;
  if (typeof isAvailable === 'boolean') body.isAvailable = isAvailable;
  if (maxActiveWorkload !== undefined) body.maxActiveWorkload = maxActiveWorkload;

  const res = await fetch(`${API_BASE_URL}/admin/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body)
  });
  return parseJsonResponse(res, 'Failed to create officer account');
}

export async function updateAdminOfficerProfile(officerId, payload) {
  const res = await fetch(`${API_BASE_URL}/admin/officers/${encodeURIComponent(officerId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload)
  });
  return parseJsonResponse(res, 'Failed to update officer configuration');
}

export async function fetchDepartmentsCatalog() {
  const res = await fetch(`${API_BASE_URL}/departments`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' }
  });
  const data = await parseJsonResponse(res, 'Failed to load departments');
  return data;
}
