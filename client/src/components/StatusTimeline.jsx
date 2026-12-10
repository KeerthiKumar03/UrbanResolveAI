import React from 'react';
import { CheckCircle2, Clock, XCircle, Info } from 'lucide-react';

function formatTimestamp(ts) {
  if (!ts) return null;
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatRoleLabel(role) {
  if (!role || typeof role !== 'string') return null;
  const r = role.trim().toLowerCase();
  if (r === 'admin') return 'Municipal Admin';
  if (r === 'officer') return 'Field Officer';
  if (r === 'citizen') return 'Citizen';
  if (r === 'system') return 'System';
  return null;
}

export default function StatusTimeline({ currentStatus, statusHistory = [], createdAt = null }) {
  const entries = Array.isArray(statusHistory)
    ? [...statusHistory].sort((a, b) => {
        const ta = a?.timestamp ? new Date(a.timestamp).getTime() : 0;
        const tb = b?.timestamp ? new Date(b.timestamp).getTime() : 0;
        return ta - tb;
      })
    : [];

  // Graceful handling for legacy complaints without statusHistory
  if (entries.length === 0) {
    const isRejected = currentStatus === 'Rejected';
    const isResolved = currentStatus === 'Resolved';
    const submittedDate = formatTimestamp(createdAt);

    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-2.5">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 border ${
              isRejected
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                : isResolved
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : 'bg-sky-500/15 border-sky-500/40 text-sky-400'
            }`}
          >
            {isRejected ? (
              <XCircle className="w-4 h-4" />
            ) : isResolved ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Info className="w-4 h-4" />
            )}
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-200">
              Current Status: <span className="text-white">{currentStatus || 'Submitted'}</span>
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Detailed status history is not recorded for this earlier complaint record.
              {submittedDate ? ` Originally logged on ${submittedDate}.` : ''}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ol className="space-y-4 pl-4 border-l-2 border-slate-800 ml-3" aria-label="Complaint status history">
      {entries.map((entry, idx) => {
        const isLast = idx === entries.length - 1;
        const entryStatus = entry?.status || 'Submitted';
        const isRejected = entryStatus === 'Rejected';
        const isResolved = entryStatus === 'Resolved';
        const isCurrent = isLast && !isRejected && !isResolved && entryStatus === currentStatus;
        const formattedDate = formatTimestamp(entry?.timestamp);
        const roleLabel = formatRoleLabel(entry?.changedByRole);
        const remarks = typeof entry?.remarks === 'string' ? entry.remarks.trim() : '';

        return (
          <li key={`${entryStatus}-${entry?.timestamp || idx}-${idx}`} className="relative pl-5">
            {/* Timeline node indicator */}
            <span
              className={`absolute -left-[25px] top-0.5 w-7 h-7 rounded-full flex items-center justify-center border-2 ${
                isRejected
                  ? 'bg-rose-950 border-rose-500 text-rose-400'
                  : isCurrent
                    ? 'bg-slate-900 border-sky-400 text-sky-400 ring-4 ring-sky-500/20'
                    : 'bg-emerald-600 border-emerald-500 text-white'
              }`}
              aria-hidden="true"
            >
              {isRejected ? (
                <XCircle className="w-4 h-4" />
              ) : isCurrent ? (
                <Clock className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </span>

            <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-sm font-bold ${
                      isRejected
                        ? 'text-rose-300'
                        : isCurrent
                          ? 'text-sky-300'
                          : isResolved
                            ? 'text-emerald-300'
                            : 'text-slate-100'
                    }`}
                  >
                    {entryStatus}
                  </span>

                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${
                      isRejected
                        ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                        : isCurrent
                          ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    {isRejected ? 'Rejected' : isCurrent ? 'Current Stage' : 'Completed'}
                  </span>

                  {roleLabel && (
                    <span className="text-[11px] text-slate-400">
                      • {roleLabel}
                    </span>
                  )}
                </div>

                {formattedDate && (
                  <time
                    dateTime={new Date(entry.timestamp).toISOString()}
                    className="text-[11px] text-slate-400 font-mono"
                  >
                    {formattedDate}
                  </time>
                )}
              </div>

              {remarks && (
                <p className="text-xs text-slate-300 leading-relaxed">
                  {remarks}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
