/**
 * UrbanResolve AI - Complaint Lifecycle Service
 *
 * Centralizes complaint status transition rules, priority validation,
 * assignment checks, and role-based complaint management authorization.
 */

const ALLOWED_STATUSES = Object.freeze([
  'Submitted',
  'Under Verification',
  'Verified',
  'In Progress',
  'Resolved',
  'Rejected'
]);

const ALLOWED_PRIORITIES = Object.freeze([
  'Low',
  'Medium',
  'High',
  'Critical'
]);

const STATUS_TRANSITIONS = Object.freeze({
  'Submitted': Object.freeze(['Under Verification', 'Verified', 'Rejected']),
  'Under Verification': Object.freeze(['Verified', 'In Progress', 'Rejected']),
  'Verified': Object.freeze(['In Progress', 'Rejected']),
  'In Progress': Object.freeze(['Resolved', 'Rejected']),
  'Resolved': Object.freeze([]),
  'Rejected': Object.freeze([])
});

const ASSIGNMENT_REQUIRED_STATUSES = new Set(['In Progress', 'Resolved']);
const TERMINAL_STATUSES = new Set(['Resolved', 'Rejected']);

/**
 * Resolves a string ID from a Mongoose document, ObjectId, or plain user object.
 */
function resolveId(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.trim() || null;
  if (value._id) return value._id.toString();
  if (value.id) return String(value.id);
  if (typeof value.toString === 'function') {
    const str = value.toString();
    return str && str !== '[object Object]' ? str : null;
  }
  return null;
}

/**
 * Returns the permitted next statuses from a given currentStatus.
 */
function getAllowedNextStatuses(currentStatus) {
  if (!ALLOWED_STATUSES.includes(currentStatus)) {
    return [];
  }
  return [...STATUS_TRANSITIONS[currentStatus]];
}

/**
 * Checks whether a status is terminal (no further transitions allowed).
 */
function isTerminalStatus(status) {
  return TERMINAL_STATUSES.has(status);
}

/**
 * Validates whether a priority string is within ALLOWED_PRIORITIES.
 */
function isValidPriority(priority) {
  return typeof priority === 'string' && ALLOWED_PRIORITIES.includes(priority);
}

/**
 * Validates whether a complaint status transition is permitted.
 *
 * @param {string} currentStatus
 * @param {string} nextStatus
 * @returns {{ valid: boolean, reason: string, allowedNextStatuses: string[] }}
 */
function validateTransition(currentStatus, nextStatus) {
  if (typeof currentStatus !== 'string' || !ALLOWED_STATUSES.includes(currentStatus)) {
    return {
      valid: false,
      reason: `Invalid current status '${currentStatus}'.`,
      allowedNextStatuses: []
    };
  }

  const allowedNext = getAllowedNextStatuses(currentStatus);

  if (typeof nextStatus !== 'string' || !ALLOWED_STATUSES.includes(nextStatus)) {
    return {
      valid: false,
      reason: `Invalid target status '${nextStatus}'.`,
      allowedNextStatuses: allowedNext
    };
  }

  if (currentStatus === nextStatus) {
    return {
      valid: false,
      reason: `Complaint is already in '${currentStatus}' status.`,
      allowedNextStatuses: allowedNext
    };
  }

  if (isTerminalStatus(currentStatus)) {
    return {
      valid: false,
      reason: `Cannot transition from terminal status '${currentStatus}'.`,
      allowedNextStatuses: []
    };
  }

  if (!allowedNext.includes(nextStatus)) {
    return {
      valid: false,
      reason: `Transition from '${currentStatus}' to '${nextStatus}' is not permitted.`,
      allowedNextStatuses: allowedNext
    };
  }

  return {
    valid: true,
    reason: `Transition from '${currentStatus}' to '${nextStatus}' is valid.`,
    allowedNextStatuses: allowedNext
  };
}

