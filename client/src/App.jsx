import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ComplaintProvider } from './context/ComplaintContext';
import ProtectedRoute from './components/ProtectedRoute';
import Navbar from './components/Navbar';
import Footer from './components/Footer';

// Pages
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import CitizenDashboard from './pages/CitizenDashboard';
import ReportIssuePage from './pages/ReportIssuePage';
import MyComplaintsPage from './pages/MyComplaintsPage';
import ComplaintDetailsPage from './pages/ComplaintDetailsPage';
import TrackComplaintPage from './pages/TrackComplaintPage';
import SystemDiagnosticsPage from './pages/SystemDiagnosticsPage';
import OfficerDashboard from './pages/OfficerDashboard';
import OfficerComplaintDetailsPage from './pages/OfficerComplaintDetailsPage';
import AdminDashboard from './pages/AdminDashboard';
import AdminOfficersPage from './pages/AdminOfficersPage';
import AdminComplaintDetailsPage from './pages/AdminComplaintDetailsPage';

// Scroll to top helper on route transition
function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

function App() {
  return (
    <AuthProvider>
      <ComplaintProvider>
        <BrowserRouter>
          <ScrollToTop />
          <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 selection:bg-emerald-500 selection:text-slate-950 font-sans antialiased">
            
            {/* Universal Smart City Navigation */}
            <Navbar />

            {/* Main Application Routes */}
            <main className="flex-1">
              <Routes>
                {/* Public Accessible Routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/track" element={<TrackComplaintPage />} />
                <Route path="/diagnostics" element={<SystemDiagnosticsPage />} />

                {/* Protected Citizen Routes (Citizen role strictly required) */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['citizen']}>
                      <CitizenDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/report"
                  element={
                    <ProtectedRoute allowedRoles={['citizen']}>
                      <ReportIssuePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/complaints"
                  element={
                    <ProtectedRoute allowedRoles={['citizen']}>
                      <MyComplaintsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/complaints/:id"
                  element={
                    <ProtectedRoute allowedRoles={['citizen']}>
                      <ComplaintDetailsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Protected Officer Routes (Officer role strictly required) */}
                <Route
                  path="/officer"
                  element={
                    <ProtectedRoute allowedRoles={['officer']}>
                      <OfficerDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/officer/complaints/:id"
                  element={
                    <ProtectedRoute allowedRoles={['officer']}>
                      <OfficerComplaintDetailsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Protected Admin Routes (Admin role strictly required) */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AdminDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/officers"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AdminOfficersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/complaints/:id"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AdminComplaintDetailsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Fallback to home */}
                <Route path="*" element={<LandingPage />} />
              </Routes>
            </main>

            {/* Universal Footer */}
            <Footer />

          </div>
        </BrowserRouter>
      </ComplaintProvider>
    </AuthProvider>
  );
}

export default App;
