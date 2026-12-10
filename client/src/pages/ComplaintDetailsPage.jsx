
import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  Calendar,
  AlertCircle,
  ShieldAlert,
  Building2,
  Tag,
  XCircle,
  CheckCircle2,
  ImageOff
} from 'lucide-react';
import { useComplaints } from '../context/ComplaintContext';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import StatusTimeline from '../components/StatusTimeline';
import AiAnalysisCard from '../components/AiAnalysisCard';
import { resolveImageUrl, formatLocationSourceLabel } from '../utils/mediaUrl';

export default function ComplaintDetailsPage() {
  const { id } = useParams();
  const { getComplaintById, fetchComplaintById } = useComplaints();

  const [complaint, setComplaint] = useState(() => getComplaintById(id));
  const [loading, setLoading] = useState(!getComplaintById(id));
  const [errorMessage, setErrorMessage] = useState('');
  const [isForbidden, setIsForbidden] = useState(false);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const cached = getComplaintById(id);
    if (cached) {
      setComplaint(cached);
    }
    setImageError(false);

    if (!id) {
      setLoading(false);
      return () => {
        isMounted = false;
      };
    }

    if (!cached) {
      setLoading(true);
    }

    fetchComplaintById(id)
      .then((data) => {
        if (!isMounted) return;
        if (data) {
          setComplaint(data);
          setErrorMessage('');
          setIsForbidden(false);
        } else {
          setComplaint(null);
          setErrorMessage('Complaint not found.');
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = err.message || '';
        if (
          err.status === 403 ||
          msg.includes('403') ||
          msg.toLowerCase().includes('permission') ||
          msg.toLowerCase().includes('denied')
        ) {
          setComplaint(null);
          setIsForbidden(true);
          setErrorMessage('You do not have permission to access private details of this complaint.');
        } else if (!cached) {
          setErrorMessage(msg || `We couldn't retrieve complaint ${id}.`);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [id, fetchComplaintById]);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-10 h-10 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
        <p className="text-xs text-slate-400">Loading complaint details...</p>
      </div>
    );
  }

  if (isForbidden) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold text-white">Access Restricted</h2>
          <p className="text-xs text-slate-300 leading-relaxed">{errorMessage}</p>
        </div>
        <div className="pt-2">
          <Link
            to="/complaints"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to My Complaints</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!complaint) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-amber-400 mx-auto" />
        <h2 className="text-2xl font-bold text-white">Complaint Not Found</h2>
        <p className="text-sm text-slate-400">
          {errorMessage || (
            <>
              We couldn&apos;t find a complaint with ID{' '}
              <code className="text-emerald-400 font-mono">{id}</code> in your account.
            </>
          )}
        </p>
        <Link
          to="/complaints"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-500 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to My Complaints</span>
        </Link>
      </div>
    );
  }

  const submittedDate = complaint.createdAt
    ? new Date(complaint.createdAt).toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
    : 'Not recorded';

  const resolvedDate = complaint.resolvedAt
    ? new Date(complaint.resolvedAt).toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
    : null;

  const safeImageUrl = resolveImageUrl(complaint.imageUrl);
  const locationSourceLabel = formatLocationSourceLabel(complaint.locationSource);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Back button */}
      <div className="flex items-center justify-between">
        <Link
          to="/complaints"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to My Complaints</span>
        </Link>
      </div>

      {/* Main Complaint Header */}
      <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-6 shadow-sm">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-2xl font-extrabold text-white">
              {complaint.complaintId || complaint.id}
            </span>
            <StatusBadge status={complaint.status} size="sm" />
            <PriorityBadge priority={complaint.priority} size="sm" />
          </div>

          <h1 className="text-xl sm:text-2xl font-bold text-white">{complaint.title}</h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-slate-500" />
              <span>{complaint.categoryName || complaint.category}</span>
            </span>
            <span>•</span>
            <span className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-slate-500" />
              <span>{complaint.location}</span>
              {locationSourceLabel && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {locationSourceLabel}
                </span>
              )}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-slate-500" />
              <span>Submitted {submittedDate}</span>
            </span>
          </div>

          {complaint.assignedDepartment && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 font-medium">
              <Building2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>Assigned Department: {complaint.assignedDepartment}</span>
            </div>
          )}
        </div>

        {/* Rejection Reason Banner */}
        {complaint.status === 'Rejected' && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                Complaint Rejected
              </h2>
              <p className="text-xs text-rose-100 leading-relaxed">
                {complaint.rejectionReason || 'No rejection explanation was provided.'}
              </p>
            </div>
          </div>
        )}

        {/* Resolution Notes Banner */}
        {complaint.status === 'Resolved' && (complaint.resolutionNotes || resolvedDate) && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Resolution Summary
              </h2>
              {complaint.resolutionNotes && (
                <p className="text-xs text-emerald-100 leading-relaxed">
                  {complaint.resolutionNotes}
                </p>
              )}
              {resolvedDate && (
                <p className="text-[11px] text-emerald-300/80">
                  Resolved on {resolvedDate}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Status Timeline */}
        <div className="pt-4 border-t border-slate-800 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Status History &amp; Updates
          </h3>
          <StatusTimeline
            currentStatus={complaint.status}
            statusHistory={complaint.statusHistory}
            createdAt={complaint.createdAt}
          />
        </div>
      </div>

      {/* Photo & Description Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Attached Photo */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-white">Photo Evidence</h3>
          {safeImageUrl && !imageError ? (
            <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
              <img
                src={safeImageUrl}
                alt={complaint.title}
                className="w-full h-56 object-cover"
                onError={() => setImageError(true)}
              />
            </div>
          ) : (
            <div className="h-48 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 px-4 text-center">
              <ImageOff className="w-5 h-5 text-slate-600" />
              <span>
                {imageError || complaint.imageUrl
                  ? 'Photo unavailable or could not be loaded.'
                  : 'No photo attached'}
              </span>
            </div>
          )}
        </div>

        {/* Right: Description & AI Module Notice */}
        <div className="space-y-6">
          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white">Problem Description</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {complaint.description || 'No additional details provided by citizen.'}
            </p>
          </div>

          <AiAnalysisCard aiData={complaint.aiAnalysis} />
        </div>
      </div>
    </div>
  );
}
