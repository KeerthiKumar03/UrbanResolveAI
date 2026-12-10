import React from 'react';

const STATUS_STYLES = {
  'Submitted': {
    badge: 'bg-blue-500/10 text-blue-300 border-blue-500/30',
    dot: 'bg-blue-400'
  },
  'Under Verification': {
    badge: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
    dot: 'bg-amber-400'
  },
  'Verified': {
    badge: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30',
    dot: 'bg-indigo-400'
  },
  'In Progress': {
    badge: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
    dot: 'bg-sky-400 animate-pulse'
  },
  'Resolved': {
    badge: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-400'
  },
  'Rejected': {
    badge: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
    dot: 'bg-rose-400'
  }
};

function normalizeStatusLabel(rawStatus) {
  if (!rawStatus || typeof rawStatus !== 'string') return 'Submitted';
  const clean = rawStatus.trim();
  if (STATUS_STYLES[clean]) return clean;

  const lower = clean.toLowerCase();
  if (lower === 'rejected') return 'Rejected';
  if (lower === 'resolved') return 'Resolved';
  if (lower === 'in progress') return 'In Progress';
  if (lower === 'verified') return 'Verified';
  if (lower === 'under verification') return 'Under Verification';
  if (lower === 'submitted') return 'Submitted';
  return clean;
}

export default function StatusBadge({ status, size = 'sm' }) {
  const label = normalizeStatusLabel(status);
  const style = STATUS_STYLES[label] || {
    badge: 'bg-slate-700/50 text-slate-300 border-slate-600',
    dot: 'bg-slate-400'
  };

  const sizeClasses = size === 'xs'
    ? 'text-[11px] px-2 py-0.5'
    : size === 'lg'
      ? 'text-sm px-3.5 py-1.5 font-semibold'
      : 'text-xs px-2.5 py-1 font-medium';

  return (
    <span
      aria-label={`Complaint status: ${label}`}
      className={`inline-flex items-center gap-1.5 rounded-full border whitespace-nowrap ${style.badge} ${sizeClasses}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${style.dot}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
