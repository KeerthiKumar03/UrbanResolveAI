const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const complaintRoutes = require('./routes/complaintRoutes');

// Load environment variables
dotenv.config();

// Initialize Express
const app = express();
const PORT = process.env.PORT || 5000;

// Initialize Database connection placeholder
connectDB();

// Middleware
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/complaints', complaintRoutes);

// Root fallback
app.get('/', (req, res) => {
  res.json({
    project: 'UrbanResolve AI',
    status: 'Backend operational',
    healthCheck: '/api/health'
  });
});

// Start listening
app.listen(PORT, () => {
  console.log(`[UrbanResolve Server] Backend running on port ${PORT}`);
  console.log(`[UrbanResolve Server] Health endpoint: http://localhost:${PORT}/api/health`);
});

module.exports = app;
