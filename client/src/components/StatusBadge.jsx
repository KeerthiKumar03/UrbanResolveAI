import React from 'react';

export default function StatusBadge({ status, size = 'sm' }) {
  const getCitizenLabel = (rawStatus) => {
    if (!rawStatus) return 'Submitted';
    const s = rawStatus.toLowerCase();
    if (s.includes('resolv')) return 'Resolved';
    if (s.includes('progress') || s.includes('work')) return 'In Progress';
    if (s.includes('verif') || s.includes('ai') || s.includes('review')) return 'Under Review';
    if (s.includes('assign') || s.includes('team') || s.includes('route')) return 'Sent to Team';
    return 'Submitted';
  };

  const label = getCitizenLabel(status);

  const getStyles = () => {
    switch (label) {
      case 'Submitted':
        return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
      case 'Sent to Team':
        return 'bg-purple-500/10 text-purple-400 border-purple-500/30';
      case 'Under Review':
        return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
      case 'In Progress':
        return 'bg-sky-500/10 text-sky-400 border-sky-500/30 animate-pulse';
      case 'Resolved':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
      default:
        return 'bg-slate-700/50 text-slate-300 border-slate-600';
    }
  };

  const getDotColor = () => {
    switch (label) {
      case 'Submitted': return 'bg-blue-400';
      case 'Sent to Team': return 'bg-purple-400';
      case 'Under Review': return 'bg-amber-400';
      case 'In Progress': return 'bg-sky-400';
      case 'Resolved': return 'bg-emerald-400';
      default: return 'bg-slate-400';
    }
  };

  const sizeClasses = size === 'xs' 
    ? 'text-[11px] px-2 py-0.5' 
    : size === 'lg' 
      ? 'text-sm px-3.5 py-1.5 font-semibold' 
      : 'text-xs px-2.5 py-1 font-medium';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border ${getStyles()} ${sizeClasses}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${getDotColor()}`}></span>
      <span>{label}</span>
    </span>
  );
}
