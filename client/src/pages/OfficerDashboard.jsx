import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Search,
  RefreshCw,
  AlertCircle,
  Inbox,
  MapPin,
  Calendar,
  Building2,
  ArrowRight,
  Send,
  ShieldCheck,
  CheckCircle,
  Clock,
  CheckCircle2,
  XCircle,
  Filter
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CIVIC_CATEGORIES } from '../services/mockData';
import {
  fetchOfficerAssignedComplaints,
  OFFICER_ALLOWED_STATUSES,
  OFFICER_ALLOWED_PRIORITIES
} from '../services/officerService';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';

function getCategoryLabel(categoryId) {
  if (!categoryId) return 'Civic Issue';
  const match = CIVIC_CATEGORIES.find((cat) => cat.id === categoryId);
  return match ? match.name : categoryId;
}

export default function OfficerDashboard() {
  const { user } = useAuth();

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const loadAssignedComplaints = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const list = await fetchOfficerAssignedComplaints();
      setComplaints(list);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to load your assigned complaints.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssignedComplaints();
  }, [loadAssignedComplaints]);

  // Real counts derived strictly from backend assigned complaints
  const counts = {
    total: complaints.length,
    submitted: complaints.filter((c) => c.status === 'Submitted').length,
    underVerification: complaints.filter((c) => c.status === 'Under Verification').length,
    verified: complaints.filter((c) => c.status === 'Verified').length,
    inProgress: complaints.filter((c) => c.status === 'In Progress').length,
    resolved: complaints.filter((c) => c.status === 'Resolved').length,
    rejected: complaints.filter((c) => c.status === 'Rejected').length
  };

  const summaryCards = [
    {
      label: 'Total Assigned',
      count: counts.total,
      icon: Briefcase,
      textClass: 'text-white',
      labelClass: 'text-slate-400',
      iconBoxClass: 'bg-slate-800/80 text-slate-300 border-slate-700'
    },
    {
      label: 'Submitted',
      count: counts.submitted,
      icon: Send,
      textClass: 'text-blue-300',
      labelClass: 'text-blue-400',
      iconBoxClass: 'bg-blue-500/10 text-blue-400 border-blue-500/20'
    },
    {
      label: 'Under Verification',
      count: counts.underVerification,
      icon: ShieldCheck,
      textClass: 'text-amber-300',
      labelClass: 'text-amber-400',
      iconBoxClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    },
    {
      label: 'Verified',
      count: counts.verified,
      icon: CheckCircle,
      textClass: 'text-indigo-300',
      labelClass: 'text-indigo-400',
      iconBoxClass: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
    },
    {
      label: 'In Progress',
      count: counts.inProgress,
      icon: Clock,
      textClass: 'text-sky-300',
      labelClass: 'text-sky-400',
      iconBoxClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20'
    },
    {
      label: 'Resolved',
      count: counts.resolved,
      icon: CheckCircle2,
      textClass: 'text-emerald-300',
      labelClass: 'text-emerald-400',
      iconBoxClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    },
    {
      label: 'Rejected',
      count: counts.rejected,
      icon: XCircle,
      textClass: 'text-rose-300',
      labelClass: 'text-rose-400',
      iconBoxClass: 'bg-rose-500/10 text-rose-400 border-rose-500/20'
    }
  ];

  const filteredComplaints = complaints.filter((c) => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    if (priorityFilter !== 'all' && (c.priority || 'Medium') !== priorityFilter) return false;

    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;

    const cid = (c.complaintId || c.id || '').toLowerCase();
    const title = (c.title || '').toLowerCase();
    const categoryLabel = getCategoryLabel(c.category).toLowerCase();
    const location = (c.location || '').toLowerCase();
    const department = (c.assignedDepartment || '').toLowerCase();

    return (
      cid.includes(query) ||
      title.includes(query) ||
      categoryLabel.includes(query) ||
      location.includes(query) ||
      department.includes(query)
    );
  });

  const hasActiveFilters =
    statusFilter !== 'all' || priorityFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-sm">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider bg-sky-500/15 text-sky-300 border border-sky-500/30">
              Field Officer Workspace
            </span>
            {user?.department && (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
                <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>{user.department}</span>
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {user?.name ? `Officer Desk — ${user.name}` : 'Officer Dashboard'}
          </h1>
          <p className="text-sm text-slate-300">
            Review civic complaints assigned to your account and record verified status updates.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAssignedComplaints}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Assigned</span>
        </button>
      </div>

      {/* Summary Counts */}
      <div
        className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3"
        aria-label="Assigned complaints summary"
      >
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between gap-2.5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <span className={`text-[11px] font-semibold uppercase tracking-wider leading-tight ${card.labelClass}`}>
                  {card.label}
                </span>
                <div className={`p-1.5 rounded-lg border flex-shrink-0 ${card.iconBoxClass}`}>
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              </div>
              <div className={`text-2xl font-black ${card.textClass}`}>{card.count}</div>
            </div>
          );
        })}
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={loadAssignedComplaints}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              aria-label="Search assigned complaints"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID (UR-1001), title, category, location..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="all">All Statuses ({counts.total})</option>
              {OFFICER_ALLOWED_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex gap-2">
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="all">All Priorities</option>
              {OFFICER_ALLOWED_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority} Priority
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setPriorityFilter('all');
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 whitespace-nowrap cursor-pointer"
                title="Clear filters"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span>
              Showing <strong className="text-slate-200">{filteredComplaints.length}</strong> of{' '}
              <strong className="text-slate-200">{complaints.length}</strong> assigned complaints
            </span>
          </span>
        </div>
      </div>

      {/* Assigned Complaints List */}
      {loading ? (
        <div className="p-14 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
          <div className="w-9 h-9 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Loading complaints assigned to your account...</p>
        </div>
      ) : complaints.length === 0 ? (
        <div className="p-14 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400 mx-auto">
            <Inbox className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-white">No assigned complaints</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Complaints assigned to you by a municipal administrator will appear here for review and resolution.
          </p>
        </div>
      ) : filteredComplaints.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/60 border border-slate-800 text-center space-y-2">
          <h2 className="text-sm font-bold text-white">No matching assigned complaints</h2>
          <p className="text-xs text-slate-400">
            Adjust your search terms or clear status/priority filters.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-3.5 px-4 font-semibold">ID</th>
                    <th className="py-3.5 px-4 font-semibold">Complaint &amp; Category</th>
                    <th className="py-3.5 px-4 font-semibold">Location</th>
                    <th className="py-3.5 px-4 font-semibold">Department</th>
                    <th className="py-3.5 px-4 font-semibold">Priority</th>
                    <th className="py-3.5 px-4 font-semibold">Status</th>
                    <th className="py-3.5 px-4 font-semibold">Submitted</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {filteredComplaints.map((item) => {
                    const cid = item.complaintId || item.id;
                    return (
                      <tr key={cid} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-4 px-4 font-mono font-bold text-emerald-400 whitespace-nowrap">
                          {cid}
                        </td>
                        <td className="py-4 px-4 max-w-xs">
                          <div className="font-semibold text-white truncate">{item.title}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {getCategoryLabel(item.category)}
                          </div>
                        </td>
                        <td className="py-4 px-4 text-slate-300 max-w-[200px]">
                          <span className="line-clamp-2">{item.location}</span>
                        </td>
                        <td className="py-4 px-4 text-slate-300">
                          {item.assignedDepartment || 'Unassigned'}
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <PriorityBadge priority={item.priority} size="xs" />
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <StatusBadge status={item.status} size="xs" />
                        </td>
                        <td className="py-4 px-4 text-slate-400 whitespace-nowrap">
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          <Link
                            to={`/officer/complaints/${cid}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/90 hover:bg-emerald-500 text-white transition-colors"
                          >
                            <span>Review</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Card Layout */}
          <div className="lg:hidden space-y-3">
            {filteredComplaints.map((item) => {
              const cid = item.complaintId || item.id;
              return (
                <Link
                  key={cid}
                  to={`/officer/complaints/${cid}`}
                  className="block p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-emerald-500/40 transition-all space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-400">{cid}</span>
                    <div className="flex items-center gap-2">
                      <PriorityBadge priority={item.priority} size="xs" />
                      <StatusBadge status={item.status} size="xs" />
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white">{item.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{getCategoryLabel(item.category)}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      <span>{item.location}</span>
                    </span>
                    {item.assignedDepartment && (
                      <span className="flex items-center gap-1 text-slate-300">
                        <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{item.assignedDepartment}</span>
                      </span>
                    )}
                    {item.createdAt && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                      </span>
                    )}
                  </div>

                  <div className="pt-1 flex items-center justify-end text-xs font-semibold text-emerald-400 gap-1">
                    <span>Review &amp; Update Status</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
