import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(null);

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  // Helper for request headers; browser authentication relies strictly on HttpOnly cookies (credentials: 'include')
  const getAuthHeaders = (additionalHeaders = {}) => {
    return { ...additionalHeaders };
  };

  // Restore authenticated session on mount or refresh via HttpOnly cookie
  useEffect(() => {
    let isMounted = true;

    // Remove any legacy localStorage token from earlier versions
    try {
      localStorage.removeItem('urbanresolve_token');
    } catch {
      // Ignore storage access errors
    }

    const verifySession = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/me`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include' // Transmits HttpOnly cookie
        });

        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.success && data.user) {
            setUser(data.user);
          }
        } else if (isMounted) {
          setUser(null);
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
      try {
        localStorage.removeItem('urbanresolve_token');
        localStorage.removeItem('urbanresolve_complaints');
      } catch {
        // Ignore storage access errors
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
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
