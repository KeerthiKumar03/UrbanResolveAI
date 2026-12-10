import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  MapPin,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  FileQuestion,
  Building2,
  Tag,
  Calendar,
  XCircle
} from 'lucide-react';
import { useComplaints } from '../context/ComplaintContext';
import { useAuth } from '../context/AuthContext';
import { CIVIC_CATEGORIES } from '../services/mockData';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import StatusTimeline from '../components/StatusTimeline';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function getCategoryLabel(categoryId) {
  if (!categoryId) return 'Civic Issue';
  const match = CIVIC_CATEGORIES.find((cat) => cat.id === categoryId);
  return match ? match.name : categoryId;
}

export default function TrackComplaintPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { complaints, getComplaintById } = useComplaints();
  const { user, isAuthenticated } = useAuth();

  const urlId = searchParams.get('id') || '';
  const [inputId, setInputId] = useState(urlId);
  const [searchedId, setSearchedId] = useState(urlId);
  const [trackedComplaint, setTrackedComplaint] = useState(null);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    const idFromUrl = searchParams.get('id') || '';
    setInputId(idFromUrl);
    setSearchedId(idFromUrl);
  }, [searchParams]);

  // Always query the sanitized public tracking endpoint
  useEffect(() => {
    const cleanId = searchedId.trim().toUpperCase();
    if (!cleanId) {
      setTrackedComplaint(null);
      setSearchError('');
      setLoadingSearch(false);
      return;
    }

    let isMounted = true;
    setLoadingSearch(true);
    setSearchError('');

    fetch(`${API_BASE_URL}/complaints/track/${encodeURIComponent(cleanId)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!isMounted) return;

        if (res.ok && data.success && data.complaint) {
          const c = data.complaint;
          setTrackedComplaint({
            id: c.complaintId || c.id,
            complaintId: c.complaintId || c.id,
            title: c.title,
            category: c.category,
            location: c.location,
            status: c.status,
            priority: c.priority || null,
            assignedDepartment: c.assignedDepartment || '',
            rejectionReason: c.rejectionReason || '',
            statusHistory: Array.isArray(c.statusHistory) ? c.statusHistory : [],
            resolvedAt: c.resolvedAt || null,
            createdAt: c.createdAt
          });
        } else if (res.status === 404) {
          setTrackedComplaint(null);
        } else {
          setTrackedComplaint(null);
          setSearchError(data.message || 'Unable to retrieve tracking details.');
        }
      })
      .catch(() => {
        if (isMounted) {
          setTrackedComplaint(null);
          setSearchError('Unable to reach the tracking service. Please try again.');
        }
      })
      .finally(() => {
        if (isMounted) setLoadingSearch(false);
      });

    return () => {
      isMounted = false;
    };
  }, [searchedId]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (inputId.trim()) {
      const clean = inputId.trim().toUpperCase();
      setSearchedId(clean);
      setSearchParams({ id: clean });
    }
  };

  const handleChipClick = (id) => {
    setInputId(id);
    setSearchedId(id);
    setSearchParams({ id });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Search Header */}
      <div className="text-center space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
          Track Your Complaint
        </h1>
        <p className="text-sm text-slate-300 max-w-md mx-auto">
          Enter your reference ID to view real-time municipal resolution progress.
        </p>
      </div>

      {/* Tracker Search Bar */}
      <div className="max-w-xl mx-auto space-y-3">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
              aria-label="Complaint reference ID"
              value={inputId}
              onChange={(e) => setInputId(e.target.value)}
              placeholder="e.g. UR-1001"
              className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap"
          >
            Track Complaint
          </button>
        </form>

        {/* Quick Chips for Signed-In Citizen's Own IDs */}
        {isAuthenticated && user?.role === 'citizen' && complaints.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
            <span className="text-slate-400 text-xs">Your recent IDs:</span>
            {complaints.slice(0, 4).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleChipClick(c.id)}
                className={`font-mono text-xs px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                  searchedId.toUpperCase() === c.id.toUpperCase()
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 font-bold'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                }`}
              >
                {c.id}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Result Container */}
      {loadingSearch ? (
        <div className="p-12 text-center rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3 max-w-md mx-auto">
          <div className="w-8 h-8 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Querying database for {searchedId}...</p>
        </div>
      ) : searchError ? (
        <div className="p-8 text-center rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-3 max-w-md mx-auto">
          <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
          <h3 className="text-base font-bold text-white">Unable to Track Complaint</h3>
          <p className="text-xs text-rose-200">{searchError}</p>
        </div>
      ) : trackedComplaint ? (
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-6 shadow-md">
          {/* Card Top Information */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-2xl font-black font-mono text-white">
                  {trackedComplaint.complaintId}
                </span>
                <StatusBadge status={trackedComplaint.status} size="sm" />
                {trackedComplaint.priority && (
                  <PriorityBadge priority={trackedComplaint.priority} size="xs" />
                )}
              </div>

              <h2 className="text-lg font-bold text-slate-100">{trackedComplaint.title}</h2>

              <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="flex items-center gap-1">
                  <Tag className="w-3.5 h-3.5 text-slate-500" />
                  <span>{getCategoryLabel(trackedComplaint.category)}</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{trackedComplaint.location}</span>
                </span>
                {trackedComplaint.createdAt && (
                  <>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>Submitted {new Date(trackedComplaint.createdAt).toLocaleDateString()}</span>
                    </span>
                  </>
                )}
              </div>

              {trackedComplaint.assignedDepartment && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 font-medium">
                  <Building2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                  <span>Department: {trackedComplaint.assignedDepartment}</span>
                </div>
              )}
            </div>

            {isAuthenticated && user?.role === 'citizen' && Boolean(getComplaintById(trackedComplaint.complaintId)) && (
              <Link
                to={`/complaints/${trackedComplaint.complaintId}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors self-start whitespace-nowrap"
              >
                <span>View Full Details</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {/* Rejection Explanation if Returned */}
          {trackedComplaint.status === 'Rejected' && trackedComplaint.rejectionReason && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                  Rejection Reason
                </h3>
                <p className="text-xs text-rose-100 leading-relaxed">
                  {trackedComplaint.rejectionReason}
                </p>
              </div>
            </div>
          )}

          {/* Sanitized Status History */}
          <div className="space-y-4 pt-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Resolution Progress
            </h3>
            <StatusTimeline
              currentStatus={trackedComplaint.status}
              statusHistory={trackedComplaint.statusHistory}
              createdAt={trackedComplaint.createdAt}
            />
          </div>

          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              This public tracker displays non-sensitive status milestones recorded in MongoDB.
            </p>
          </div>
        </div>
      ) : searchedId ? (
        <div className="p-10 text-center rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3 max-w-md mx-auto">
          <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
          <h3 className="text-base font-bold text-white">No complaint found for &quot;{searchedId}&quot;</h3>
          <p className="text-xs text-slate-400">
            Please verify the complaint reference number or submit a new grievance.
          </p>
        </div>
      ) : (
        <div className="p-10 text-center rounded-2xl bg-slate-900/40 border border-slate-800/80 space-y-3 max-w-md mx-auto">
          <FileQuestion className="w-8 h-8 text-slate-500 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-300">Enter a Complaint ID</h3>
          <p className="text-xs text-slate-400">
            When you submit a report, a unique ID (such as UR-1001) is generated and stored in MongoDB.
          </p>
        </div>
      )}
    </div>
  );
}
