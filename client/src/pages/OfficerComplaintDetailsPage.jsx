import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  Calendar,
  Building2,
  Tag,
  UserCheck,
  Compass,
  ImageOff,
  AlertCircle,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ClipboardCheck
} from 'lucide-react';
import { CIVIC_CATEGORIES } from '../services/mockData';
import {
  fetchOfficerComplaintById,
  updateOfficerComplaintStatus,
  getAllowedNextStatusesForOfficer,
  validateOfficerStatusForm,
  hasAssignmentPrerequisite
} from '../services/officerService';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import StatusTimeline from '../components/StatusTimeline';
import { resolveImageUrl, formatLocationSourceLabel } from '../utils/mediaUrl';

function getCategoryLabel(categoryId) {
  if (!categoryId) return 'Civic Issue';
  const match = CIVIC_CATEGORIES.find((cat) => cat.id === categoryId);
  return match ? match.name : categoryId;
}

export default function OfficerComplaintDetailsPage() {
  const { id } = useParams();

  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [isForbidden, setIsForbidden] = useState(false);
  const [imageError, setImageError] = useState(false);

  // Status update form state
  const [selectedStatus, setSelectedStatus] = useState('');
  const [remarks, setRemarks] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadComplaint = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setIsForbidden(false);
    setImageError(false);

    try {
      const data = await fetchOfficerComplaintById(id);
      setComplaint(data);
      const allowed = getAllowedNextStatusesForOfficer(data?.status);
      setSelectedStatus((prev) => (allowed.includes(prev) ? prev : allowed[0] || ''));
    } catch (err) {
      setComplaint(null);
      if (err.status === 403 || (err.message || '').toLowerCase().includes('permission')) {
        setIsForbidden(true);
        setErrorMessage('You do not have permission to view or manage this complaint. Officers can only access complaints assigned to their account.');
      } else {
        setErrorMessage(err.message || `Unable to retrieve complaint ${id}.`);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadComplaint();
  }, [loadComplaint]);

  const handleRequestSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const check = validateOfficerStatusForm({
      complaint,
      nextStatus: selectedStatus,
      remarks,
      resolutionNotes
    });

    if (!check.valid) {
      setFormError(check.message);
      setConfirming(false);
      return;
    }

    setConfirming(true);
  };

  const handleConfirmUpdate = async () => {
    setFormError('');
    setFormSuccess('');

    const check = validateOfficerStatusForm({
      complaint,
      nextStatus: selectedStatus,
      remarks,
      resolutionNotes
    });

    if (!check.valid) {
      setFormError(check.message);
      setConfirming(false);
      return;
    }

    setSubmitting(true);
    try {
      const response = await updateOfficerComplaintStatus(complaint.complaintId || id, {
        status: selectedStatus,
        remarks,
        resolutionNotes
      });

      // Re-fetch authoritative state from backend after update
      const refreshed = await fetchOfficerComplaintById(complaint.complaintId || id);
      setComplaint(refreshed);

      const nextAllowed = getAllowedNextStatusesForOfficer(refreshed?.status);
      setSelectedStatus(nextAllowed[0] || '');
      setRemarks('');
      setResolutionNotes('');
      setConfirming(false);
      setFormSuccess(response.message || `Status updated to '${refreshed?.status}'.`);
    } catch (err) {
      setConfirming(false);
      setFormError(err.message || 'Failed to update complaint status.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-10 h-10 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
        <p className="text-xs text-slate-400">Loading assigned complaint details...</p>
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
          <h1 className="text-2xl font-bold text-white">Access Restricted</h1>
          <p className="text-xs text-slate-300 leading-relaxed">{errorMessage}</p>
        </div>
        <Link
          to="/officer"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Officer Dashboard</span>
        </Link>
      </div>
    );
  }

  if (!complaint) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-amber-400 mx-auto" />
        <h1 className="text-2xl font-bold text-white">Complaint Not Found</h1>
        <p className="text-sm text-slate-400">
          {errorMessage || `We couldn't find complaint '${id}'.`}
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link
            to="/officer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Officer Dashboard</span>
          </Link>
          <button
            type="button"
            onClick={loadComplaint}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  const allowedNextStatuses = getAllowedNextStatusesForOfficer(complaint.status);
  const isTerminal = allowedNextStatuses.length === 0;
  const hasCoordinates =
    complaint.coordinates &&
    typeof complaint.coordinates.lat === 'number' &&
    typeof complaint.coordinates.lng === 'number';
  const assignmentReady = hasAssignmentPrerequisite(complaint);
  const safeImageUrl = resolveImageUrl(complaint.imageUrl);
  const locationSourceLabel = formatLocationSourceLabel(complaint.locationSource);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/officer"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Officer Dashboard</span>
        </Link>

        <button
          type="button"
          onClick={loadComplaint}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Main Header Card */}
      <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-2xl font-extrabold text-white">
            {complaint.complaintId || complaint.id}
          </span>
          <StatusBadge status={complaint.status} size="sm" />
          <PriorityBadge priority={complaint.priority} size="sm" />
        </div>

        <h1 className="text-xl sm:text-2xl font-bold text-white">{complaint.title}</h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-slate-300 pt-1">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center gap-2.5">
            <Tag className="w-4 h-4 text-slate-500 flex-shrink-0" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Category</span>
              <span className="font-semibold text-slate-200">{getCategoryLabel(complaint.category)}</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-slate-500 flex-shrink-0" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Submitted</span>
              <span className="font-semibold text-slate-200">
                {complaint.createdAt ? new Date(complaint.createdAt).toLocaleString() : 'Not recorded'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Assigned Department</span>
              <span className="font-semibold text-emerald-300">
                {complaint.assignedDepartment || 'Not specified'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center gap-2.5">
            <UserCheck className="w-4 h-4 text-sky-400 flex-shrink-0" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Assigned Officer</span>
              <span className="font-semibold text-slate-200">
                {complaint.assignedOfficer?.name || 'Assigned to your account'}
                {complaint.assignedAt
                  ? ` (${new Date(complaint.assignedAt).toLocaleDateString()})`
                  : ''}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center gap-2.5 sm:col-span-2">
            <Compass className="w-4 h-4 text-cyan-400 flex-shrink-0" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                Location &amp; GPS Coordinates
              </span>
              <span className="font-semibold text-slate-200 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{complaint.location}</span>
                </span>
                <span className="text-slate-500">•</span>
                <span className="font-mono text-[11px] text-cyan-300">
                  {hasCoordinates
                    ? `${complaint.coordinates.lat.toFixed(6)}, ${complaint.coordinates.lng.toFixed(6)}`
                    : 'Coordinates not provided'}
                </span>
                {locationSourceLabel && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-medium">
                    {locationSourceLabel}
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Rejection / Resolution Banners */}
        {complaint.status === 'Rejected' && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                Complaint Rejected
              </h2>
              <p className="text-xs text-rose-100 leading-relaxed">
                {complaint.rejectionReason || 'No rejection reason recorded.'}
              </p>
            </div>
          </div>
        )}

        {complaint.status === 'Resolved' && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Complaint Resolved
              </h2>
              {complaint.resolutionNotes && (
                <p className="text-xs text-emerald-100 leading-relaxed">
                  {complaint.resolutionNotes}
                </p>
              )}
              {complaint.resolvedAt && (
                <p className="text-[11px] text-emerald-300/80">
                  Resolved on {new Date(complaint.resolvedAt).toLocaleString()}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Content Grid: Evidence + Description vs Status Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Description, Photo, Timeline */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-white">Issue Description</h2>
            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
              {complaint.description || 'No additional description provided.'}
            </p>
          </div>

          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-white">Submitted Photo Evidence</h2>
            {safeImageUrl && !imageError ? (
              <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
                <img
                  src={safeImageUrl}
                  alt={complaint.title}
                  className="w-full h-64 object-cover"
                  onError={() => setImageError(true)}
                />
              </div>
            ) : (
              <div className="h-44 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 px-4 text-center">
                <ImageOff className="w-5 h-5 text-slate-600" />
                <span>
                  {imageError || complaint.imageUrl
                    ? 'Photo unavailable or could not be loaded.'
                    : 'No photo attached to this complaint.'}
                </span>
              </div>
            )}
          </div>

          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-4">
            <h2 className="text-sm font-bold text-white">Status History</h2>
            <StatusTimeline
              currentStatus={complaint.status}
              statusHistory={complaint.statusHistory}
              createdAt={complaint.createdAt}
            />
          </div>
        </div>

        {/* Right Column: Lifecycle Status Update Panel */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-5 sticky top-24">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Update Complaint Status</h2>
                <p className="text-[11px] text-slate-400">
                  Validated against municipal lifecycle rules
                </p>
              </div>
            </div>

            {formSuccess && (
              <div
                role="status"
                className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>{formSuccess}</span>
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {isTerminal ? (
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 leading-relaxed">
                This complaint is in terminal status <strong className="text-white">{complaint.status}</strong>. No further status transitions are permitted.
              </div>
            ) : (
              <form onSubmit={handleRequestSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="officer-next-status" className="text-xs font-semibold text-slate-300 block">
                    Next Valid Status
                  </label>
                  <select
                    id="officer-next-status"
                    value={selectedStatus}
                    onChange={(e) => {
                      setSelectedStatus(e.target.value);
                      setConfirming(false);
                      setFormError('');
                    }}
                    disabled={submitting}
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    {allowedNextStatuses.map((next) => (
                      <option key={next} value={next}>
                        {next}
                      </option>
                    ))}
                  </select>
                </div>

                {!assignmentReady && (selectedStatus === 'In Progress' || selectedStatus === 'Resolved') && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                    An active assignment is required before transitioning to <strong>{selectedStatus}</strong>.
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="officer-remarks" className="text-xs font-semibold text-slate-300">
                      {selectedStatus === 'Rejected' ? 'Rejection Remarks *' : 'Officer Remarks (Optional)'}
                    </label>
                    <span className="text-[10px] text-slate-500">{remarks.length}/500</span>
                  </div>
                  <textarea
                    id="officer-remarks"
                    rows={3}
                    maxLength={500}
                    required={selectedStatus === 'Rejected'}
                    value={remarks}
                    onChange={(e) => {
                      setRemarks(e.target.value);
                      setConfirming(false);
                      setFormError('');
                    }}
                    disabled={submitting}
                    placeholder={
                      selectedStatus === 'Rejected'
                        ? 'Provide a clear explanation for rejecting this complaint...'
                        : 'Add inspection notes or progress remarks...'
                    }
                    className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                {selectedStatus === 'Resolved' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="officer-resolution-notes" className="text-xs font-semibold text-slate-300">
                        Resolution Notes *
                      </label>
                      <span className="text-[10px] text-slate-500">{resolutionNotes.length}/1000</span>
                    </div>
                    <textarea
                      id="officer-resolution-notes"
                      rows={3}
                      maxLength={1000}
                      required
                      value={resolutionNotes}
                      onChange={(e) => {
                        setResolutionNotes(e.target.value);
                        setConfirming(false);
                        setFormError('');
                      }}
                      disabled={submitting}
                      placeholder="Describe the completed field repair work..."
                      className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none"
                    />
                  </div>
                )}

                {!confirming ? (
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full py-3 px-4 rounded-xl font-bold text-xs text-white transition-all cursor-pointer ${
                      selectedStatus === 'Rejected'
                        ? 'bg-rose-600 hover:bg-rose-500'
                        : 'bg-emerald-600 hover:bg-emerald-500'
                    }`}
                  >
                    Review Status Update
                  </button>
                ) : (
                  <div className="p-4 rounded-2xl bg-slate-950 border border-amber-500/40 space-y-3">
                    <p className="text-xs text-slate-200 leading-relaxed">
                      Confirm transition from{' '}
                      <strong className="text-white">{complaint.status}</strong> to{' '}
                      <strong className={selectedStatus === 'Rejected' ? 'text-rose-300' : 'text-emerald-300'}>
                        {selectedStatus}
                      </strong>
                      ?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmUpdate}
                        disabled={submitting}
                        className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs text-white transition-colors cursor-pointer disabled:opacity-60 ${
                          selectedStatus === 'Rejected'
                            ? 'bg-rose-600 hover:bg-rose-500'
                            : 'bg-emerald-600 hover:bg-emerald-500'
                        }`}
                      >
                        {submitting ? 'Updating...' : 'Confirm Update'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(false)}
                        disabled={submitting}
                        className="py-2.5 px-3 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
