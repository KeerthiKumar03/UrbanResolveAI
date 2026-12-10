import React from 'react';
import { Link } from 'react-router-dom';
import {
  PlusCircle,
  FileText,
  Clock,
  CheckCircle2,
  ArrowRight,
  MapPin,
  Inbox,
  Send,
  ShieldCheck,
  XCircle,
  Building2,
  AlertCircle,
  RefreshCw
} from 'lucide-react';
import { useComplaints } from '../context/ComplaintContext';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';

export default function CitizenDashboard() {
  const { user } = useAuth();
  const {
    complaints,
    stats,
    loadingComplaints,
    complaintsError,
    refreshComplaints
  } = useComplaints();

  const recentComplaints = complaints.slice(0, 4);

  const summaryCards = [
    {
      label: 'Total',
      sublabel: 'All grievances',
      count: stats.total,
      icon: FileText,
      textClass: 'text-white',
      labelClass: 'text-slate-400',
      iconBoxClass: 'bg-slate-800/80 text-slate-300 border-slate-700'
    },
    {
      label: 'Submitted',
      sublabel: 'Awaiting review',
      count: stats.submitted,
      icon: Send,
      textClass: 'text-blue-300',
      labelClass: 'text-blue-400',
      iconBoxClass: 'bg-blue-500/10 text-blue-400 border-blue-500/20'
    },
    {
      label: 'Under Verification',
      sublabel: 'Being checked',
      count: stats.underVerification,
      icon: ShieldCheck,
      textClass: 'text-amber-300',
      labelClass: 'text-amber-400',
      iconBoxClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    },
    {
      label: 'In Progress',
      sublabel: 'Active repair',
      count: stats.inProgress,
      icon: Clock,
      textClass: 'text-sky-300',
      labelClass: 'text-sky-400',
      iconBoxClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20'
    },
    {
      label: 'Resolved',
      sublabel: 'Completed work',
      count: stats.resolved,
      icon: CheckCircle2,
      textClass: 'text-emerald-300',
      labelClass: 'text-emerald-400',
      iconBoxClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    },
    {
      label: 'Rejected',
      sublabel: 'Closed with reason',
      count: stats.rejected,
      icon: XCircle,
      textClass: 'text-rose-300',
      labelClass: 'text-rose-400',
      iconBoxClass: 'bg-rose-500/10 text-rose-400 border-rose-500/20'
    }
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Welcome Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-sm">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {user?.name ? `Welcome back, ${user.name}` : 'Citizen Dashboard'}
          </h1>
          <p className="text-sm text-slate-300">
            Live status of your civic complaints stored in the municipal database.
          </p>
        </div>

        <Link
          to="/report"
          className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all self-start sm:self-auto"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Report a Problem</span>
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5" aria-label="Complaint status summary">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between gap-3 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <span className={`text-[11px] font-semibold uppercase tracking-wider leading-tight ${card.labelClass}`}>
                  {card.label}
                </span>
                <div className={`p-2 rounded-xl border flex-shrink-0 ${card.iconBoxClass}`}>
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>
              <div>
                <div className={`text-2xl font-black ${card.textClass}`}>{card.count}</div>
                <span className="text-[11px] text-slate-500">{card.sublabel}</span>
              </div>
            </div>
          );
        })}
      </div>

      {stats.verified > 0 && (
        <p className="text-xs text-slate-400">
          Note: You also have <span className="text-indigo-300 font-semibold">{stats.verified}</span> complaint{stats.verified === 1 ? '' : 's'} currently in <span className="text-indigo-300 font-medium">Verified</span> status awaiting field dispatch.
        </p>
      )}

      {/* Error State */}
      {complaintsError && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{complaintsError}</span>
          </div>
          <button
            type="button"
            onClick={refreshComplaints}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Recent Complaints Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Recent Complaints</h2>
          {stats.total > 0 && (
            <Link
              to="/complaints"
              className="text-xs font-semibold text-emerald-400 hover:underline flex items-center gap-1"
            >
              <span>View All ({stats.total})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {loadingComplaints ? (
          <div className="p-10 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
            <div className="w-8 h-8 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
            <p className="text-xs text-slate-400">Loading your complaints...</p>
          </div>
        ) : stats.total > 0 ? (
          <div className="space-y-3">
            {recentComplaints.map((item) => (
              <Link
                key={item.id}
                to={`/complaints/${item.id}`}
                className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 hover:bg-slate-900 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-400">
                      {item.id}
                    </span>
                    <StatusBadge status={item.status} size="xs" />
                    <PriorityBadge priority={item.priority} size="xs" />
                  </div>

                  <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                    {item.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      <span>{item.location}</span>
                    </span>
                    {item.assignedDepartment && (
                      <>
                        <span>•</span>
                        <span className="flex items-center gap-1 text-slate-300">
                          <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{item.assignedDepartment}</span>
                        </span>
                      </>
                    )}
                    {item.createdAt && (
                      <>
                        <span>•</span>
                        <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 self-end sm:self-center group-hover:translate-x-1 transition-transform whitespace-nowrap">
                  <span>View Details</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="p-10 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400 mx-auto">
              <Inbox className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-sm mx-auto">
              <h3 className="text-base font-bold text-white">No complaints have been submitted yet</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                When you report an issue, it will be validated and stored in MongoDB.
              </p>
            </div>
            <Link
              to="/report"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Report Your First Problem</span>
            </Link>
          </div>
        )}
      </div>

      {/* Track Complaint Quick Action */}
      <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-bold text-white">Have a Complaint ID?</h4>
          <p className="text-xs text-slate-400">
            Track any issue quickly with its reference number.
          </p>
        </div>
        <Link
          to="/track"
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap"
        >
          Track with ID
        </Link>
      </div>
    </div>
  );
}
