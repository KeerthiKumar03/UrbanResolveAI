import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  RefreshCw,
  Tag,
  Calendar,
  MapPin,
  Compass,
  Building2,
  UserCheck,
  ImageOff,
  AlertCircle,
  CheckCircle2,
  XCircle,
  SlidersHorizontal,
  ClipboardCheck,
  Activity,
  UserPlus
} from 'lucide-react';
import { CIVIC_CATEGORIES } from '../services/mockData';
import {
  fetchAdminComplaintById,
  fetchAdminOfficers,
  assignComplaintAdmin,
  updateComplaintPriorityAdmin,
  updateComplaintStatusAdmin,
  validateAssignmentForm,
  validatePriorityForm,
  validateAdminStatusForm,
  getAllowedNextStatusesForAdmin,
  ADMIN_ALLOWED_PRIORITIES,
  MUNICIPAL_DEPARTMENTS
} from '../services/adminService';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';
import StatusTimeline from '../components/StatusTimeline';
import { resolveImageUrl, formatLocationSourceLabel } from '../utils/mediaUrl';

function getCategoryLabel(categoryId) {
  if (!categoryId) return 'Civic Issue';
  const match = CIVIC_CATEGORIES.find((cat) => cat.id === categoryId);
  return match ? match.name : categoryId;
}

