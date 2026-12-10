const express = require('express');
const {
  createComplaint,
  getMyComplaints,
  trackComplaintPublic,
  getComplaintById,
  getComplaintImage,
  getComplaints,
  updateComplaintStatus,
  assignComplaint,
  updateComplaintPriority,
  getComplaintStatsSummary
} = require('../controllers/complaintController');
const { requireAuth, requireRole } = require('../middleware/authMiddleware');
const { handleImageUpload } = require('../middleware/uploadMiddleware');
const {
  complaintCreateLimiter: defaultComplaintCreateLimiter,
  trackLimiter: defaultTrackLimiter
} = require('../middleware/rateLimitMiddleware');

function createComplaintRouter({
  complaintCreateLimiter = defaultComplaintCreateLimiter,
  trackLimiter = defaultTrackLimiter
} = {}) {
  const router = express.Router();

  /**
   * @route   POST /api/complaints
   * @desc    Submit a new complaint (Auth protected & rate-limited, supports JSON or multipart/form-data image upload)
   * @access  Private (Authenticated User)
   */
  router.post(
    '/',
    complaintCreateLimiter,
    requireAuth,
    handleImageUpload('image', { required: false }),
    createComplaint
  );

  /**
   * @route   GET /api/complaints/my
   * @desc    Get all complaints created by the logged-in citizen
   * @access  Private (Citizen)
   */
  router.get('/my', requireAuth, getMyComplaints);

  /**
   * @route   GET /api/complaints/stats/summary
   * @desc    Get aggregate complaint statistics across status, priority, category, and department
   * @access  Private (Admin only)
   */
  router.get('/stats/summary', requireAuth, requireRole('admin'), getComplaintStatsSummary);

  /**
   * @route   GET /api/complaints/track/:complaintId
   * @desc    Public status tracker: returns only non-sensitive workflow data
   * @access  Public (Rate-limited)
   */
  router.get('/track/:complaintId', trackLimiter, trackComplaintPublic);

  /**
   * @route   PATCH /api/complaints/:complaintId/status
   * @desc    Update complaint status along valid lifecycle transitions
   * @access  Private (Admin or Assigned Officer)
   */
  router.patch('/:complaintId/status', requireAuth, requireRole('officer', 'admin'), updateComplaintStatus);

  /**
   * @route   PATCH /api/complaints/:complaintId/assign
   * @desc    Assign an officer and department to a complaint
   * @access  Private (Admin only)
   */
  router.patch('/:complaintId/assign', requireAuth, requireRole('admin'), assignComplaint);

  /**
   * @route   PATCH /api/complaints/:complaintId/priority
   * @desc    Update complaint priority
   * @access  Private (Admin only)
   */
  router.patch('/:complaintId/priority', requireAuth, requireRole('admin'), updateComplaintPriority);

  /**
   * @route   GET /api/complaints/:complaintId/image
   * @desc    Stream private complaint evidence image (Owner, Assigned Officer, or Admin only)
   * @access  Private (Owner / Assigned Officer / Admin)
   */
  router.get('/:complaintId/image', requireAuth, getComplaintImage);

  /**
   * @route   GET /api/complaints/:complaintId
   * @desc    Get detailed complaint data (Owner, Assigned Officer, or Admin)
   * @access  Private (Owner / Assigned Officer / Admin)
   */
  router.get('/:complaintId', requireAuth, getComplaintById);

  /**
   * @route   GET /api/complaints
   * @desc    Get complaints list (Citizens: own, Officers: assigned, Admins: all)
   * @access  Private
   */
  router.get('/', requireAuth, getComplaints);

  return router;
}

const defaultRouter = createComplaintRouter();
defaultRouter.createComplaintRouter = createComplaintRouter;

module.exports = defaultRouter;
