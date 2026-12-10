/**
 * UrbanResolve AI — Authoritative Department & Category Registry
 *
 * Single backend source of truth mapping civic issue categories to
 * canonical municipal departments and default triage priorities.
 */

const CATEGORY_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: 'pothole',
    name: 'Pothole & Road Damage',
    department: 'Roads & Infrastructure Department',
    defaultPriority: 'High'
  }),
  Object.freeze({
    id: 'garbage',
    name: 'Garbage & Solid Waste',
    department: 'Solid Waste Management & Sanitation',
    defaultPriority: 'Medium'
  }),
  Object.freeze({
    id: 'water_leak',
    name: 'Water Pipeline Leakage',
    department: 'Water Supply & Sewerage Board',
    defaultPriority: 'Critical'
  }),
  Object.freeze({
    id: 'drainage',
    name: 'Drainage & Sewage Overflow',
    department: 'Stormwater Drainage Division',
    defaultPriority: 'High'
  }),
  Object.freeze({
    id: 'streetlight',
    name: 'Streetlight Failure',
    department: 'Electrical & Public Lighting Division',
    defaultPriority: 'Low'
  }),
  Object.freeze({
    id: 'tree_hazard',
    name: 'Fallen Trees & Debris',
    department: 'Horticulture & Disaster Response',
    defaultPriority: 'Medium'
  })
]);

const CATEGORY_IDS = Object.freeze(CATEGORY_DEFINITIONS.map((c) => c.id));

const CATEGORY_MAP = Object.freeze(
  CATEGORY_DEFINITIONS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {})
);

const CANONICAL_DEPARTMENTS = Object.freeze(
  Array.from(new Set(CATEGORY_DEFINITIONS.map((c) => c.department)))
);

const DEPARTMENT_LOWER_MAP = Object.freeze(
  CANONICAL_DEPARTMENTS.reduce((acc, dept) => {
    acc[dept.toLowerCase()] = dept;
    return acc;
  }, {})
);

const DEFAULT_CATEGORY_PRIORITY = Object.freeze(
  CATEGORY_DEFINITIONS.reduce((acc, item) => {
    acc[item.id] = item.defaultPriority;
    return acc;
  }, {})
);

function isValidCategoryId(categoryId) {
  if (typeof categoryId !== 'string') return false;
  return Boolean(CATEGORY_MAP[categoryId.trim().toLowerCase()]);
}

function getCategoryDefinition(categoryId) {
  if (typeof categoryId !== 'string') return null;
  return CATEGORY_MAP[categoryId.trim().toLowerCase()] || null;
}

function getDepartmentForCategory(categoryId) {
  const def = getCategoryDefinition(categoryId);
  return def ? def.department : null;
}

function getDefaultPriorityForCategory(categoryId) {
  const def = getCategoryDefinition(categoryId);
  return def ? def.defaultPriority : 'Medium';
}

function isCanonicalDepartment(departmentName) {
  if (typeof departmentName !== 'string') return false;
  return Boolean(DEPARTMENT_LOWER_MAP[departmentName.trim().toLowerCase()]);
}

/**
 * Normalizes exact/case-insensitive matches to canonical department casing,
 * while preserving custom legacy department strings cleanly.
 */
function normalizeDepartmentName(departmentName) {
  if (typeof departmentName !== 'string') return '';
  const trimmed = departmentName.trim();
  if (!trimmed) return '';
  return DEPARTMENT_LOWER_MAP[trimmed.toLowerCase()] || trimmed;
}

function listDepartmentsPayload() {
  return {
    categories: CATEGORY_DEFINITIONS.map((c) => ({ ...c })),
    departments: [...CANONICAL_DEPARTMENTS]
  };
}

module.exports = {
  CATEGORY_DEFINITIONS,
  CATEGORY_IDS,
  CANONICAL_DEPARTMENTS,
  DEFAULT_CATEGORY_PRIORITY,
  isValidCategoryId,
  getCategoryDefinition,
  getDepartmentForCategory,
  getDefaultPriorityForCategory,
  isCanonicalDepartment,
  normalizeDepartmentName,
  listDepartmentsPayload
};
