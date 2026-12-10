import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  RefreshCw,
  AlertCircle,
  Search,
  Filter,
  ArrowUpDown,
  ArrowRight,
  FileText,
  UserX,
  Send,
  ShieldCheck,
  CheckCircle,
  Clock,
  CheckCircle2,
  XCircle,
  BarChart3,
  Inbox,
  Building2,
  UserCheck,
  MapPin
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CIVIC_CATEGORIES } from '../services/mockData';
import {
  fetchAdminStatsSummary,
  fetchAllComplaintsAdmin,
  ADMIN_ALLOWED_STATUSES,
  ADMIN_ALLOWED_PRIORITIES,
  MUNICIPAL_DEPARTMENTS,
  PRIORITY_WEIGHT
} from '../services/adminService';
import StatusBadge from '../components/StatusBadge';
import PriorityBadge from '../components/PriorityBadge';

function getCategoryLabel(categoryId) {
  if (!categoryId) return 'Civic Issue';
  const match = CIVIC_CATEGORIES.find((cat) => cat.id === categoryId);
  return match ? match.name : categoryId;
}

function AnalyticsBarList({ title, entries, total, barColorFn, emptyText = 'No data available yet.' }) {
  return (
    <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-emerald-400" />
          <span>{title}</span>
        </h3>
        <span className="text-[11px] text-slate-500">Total: {total}</span>
      </div>

      {total === 0 || entries.length === 0 ? (
        <p className="text-xs text-slate-500 py-4 text-center">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {entries.map(([label, count]) => {
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            const barClass = barColorFn ? barColorFn(label) : 'bg-emerald-500';
            return (
              <div key={label} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-slate-300 truncate">{label}</span>
                  <span className="font-mono text-slate-200 font-semibold whitespace-nowrap">
                    {count} <span className="text-slate-500">({pct}%)</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();

  const [stats, setStats] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [assignmentFilter, setAssignmentFilter] = useState('all'); // 'all' | 'assigned' | 'unassigned'
  const [sortBy, setSortBy] = useState('date_desc'); // 'date_desc' | 'date_asc' | 'priority_desc' | 'priority_asc'

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const [statsData, complaintsData] = await Promise.all([
        fetchAdminStatsSummary(),
        fetchAllComplaintsAdmin()
      ]);
      setStats(statsData);
      setComplaints(complaintsData);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load administrative dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const availableDepartments = useMemo(() => {
    const set = new Set(MUNICIPAL_DEPARTMENTS);
    for (const c of complaints) {
      if (c.assignedDepartment && c.assignedDepartment.trim()) {
        set.add(c.assignedDepartment.trim());
      }
    }
    return Array.from(set).sort();
  }, [complaints]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = complaints.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && (c.priority || 'Medium') !== priorityFilter) return false;
      if (departmentFilter !== 'all' && (c.assignedDepartment || '') !== departmentFilter) return false;

      const isAssigned = Boolean(c.assignedOfficer && (c.assignedOfficer.id || c.assignedOfficer));
      if (assignmentFilter === 'assigned' && !isAssigned) return false;
      if (assignmentFilter === 'unassigned' && isAssigned) return false;

      if (!q) return true;
      const cid = (c.complaintId || c.id || '').toLowerCase();
      const title = (c.title || '').toLowerCase();
      const location = (c.location || '').toLowerCase();
      return cid.includes(q) || title.includes(q) || location.includes(q);
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'date_asc') {
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      if (sortBy === 'priority_desc') {
        const diff = (PRIORITY_WEIGHT[b.priority] || 2) - (PRIORITY_WEIGHT[a.priority] || 2);
        return diff !== 0 ? diff : new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      if (sortBy === 'priority_asc') {
        const diff = (PRIORITY_WEIGHT[a.priority] || 2) - (PRIORITY_WEIGHT[b.priority] || 2);
        return diff !== 0 ? diff : new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }, [complaints, searchQuery, statusFilter, priorityFilter, departmentFilter, assignmentFilter, sortBy]);

  const summaryCards = [
    {
      label: 'Total',
      count: stats?.total ?? 0,
      icon: FileText,
      textClass: 'text-white',
      labelClass: 'text-slate-400',
      iconBoxClass: 'bg-slate-800/80 text-slate-300 border-slate-700'
    },
    {
      label: 'Unassigned',
      count: stats?.unassigned ?? 0,
      icon: UserX,
      textClass: 'text-orange-300',
      labelClass: 'text-orange-400',
      iconBoxClass: 'bg-orange-500/10 text-orange-400 border-orange-500/20'
    },
    {
      label: 'Submitted',
      count: stats?.byStatus?.Submitted ?? 0,
      icon: Send,
      textClass: 'text-blue-300',
      labelClass: 'text-blue-400',
      iconBoxClass: 'bg-blue-500/10 text-blue-400 border-blue-500/20'
    },
    {
      label: 'Under Verification',
      count: stats?.byStatus?.['Under Verification'] ?? 0,
      icon: ShieldCheck,
      textClass: 'text-amber-300',
      labelClass: 'text-amber-400',
      iconBoxClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    },
    {
      label: 'Verified',
      count: stats?.byStatus?.Verified ?? 0,
      icon: CheckCircle,
      textClass: 'text-indigo-300',
      labelClass: 'text-indigo-400',
      iconBoxClass: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
    },
    {
      label: 'In Progress',
      count: stats?.byStatus?.['In Progress'] ?? 0,
      icon: Clock,
      textClass: 'text-sky-300',
      labelClass: 'text-sky-400',
      iconBoxClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20'
    },
    {
      label: 'Resolved',
      count: stats?.byStatus?.Resolved ?? 0,
      icon: CheckCircle2,
      textClass: 'text-emerald-300',
      labelClass: 'text-emerald-400',
      iconBoxClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    },
    {
      label: 'Rejected',
      count: stats?.byStatus?.Rejected ?? 0,
      icon: XCircle,
      textClass: 'text-rose-300',
      labelClass: 'text-rose-400',
      iconBoxClass: 'bg-rose-500/10 text-rose-400 border-rose-500/20'
    }
  ];

  const statusEntries = stats?.byStatus ? Object.entries(stats.byStatus) : [];
  const priorityEntries = stats?.byPriority ? Object.entries(stats.byPriority) : [];
  const categoryEntries = stats?.byCategory
    ? Object.entries(stats.byCategory).map(([cat, count]) => [getCategoryLabel(cat), count])
    : [];
  const departmentEntries = stats?.byDepartment ? Object.entries(stats.byDepartment) : [];

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    departmentFilter !== 'all' ||
    assignmentFilter !== 'all';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Admin Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-sm">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Municipal Control Center</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {user?.name ? `Admin Dashboard — ${user.name}` : 'Admin Dashboard'}
          </h1>
          <p className="text-sm text-slate-300">
            Monitor citywide civic complaints, dispatch officers, manage priorities, and track resolution metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          <Link
            to="/admin/officers"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors"
          >
            <Users className="w-4 h-4" />
            <span>Manage Officers</span>
          </Link>

          <button
            type="button"
            onClick={loadDashboardData}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboardData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 8 Summary Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3" aria-label="System complaint metrics">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between gap-2.5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className={`text-[10px] font-semibold uppercase tracking-wider leading-tight ${card.labelClass}`}>
                  {card.label}
                </span>
                <div className={`p-1.5 rounded-lg border flex-shrink-0 ${card.iconBoxClass}`}>
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              </div>
              <div className={`text-2xl font-black ${card.textClass}`}>
                {loading && !stats ? '—' : card.count}
              </div>
            </div>
          );
        })}
      </div>

      {/* Analytics Grid */}
      {stats && (
        <section className="space-y-3" aria-label="Complaint analytics">
          <h2 className="text-lg font-bold text-white">Live Municipal Analytics</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AnalyticsBarList
              title="Complaints by Status"
              entries={statusEntries}
              total={stats.total}
              barColorFn={(label) => {
                if (label === 'Resolved') return 'bg-emerald-500';
                if (label === 'In Progress') return 'bg-sky-500';
                if (label === 'Verified') return 'bg-indigo-500';
                if (label === 'Under Verification') return 'bg-amber-500';
                if (label === 'Rejected') return 'bg-rose-500';
                return 'bg-blue-500';
              }}
            />

            <AnalyticsBarList
              title="Complaints by Priority"
              entries={priorityEntries}
              total={stats.total}
              barColorFn={(label) => {
                if (label === 'Critical') return 'bg-rose-500';
                if (label === 'High') return 'bg-amber-500';
                if (label === 'Medium') return 'bg-yellow-500';
                return 'bg-slate-400';
              }}
            />

            <AnalyticsBarList
              title="Complaints by Category"
              entries={categoryEntries}
              total={stats.total}
              barColorFn={() => 'bg-cyan-500'}
            />

            <AnalyticsBarList
              title="Complaints by Department"
              entries={departmentEntries}
              total={stats.total}
              barColorFn={(label) => (label === 'Unassigned' ? 'bg-orange-500' : 'bg-emerald-500')}
            />
          </div>
        </section>
      )}

      {/* Complaints Management Section */}
      <section className="space-y-4" aria-label="All complaints management">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-white">Complaints Queue &amp; Triage</h2>
          <span className="text-xs text-slate-400">
            Showing <strong className="text-white">{filteredAndSorted.length}</strong> of{' '}
            <strong className="text-white">{complaints.length}</strong> complaints
          </span>
        </div>

        {/* Search, Filter & Sort Controls */}
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                aria-label="Search complaints by ID, title, or location"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, title, or location..."
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="all">All Statuses</option>
                {ADMIN_ALLOWED_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="all">All Priorities</option>
                {ADMIN_ALLOWED_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by department"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="all">All Departments</option>
                {availableDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by assignment status"
                value={assignmentFilter}
                onChange={(e) => setAssignmentFilter(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="all">All Assignments</option>
                <option value="unassigned">Unassigned Only</option>
                <option value="assigned">Assigned Only</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <label htmlFor="admin-sort-by" className="text-[11px] font-medium">
                Sort by:
              </label>
              <select
                id="admin-sort-by"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="date_desc">Submission Date (Newest)</option>
                <option value="date_asc">Submission Date (Oldest)</option>
                <option value="priority_desc">Priority (Highest First)</option>
                <option value="priority_asc">Priority (Lowest First)</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setPriorityFilter('all');
                  setDepartmentFilter('all');
                  setAssignmentFilter('all');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
              >
                <Filter className="w-3 h-3" />
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        </div>

        {/* Table / Cards */}
        {loading ? (
          <div className="p-14 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
            <div className="w-9 h-9 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin mx-auto" />
            <p className="text-xs text-slate-400">Loading municipal complaints...</p>
          </div>
        ) : complaints.length === 0 ? (
          <div className="p-14 rounded-3xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
            <Inbox className="w-10 h-10 text-slate-500 mx-auto" />
            <h3 className="text-base font-bold text-white">No complaints recorded yet</h3>
            <p className="text-xs text-slate-400">
              Citizen submissions will appear here automatically for review and dispatch.
            </p>
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/60 border border-slate-800 text-center space-y-2">
            <h3 className="text-sm font-bold text-white">No complaints match your current filters</h3>
            <p className="text-xs text-slate-400">Try resetting your search or filter selections.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden xl:block rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-3.5 px-4 font-semibold">ID</th>
                      <th className="py-3.5 px-4 font-semibold">Title &amp; Category</th>
                      <th className="py-3.5 px-4 font-semibold">Location</th>
                      <th className="py-3.5 px-4 font-semibold">Department</th>
                      <th className="py-3.5 px-4 font-semibold">Officer</th>
                      <th className="py-3.5 px-4 font-semibold">Priority</th>
                      <th className="py-3.5 px-4 font-semibold">Status</th>
                      <th className="py-3.5 px-4 font-semibold">Submitted</th>
                      <th className="py-3.5 px-4 font-semibold text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {filteredAndSorted.map((item) => {
                      const cid = item.complaintId || item.id;
                      const officerName = item.assignedOfficer?.name || '';
                      return (
                        <tr key={cid} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-emerald-400 whitespace-nowrap">
                            {cid}
                          </td>
                          <td className="py-3.5 px-4 max-w-[210px]">
                            <div className="font-semibold text-white truncate">{item.title}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {getCategoryLabel(item.category)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-300 max-w-[180px]">
                            <span className="line-clamp-2">{item.location}</span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-300 max-w-[170px]">
                            <span className="line-clamp-2">
                              {item.assignedDepartment || (
                                <span className="text-orange-400 font-medium">Unassigned</span>
                              )}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">
                            {officerName || <span className="text-slate-500">Unassigned</span>}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <PriorityBadge priority={item.priority} size="xs" />
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <StatusBadge status={item.status} size="xs" />
                          </td>
                          <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                            {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <Link
                              to={`/admin/complaints/${cid}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/90 hover:bg-emerald-500 text-white transition-colors"
                            >
                              <span>Manage</span>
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

            {/* Mobile / Tablet Cards */}
            <div className="xl:hidden space-y-3">
              {filteredAndSorted.map((item) => {
                const cid = item.complaintId || item.id;
                const officerName = item.assignedOfficer?.name || '';
                return (
                  <Link
                    key={cid}
                    to={`/admin/complaints/${cid}`}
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

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-400">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-500" />
                        <span>{item.location}</span>
                      </span>
                      <span className="flex items-center gap-1 text-slate-300">
                        <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{item.assignedDepartment || 'Unassigned Dept'}</span>
                      </span>
                      <span className="flex items-center gap-1 text-slate-300">
                        <UserCheck className="w-3.5 h-3.5 text-sky-400" />
                        <span>{officerName || 'Unassigned Officer'}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/70">
                      <span className="text-slate-500">
                        {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                        <span>Manage Complaint</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
