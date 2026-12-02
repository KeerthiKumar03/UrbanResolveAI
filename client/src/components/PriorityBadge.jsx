import React from 'react';

export default function PriorityBadge({ priority, size = 'sm' }) {
  const getStyles = () => {
    switch (priority) {
      case 'Critical':
        return 'bg-rose-500/15 text-rose-300 border-rose-500/40 ring-1 ring-rose-500/20';
      case 'High':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
      case 'Medium':
        return 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30';
      case 'Low':
        return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
      default:
        return 'bg-slate-700/50 text-slate-300 border-slate-600';
    }
  };

  const getDot = () => {
    switch (priority) {
      case 'Critical':
        return 'bg-rose-400 animate-ping';
      case 'High':
        return 'bg-amber-400';
      case 'Medium':
        return 'bg-yellow-400';
      default:
        return 'bg-slate-400';
    }
  };

  const sizeClasses = size === 'xs'
    ? 'text-[11px] px-2 py-0.5'
    : size === 'lg'
      ? 'text-sm px-3.5 py-1.5 font-semibold'
      : 'text-xs px-2.5 py-0.5 font-medium';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border uppercase tracking-wider font-semibold ${getStyles()} ${sizeClasses}`}>
      <span className="relative flex h-2 w-2">
        {priority === 'Critical' && (
          <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${getDot()}`}></span>
        )}
        <span className={`relative inline-flex rounded-full h-2 w-2 ${priority === 'Critical' ? 'bg-rose-400' : getDot()}`}></span>
      </span>
      <span>{priority || 'Normal'}</span>
    </span>
  );
}
