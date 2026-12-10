import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Route Guard Component
 * - Redirects unauthenticated visitors to /login
 * - Optionally enforces allowedRoles and redirects unauthorized roles safely
 */
export default function ProtectedRoute({ children, allowedRoles = null }) {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4">
        <div className="w-10 h-10 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin" />
        <p className="text-xs text-slate-400">Verifying municipal authorization...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        state={{
          from: location,
          message: 'Please sign in or create an account to access this section.'
        }}
        replace
      />
    );
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user?.role)) {
    const fallbackDestination =
      user?.role === 'admin'
        ? '/admin'
        : user?.role === 'officer'
          ? '/officer'
          : user?.role === 'citizen'
            ? '/dashboard'
            : '/';
    return (
      <Navigate
        to={fallbackDestination}
        state={{
          message: 'You do not have permission to access that section.'
        }}
        replace
      />
    );
  }

  return children;
}
