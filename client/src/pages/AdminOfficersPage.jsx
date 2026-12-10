import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserPlus,
  ArrowLeft,
  RefreshCw,
  Search,
  Building2,
  Mail,
  Calendar,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Inbox,
  Settings2,
  MapPin,
  Briefcase
} from 'lucide-react';
import { CIVIC_CATEGORIES } from '../services/mockData';
import {
  fetchAdminOfficers,
  createOfficerAccount,
  updateAdminOfficerProfile,
  validateCreateOfficerForm,
  validateOfficerOperationalForm,
  MUNICIPAL_DEPARTMENTS
} from '../services/adminService';

function getCategoryName(categoryId) {
  const match = CIVIC_CATEGORIES.find((c) => c.id === categoryId);
  return match ? match.name : categoryId;
}

export default function AdminOfficersPage() {
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'active' | 'inactive'

  // Create officer form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [selectedDeptOption, setSelectedDeptOption] = useState(MUNICIPAL_DEPARTMENTS[0] || '');
  const [customDepartment, setCustomDepartment] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [createSpecs, setCreateSpecs] = useState([]);
  const [createZonesText, setCreateZonesText] = useState('');
  const [createMaxWorkload, setCreateMaxWorkload] = useState(10);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // Inline officer operational settings state
  const [editingOfficerId, setEditingOfficerId] = useState(null);
  const [editDeptOption, setEditDeptOption] = useState('');
  const [editCustomDept, setEditCustomDept] = useState('');
  const [editSpecs, setEditSpecs] = useState([]);
  const [editZonesText, setEditZonesText] = useState('');
  const [editCenterLat, setEditCenterLat] = useState('');
  const [editCenterLng, setEditCenterLng] = useState('');
  const [editRadiusMeters, setEditRadiusMeters] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editIsAvailable, setEditIsAvailable] = useState(true);
  const [editMaxWorkload, setEditMaxWorkload] = useState(10);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [editSuccess, setEditSuccess] = useState('');

  const loadOfficers = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await fetchAdminOfficers();
      setOfficers(list);
    } catch (err) {
      setLoadError(err.message || 'Unable to retrieve officer accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOfficers();
  }, [loadOfficers]);

  const effectiveDepartment =
    selectedDeptOption === '__custom__' ? customDepartment : selectedDeptOption;

  const toggleCategoryInList = (setter, categoryId) => {
    setter((prev) =>
      prev.includes(categoryId) ? prev.filter((id) => id !== categoryId) : [...prev, categoryId]
    );
  };

  const handleCreateOfficer = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const validation = validateCreateOfficerForm({
      name,
      email,
      department: effectiveDepartment,
      password,
      maxActiveWorkload: createMaxWorkload
    });

    if (!validation.valid) {
      setFormError(validation.message);
      return;
    }

    const opValidation = validateOfficerOperationalForm({
      department: effectiveDepartment,
      specializations: createSpecs,
      zonesText: createZonesText,
      isActive: true,
      isAvailable: true,
      maxActiveWorkload: createMaxWorkload
    });

    if (!opValidation.valid) {
      setFormError(opValidation.message);
      return;
    }

    setSubmitting(true);
    try {
      const res = await createOfficerAccount({
        name,
        email,
        department: effectiveDepartment,
        password,
        specializations: opValidation.payload.specializations,
        jurisdiction: opValidation.payload.jurisdiction,
        maxActiveWorkload: opValidation.payload.maxActiveWorkload
      });

      setFormSuccess(res.message || `Officer account created for ${res.user?.name}.`);
      setName('');
      setEmail('');
      setCustomDepartment('');
      setPassword('');
      setShowPassword(false);
      setCreateSpecs([]);
      setCreateZonesText('');
      setCreateMaxWorkload(10);
      await loadOfficers();
    } catch (err) {
      setFormError(err.message || 'Failed to create officer account.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEditingOfficer = (officer) => {
    const id = officer.id || officer._id;
    if (editingOfficerId === id) {
      setEditingOfficerId(null);
      setEditError('');
      return;
    }

    const dept = officer.department || '';
    const isKnownDept = MUNICIPAL_DEPARTMENTS.includes(dept);
    setEditingOfficerId(id);
    setEditDeptOption(isKnownDept ? dept : dept ? '__custom__' : MUNICIPAL_DEPARTMENTS[0] || '');
    setEditCustomDept(isKnownDept ? '' : dept);
    setEditSpecs(Array.isArray(officer.specializations) ? [...officer.specializations] : []);
    setEditZonesText(
      Array.isArray(officer.jurisdiction?.zones) ? officer.jurisdiction.zones.join(', ') : ''
    );
    setEditCenterLat(
      typeof officer.jurisdiction?.center?.lat === 'number'
        ? String(officer.jurisdiction.center.lat)
        : ''
    );
    setEditCenterLng(
      typeof officer.jurisdiction?.center?.lng === 'number'
        ? String(officer.jurisdiction.center.lng)
        : ''
    );
    setEditRadiusMeters(
      typeof officer.jurisdiction?.radiusMeters === 'number'
        ? String(officer.jurisdiction.radiusMeters)
        : ''
    );
    setEditIsActive(officer.isActive !== false);
    setEditIsAvailable(officer.isAvailable !== false);
    setEditMaxWorkload(officer.maxActiveWorkload ?? 10);
    setEditError('');
    setEditSuccess('');
  };

  const handleSaveOfficerSettings = async (e) => {
    e.preventDefault();
    if (!editingOfficerId) return;

    setEditError('');
    setEditSuccess('');

    const targetDepartment =
      editDeptOption === '__custom__' ? editCustomDept : editDeptOption;

    const check = validateOfficerOperationalForm({
      department: targetDepartment,
      specializations: editSpecs,
      zonesText: editZonesText,
      centerLat: editCenterLat,
      centerLng: editCenterLng,
      radiusMeters: editRadiusMeters,
      isActive: editIsActive,
      isAvailable: editIsAvailable,
      maxActiveWorkload: editMaxWorkload
    });

    if (!check.valid) {
      setEditError(check.message);
      return;
    }

    setEditSaving(true);
    try {
      const res = await updateAdminOfficerProfile(editingOfficerId, check.payload);
      setEditSuccess(res.message || 'Officer operational settings updated.');
      setEditingOfficerId(null);
      await loadOfficers();
    } catch (err) {
      setEditError(err.message || 'Failed to update officer settings.');
    } finally {
      setEditSaving(false);
    }
  };

  const filteredOfficers = officers.filter((o) => {
    if (activeFilter === 'active' && o.isActive === false) return false;
    if (activeFilter === 'inactive' && o.isActive !== false) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    const specText = Array.isArray(o.specializations)
      ? o.specializations.map(getCategoryName).join(' ').toLowerCase()
      : '';
    const zoneText = Array.isArray(o.jurisdiction?.zones)
      ? o.jurisdiction.zones.join(' ').toLowerCase()
      : '';

    return (
      (o.name || '').toLowerCase().includes(q) ||
      (o.email || '').toLowerCase().includes(q) ||
      (o.department || '').toLowerCase().includes(q) ||
      specText.includes(q) ||
      zoneText.includes(q)
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Admin Dashboard</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Users className="w-7 h-7 text-emerald-400" />
            <span>Municipal Officer Management</span>
          </h1>
          <p className="text-sm text-slate-400">
            Provision officers, manage departments, specializations, jurisdictions, availability, and live workloads.
          </p>
        </div>

        <button
          type="button"
          onClick={loadOfficers}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh List</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Add Officer Form */}
        <div className="lg:col-span-5">
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-5 shadow-sm">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Add Officer Account</h2>
                <p className="text-[11px] text-slate-400">
                  Provisions an authenticated officer via admin-only endpoint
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

            <form onSubmit={handleCreateOfficer} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="officer-name" className="text-xs font-semibold text-slate-300 block">
                  Full Name *
                </label>
                <input
                  id="officer-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rajesh Kulkarni"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="officer-email" className="text-xs font-semibold text-slate-300 block">
                  Official Email Address *
                </label>
                <input
                  id="officer-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="officer.name@urbanresolve.gov"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="officer-dept-select" className="text-xs font-semibold text-slate-300 block">
                  Department *
                </label>
                <select
                  id="officer-dept-select"
                  value={selectedDeptOption}
                  onChange={(e) => setSelectedDeptOption(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {MUNICIPAL_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                  <option value="__custom__">Other / Custom Department...</option>
                </select>

                {selectedDeptOption === '__custom__' && (
                  <input
                    type="text"
                    required
                    aria-label="Custom department name"
                    value={customDepartment}
                    onChange={(e) => setCustomDepartment(e.target.value)}
                    placeholder="Enter department name"
                    className="w-full px-3.5 py-2.5 mt-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-300 block">
                  Specializations (Optional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CIVIC_CATEGORIES.map((cat) => {
                    const selected = createSpecs.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleCategoryInList(setCreateSpecs, cat.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="officer-zones" className="text-xs font-semibold text-slate-300 block">
                    Zones (Optional)
                  </label>
                  <input
                    id="officer-zones"
                    type="text"
                    value={createZonesText}
                    onChange={(e) => setCreateZonesText(e.target.value)}
                    placeholder="Ward 01, North Zone"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="officer-max-workload" className="text-xs font-semibold text-slate-300 block">
                    Max Active Workload
                  </label>
                  <input
                    id="officer-max-workload"
                    type="number"
                    min={1}
                    max={500}
                    value={createMaxWorkload}
                    onChange={(e) => setCreateMaxWorkload(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="officer-password" className="text-xs font-semibold text-slate-300 block">
                  Initial Password (min 6 characters) *
                </label>
                <div className="relative">
                  <input
                    id="officer-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter initial password"
                    className="w-full pl-3.5 pr-10 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white transition-all cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Creating Officer Account...' : 'Create Officer Account'}
              </button>
            </form>
          </div>
        </div>

        {/* Right: Officers Directory */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">
              Registered Officers ({officers.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter officers by active status"
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value)}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>

              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  aria-label="Search officers"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, dept, zone..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {editSuccess && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>{editSuccess}</span>
            </div>
          )}

          {loadError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {loading ? (
            <div className="p-12 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
              <div className="w-8 h-8 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
              <p className="text-xs text-slate-400">Loading municipal officers...</p>
            </div>
          ) : officers.length === 0 ? (
            <div className="p-12 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
              <Inbox className="w-9 h-9 text-slate-500 mx-auto" />
              <h3 className="text-sm font-bold text-white">No officers registered yet</h3>
              <p className="text-xs text-slate-400">
                Use the Add Officer form to create your first department field officer.
              </p>
            </div>
          ) : filteredOfficers.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-400">
              No officers match the current filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOfficers.map((officer) => {
                const oid = officer.id || officer._id;
                const isEditing = editingOfficerId === oid;
                const isActive = officer.isActive !== false;
                const isAvailable = officer.isAvailable !== false;
                const activeCount = officer.activeWorkload ?? 0;
                const maxCap = officer.maxActiveWorkload ?? 10;
                const specs = Array.isArray(officer.specializations) ? officer.specializations : [];
                const zones = Array.isArray(officer.jurisdiction?.zones) ? officer.jurisdiction.zones : [];
                const hasCenter =
                  typeof officer.jurisdiction?.center?.lat === 'number' &&
                  typeof officer.jurisdiction?.center?.lng === 'number';

                return (
                  <div
                    key={oid}
                    className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-white">{officer.name}</h3>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold uppercase ${
                              isActive
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            }`}
                          >
                            {isActive ? 'Active' : 'Inactive'}
                          </span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold uppercase ${
                              isAvailable
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {isAvailable ? 'Available' : 'Unavailable'}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 border border-slate-700 font-mono inline-flex items-center gap-1">
                            <Briefcase className="w-3 h-3 text-cyan-400" />
                            <span>Workload: {activeCount}/{maxCap}</span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                          <span className="inline-flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-slate-500" />
                            <span>{officer.email}</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-emerald-300">
                            <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{officer.department || 'No department assigned'}</span>
                          </span>
                          {officer.createdAt && (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Calendar className="w-3.5 h-3.5" />
                              <span>{new Date(officer.createdAt).toLocaleDateString()}</span>
                            </span>
                          )}
                        </div>

                        {(specs.length > 0 || zones.length > 0 || hasCenter) && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                            {specs.map((catId) => (
                              <span
                                key={catId}
                                className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-slate-300"
                              >
                                {getCategoryName(catId)}
                              </span>
                            ))}
                            {(zones.length > 0 || hasCenter) && (
                              <span className="inline-flex items-center gap-1 text-cyan-300">
                                <MapPin className="w-3 h-3" />
                                <span>
                                  {zones.length > 0 ? zones.join(', ') : ''}
                                  {zones.length > 0 && hasCenter ? ' • ' : ''}
                                  {hasCenter
                                    ? `${officer.jurisdiction.center.lat.toFixed(4)}, ${officer.jurisdiction.center.lng.toFixed(4)}${
                                        officer.jurisdiction.radiusMeters
                                          ? ` (${officer.jurisdiction.radiusMeters}m)`
                                          : ''
                                      }`
                                    : ''}
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => startEditingOfficer(officer)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer self-start whitespace-nowrap"
                      >
                        <Settings2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{isEditing ? 'Close' : 'Manage'}</span>
                      </button>
                    </div>

                    {isEditing && (
                      <form
                        onSubmit={handleSaveOfficerSettings}
                        className="mt-3 pt-4 border-t border-slate-800 space-y-3.5 bg-slate-950/60 p-4 rounded-xl"
                      >
                        {editError && (
                          <div
                            role="alert"
                            className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2"
                          >
                            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                            <span>{editError}</span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-300 block">
                              Department
                            </label>
                            <select
                              value={editDeptOption}
                              onChange={(e) => setEditDeptOption(e.target.value)}
                              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                            >
                              {MUNICIPAL_DEPARTMENTS.map((dept) => (
                                <option key={dept} value={dept}>
                                  {dept}
                                </option>
                              ))}
                              <option value="__custom__">Other / Custom Department...</option>
                            </select>
                            {editDeptOption === '__custom__' && (
                              <input
                                type="text"
                                required
                                value={editCustomDept}
                                onChange={(e) => setEditCustomDept(e.target.value)}
                                placeholder="Custom department"
                                className="w-full px-3 py-2 mt-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                              />
                            )}
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-300 block">
                              Max Active Workload
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={500}
                              value={editMaxWorkload}
                              onChange={(e) => setEditMaxWorkload(Number(e.target.value))}
                              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-slate-300 block">
                            Specializations
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {CIVIC_CATEGORIES.map((cat) => {
                              const selected = editSpecs.includes(cat.id);
                              return (
                                <button
                                  key={cat.id}
                                  type="button"
                                  onClick={() => toggleCategoryInList(setEditSpecs, cat.id)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                                    selected
                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:border-slate-700'
                                  }`}
                                >
                                  {cat.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="text-[11px] font-semibold text-slate-300 block">
                              Jurisdiction Zones (comma-separated)
                            </label>
                            <input
                              type="text"
                              value={editZonesText}
                              onChange={(e) => setEditZonesText(e.target.value)}
                              placeholder="Ward 01, Ward 04"
                              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-300 block">
                              Center Lat
                            </label>
                            <input
                              type="text"
                              value={editCenterLat}
                              onChange={(e) => setEditCenterLat(e.target.value)}
                              placeholder="e.g. 12.9716"
                              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-300 block">
                              Center Lng
                            </label>
                            <input
                              type="text"
                              value={editCenterLng}
                              onChange={(e) => setEditCenterLng(e.target.value)}
                              placeholder="e.g. 77.5946"
                              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-300 block">
                              Service Radius (meters)
                            </label>
                            <input
                              type="number"
                              min={50}
                              max={200000}
                              value={editRadiusMeters}
                              onChange={(e) => setEditRadiusMeters(e.target.value)}
                              placeholder="e.g. 5000"
                              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                          </div>

                          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer pt-4">
                            <input
                              type="checkbox"
                              checked={editIsActive}
                              onChange={(e) => setEditIsActive(e.target.checked)}
                              className="accent-emerald-500"
                            />
                            <span>Account Active</span>
                          </label>

                          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer pt-4">
                            <input
                              type="checkbox"
                              checked={editIsAvailable}
                              onChange={(e) => setEditIsAvailable(e.target.checked)}
                              className="accent-sky-500"
                            />
                            <span>Available for Routing</span>
                          </label>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingOfficerId(null)}
                            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={editSaving}
                            className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-60"
                          >
                            {editSaving ? 'Saving...' : 'Save Officer Settings'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