/**
 * Checks whether an officer is authorized to manage a specific complaint.
 * Strictly requires user.role === 'officer' and complaint.assignedOfficer matching user's ID.
 */
function canOfficerManageComplaint(user, complaint) {
  if (!user || !complaint || user.role !== 'officer') {
    return false;
  }

  const userId = resolveId(user);
  const assignedOfficerId = resolveId(complaint.assignedOfficer);

  if (!userId || !assignedOfficerId) {
    return false;
  }

  return userId === assignedOfficerId;
}

/**
 * Checks whether a complaint currently has an assignment (officer or department).
 */
function hasComplaintAssignment(complaint) {
  if (!complaint) return false;
  const hasOfficer = Boolean(resolveId(complaint.assignedOfficer));
  const hasDepartment = Boolean(
    typeof complaint.assignedDepartment === 'string' && complaint.assignedDepartment.trim()
  );
  return hasOfficer || hasDepartment;
}

/**
 * Validates a full status update request including RBAC, transition rules,
 * assignment prerequisite for active/resolved work, and mandatory rejection remarks.
 *
 * @param {Object} params
 * @param {Object} params.user - Authenticated user object from req.user
 * @param {Object} params.complaint - Target complaint document
 * @param {string} params.nextStatus - Requested target status
 * @param {string} [params.remarks=''] - Optional notes (required when nextStatus === 'Rejected')
 * @param {boolean} [params.adminOverrideAssignment=false] - Explicit admin override for assignment rule
 * @returns {{ valid: boolean, statusCode: number, reason: string }}
 */
function validateStatusUpdate({
  user,
  complaint,
  nextStatus,
  remarks = '',
  adminOverrideAssignment = false
}) {
  if (!user) {
    return {
      valid: false,
      statusCode: 401,
      reason: 'Authentication required.'
    };
  }

  if (!complaint) {
    return {
      valid: false,
      statusCode: 404,
      reason: 'Complaint not found.'
    };
  }

  // Citizens cannot manage complaint status
  if (user.role !== 'admin' && user.role !== 'officer') {
    return {
      valid: false,
      statusCode: 403,
      reason: 'Citizens cannot update complaint status.'
    };
  }

  // Officers may manage only complaints assigned to their own User ID
  if (user.role === 'officer' && !canOfficerManageComplaint(user, complaint)) {
    return {
      valid: false,
      statusCode: 403,
      reason: 'Access denied. You can only manage complaints assigned to you.'
    };
  }

  // Validate status transition graph
  const transition = validateTransition(complaint.status, nextStatus);
  if (!transition.valid) {
    return {
      valid: false,
      statusCode: 400,
      reason: transition.reason
    };
  }

  // Moving to In Progress or Resolved requires an assignment unless an admin explicitly overrides
  if (ASSIGNMENT_REQUIRED_STATUSES.has(nextStatus) && !hasComplaintAssignment(complaint)) {
    const canOverride = user.role === 'admin' && adminOverrideAssignment === true;
    if (!canOverride) {
      return {
        valid: false,
        statusCode: 400,
        reason: `Complaint must be assigned to an officer or department before moving to '${nextStatus}'.`
      };
    }
  }

  // Rejection requires non-empty remarks
  if (nextStatus === 'Rejected') {
    if (typeof remarks !== 'string' || !remarks.trim()) {
      return {
        valid: false,
        statusCode: 400,
        reason: 'Remarks explaining the rejection reason are required when rejecting a complaint.'
      };
    }
  }

  return {
    valid: true,
    statusCode: 200,
    reason: transition.reason
  };
}

module.exports = {
  ALLOWED_STATUSES,
  ALLOWED_PRIORITIES,
  STATUS_TRANSITIONS,
  getAllowedNextStatuses,
  isTerminalStatus,
  isValidPriority,
  validateTransition,
  canOfficerManageComplaint,
  hasComplaintAssignment,
  validateStatusUpdate
};
