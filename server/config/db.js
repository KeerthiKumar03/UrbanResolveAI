const mongoose = require('mongoose');

/**
 * Connect to MongoDB instance (placeholder configuration)
 */
const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI || 'mongodb://localhost:27017/urbanresolve';

  try {
    const conn = await mongoose.connect(mongoURI);
    console.log(`[MongoDB] Connected: ${conn.connection.host}`);
  } catch (error) {
    console.warn(`[MongoDB] Connection notice: ${error.message}`);
    console.warn('[MongoDB] Backend will continue running in decoupled mode.');
  }
};

module.exports = connectDB;