export default function AdminComplaintDetailsPage() {
  const { id } = useParams();

  const [complaint, setComplaint] = useState(null);
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [imageError, setImageError] = useState(false);

  // Assignment form state
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [customDepartment, setCustomDepartment] = useState('');
  const [selectedOfficerId, setSelectedOfficerId] = useState('');
  const [assignRemarks, setAssignRemarks] = useState('');
  const [assignConfirming, setAssignConfirming] = useState(false);
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignError, setAssignError] = useState('');
  const [assignSuccess, setAssignSuccess] = useState('');

  // Priority form state
  const [selectedPriority, setSelectedPriority] = useState('Medium');
  const [priorityRemarks, setPriorityRemarks] = useState('');
  const [priorityConfirming, setPriorityConfirming] = useState(false);
  const [prioritySubmitting, setPrioritySubmitting] = useState(false);
  const [priorityError, setPriorityError] = useState('');
  const [prioritySuccess, setPrioritySuccess] = useState('');

  // Status form state
  const [selectedStatus, setSelectedStatus] = useState('');
  const [statusRemarks, setStatusRemarks] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [adminOverrideAssignment, setAdminOverrideAssignment] = useState(false);
  const [statusConfirming, setStatusConfirming] = useState(false);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusSuccess, setStatusSuccess] = useState('');

  const allDepartments = useMemo(() => {
    const set = new Set(MUNICIPAL_DEPARTMENTS);
    for (const o of officers) {
      if (o.department && o.department.trim()) set.add(o.department.trim());
    }
    if (complaint?.assignedDepartment && complaint.assignedDepartment.trim()) {
      set.add(complaint.assignedDepartment.trim());
    }
    return Array.from(set).sort();
  }, [officers, complaint]);

  const syncFormsFromComplaint = useCallback((c) => {
    if (!c) return;
    setSelectedDepartment(c.assignedDepartment || '');
    setSelectedOfficerId(c.assignedOfficer?.id || '');
    setSelectedPriority(c.priority || 'Medium');
    const nextAllowed = getAllowedNextStatusesForAdmin(c.status);
    setSelectedStatus(nextAllowed[0] || '');
  }, []);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError('');
    setImageError(false);

    try {
      const [compData, officersData] = await Promise.all([
        fetchAdminComplaintById(id),
        fetchAdminOfficers()
      ]);
      setComplaint(compData);
      setOfficers(officersData);
      syncFormsFromComplaint(compData);
    } catch (err) {
      setComplaint(null);
      setLoadError(err.message || `Failed to load complaint '${id}'.`);
    } finally {
      setLoading(false);
    }
  }, [id, syncFormsFromComplaint]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const effectiveDepartment =
    selectedDepartment === '__custom__' ? customDepartment : selectedDepartment;

  // Assignment handlers
  const handleOfficerSelect = (newOfficerId) => {
    setSelectedOfficerId(newOfficerId);
    setAssignConfirming(false);
    setAssignError('');
    const matched = officers.find((o) => (o.id || o._id) === newOfficerId);
    if (matched?.department && !effectiveDepartment.trim()) {
      setSelectedDepartment(matched.department);
    }
  };

  const handleAssignSubmit = (e) => {
    e.preventDefault();
    setAssignError('');
    setAssignSuccess('');

    const check = validateAssignmentForm({
      officerId: selectedOfficerId,
      department: effectiveDepartment,
      officers
    });
    if (!check.valid) {
      setAssignError(check.message);
      setAssignConfirming(false);
      return;
    }
    setAssignConfirming(true);
  };

  const handleConfirmAssign = async () => {
    setAssignError('');
    setAssignSuccess('');
    const check = validateAssignmentForm({
      officerId: selectedOfficerId,
      department: effectiveDepartment,
      officers
    });
    if (!check.valid) {
      setAssignError(check.message);
      setAssignConfirming(false);
      return;
    }

    setAssignSubmitting(true);
    try {
      const res = await assignComplaintAdmin(complaint.complaintId || id, {
        officerId: selectedOfficerId,
        department: check.department,
        remarks: assignRemarks
      });
      const refreshed = await fetchAdminComplaintById(complaint.complaintId || id);
      setComplaint(refreshed);
      syncFormsFromComplaint(refreshed);
      setAssignRemarks('');
      setCustomDepartment('');
      setAssignConfirming(false);
      setAssignSuccess(res.message || 'Complaint assigned successfully.');
    } catch (err) {
      setAssignConfirming(false);
      setAssignError(err.message || 'Failed to assign complaint.');
    } finally {
      setAssignSubmitting(false);
    }
  };

  // Priority handlers
  const handlePrioritySubmit = (e) => {
    e.preventDefault();
    setPriorityError('');
    setPrioritySuccess('');
    const check = validatePriorityForm({ priority: selectedPriority });
    if (!check.valid) {
      setPriorityError(check.message);
      setPriorityConfirming(false);
      return;
    }
    setPriorityConfirming(true);
  };

  const handleConfirmPriority = async () => {
    setPriorityError('');
    setPrioritySuccess('');
    setPrioritySubmitting(true);
    try {
      const res = await updateComplaintPriorityAdmin(complaint.complaintId || id, {
        priority: selectedPriority,
        remarks: priorityRemarks
      });
      const refreshed = await fetchAdminComplaintById(complaint.complaintId || id);
      setComplaint(refreshed);
      syncFormsFromComplaint(refreshed);
      setPriorityRemarks('');
      setPriorityConfirming(false);
      setPrioritySuccess(res.message || 'Priority updated successfully.');
    } catch (err) {
      setPriorityConfirming(false);
      setPriorityError(err.message || 'Failed to update priority.');
    } finally {
      setPrioritySubmitting(false);
    }
  };

  // Status handlers
  const handleStatusSubmit = (e) => {
    e.preventDefault();
    setStatusError('');
    setStatusSuccess('');

    const check = validateAdminStatusForm({
      complaint,
      nextStatus: selectedStatus,
      remarks: statusRemarks,
      resolutionNotes,
      adminOverrideAssignment
    });
    if (!check.valid) {
      setStatusError(check.message);
      setStatusConfirming(false);
      return;
    }
    setStatusConfirming(true);
  };

  const handleConfirmStatus = async () => {
    setStatusError('');
    setStatusSuccess('');
    setStatusSubmitting(true);
    try {
      const res = await updateComplaintStatusAdmin(complaint.complaintId || id, {
        status: selectedStatus,
        remarks: statusRemarks,
        resolutionNotes,
        adminOverrideAssignment
      });
      const refreshed = await fetchAdminComplaintById(complaint.complaintId || id);
      setComplaint(refreshed);
      syncFormsFromComplaint(refreshed);
      setStatusRemarks('');
      setResolutionNotes('');
      setAdminOverrideAssignment(false);
      setStatusConfirming(false);
      setStatusSuccess(res.message || 'Status updated successfully.');
    } catch (err) {
      setStatusConfirming(false);
      setStatusError(err.message || 'Failed to update status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-10 h-10 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
        <p className="text-xs text-slate-400">Loading complaint record...</p>
      </div>
    );
  }

  if (!complaint) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-amber-400 mx-auto" />
        <h1 className="text-2xl font-bold text-white">Unable to Load Complaint</h1>
        <p className="text-sm text-slate-400">{loadError || `Complaint '${id}' was not found.`}</p>
        <div className="flex items-center justify-center gap-3">
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Admin Dashboard</span>
          </Link>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  const hasCoordinates =
    complaint.coordinates &&
    typeof complaint.coordinates.lat === 'number' &&
    typeof complaint.coordinates.lng === 'number';
  const safeImageUrl = resolveImageUrl(complaint.imageUrl);
  const locationSourceLabel = formatLocationSourceLabel(complaint.locationSource);
  const allowedNextStatuses = getAllowedNextStatusesForAdmin(complaint.status);
  const isTerminal = allowedNextStatuses.length === 0;
  const activityList = Array.isArray(complaint.activityHistory) ? [...complaint.activityHistory].reverse() : [];

  const officersInSelectedDept = effectiveDepartment.trim()
    ? officers.filter((o) => (o.department || '').trim() === effectiveDepartment.trim())
    : [];
  const otherOfficers = effectiveDepartment.trim()
    ? officers.filter((o) => (o.department || '').trim() !== effectiveDepartment.trim())
    : officers;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Admin Dashboard</span>
        </Link>

        <button
          type="button"
          onClick={loadData}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-slate-300">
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
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Department</span>
              <span className="font-semibold text-emerald-300">
                {complaint.assignedDepartment || 'Unassigned'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center gap-2.5">
            <UserCheck className="w-4 h-4 text-sky-400 flex-shrink-0" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Assigned Officer</span>
              <span className="font-semibold text-slate-200">
                {complaint.assignedOfficer?.name
                  ? `${complaint.assignedOfficer.name}${complaint.assignedOfficer.email ? ` (${complaint.assignedOfficer.email})` : ''}`
                  : 'Unassigned'}
              </span>
              {complaint.assignedAt && (
                <span className="text-[10px] text-slate-500 block">
                  Assigned {new Date(complaint.assignedAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center gap-2.5 sm:col-span-2">
            <Compass className="w-4 h-4 text-cyan-400 flex-shrink-0" />
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                Location &amp; Coordinates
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

        {/* Rejection & Resolution Banners */}
        {complaint.status === 'Rejected' && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                Rejection Reason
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
                Resolution Notes
              </h2>
              <p className="text-xs text-emerald-100 leading-relaxed">
                {complaint.resolutionNotes || 'No resolution notes recorded.'}
              </p>
              {complaint.resolvedAt && (
                <p className="text-[11px] text-emerald-300/80">
                  Resolved on {new Date(complaint.resolvedAt).toLocaleString()}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Content + Admin Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Evidence & Histories */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-white">Issue Description</h2>
            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
              {complaint.description || 'No additional details provided.'}
            </p>
          </div>

          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-white">Photo Evidence</h2>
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
                    : 'No photo attached'}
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

          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <span>Administrative Activity History</span>
            </h2>
            {activityList.length === 0 ? (
              <p className="text-xs text-slate-500">
                No assignment or priority changes recorded yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {activityList.map((act, idx) => (
                  <li
                    key={`${act.action}-${act.timestamp || idx}-${idx}`}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-cyan-300">
                        {act.action}
                      </span>
                      {act.timestamp && (
                        <span className="text-[11px] text-slate-500 font-mono">
                          {new Date(act.timestamp).toLocaleString()}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-200">{act.details}</p>
                    <p className="text-[11px] text-slate-500">
                      Performed by: {act.performedByName || 'Admin'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right: Admin Operations */}
        <div className="lg:col-span-5 space-y-6">
          {/* 1. Assignment Panel */}
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">
                    {complaint.assignedOfficer ? 'Reassign Officer & Department' : 'Assign Officer & Department'}
                  </h2>
                  <p className="text-[11px] text-slate-400">Route complaint to a department officer</p>
                </div>
              </div>
              <Link
                to="/admin/officers"
                className="text-[11px] text-emerald-400 hover:underline whitespace-nowrap"
              >
                + Add Officer
              </Link>
            </div>

            {assignSuccess && (
              <div role="status" className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>{assignSuccess}</span>
              </div>
            )}
            {assignError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                <span>{assignError}</span>
              </div>
            )}

            {isTerminal ? (
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400">
                Assignment changes are disabled because this complaint is in terminal status{' '}
                <strong className="text-white">{complaint.status}</strong>.
              </div>
            ) : (
            <form onSubmit={handleAssignSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <label htmlFor="assign-department" className="text-xs font-semibold text-slate-300 block">
                  Department *
                </label>
                <select
                  id="assign-department"
                  value={selectedDepartment}
                  onChange={(e) => {
                    setSelectedDepartment(e.target.value);
                    setAssignConfirming(false);
                    setAssignError('');
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Select department...</option>
                  {allDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                  <option value="__custom__">Other / Custom Department...</option>
                </select>
                {selectedDepartment === '__custom__' && (
                  <input
                    type="text"
                    aria-label="Custom department name"
                    value={customDepartment}
                    onChange={(e) => {
                      setCustomDepartment(e.target.value);
                      setAssignConfirming(false);
                    }}
                    placeholder="Enter department name"
                    className="w-full px-3.5 py-2.5 mt-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="assign-officer" className="text-xs font-semibold text-slate-300 block">
                  Officer *
                </label>
                <select
                  id="assign-officer"
                  value={selectedOfficerId}
                  onChange={(e) => handleOfficerSelect(e.target.value)}
                  disabled={officers.length === 0}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">
                    {officers.length === 0 ? 'No officers available — add one first' : 'Select officer...'}
                  </option>
                  {officersInSelectedDept.length > 0 && (
                    <optgroup label={`In ${effectiveDepartment}`}>
                      {officersInSelectedDept.map((o) => (
                        <option
                          key={o.id || o._id}
                          value={o.id || o._id}
                          disabled={o.isActive === false}
                        >
                          {o.name} ({o.department || 'No dept'})
                          {typeof o.activeWorkload === 'number'
                            ? ` [${o.activeWorkload}/${o.maxActiveWorkload ?? 10}]`
                            : ''}
                          {o.isActive === false ? ' (Inactive)' : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherOfficers.length > 0 && (
                    <optgroup label={officersInSelectedDept.length > 0 ? 'Other Departments' : 'Verified Officers'}>
                      {otherOfficers.map((o) => (
                        <option
                          key={o.id || o._id}
                          value={o.id || o._id}
                          disabled={o.isActive === false}
                        >
                          {o.name} ({o.department || 'No dept'})
                          {typeof o.activeWorkload === 'number'
                            ? ` [${o.activeWorkload}/${o.maxActiveWorkload ?? 10}]`
                            : ''}
                          {o.isActive === false ? ' (Inactive)' : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="assign-remarks" className="text-xs font-semibold text-slate-300 block">
                  Assignment Notes (Optional)
                </label>
                <input
                  id="assign-remarks"
                  type="text"
                  maxLength={300}
                  value={assignRemarks}
                  onChange={(e) => {
                    setAssignRemarks(e.target.value);
                    setAssignConfirming(false);
                  }}
                  placeholder="e.g. Dispatching field crew for inspection"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {!assignConfirming ? (
                <button
                  type="submit"
                  disabled={assignSubmitting || officers.length === 0}
                  className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  {complaint.assignedOfficer ? 'Review Reassignment' : 'Review Assignment'}
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-2.5">
                  <p className="text-xs text-slate-200">
                    Confirm assigning this complaint to{' '}
                    <strong className="text-emerald-300">
                      {officers.find((o) => (o.id || o._id) === selectedOfficerId)?.name}
                    </strong>{' '}
                    in <strong className="text-white">{effectiveDepartment}</strong>?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmAssign}
                      disabled={assignSubmitting}
                      className="flex-1 py-2 rounded-lg font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-60"
                    >
                      {assignSubmitting ? 'Assigning...' : 'Confirm Assignment'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignConfirming(false)}
                      disabled={assignSubmitting}
                      className="px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </form>
            )}
          </div>

          {/* 2. Priority Management Panel */}
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Priority Management</h2>
                <p className="text-[11px] text-slate-400">Adjust urgency level for triage</p>
              </div>
            </div>

            {prioritySuccess && (
              <div role="status" className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>{prioritySuccess}</span>
              </div>
            )}
            {priorityError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                <span>{priorityError}</span>
              </div>
            )}

            {isTerminal ? (
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400">
                Priority changes are disabled because this complaint is in terminal status{' '}
                <strong className="text-white">{complaint.status}</strong>.
              </div>
            ) : (
            <form onSubmit={handlePrioritySubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <label htmlFor="admin-priority" className="text-xs font-semibold text-slate-300 block">
                  Priority Level
                </label>
                <select
                  id="admin-priority"
                  value={selectedPriority}
                  onChange={(e) => {
                    setSelectedPriority(e.target.value);
                    setPriorityConfirming(false);
                    setPriorityError('');
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {ADMIN_ALLOWED_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="priority-remarks" className="text-xs font-semibold text-slate-300 block">
                  Reason (Optional)
                </label>
                <input
                  id="priority-remarks"
                  type="text"
                  maxLength={300}
                  value={priorityRemarks}
                  onChange={(e) => {
                    setPriorityRemarks(e.target.value);
                    setPriorityConfirming(false);
                  }}
                  placeholder="e.g. High-traffic arterial hazard"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {!priorityConfirming ? (
                <button
                  type="submit"
                  disabled={prioritySubmitting}
                  className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  Review Priority Change
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-2.5">
                  <p className="text-xs text-slate-200">
                    Confirm changing priority from <strong>{complaint.priority}</strong> to{' '}
                    <strong className="text-amber-300">{selectedPriority}</strong>?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmPriority}
                      disabled={prioritySubmitting}
                      className="flex-1 py-2 rounded-lg font-bold text-xs bg-amber-600 hover:bg-amber-500 text-white cursor-pointer disabled:opacity-60"
                    >
                      {prioritySubmitting ? 'Updating...' : 'Confirm Priority'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPriorityConfirming(false)}
                      disabled={prioritySubmitting}
                      className="px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </form>
            )}
          </div>

          {/* 3. Admin Status Update Panel */}
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-400">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Administrative Status Control</h2>
                <p className="text-[11px] text-slate-400">Transition lifecycle state or reject report</p>
              </div>
            </div>

            {statusSuccess && (
              <div role="status" className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>{statusSuccess}</span>
              </div>
            )}
            {statusError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                <span>{statusError}</span>
              </div>
            )}

            {isTerminal ? (
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400">
                Complaint is in terminal status <strong className="text-white">{complaint.status}</strong>.
              </div>
            ) : (
              <form onSubmit={handleStatusSubmit} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="admin-next-status" className="text-xs font-semibold text-slate-300 block">
                    Next Valid Status
                  </label>
                  <select
                    id="admin-next-status"
                    value={selectedStatus}
                    onChange={(e) => {
                      setSelectedStatus(e.target.value);
                      setStatusConfirming(false);
                      setStatusError('');
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    {allowedNextStatuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                {!complaint.assignedOfficer && !complaint.assignedDepartment && (selectedStatus === 'In Progress' || selectedStatus === 'Resolved') && (
                  <label className="flex items-start gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adminOverrideAssignment}
                      onChange={(e) => setAdminOverrideAssignment(e.target.checked)}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>Override assignment requirement for this administrative transition</span>
                  </label>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="admin-status-remarks" className="text-xs font-semibold text-slate-300 block">
                    {selectedStatus === 'Rejected' ? 'Rejection Remarks *' : 'Remarks (Optional)'}
                  </label>
                  <textarea
                    id="admin-status-remarks"
                    rows={2}
                    maxLength={500}
                    required={selectedStatus === 'Rejected'}
                    value={statusRemarks}
                    onChange={(e) => {
                      setStatusRemarks(e.target.value);
                      setStatusConfirming(false);
                    }}
                    placeholder={
                      selectedStatus === 'Rejected'
                        ? 'Required explanation for rejecting this complaint...'
                        : 'Optional status update notes...'
                    }
                    className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                {selectedStatus === 'Resolved' && (
                  <div className="space-y-1.5">
                    <label htmlFor="admin-resolution-notes" className="text-xs font-semibold text-slate-300 block">
                      Resolution Notes (Optional)
                    </label>
                    <textarea
                      id="admin-resolution-notes"
                      rows={2}
                      maxLength={1000}
                      value={resolutionNotes}
                      onChange={(e) => {
                        setResolutionNotes(e.target.value);
                        setStatusConfirming(false);
                      }}
                      placeholder="Summary of resolution work completed..."
                      className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none"
                    />
                  </div>
                )}

                {!statusConfirming ? (
                  <button
                    type="submit"
                    disabled={statusSubmitting}
                    className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs text-white transition-colors cursor-pointer ${
                      selectedStatus === 'Rejected'
                        ? 'bg-rose-600 hover:bg-rose-500'
                        : 'bg-sky-600 hover:bg-sky-500'
                    }`}
                  >
                    Review Status Update
                  </button>
                ) : (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-2.5">
                    <p className="text-xs text-slate-200">
                      Confirm changing status from <strong>{complaint.status}</strong> to{' '}
                      <strong className={selectedStatus === 'Rejected' ? 'text-rose-300' : 'text-sky-300'}>
                        {selectedStatus}
                      </strong>
                      ?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmStatus}
                        disabled={statusSubmitting}
                        className={`flex-1 py-2 rounded-lg font-bold text-xs text-white cursor-pointer disabled:opacity-60 ${
                          selectedStatus === 'Rejected'
                            ? 'bg-rose-600 hover:bg-rose-500'
                            : 'bg-sky-600 hover:bg-sky-500'
                        }`}
                      >
                        {statusSubmitting ? 'Updating...' : 'Confirm Status'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusConfirming(false)}
                        disabled={statusSubmitting}
                        className="px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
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
