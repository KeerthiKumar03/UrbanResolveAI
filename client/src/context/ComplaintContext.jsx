import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { CIVIC_CATEGORIES } from '../services/mockData';
import { useAuth } from './AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

/**
 * Formats backend complaint documents for citizen UI consumption without inventing
 * mock priorities, departments, assignments, or synthetic timelines.
 */
function normalizeComplaint(c) {
  if (!c) return null;
  const matchingCat = CIVIC_CATEGORIES.find((cat) => cat.id === c.category);
  const complaintId = c.complaintId || c.id;

  return {
    ...c,
    id: complaintId,
    complaintId: complaintId,
    title: c.title || `${matchingCat ? matchingCat.name : (c.category || 'Civic')} Issue`,
    category: c.category || '',
    categoryName: matchingCat ? matchingCat.name : (c.category || 'Civic Issue'),
    description: c.description || '',
    location: c.location || '',
    coordinates: c.coordinates || null,
    locationSource: c.locationSource || 'unknown',
    priority: c.priority || 'Medium',
    status: c.status || 'Submitted',
    verificationStatus: c.verificationStatus || 'VERIFIED',
    duplicateOf: c.duplicateOf || null,
    imageUrl: c.imageUrl || '',
    assignedDepartment: typeof c.assignedDepartment === 'string' ? c.assignedDepartment : '',
    assignedOfficer: c.assignedOfficer || null,
    rejectionReason: typeof c.rejectionReason === 'string' ? c.rejectionReason : '',
    resolutionNotes: typeof c.resolutionNotes === 'string' ? c.resolutionNotes : '',
    resolvedAt: c.resolvedAt || null,
    statusHistory: Array.isArray(c.statusHistory) ? c.statusHistory : [],
    activityHistory: Array.isArray(c.activityHistory) ? c.activityHistory : [],
    aiAnalysis: c.aiAnalysis || null,
    createdAt: c.createdAt || null,
    updatedAt: c.updatedAt || null
  };
}

const ComplaintContext = createContext(null);

