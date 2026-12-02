import React from 'react';
import { CheckCircle2, Circle, Clock } from 'lucide-react';

export const CITIZEN_STAGES = [
  { key: 'submitted', label: 'Complaint Submitted', desc: 'Your report was received.' },
  { key: 'routed', label: 'Sent to the Right Team', desc: 'Assigned to the responsible municipal department.' },
  { key: 'review', label: 'Under Review', desc: 'Field inspector is reviewing the report details.' },
  { key: 'progress', label: 'Work in Progress', desc: 'Repair crew has been dispatched to the location.' },
  { key: 'resolved', label: 'Resolved', desc: 'Problem has been fixed and confirmed.' }
];

// Helper to map internal/mock status to a 0-4 stage index
export function getCitizenStageIndex(status) {
  if (!status) return 0;
  const s = status.toLowerCase();
  if (s.includes('resolv')) return 4;
  if (s.includes('progress') || s.includes('work')) return 3;
  if (s.includes('review') || s.includes('verif') || s.includes('ai')) return 2;
  if (s.includes('assign') || s.includes('sent') || s.includes('route')) return 1;
  return 0; // submitted
}

export default function StatusTimeline({ currentStatus }) {
  const currentIdx = getCitizenStageIndex(currentStatus);

  return (
    <div className="w-full">
      {/* Horizontal timeline for desktop / tablets */}
      <div className="hidden sm:block">
        <div className="flex items-center justify-between relative px-2">
          
          {/* Connecting line */}
          <div className="absolute left-6 right-6 top-5 h-1 bg-slate-800 -z-0">
            <div 
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${Math.max(0, (currentIdx / (CITIZEN_STAGES.length - 1)) * 100)}%` }}
            />
          </div>

          {CITIZEN_STAGES.map((stage, idx) => {
            const isCompleted = idx < currentIdx || (currentIdx === 4 && idx === 4);
            const isCurrent = idx === currentIdx && currentIdx !== 4;
            const isPending = idx > currentIdx;

            return (
              <div key={stage.key} className="relative z-10 flex flex-col items-center text-center max-w-[130px]">
                {/* Icon node */}
                <div 
                  className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                    isCompleted
                      ? 'bg-emerald-600 border-emerald-500 text-white shadow-md'
                      : isCurrent
                        ? 'bg-slate-900 border-emerald-400 text-emerald-400 ring-4 ring-emerald-500/20'
                        : 'bg-slate-950 border-slate-700 text-slate-600'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : isCurrent ? (
                    <span className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse"></span>
                  ) : (
                    <Circle className="w-4 h-4" />
                  )}
                </div>

                {/* Stage Title */}
                <span 
                  className={`text-xs font-semibold mt-2.5 leading-snug ${
                    isCurrent ? 'text-emerald-400 font-bold' : isCompleted ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {stage.label}
                </span>

                <span className="text-[10px] text-slate-400 mt-1 leading-tight">
                  {isCompleted ? 'Done' : isCurrent ? 'Active Now' : 'Upcoming'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Vertical simple list for mobile */}
      <div className="sm:hidden space-y-4 pl-4 border-l-2 border-slate-800 ml-3">
        {CITIZEN_STAGES.map((stage, idx) => {
          const isCompleted = idx < currentIdx || (currentIdx === 4 && idx === 4);
          const isCurrent = idx === currentIdx && currentIdx !== 4;

          return (
            <div key={stage.key} className="relative pl-4">
              <div 
                className={`absolute -left-[23px] top-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                  isCompleted
                    ? 'bg-emerald-600 text-white'
                    : isCurrent
                      ? 'bg-slate-900 border-2 border-emerald-400 text-emerald-400 ring-2 ring-emerald-500/20'
                      : 'bg-slate-950 border border-slate-700 text-slate-600'
                }`}
              >
                {isCompleted ? '✓' : isCurrent ? '●' : '○'}
              </div>

              <div>
                <h4 className={`text-sm font-semibold ${isCurrent ? 'text-emerald-400' : isCompleted ? 'text-slate-200' : 'text-slate-500'}`}>
                  {stage.label}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {stage.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
