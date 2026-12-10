/**
 * Officer Service & Lifecycle Transition Helper
 *
 * Integrates with backend /api/complaints endpoints using HttpOnly cookie auth
 * and mirrors server/services/lifecycleService.js transition rules for UI validation.
 */

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const OFFICER_STATUS_TRANSITIONS = Object.freeze({
  'Submitted': Object.freeze(['Under Verification', 'Verified', 'Rejected']),
  'Under Verification': Object.freeze(['Verified', 'In Progress', 'Rejected']),
  'Verified': Object.freeze(['In Progress', 'Rejected']),
  'In Progress': Object.freeze(['Resolved', 'Rejected']),
  'Resolved': Object.freeze([]),
  'Rejected': Object.freeze([])
});

export const OFFICER_ALLOWED_STATUSES = Object.freeze([
  'Submitted',
  'Under Verification',
  'Verified',
  'In Progress',
  'Resolved',
  'Rejected'
]);

export const OFFICER_ALLOWED_PRIORITIES = Object.freeze([
  'Low',
  'Medium',
  'High',
  'Critical'
]);

export function getAllowedNextStatusesForOfficer(currentStatus) {
  return OFFICER_STATUS_TRANSITIONS[currentStatus] ? [...OFFICER_STATUS_TRANSITIONS[currentStatus]] : [];
}

export function hasAssignmentPrerequisite(complaint) {
  if (!complaint) return false;
  const hasOfficer = Boolean(complaint.assignedOfficer && (complaint.assignedOfficer.id || complaint.assignedOfficer));
  const hasDept = Boolean(typeof complaint.assignedDepartment === 'string' && complaint.assignedDepartment.trim());
  return hasOfficer || hasDept;
}

export function validateOfficerStatusForm({ complaint, nextStatus, remarks = '', resolutionNotes = '' }) {
  if (!complaint) {
    return { valid: false, message: 'Complaint record is not loaded.' };
  }

  const allowedNext = getAllowedNextStatusesForOfficer(complaint.status);
  if (allowedNext.length === 0) {
    return { valid: false, message: `Complaints in '${complaint.status}' status cannot be transitioned further.` };
  }

  if (!nextStatus || !allowedNext.includes(nextStatus)) {
    return {
      valid: false,
      message: `Transition from '${complaint.status}' to '${nextStatus || 'selected status'}' is not permitted.`
    };
  }

  if ((nextStatus === 'In Progress' || nextStatus === 'Resolved') && !hasAssignmentPrerequisite(complaint)) {
    return {
      valid: false,
      message: `An active department or officer assignment is required before moving to '${nextStatus}'.`
    };
  }

  const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';
  const cleanResolution = typeof resolutionNotes === 'string' ? resolutionNotes.trim() : '';

  if (nextStatus === 'Rejected' && !cleanRemarks) {
    return {
      valid: false,
      message: 'Rejection remarks are required to explain why this complaint is being rejected.'
    };
  }

  if (cleanRemarks.length > 500) {
    return { valid: false, message: 'Remarks cannot exceed 500 characters.' };
  }

  if (nextStatus === 'Resolved' && !cleanResolution) {
    return {
      valid: false,
      message: 'Resolution notes are required before marking a complaint as Resolved.'
    };
  }

  if (cleanResolution.length > 1000) {
    return { valid: false, message: 'Resolution notes cannot exceed 1000 characters.' };
  }

  return { valid: true, message: '' };
}

/**
 * Fetches complaints assigned strictly to the authenticated officer from GET /api/complaints.
 */
export async function fetchOfficerAssignedComplaints({ status, priority } = {}) {
  const params = new URLSearchParams();
  if (status && status !== 'all') params.set('status', status);
  if (priority && priority !== 'all') params.set('priority', priority);

  const query = params.toString();
  const url = `${API_BASE_URL}/complaints${query ? `?${query}` : ''}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include'
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    const err = new Error(data.message || `Failed to load assigned complaints (${res.status}).`);
    err.status = res.status;
    throw err;
  }

  return Array.isArray(data.complaints) ? data.complaints : [];
}

/**
 * Fetches full details for a single assigned complaint from GET /api/complaints/:complaintId.
 */
export async function fetchOfficerComplaintById(complaintId) {
  if (!complaintId) {
    throw new Error('Complaint ID is required.');
  }

  const cleanId = complaintId.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/complaints/${encodeURIComponent(cleanId)}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include'
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    const err = new Error(data.message || `Failed to load complaint details (${res.status}).`);
    err.status = res.status;
    throw err;
  }

  return data.complaint;
}

/**
 * Updates complaint status via PATCH /api/complaints/:complaintId/status.
 */
export async function updateOfficerComplaintStatus(complaintId, { status, remarks = '', resolutionNotes = '' }) {
  const cleanId = complaintId.trim().toUpperCase();
  const res = await fetch(`${API_BASE_URL}/complaints/${encodeURIComponent(cleanId)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      status,
      remarks: remarks.trim(),
      resolutionNotes: resolutionNotes.trim()
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    const err = new Error(data.message || `Failed to update complaint status (${res.status}).`);
    err.status = res.status;
    throw err;
  }

  return data;
}
