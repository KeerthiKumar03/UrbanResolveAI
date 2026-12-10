const express = require('express');
const { listDepartmentsPayload } = require('../config/departments');

const router = express.Router();

/**
 * @route   GET /api/departments
 * @desc    Returns canonical complaint categories, department mappings, and default priorities
 * @access  Public (Non-sensitive municipal configuration)
 */
router.get('/', (req, res) => {
  const payload = listDepartmentsPayload();
  return res.status(200).json({
    success: true,
    ...payload
  });
});

module.exports = router;
