import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  PlusCircle, 
  Menu, 
  X, 
  User, 
  ShieldCheck,
  LogOut,
  LogIn,
  UserPlus
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuth();

  const isOfficer = isAuthenticated && user?.role === 'officer';
  const isAdmin = isAuthenticated && user?.role === 'admin';

  // Navigation links
  const navLinks = [
    { name: 'Home', path: '/' },
    ...(isAdmin
      ? [
          { name: 'Admin Dashboard', path: '/admin' },
          { name: 'Officers', path: '/admin/officers' },
          { name: 'Track Complaint', path: '/track' }
        ]
      : isOfficer
        ? [
            { name: 'Officer Dashboard', path: '/officer' },
            { name: 'Track Complaint', path: '/track' }
          ]
        : [
            { name: 'Report Problem', path: '/report', highlight: true },
            { name: 'Track Complaint', path: '/track' },
            ...(isAuthenticated ? [{ name: 'My Complaints', path: '/complaints' }] : [])
          ])
  ];

  const isActive = (path) => {
    if (path === '/' && location.pathname !== '/') return false;
    return location.pathname === path || (path !== '/' && location.pathname.startsWith(path));
  };

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-50 bg-slate-950/90 backdrop-blur-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Logo & Simple Branding */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500/20 transition-all">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-lg font-bold tracking-tight text-white">
                  UrbanResolve
                </span>
                <span className="text-[11px] px-1.5 py-0.5 rounded font-bold bg-emerald-500/20 text-emerald-400">
                  AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                City Problem Reporting
              </p>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-2">
            {navLinks.map((item) => {
              const active = isActive(item.path);

              if (item.highlight) {
                return (
                  <Link
                    key={item.name}
                    to={item.path}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>{item.name}</span>
                  </Link>
                );
              }

              return (
                <Link
                  key={item.name}
                  to={item.path}
                  className={`px-3.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-slate-800 text-emerald-400 font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  {item.name}
                </Link>
              );
            })}
          </nav>

          {/* Desktop Auth Section */}
          <div className="hidden lg:flex items-center gap-2.5">
            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                <Link
                  to={isAdmin ? '/admin' : isOfficer ? '/officer' : '/dashboard'}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
                  title={isAdmin ? 'View admin dashboard' : isOfficer ? 'View officer dashboard' : 'View your citizen dashboard'}
                >
                  <User className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{user?.name?.split(' ')[0] || 'Dashboard'}</span>
                  {isAdmin && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold uppercase">
                      Admin
                    </span>
                  )}
                  {isOfficer && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-bold uppercase">
                      Officer
                    </span>
                  )}
                </Link>

                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-800 hover:border-slate-700 bg-slate-950 hover:bg-slate-900 text-xs font-medium text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                  title="Sign out of your account"
                >
                  <LogOut className="w-3.5 h-3.5 text-slate-400 group-hover:text-red-400" />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-900 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-slate-400" />
                  <span>Sign In</span>
                </Link>

                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-400 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Register</span>
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="flex md:hidden items-center gap-2">
            {isAdmin ? (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </Link>
            ) : isOfficer ? (
              <Link
                to="/officer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Tasks</span>
              </Link>
            ) : (
              <Link
                to="/report"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Report</span>
              </Link>
            )}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-slate-800 bg-slate-950 px-4 pt-2 pb-4 space-y-1">
          {navLinks.map((item) => {
            const active = isActive(item.path);

            return (
              <Link
                key={item.name}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium ${
                  active
                    ? 'bg-slate-800 text-emerald-400 font-bold'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span>{item.name}</span>
                {item.highlight && <span className="text-xs px-2 py-0.5 rounded bg-emerald-600 text-white">Action</span>}
              </Link>
            );
          })}
          
          <div className="pt-3 mt-2 border-t border-slate-800 flex items-center justify-between text-xs">
            {isAuthenticated ? (
              <>
                <Link
                  to={isAdmin ? '/admin' : isOfficer ? '/officer' : '/dashboard'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 text-slate-300 hover:text-white"
                >
                  <User className="w-4 h-4 text-emerald-400" />
                  <span>{user?.name || 'Dashboard'}</span>
                  {isAdmin && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold uppercase">
                      Admin
                    </span>
                  )}
                  {isOfficer && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold uppercase">
                      Officer
                    </span>
                  )}
                </Link>
                <button
                  onClick={handleLogout}
                  className="text-red-400 font-medium hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-emerald-400 font-medium hover:underline flex items-center gap-1"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-slate-300 font-medium hover:text-white flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
