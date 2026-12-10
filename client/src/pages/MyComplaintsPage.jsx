import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  PlusCircle,
  MapPin,
  ArrowRight,
  Calendar,
  Inbox,
  Building2,
  AlertCircle,
  RefreshCw
} from 'lucide-react';
import { useComplaints } from '../context/ComplaintContext';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import { resolveImageUrl } from '../utils/mediaUrl';

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'Submitted', label: 'Submitted' },
  { key: 'Under Verification', label: 'Under Verification' },
  { key: 'Verified', label: 'Verified' },
  { key: 'In Progress', label: 'In Progress' },
  { key: 'Resolved', label: 'Resolved' },
  { key: 'Rejected', label: 'Rejected' }
];

function ComplaintThumbnail({ imageUrl, title, category }) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeImageUrl = resolveImageUrl(imageUrl);

  const getCategoryEmoji = (cat) => {
    switch (cat) {
      case 'pothole': return '🕳️';
      case 'garbage': return '🗑️';
      case 'streetlight': return '💡';
      case 'water_leak': return '💧';
      case 'drainage': return '🚧';
      case 'tree_hazard': return '🌳';
      default: return '📍';
    }
  };

  if (safeImageUrl && !imgFailed) {
    return (
      <img
        src={safeImageUrl}
        alt={title}
        className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-slate-700 flex-shrink-0"
        onError={() => setImgFailed(true)}
      />
    );
  }

  return (
    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-800 border border-slate-700/80 flex items-center justify-center text-2xl flex-shrink-0">
      {getCategoryEmoji(category)}
    </div>
  );
}

export default function MyComplaintsPage() {
  const {
    complaints,
    loadingComplaints,
    complaintsError,
    refreshComplaints
  } = useComplaints();
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const getStatusCount = (key) => {
    if (key === 'all') return complaints.length;
    return complaints.filter((c) => c.status === key).length;
  };

  const filtered = complaints.filter((c) => {
    const cid = (c.id || c.complaintId || '').toLowerCase();
    const title = (c.title || '').toLowerCase();
    const location = (c.location || '').toLowerCase();
    const department = (c.assignedDepartment || '').toLowerCase();
    const query = searchQuery.trim().toLowerCase();

    const matchesSearch =
      !query ||
      cid.includes(query) ||
      title.includes(query) ||
      location.includes(query) ||
      department.includes(query);

    if (!matchesSearch) return false;
    if (statusFilter === 'all') return true;
    return c.status === statusFilter;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white">My Complaints</h1>
          <p className="text-sm text-slate-400 mt-1">
            Grievances retrieved directly from the municipal database.
          </p>
        </div>

        <Link
          to="/report"
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all self-start sm:self-auto"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Report a Problem</span>
        </Link>
      </div>

      {/* Error Banner */}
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

      {/* Filter Tabs & Search */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3" role="tablist" aria-label="Filter complaints by status">
          {STATUS_FILTERS.map((tab) => {
            const active = statusFilter === tab.key;
            const count = getStatusCount(tab.key);
            const activeClass =
              tab.key === 'Rejected'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : tab.key === 'In Progress'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';

            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  active ? activeClass : 'text-slate-400 hover:text-white bg-slate-900/50 border border-slate-800/80'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            aria-label="Search complaints"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by ID (e.g. UR-1001), title, location, or department..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Complaints List */}
      <div className="space-y-4">
        {loadingComplaints ? (
          <div className="p-12 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
            <div className="w-9 h-9 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
            <p className="text-xs text-slate-400">Loading your complaints...</p>
          </div>
        ) : complaints.length === 0 ? (
          <div className="p-12 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-4">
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
              <span>Report a Problem</span>
            </Link>
          </div>
        ) : filtered.length > 0 ? (
          filtered.map((item) => (
            <Link
              key={item.id}
              to={`/complaints/${item.id}`}
              className="p-5 sm:p-6 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-900 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
            >
              <div className="flex items-start gap-4">
                <ComplaintThumbnail
                  imageUrl={item.imageUrl}
                  title={item.title}
                  category={item.category}
                />

                <div className="space-y-1.5">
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
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                        </span>
                      </>
                    )}
                  </div>

                  {item.status === 'Rejected' && item.rejectionReason && (
                    <p className="text-xs text-rose-300/90 pt-0.5 line-clamp-1">
                      Reason: {item.rejectionReason}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 self-end sm:self-center group-hover:translate-x-1 transition-transform whitespace-nowrap">
                <span>View Details</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          ))
        ) : (
          <div className="p-8 text-center rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2">
            <h3 className="text-sm font-bold text-white">No matching complaints found</h3>
            <p className="text-xs text-slate-400">Try changing your search terms or status filter.</p>
          </div>
        )}
      </div>
    </div>
  );
}
