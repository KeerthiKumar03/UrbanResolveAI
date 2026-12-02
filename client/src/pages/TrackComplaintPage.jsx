import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Search, MapPin, ArrowRight, AlertCircle, CheckCircle2, FileQuestion } from 'lucide-react';
import { useComplaints } from '../context/ComplaintContext';
import StatusBadge from '../components/StatusBadge';
import StatusTimeline from '../components/StatusTimeline';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function TrackComplaintPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { complaints, getComplaintById } = useComplaints();

  const urlId = searchParams.get('id') || '';
  const [inputId, setInputId] = useState(urlId);
  const [searchedId, setSearchedId] = useState(urlId);
  const [asyncComplaint, setAsyncComplaint] = useState(null);
  const [loadingSearch, setLoadingSearch] = useState(false);

  useEffect(() => {
    const idFromUrl = searchParams.get('id');
    if (idFromUrl) {
      setInputId(idFromUrl);
      setSearchedId(idFromUrl);
    }
  }, [searchParams]);

  // Lookup in React context first
  const activeComplaint = getComplaintById(searchedId) || asyncComplaint;

  // If not found in local context, query public safe tracking endpoint
  useEffect(() => {
    if (!searchedId) {
      setAsyncComplaint(null);
      return;
    }
    const foundInContext = getComplaintById(searchedId);
    if (!foundInContext) {
      let isMounted = true;
      setLoadingSearch(true);
      fetch(`${API_BASE_URL}/complaints/track/${searchedId.trim().toUpperCase()}`)
        .then(res => res.json())
        .then(data => {
          if (isMounted) {
            if (data.success && data.complaint) {
              setAsyncComplaint({
                id: data.complaint.complaintId || data.complaint.id,
                title: data.complaint.title,
                location: data.complaint.location,
                status: data.complaint.status,
                createdAt: data.complaint.createdAt
              });
            } else {
              setAsyncComplaint(null);
            }
          }
        })
        .catch(() => {
          if (isMounted) setAsyncComplaint(null);
        })
        .finally(() => {
          if (isMounted) setLoadingSearch(false);
        });
      return () => { isMounted = false; };
    } else {
      setAsyncComplaint(null);
    }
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
          Enter your reference ID to query the status in the municipal database.
        </p>
      </div>

      {/* Tracker Search Bar */}
      <div className="max-w-xl mx-auto space-y-3">
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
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

        {/* Real Complaint Chips (Only if complaints exist) */}
        {complaints.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
            <span className="text-slate-400 text-xs">Recent complaints:</span>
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
      ) : activeComplaint ? (
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-6 shadow-md">
          
          {/* Card Top Information */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl font-black font-mono text-white">{activeComplaint.id}</span>
                <StatusBadge status={activeComplaint.status} size="sm" />
              </div>
              <h2 className="text-lg font-bold text-slate-100">{activeComplaint.title}</h2>
              <div className="text-xs text-slate-400 flex items-center gap-2">
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{activeComplaint.location}</span>
                </span>
                <span>•</span>
                <span>{new Date(activeComplaint.createdAt).toLocaleDateString()}</span>
              </div>
            </div>

            <Link
              to={`/complaints/${activeComplaint.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors self-start sm:self-auto"
            >
              <span>View Full Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Timeline */}
          <div className="space-y-4 pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Resolution Progress
            </h3>
            <StatusTimeline currentStatus={activeComplaint.status} />
          </div>

          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              This grievance is logged in MongoDB. Status updates reflect actual municipal department verification and dispatch progress.
            </p>
          </div>

        </div>
      ) : searchedId ? (
        <div className="p-10 text-center rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3 max-w-md mx-auto">
          <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
          <h3 className="text-base font-bold text-white">No complaint found for "{searchedId}"</h3>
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
