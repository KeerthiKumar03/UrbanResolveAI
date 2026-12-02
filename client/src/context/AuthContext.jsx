import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(null);

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem('urbanresolve_token') || null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  // Helper to get auth headers (credentials: include handles HttpOnly cookie, Authorization header provides backup)
  const getAuthHeaders = (additionalHeaders = {}) => {
    const headers = { ...additionalHeaders };
    const activeToken = token || localStorage.getItem('urbanresolve_token');
    if (activeToken) {
      headers['Authorization'] = `Bearer ${activeToken}`;
    }
    return headers;
  };

  // Restore authenticated session on mount or refresh
  useEffect(() => {
    let isMounted = true;

    const verifySession = async () => {
      try {
        const storedToken = localStorage.getItem('urbanresolve_token');
        const headers = { 'Content-Type': 'application/json' };
        if (storedToken) {
          headers['Authorization'] = `Bearer ${storedToken}`;
        }

        const res = await fetch(`${API_BASE_URL}/auth/me`, {
          method: 'GET',
          headers,
          credentials: 'include' // Transmits HttpOnly cookie
        });

        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.success && data.user) {
            setUser(data.user);
          }
        } else {
          // If session expired or invalid, clear cached token
          if (isMounted) {
            setUser(null);
            setToken(null);
            localStorage.removeItem('urbanresolve_token');
          }
        }
      } catch (err) {
        console.warn('[AuthContext] Session restore check failed:', err.message);
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    verifySession();
    return () => { isMounted = false; };
  }, []);

  /**
   * Log in citizen with credentials
   */
  const login = async (email, password) => {
    setAuthError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password })
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        const errMsg = data.message || 'Login failed. Please check your credentials.';
        setAuthError(errMsg);
        throw new Error(errMsg);
      }

      setUser(data.user);
      if (data.token) {
        setToken(data.token);
        localStorage.setItem('urbanresolve_token', data.token);
      }

      return data.user;
    } catch (err) {
      setAuthError(err.message);
      throw err;
    }
  };

  /**
   * Register new citizen account
   */
  const register = async (name, email, password) => {
    setAuthError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, email, password })
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        const errMsg = data.message || 'Registration failed. Please try again.';
        setAuthError(errMsg);
        throw new Error(errMsg);
      }

      setUser(data.user);
      if (data.token) {
        setToken(data.token);
        localStorage.setItem('urbanresolve_token', data.token);
      }

      return data.user;
    } catch (err) {
      setAuthError(err.message);
      throw err;
    }
  };

  /**
   * Log out citizen
   */
  const logout = async () => {
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include'
      });
    } catch (err) {
      console.warn('[AuthContext] Backend logout endpoint error:', err.message);
    } finally {
      setUser(null);
      setToken(null);
      localStorage.removeItem('urbanresolve_token');
      localStorage.removeItem('urbanresolve_complaints');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user,
        loading,
        authError,
        setAuthError,
        login,
        register,
        logout,
        getAuthHeaders
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
