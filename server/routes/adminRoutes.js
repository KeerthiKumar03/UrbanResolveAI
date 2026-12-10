const express = require('express');
const router = express.Router();
const {
  getOfficers,
  createOfficerUser,
  updateOfficerProfile,
  getAdmins,
  updateAdminDepartments
} = require('../controllers/adminController');
const { requireAuth, requireRole } = require('../middleware/authMiddleware');

/**
 * @route   GET /api/admin/officers
 * @desc    List municipal officer accounts with operational metadata and active workload
 * @access  Private (Admin only)
 */
router.get('/officers', requireAuth, requireRole('admin'), getOfficers);

/**
 * @route   POST /api/admin/users
 * @desc    Create a new municipal officer account securely
 * @access  Private (Admin only)
 */
router.post('/users', requireAuth, requireRole('admin'), createOfficerUser);

/**
 * @route   PATCH /api/admin/officers/:officerId
 * @desc    Update officer department, specializations, jurisdiction, active/available state, or workload cap
 * @access  Private (Admin only)
 */
router.patch('/officers/:officerId', requireAuth, requireRole('admin'), updateOfficerProfile);

/**
 * @route   GET /api/admin/admins
 * @desc    List administrator accounts and departmental oversight configuration
 * @access  Private (Admin only)
 */
router.get('/admins', requireAuth, requireRole('admin'), getAdmins);

/**
 * @route   PATCH /api/admin/admins/:adminId/departments
 * @desc    Configure managedDepartments for an administrator account
 * @access  Private (Admin only)
 */
router.patch('/admins/:adminId/departments', requireAuth, requireRole('admin'), updateAdminDepartments);

module.exports = router;
