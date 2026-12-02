import React from 'react';
import { Link } from 'react-router-dom';
import { 
  PlusCircle, 
  Search, 
  FileText, 
  Clock, 
  CheckCircle2, 
  ArrowRight, 
  MapPin, 
  Inbox 
} from 'lucide-react';
import { useComplaints } from '../context/ComplaintContext';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';

export default function CitizenDashboard() {
  const { user } = useAuth();
  const { complaints } = useComplaints();

  const totalCount = complaints.length;
  const inProgressCount = complaints.filter(c => !c.status.toLowerCase().includes('resolv')).length;
  const resolvedCount = complaints.filter(c => c.status.toLowerCase().includes('resolv')).length;

  const recentComplaints = complaints.slice(0, 4);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      
      {/* Welcome Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-sm">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            {user?.name ? `Welcome back, ${user.name}` : 'Citizen Dashboard'}
          </h1>
          <p className="text-sm text-slate-300">
            Real-time status of your civic complaints logged in the municipal database.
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

      {/* 3 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        
        {/* Card 1: My Complaints */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex items-center justify-between shadow-sm">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
              Total Complaints
            </span>
            <div className="text-3xl font-black text-white">{totalCount}</div>
            <span className="text-xs text-slate-500">Stored in MongoDB</span>
          </div>
          <div className="p-3 rounded-2xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <FileText className="w-6 h-6" />
          </div>
        </div>

        {/* Card 2: In Progress */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex items-center justify-between shadow-sm">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-sky-400 uppercase tracking-wider block">
              Active / In Progress
            </span>
            <div className="text-3xl font-black text-sky-300">{inProgressCount}</div>
            <span className="text-xs text-slate-500">Awaiting resolution</span>
          </div>
          <div className="p-3 rounded-2xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        {/* Card 3: Resolved */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex items-center justify-between shadow-sm">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider block">
              Resolved
            </span>
            <div className="text-3xl font-black text-emerald-300">{resolvedCount}</div>
            <span className="text-xs text-slate-500">Completed work</span>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

      </div>

      {/* Complaints Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            Recent Complaints
          </h2>
          {totalCount > 0 && (
            <Link
              to="/complaints"
              className="text-xs font-semibold text-emerald-400 hover:underline flex items-center gap-1"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {totalCount > 0 ? (
          <div className="space-y-3">
            {recentComplaints.map((item) => (
              <Link
                key={item.id}
                to={`/complaints/${item.id}`}
                className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 hover:bg-slate-900 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-400">
                      {item.id}
                    </span>
                    <StatusBadge status={item.status} size="xs" />
                  </div>
                  <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                    {item.title}
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      <span>{item.location}</span>
                    </span>
                    <span>•</span>
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 self-end sm:self-center group-hover:translate-x-1 transition-transform">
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
