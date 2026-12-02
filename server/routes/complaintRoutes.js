const express = require('express');
const router = express.Router();
const {
  createComplaint,
  getMyComplaints,
  trackComplaintPublic,
  getComplaintById,
  getComplaints
} = require('../controllers/complaintController');
const { requireAuth } = require('../middleware/authMiddleware');

/**
 * @route   POST /api/complaints
 * @desc    Submit a new complaint (Auth protected, duplicate check, validation)
 * @access  Private (Citizen)
 */
router.post('/', requireAuth, createComplaint);

/**
 * @route   GET /api/complaints/my
 * @desc    Get all complaints created by the logged-in citizen
 * @access  Private (Citizen)
 */
router.get('/my', requireAuth, getMyComplaints);

/**
 * @route   GET /api/complaints/track/:complaintId
 * @desc    Public status tracker: returns only non-sensitive workflow data
 * @access  Public
 */
router.get('/track/:complaintId', trackComplaintPublic);

/**
 * @route   GET /api/complaints/:complaintId
 * @desc    Get detailed complaint data (Auth protected, verified ownership)
 * @access  Private (Owner / Staff)
 */
router.get('/:complaintId', requireAuth, getComplaintById);

/**
 * @route   GET /api/complaints
 * @desc    Get complaints list (Publicly safe, no citizen personal data)
 * @access  Public
 */
router.get('/', getComplaints);

module.exports = router;
