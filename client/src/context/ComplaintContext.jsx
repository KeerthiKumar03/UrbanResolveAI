import React, { createContext, useContext, useState, useEffect } from 'react';
import { CIVIC_CATEGORIES } from '../services/mockData';
import { useAuth } from './AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Configurable duplicate proximity threshold (default: 100 meters)
export const DUPLICATE_DISTANCE_THRESHOLD_METERS = 100;

// Haversine formula to compute distance in meters between two coordinates
export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return Infinity;
  const R = 6371e3; // Earth's radius in metres
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Helper to format backend complaint documents for UI display
 */
function enrichComplaint(c, currentUser) {
  const matchingCat = CIVIC_CATEGORIES.find(cat => cat.id === c.category) || CIVIC_CATEGORIES[0];
  const complaintId = c.complaintId || c.id;
  const status = c.status || 'Submitted';

  return {
    ...c,
    id: complaintId,
    complaintId: complaintId,
    title: c.title || `${matchingCat.name} Issue Reported`,
    category: c.category || 'pothole',
    categoryName: matchingCat.name,
    description: c.description || '',
    location: c.location || 'Reported Location',
    coordinates: c.coordinates || null,
    priority: matchingCat.defaultPriority || 'Medium',
    status: status,
    verificationStatus: c.verificationStatus || 'VERIFIED',
    duplicateOf: c.duplicateOf || null,
    imageUrl: c.imageUrl || '',
    assignedDepartment: matchingCat.department,
    assignedOfficer: null,
    aiAnalysis: null,
    createdAt: c.createdAt || new Date().toISOString(),
    updatedAt: c.updatedAt || new Date().toISOString(),
    citizen: {
      name: currentUser?.name || 'Citizen User',
      role: currentUser?.role || 'Citizen'
    },
    timeline: [
      {
        stage: 'Submitted',
        title: 'Complaint Registered',
        description: 'Citizen submitted grievance.',
        timestamp: c.createdAt ? new Date(c.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Logged',
        completed: true,
        current: status === 'Submitted'
      },
      {
        stage: 'Under Verification',
        title: 'Municipal Verification',
        description: 'Automated location validation & duplicate checking.',
        timestamp: status !== 'Submitted' ? 'Completed' : 'Pending',
        completed: status !== 'Submitted',
        current: status === 'Under Verification'
      },
      {
        stage: 'Verified',
        title: 'Verification Complete',
        description: 'Accepted into municipal workflow.',
        timestamp: status === 'Verified' || status === 'In Progress' || status === 'Resolved' ? 'Completed' : 'Pending',
        completed: status === 'Verified' || status === 'In Progress' || status === 'Resolved',
        current: status === 'Verified'
      },
      {
        stage: 'In Progress',
        title: 'Field Resolution',
        description: 'Repair work by municipal department.',
        timestamp: status === 'Resolved' ? 'Completed' : 'Pending',
        completed: status === 'Resolved',
        current: status === 'In Progress'
      },
      {
        stage: 'Resolved',
        title: 'Resolution Complete',
        description: 'Complaint resolved.',
        timestamp: status === 'Resolved' ? 'Completed' : 'Pending',
        completed: status === 'Resolved',
        current: status === 'Resolved'
      }
    ]
  };
}

const ComplaintContext = createContext(null);

export function ComplaintProvider({ children }) {
  const { user, token, getAuthHeaders } = useAuth();

  const [complaints, setComplaints] = useState([]);
  const [loadingComplaints, setLoadingComplaints] = useState(false);
  const [backendAvailable, setBackendAvailable] = useState(null);

  // Fetch only the authenticated citizen's complaints from GET /api/complaints/my
  useEffect(() => {
    let isMounted = true;

    if (!user) {
      setComplaints([]);
      setLoadingComplaints(false);
      return;
    }

    const fetchMyComplaints = async () => {
      setLoadingComplaints(true);
      try {
        const headers = getAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(`${API_BASE_URL}/complaints/my`, {
          method: 'GET',
          headers,
          credentials: 'include'
        });

        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.success && Array.isArray(data.complaints)) {
            setBackendAvailable(true);
            const enriched = data.complaints.map(c => enrichComplaint(c, user));
            setComplaints(enriched);
          }
        } else {
          if (isMounted) setBackendAvailable(false);
        }
      } catch (err) {
        if (isMounted) {
          setBackendAvailable(false);
          console.warn('[ComplaintContext] Backend API error fetching personal complaints:', err.message);
        }
      } finally {
        if (isMounted) setLoadingComplaints(false);
      }
    };

    fetchMyComplaints();
    return () => { isMounted = false; };
  }, [user, token]);

  // Compute live statistics strictly from current citizen complaints
  const stats = {
    total: complaints.length,
    underVerification: complaints.filter(c => c.status === 'Under Verification').length,
    inProgress: complaints.filter(c => c.status === 'In Progress').length,
    resolved: complaints.filter(c => c.status === 'Resolved').length,
    verified: complaints.filter(c => c.status === 'Verified').length,
    submitted: complaints.filter(c => c.status === 'Submitted').length
  };

  const getComplaintById = (id) => {
    if (!id) return null;
    const cleanId = id.trim().toUpperCase();
    return complaints.find(c => (c.id && c.id.toUpperCase() === cleanId) || (c.complaintId && c.complaintId.toUpperCase() === cleanId)) || null;
  };

  /**
   * Fetch a single complaint's details from backend (verifying ownership)
   */
  const fetchComplaintById = async (complaintId) => {
    if (!complaintId) return null;
    const cleanId = complaintId.trim().toUpperCase();

    // Check local memory first
    const cached = getComplaintById(cleanId);
    if (cached) return cached;

    try {
      const headers = getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`${API_BASE_URL}/complaints/${cleanId}`, {
        method: 'GET',
        headers,
        credentials: 'include'
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || `Error ${res.status}`);
      }

      const data = await res.json();
      if (data.success && data.complaint) {
        const enriched = enrichComplaint(data.complaint, user);
        return enriched;
      }
      return null;
    } catch (err) {
      console.warn('[ComplaintContext] Failed to fetch complaint details:', err.message);
      throw err;
    }
  };

  /**
   * VERIFICATION & SUBMISSION WORKFLOW:
   * Connects directly to POST /api/complaints backed by MongoDB and real duplicate detection.
   * Requires authenticated citizen session.
   */
  const verifyAndAddComplaint = async (newComplaintData) => {
    if (!user) {
      throw new Error('Authentication required. Please sign in to submit a complaint.');
    }

    const payload = {
      category: newComplaintData.category,
      title: newComplaintData.title,
      description: newComplaintData.description,
      location: newComplaintData.location,
      coordinates: newComplaintData.coordinates,
      imageUrl: newComplaintData.imageUrl
    };

    try {
      const headers = getAuthHeaders({ 'Content-Type': 'application/json' });
      const response = await fetch(`${API_BASE_URL}/complaints`, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Server responded with status ${response.status}`);
      }

      const data = await response.json();

      if (data.outcome === 'VERIFIED') {
        const enriched = enrichComplaint(data.complaint, user);
        setComplaints(prev => [enriched, ...prev.filter(c => c.id !== enriched.id)]);
        return {
          outcome: 'VERIFIED',
          complaint: enriched
        };
      } else if (data.outcome === 'POSSIBLE_DUPLICATE') {
        return {
          outcome: 'POSSIBLE_DUPLICATE',
          existingComplaint: data.existingComplaint,
          message: data.message
        };
      } else if (data.outcome === 'NEEDS_REVIEW') {
        return {
          outcome: 'NEEDS_REVIEW',
          referenceId: data.referenceId,
          message: data.message
        };
      }

      return data;
    } catch (err) {
      console.error('[ComplaintContext] Backend submission error:', err);
      throw err;
    }
  };

  // Reset complaints cache
  const resetToDefault = () => {
    setComplaints([]);
    localStorage.removeItem('urbanresolve_complaints');
  };

  return (
    <ComplaintContext.Provider value={{
      complaints,
      loadingComplaints,
      stats,
      currentUser: user,
      getComplaintById,
      fetchComplaintById,
      verifyAndAddComplaint,
      resetToDefault,
      backendAvailable
    }}>
      {children}
    </ComplaintContext.Provider>
  );
}

export function useComplaints() {
  const context = useContext(ComplaintContext);
  if (!context) {
    throw new Error('useComplaints must be used within a ComplaintProvider');
  }
  return context;
}