export function ComplaintProvider({ children }) {
  const { user } = useAuth();

  const [complaints, setComplaints] = useState([]);
  const [loadingComplaints, setLoadingComplaints] = useState(false);
  const [complaintsError, setComplaintsError] = useState('');
  const [backendAvailable, setBackendAvailable] = useState(null);

  const fetchMyComplaints = useCallback(async () => {
    // Citizen-only complaint fetching: avoid unnecessary/unauthorized calls for anonymous, officer, or admin users
    if (!user || user.role !== 'citizen') {
      setComplaints([]);
      setComplaintsError('');
      setBackendAvailable(null);
      setLoadingComplaints(false);
      return;
    }

    setLoadingComplaints(true);
    setComplaintsError('');
    try {
      const res = await fetch(`${API_BASE_URL}/complaints/my`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success && Array.isArray(data.complaints)) {
        setBackendAvailable(true);
        setComplaints(data.complaints.map(normalizeComplaint).filter(Boolean));
      } else {
        setBackendAvailable(false);
        setComplaintsError(data.message || 'Unable to load your complaints from the server.');
      }
    } catch (err) {
      setBackendAvailable(false);
      setComplaintsError('Unable to reach the server to load your complaints.');
      console.warn('[ComplaintContext] Backend API error fetching personal complaints:', err.message);
    } finally {
      setLoadingComplaints(false);
    }
  }, [user]);

  // Fetch only the authenticated citizen's complaints from GET /api/complaints/my
  useEffect(() => {
    fetchMyComplaints();
  }, [fetchMyComplaints]);

  // Compute live statistics strictly from actual complaint statuses
  const stats = {
    total: complaints.length,
    submitted: complaints.filter((c) => c.status === 'Submitted').length,
    underVerification: complaints.filter((c) => c.status === 'Under Verification').length,
    verified: complaints.filter((c) => c.status === 'Verified').length,
    inProgress: complaints.filter((c) => c.status === 'In Progress').length,
    resolved: complaints.filter((c) => c.status === 'Resolved').length,
    rejected: complaints.filter((c) => c.status === 'Rejected').length
  };

  const getComplaintById = (id) => {
    if (!id) return null;
    const cleanId = id.trim().toUpperCase();
    return (
      complaints.find(
        (c) =>
          (c.id && c.id.toUpperCase() === cleanId) ||
          (c.complaintId && c.complaintId.toUpperCase() === cleanId)
      ) || null
    );
  };

  /**
   * Fetch fresh single complaint details from backend (GET /api/complaints/:complaintId)
   */
  const fetchComplaintById = useCallback(async (complaintId) => {
    if (!complaintId || !user || user.role !== 'citizen') return null;
    const cleanId = complaintId.trim().toUpperCase();

    const res = await fetch(`${API_BASE_URL}/complaints/${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const err = new Error(data.message || `Error ${res.status}`);
      err.status = res.status;
      throw err;
    }

    if (data.success && data.complaint) {
      const normalized = normalizeComplaint(data.complaint);
      setComplaints((prev) => {
        const exists = prev.some((item) => item.id === normalized.id);
        if (!exists) return prev;
        return prev.map((item) => (item.id === normalized.id ? normalized : item));
      });
      return normalized;
    }

    return null;
  }, [user]);

  /**
   * Uploads a validated image file via POST /api/uploads/image using multipart/form-data.
   */
  const uploadComplaintImage = async (file) => {
    const formData = new FormData();
    formData.append('image', file);

    const res = await fetch(`${API_BASE_URL}/uploads/image`, {
      method: 'POST',
      credentials: 'include',
      body: formData
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success || !data.image?.url) {
      throw new Error(data.message || `Image upload failed (${res.status}).`);
    }

    return data.image;
  };

  /**
   * VERIFICATION & SUBMISSION WORKFLOW:
   * Uploads image file if supplied, then submits complaint to POST /api/complaints.
   */
  const verifyAndAddComplaint = async (newComplaintData) => {
    if (!user || user.role !== 'citizen') {
      throw new Error('Citizen authentication is required to submit a complaint.');
    }

    let persistedImageUrl = newComplaintData.imageUrl || '';
    if (newComplaintData.imageFile) {
      const uploaded = await uploadComplaintImage(newComplaintData.imageFile);
      persistedImageUrl = uploaded.url;
    }

    const payload = {
      category: newComplaintData.category,
      title: newComplaintData.title,
      description: newComplaintData.description,
      location: newComplaintData.location,
      coordinates: newComplaintData.coordinates || null,
      locationSource: newComplaintData.locationSource || (newComplaintData.coordinates ? 'gps' : 'manual'),
      imageUrl: persistedImageUrl
    };

    const response = await fetch(`${API_BASE_URL}/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || `Server responded with status ${response.status}`);
    }

    const data = await response.json();

    if (data.outcome === 'VERIFIED' && data.complaint) {
      const normalized = normalizeComplaint(data.complaint);
      setComplaints((prev) => [normalized, ...prev.filter((c) => c.id !== normalized.id)]);
      return {
        outcome: 'VERIFIED',
        complaint: normalized
      };
    }

    if (data.outcome === 'POSSIBLE_DUPLICATE') {
      return {
        outcome: 'POSSIBLE_DUPLICATE',
        existingComplaint: data.existingComplaint,
        message: data.message
      };
    }

    if (data.outcome === 'NEEDS_REVIEW') {
      return {
        outcome: 'NEEDS_REVIEW',
        referenceId: data.referenceId,
        message: data.message
      };
    }

    return data;
  };

  const resetToDefault = () => {
    setComplaints([]);
    setComplaintsError('');
  };

  return (
    <ComplaintContext.Provider
      value={{
        complaints,
        loadingComplaints,
        complaintsError,
        stats,
        currentUser: user,
        getComplaintById,
        fetchComplaintById,
        refreshComplaints: fetchMyComplaints,
        verifyAndAddComplaint,
        resetToDefault,
        backendAvailable
      }}
    >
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
