/**
 * Health Controller
 * Confirms that Express backend is operational
 */
const getHealth = (req, res) => {
  res.status(200).json({
    success: true,
    message: 'UrbanResolve AI backend is running',
    timestamp: new Date().toISOString()
  });
};

module.exports = {
  getHealth
};
