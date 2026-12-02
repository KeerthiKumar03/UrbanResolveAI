import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Heart } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-slate-800/80 bg-slate-950 text-slate-400 text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          {/* Brand info */}
          <div className="space-y-2 max-w-sm">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="text-base font-bold text-white tracking-tight">UrbanResolve AI</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              A simple platform for city citizens to report potholes, garbage, streetlights, and water leaks.
            </p>
          </div>

          {/* Quick citizen links */}
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium">
            <Link to="/" className="text-slate-300 hover:text-emerald-400 transition-colors">
              Home
            </Link>
            <Link to="/report" className="text-slate-300 hover:text-emerald-400 transition-colors">
              Report a Problem
            </Link>
            <Link to="/track" className="text-slate-300 hover:text-emerald-400 transition-colors">
              Track Complaint
            </Link>
            <Link to="/complaints" className="text-slate-300 hover:text-emerald-400 transition-colors">
              My Complaints
            </Link>
            <Link to="/dashboard" className="text-slate-300 hover:text-emerald-400 transition-colors">
              Dashboard
            </Link>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-6 border-t border-slate-800/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
          <p>© 2026 UrbanResolve AI. Built for Smart City Care.</p>
          <div className="flex items-center gap-4">
            <Link 
              to="/diagnostics" 
              className="text-slate-400 hover:text-slate-200 transition-colors flex items-center gap-1.5"
              title="Architecture and health check for project evaluation"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              <span>System Diagnostics</span>
            </Link>
          </div>
        </div>

      </div>
    </footer>
  );
}
