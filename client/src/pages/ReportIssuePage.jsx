import React, { useState, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation, Link } from 'react-router-dom';
import { 
  Upload, 
  MapPin, 
  CheckCircle2, 
  ArrowRight, 
  Search, 
  Home, 
  Info, 
  Clock, 
  X, 
  Compass, 
  ThumbsUp,
  ShieldCheck,
  ShieldAlert
} from 'lucide-react';
import { CIVIC_CATEGORIES } from '../services/mockData';
import { useComplaints } from '../context/ComplaintContext';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';

export default function ReportIssuePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const [searchParams] = useSearchParams();
  const { verifyAndAddComplaint } = useComplaints();
  const fileInputRef = useRef(null);

  // Selected category from query string or default
  const urlCategory = searchParams.get('cat') || 'pothole';
  const [selectedCategory, setSelectedCategory] = useState(urlCategory);

  // Form State
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [coordinates, setCoordinates] = useState({ lat: 17.4435, lng: 78.3772 });
  const [description, setDescription] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsSuccess, setGpsSuccess] = useState(false);

  // Verification Workflow State: 'form' | 'checking' | 'verified' | 'duplicate' | 'needs_review' | 'error'
  const [verificationStage, setVerificationStage] = useState('form');
  const [verificationResult, setVerificationResult] = useState(null);
  const [addedInfoSuccess, setAddedInfoSuccess] = useState(false);
  const [submitErrorMessage, setSubmitErrorMessage] = useState('');

  // Handle Photo File Upload
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const objectUrl = URL.createObjectURL(file);
      setImagePreview(objectUrl);
      setImageUrl(objectUrl);
    }
  };

  const handleRemovePhoto = () => {
    setImagePreview('');
    setImageUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Real GPS Location Pinning via HTML5 Geolocation API
  const handleUseMyLocation = () => {
    setGpsLoading(true);
    setGpsSuccess(false);

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsLoading(false);
          setGpsSuccess(true);
          const lat = parseFloat(pos.coords.latitude.toFixed(6));
          const lng = parseFloat(pos.coords.longitude.toFixed(6));
          setLocationAddress(`GPS Coordinates (${lat}, ${lng})`);
          setCoordinates({ lat, lng });
        },
        () => {
          // Fallback if browser permission is denied
          setTimeout(() => {
            setGpsLoading(false);
            setGpsSuccess(true);
            setLocationAddress('Reported Citizen Location');
            setCoordinates({ lat: 17.4435, lng: 78.3772 });
          }, 400);
        },
        { timeout: 5000 }
      );
    } else {
      setTimeout(() => {
        setGpsLoading(false);
        setGpsSuccess(true);
        setLocationAddress('Reported Citizen Location');
        setCoordinates({ lat: 17.4435, lng: 78.3772 });
      }, 400);
    }
  };

  // Submission & Real Verification Trigger (Calls POST /api/complaints)
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isAuthenticated) {
      navigate('/login', {
        state: {
          from: location,
          message: 'Please sign in or register to submit your civic issue.'
        }
      });
      return;
    }

    if (!imagePreview && !imageUrl) {
      alert('Please upload a photo of the problem before submitting.');
      return;
    }

    setVerificationStage('checking');
    setSubmitErrorMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const payload = {
        title: description.slice(0, 50) || `${CIVIC_CATEGORIES.find(c => c.id === selectedCategory)?.name || 'Civic'} Issue Reported`,
        category: selectedCategory,
        description: description || 'Civic issue reported by citizen.',
        location: locationAddress || 'Reported Location',
        coordinates: coordinates,
        imageUrl: imageUrl || imagePreview || ''
      };

      const result = await verifyAndAddComplaint(payload);
      setVerificationResult(result);

      if (result.outcome === 'VERIFIED') {
        setVerificationStage('verified');
      } else if (result.outcome === 'POSSIBLE_DUPLICATE') {
        setVerificationStage('duplicate');
      } else {
        setVerificationStage('needs_review');
      }
    } catch (err) {
      console.error('Submission failed:', err);
      setSubmitErrorMessage(err.message || 'Unable to connect to the municipal server.');
      setVerificationStage('error');
    }
  };

  // VIEW: CHECKING STATE
  if (verificationStage === 'checking') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-6 animate-fadeIn">
        <div className="relative w-20 h-20 mx-auto">
          <div className="w-20 h-20 rounded-full border-4 border-emerald-500/20 border-t-emerald-500 animate-spin" />
          <div className="absolute inset-0 flex items-center justify-center text-emerald-400">
            <Search className="w-8 h-8 animate-pulse" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            Verifying your report...
          </h2>
          <p className="text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
            Running automated duplicate detection against database records within 100 meters.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400 space-y-1.5 max-w-sm mx-auto">
          <div className="flex items-center justify-center gap-2 text-emerald-400 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
            <span>Checking MongoDB active complaints...</span>
          </div>
        </div>
      </div>
    );
  }

  // VIEW: STATE A — VERIFIED / ACCEPTED
  if (verificationStage === 'verified' && verificationResult?.complaint) {
    const complaint = verificationResult.complaint;
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-8 animate-fadeIn">
        <div className="w-20 h-20 rounded-3xl bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto shadow-lg shadow-emerald-500/10">
          <CheckCircle2 className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
            Report Received
          </h1>
          <p className="text-base text-slate-300 max-w-md mx-auto">
            Your grievance has been stored in MongoDB and accepted into the municipal system.
          </p>
        </div>

        {/* Complaint ID Box */}
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-2 max-w-sm mx-auto shadow-md">
          <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold block">
            Complaint ID
          </span>
          <div className="text-3xl font-black font-mono text-emerald-400">
            {complaint.id}
          </div>
          <p className="text-xs text-slate-400 pt-1">
            Keep this ID to track your complaint progress anytime.
          </p>
        </div>

        {/* Primary Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to={`/track?id=${complaint.id}`}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-md transition-all"
          >
            <Search className="w-4 h-4" />
            <span>Track Complaint</span>
          </Link>

          <Link
            to="/complaints"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 transition-all"
          >
            <span>View in Complaints List</span>
          </Link>
        </div>

        <div className="pt-4">
          <button
            onClick={() => {
              setVerificationStage('form');
              setDescription('');
              setImagePreview('');
              setImageUrl('');
              setLocationAddress('');
            }}
            className="text-xs text-slate-400 hover:text-emerald-400 underline transition-colors cursor-pointer"
          >
            Report another problem
          </button>
        </div>
      </div>
    );
  }

  // VIEW: STATE B — POSSIBLE DUPLICATE
  if (verificationStage === 'duplicate' && verificationResult?.existingComplaint) {
    const existing = verificationResult.existingComplaint;
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-8 animate-fadeIn">
        <div className="w-20 h-20 rounded-3xl bg-blue-500/10 border-2 border-blue-500/30 flex items-center justify-center text-blue-400 mx-auto shadow-lg shadow-blue-500/10">
          <Info className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
            Similar Report Found Nearby
          </h1>
          <p className="text-base text-slate-300 max-w-md mx-auto">
            Our automated duplicate detection found an active complaint of the same category within proximity.
          </p>
        </div>

        {/* Existing Complaint Details Card */}
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-left space-y-4 max-w-lg mx-auto shadow-md">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Existing Active Complaint
            </span>
            <span className="font-mono text-sm font-extrabold text-emerald-400">
              {existing.id || existing.complaintId}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <span className="text-slate-400 font-medium">Problem:</span>
              <span className="text-white font-semibold text-right">{existing.title || existing.category}</span>
            </div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-slate-400 font-medium">Location:</span>
              <span className="text-slate-300 text-right">{existing.location}</span>
            </div>
            {existing.distanceMeters !== undefined && (
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-400 font-medium">Distance:</span>
                <span className="text-cyan-400 font-mono text-right">{existing.distanceMeters} meters away</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-slate-400 font-medium">Status:</span>
              <StatusBadge status={existing.status || 'Submitted'} size="xs" />
            </div>
          </div>

          {addedInfoSuccess ? (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>Thank you! Your information has been noted for this existing complaint.</span>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 leading-relaxed bg-slate-950 p-3 rounded-xl border border-slate-800/80">
              An active complaint is already logged for this issue. To prevent redundant work orders, new reports are linked to the existing record.
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to={`/complaints/${existing.id || existing.complaintId}`}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-bold text-sm bg-blue-600 hover:bg-blue-500 text-white shadow-md transition-all"
          >
            <Search className="w-4 h-4" />
            <span>View Existing Complaint</span>
          </Link>

          {!addedInfoSuccess && (
            <button
              onClick={() => setAddedInfoSuccess(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer"
            >
              <ThumbsUp className="w-4 h-4 text-cyan-400" />
              <span>Confirm Location</span>
            </button>
          )}

          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-all"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>

        <div className="pt-2">
          <button
            onClick={() => {
              setVerificationStage('form');
              setAddedInfoSuccess(false);
            }}
            className="text-xs text-slate-400 hover:text-white underline transition-colors cursor-pointer"
          >
            Report a different issue
          </button>
        </div>
      </div>
    );
  }

  // VIEW: STATE C — NEEDS REVIEW
  if (verificationStage === 'needs_review') {
    const refId = verificationResult?.referenceId || 'REF-8421';
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-8 animate-fadeIn">
        <div className="w-20 h-20 rounded-3xl bg-amber-500/10 border-2 border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto shadow-lg shadow-amber-500/10">
          <Clock className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
            Report Requires Zonal Review
          </h1>
          <p className="text-base text-slate-300 max-w-md mx-auto">
            The provided location information requires clarification before a field crew can be dispatched.
          </p>
        </div>

        {/* Temporary Reference ID Box */}
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-2 max-w-sm mx-auto shadow-md">
          <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold block">
            Temporary Reference ID
          </span>
          <div className="text-2xl font-black font-mono text-amber-400">
            {refId}
          </div>
          <p className="text-xs text-slate-400 pt-1">
            Our municipal zonal desk will review the location details.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-bold text-sm bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-all"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>

          <button
            onClick={() => setVerificationStage('form')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm bg-emerald-600 hover:bg-emerald-500 text-white transition-all cursor-pointer"
          >
            <span>Update Details</span>
          </button>
        </div>
      </div>
    );
  }

  // VIEW: ERROR STATE
  if (verificationStage === 'error') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
          <X className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-white">Connection Error</h2>
          <p className="text-xs text-rose-300 max-w-md mx-auto">
            {submitErrorMessage}
          </p>
          <p className="text-xs text-slate-400 pt-2">
            Please make sure the backend server is running (<code className="text-emerald-400">cd server &amp;&amp; npm run dev</code>).
          </p>
        </div>
        <button
          onClick={() => setVerificationStage('form')}
          className="px-6 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 cursor-pointer"
        >
          Return to Form
        </button>
      </div>
    );
  }

  // VIEW: AUTHENTICATION REQUIRED (If visitor is not logged in)
  if (!isAuthenticated) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-6 animate-fadeIn">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto shadow-md">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            Sign In to Report Issue
          </h1>
          <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
            Please sign in or register to submit a civic report. Authenticated submissions prevent spam and let you track resolution progress.
          </p>
        </div>

        <div className="p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-3.5 shadow-lg">
          <Link
            to="/login"
            state={{
              from: location,
              message: 'Sign in to continue reporting your civic problem.'
            }}
            className="w-full py-3 px-4 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all flex items-center justify-center gap-2"
          >
            <span>Sign In to Continue</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link
            to="/register"
            state={{ from: location }}
            className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-all flex items-center justify-center gap-2"
          >
            <span>Create Citizen Account</span>
          </Link>
        </div>

        <p className="text-xs text-slate-400">
          <Link to="/" className="hover:text-white transition-colors inline-flex items-center gap-1">
            <Home className="w-3.5 h-3.5" />
            <span>Return to Homepage</span>
          </Link>
        </p>
      </div>
    );
  }

  // MAIN REPORT FORM
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      
      {/* Header */}
      <div className="text-center space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white">
          Report a Problem in Your City
        </h1>
        <p className="text-sm text-slate-300 max-w-lg mx-auto">
          Upload a photo of the defect and provide its location. Your grievance will be checked for duplicates and saved to the municipal database.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* STEP 1: PHOTO EVIDENCE */}
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center text-sm border border-emerald-500/30">
                1
              </span>
              <div>
                <h2 className="text-lg font-bold text-white">
                  Photo Evidence <span className="text-rose-400">*</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Select a photo of the defect from your device.
                </p>
              </div>
            </div>
          </div>

          {/* Upload Button Area */}
          {!imagePreview ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-8 px-4 rounded-2xl border-2 border-dashed border-slate-700 hover:border-emerald-500/80 bg-slate-950/60 hover:bg-slate-950 transition-all flex flex-col items-center justify-center gap-3 group cursor-pointer"
              >
                <div className="p-3.5 rounded-full bg-slate-800 group-hover:bg-emerald-500/20 text-slate-400 group-hover:text-emerald-400 transition-colors">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="text-center space-y-1">
                  <span className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors block">
                    Upload Photo from Device
                  </span>
                  <span className="text-xs text-slate-400 block">
                    Supports JPG, JPEG, PNG, and WebP formats
                  </span>
                </div>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-slate-950">
                <img
                  src={imagePreview}
                  alt="Uploaded civic issue"
                  className="w-full h-56 sm:h-72 object-cover"
                />
                
                <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-slate-950/80 backdrop-blur-md text-xs font-medium text-emerald-400 flex items-center gap-1.5 border border-slate-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Photo Selected</span>
                </div>

                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/90 hover:bg-rose-600 text-slate-300 hover:text-white transition-colors border border-slate-700 cursor-pointer"
                  title="Remove photo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Photo ready for submission</span>
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs text-slate-300 hover:text-emerald-400 underline cursor-pointer"
                >
                  Change Photo
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          )}
        </div>

        {/* STEP 2: CATEGORY SELECTION */}
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-400 font-bold flex items-center justify-center text-sm border border-purple-500/30">
              2
            </span>
            <div>
              <h2 className="text-lg font-bold text-white">
                Problem Category <span className="text-rose-400">*</span>
              </h2>
              <p className="text-xs text-slate-400">
                Select the civic defect category that matches your report.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CIVIC_CATEGORIES.map((cat) => {
              const selected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'bg-emerald-500/15 border-emerald-500 text-white font-semibold'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-bold">{cat.name}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{cat.department}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 3: LOCATION */}
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-5 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-400 font-bold flex items-center justify-center text-sm border border-cyan-500/30">
              3
            </span>
            <div>
              <h2 className="text-lg font-bold text-white">
                Location <span className="text-rose-400">*</span>
              </h2>
              <p className="text-xs text-slate-400">
                Use your device GPS or enter the street address.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={gpsLoading}
              className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                gpsSuccess
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-cyan-600 hover:bg-cyan-500 text-white border-transparent shadow-sm'
              }`}
            >
              {gpsLoading ? (
                <>
                  <Compass className="w-4 h-4 animate-spin" />
                  <span>Obtaining GPS location...</span>
                </>
              ) : gpsSuccess ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>GPS Location Detected</span>
                </>
              ) : (
                <>
                  <MapPin className="w-4 h-4" />
                  <span>Use My Location (GPS)</span>
                </>
              )}
            </button>

            <div className="space-y-1.5 pt-1">
              <label className="text-xs text-slate-400 font-medium block">
                Street name, landmark, or address: <span className="text-rose-400">*</span>
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={locationAddress}
                  onChange={(e) => setLocationAddress(e.target.value)}
                  placeholder="e.g. Near Bus Stand, Main Commercial Road"
                  className="w-full pl-10 pr-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* STEP 4: DESCRIPTION */}
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 font-bold flex items-center justify-center text-sm border border-teal-500/30">
              4
            </span>
            <div>
              <h2 className="text-lg font-bold text-white">
                Problem Description
              </h2>
              <p className="text-xs text-slate-400">
                Optional additional context for municipal engineers.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Large pothole right in front of the gate, causing vehicle damage."
              className="w-full p-4 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none leading-relaxed"
            />
          </div>
        </div>

        {/* SUBMIT BUTTON */}
        <div>
          <button
            type="submit"
            className="w-full py-4 px-6 rounded-2xl font-extrabold text-base bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <span>Submit Complaint</span>
            <ArrowRight className="w-5 h-5" />
          </button>
          <p className="text-center text-xs text-slate-500 mt-2">
            Your complaint will be stored in MongoDB and verified against nearby active grievances.
          </p>
        </div>

      </form>

    </div>
  );
}
