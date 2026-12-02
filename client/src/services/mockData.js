/**
 * UrbanResolve AI - Civic Platform Category & Stage Configuration
 * 
 * Defines foundational civic categories, municipal wards, and resolution stages.
 * Mock complaints and fake AI confidence metrics have been removed for data honesty.
 */

export const CIVIC_CATEGORIES = [
  {
    id: 'pothole',
    name: 'Pothole & Road Damage',
    department: 'Roads & Infrastructure Department',
    defaultPriority: 'High',
    icon: 'Hammer',
    description: 'Road craters, broken asphalt, surface subsidence, open utility trenches.'
  },
  {
    id: 'garbage',
    name: 'Garbage & Solid Waste',
    department: 'Solid Waste Management & Sanitation',
    defaultPriority: 'Medium',
    icon: 'Trash2',
    description: 'Overflowing dumpsters, unauthorized dumping, roadside litter piles.'
  },
  {
    id: 'water_leak',
    name: 'Water Pipeline Leakage',
    department: 'Water Supply & Sewerage Board',
    defaultPriority: 'Critical',
    icon: 'Droplets',
    description: 'Burst pipelines, drinking water leakage, low water pressure, open hydrants.'
  },
  {
    id: 'drainage',
    name: 'Drainage & Sewage Overflow',
    department: 'Stormwater Drainage Division',
    defaultPriority: 'High',
    icon: 'Waves',
    description: 'Clogged storm drains, sewage backflow, open manholes, street flooding.'
  },
  {
    id: 'streetlight',
    name: 'Streetlight Failure',
    department: 'Electrical & Public Lighting Division',
    defaultPriority: 'Low',
    icon: 'Lightbulb',
    description: 'Unlit street lamps, flickering fixtures, damaged poles, exposed wiring.'
  },
  {
    id: 'tree_hazard',
    name: 'Fallen Trees & Debris',
    department: 'Horticulture & Disaster Response',
    defaultPriority: 'Medium',
    icon: 'Trees',
    description: 'Fallen branches blocking roads, leaning trees near utility cables.'
  }
];

export const WARDS_LIST = [
  { id: 'W-01', name: 'Ward 01 - North Gateway Zone' },
  { id: 'W-02', name: 'Ward 02 - Cyber Valley / Tech Park' },
  { id: 'W-03', name: 'Ward 03 - Old Town Heritage Quarter' },
  { id: 'W-04', name: 'Ward 04 - Central Commercial Corridor' },
  { id: 'W-07', name: 'Ward 07 - Green Park Residential Zone' },
  { id: 'W-09', name: 'Ward 09 - Industrial & Logistics Area' },
  { id: 'W-12', name: 'Ward 12 - South Lake District' }
];

export const TIMELINE_STAGES = [
  { key: 'Submitted', label: 'Submitted', desc: 'Complaint registered by citizen' },
  { key: 'Under Verification', label: 'Under Verification', desc: 'Automated duplicate & geofence validation' },
  { key: 'Verified', label: 'Verified', desc: 'Accepted for municipal action' },
  { key: 'Assigned', label: 'Assigned', desc: 'Routed to ward field officer' },
  { key: 'In Progress', label: 'In Progress', desc: 'Field repair work in progress' },
  { key: 'Resolved', label: 'Resolved', desc: 'Issue resolved with verified proof' }
];

// No fake initial complaints in normal application
export const INITIAL_COMPLAINTS = [];

// Truthful analytics status notice
export const PLATFORM_METRICS = {
  status: 'Pending sufficient live data',
  note: 'Analytics will be available after sufficient real complaint data is collected.'
};
