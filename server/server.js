const express = require('express');
const cors = require('cors');
const path = require('path');
const morgan = require('morgan');
const dotenv = require('dotenv');

if (process.env.NODE_ENV !== 'test') {
  dotenv.config();
  dotenv.config({ path: path.join(__dirname, '.env') });
}

const { connectDB, mongoose } = require('./db');
const { apiRateLimiter, loginRateLimiter } = require('./middleware/rateLimit');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({ origin: '*' }));
app.use(morgan('dev'));
if (process.env.VERCEL) {
  app.set('trust proxy', 1);
}
app.use('/api', apiRateLimiter);
app.post('/api/auth/login', loginRateLimiter);
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health check endpoint (handles its own DB check so it returns clear status)
app.get('/api/health', async (req, res) => {
  try {
    await connectDB();
    await mongoose.connection.db.admin().ping();
    res.json({
      status: 'ok',
      database: 'MongoDB',
      system: "K. E. Society's Rajarambapu Institute of Technology (RIT) Central Event Management Portal API",
      version: '1.0.0',
      mode: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('MongoDB health check failed:', error.message);
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      error: error.message || 'MongoDB is unavailable.'
    });
  }
});

// Ensure cached MongoDB connection is ready before any other /api route runs
app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    res.status(503).json({
      error: error.message || 'Database connection unavailable.'
    });
  }
});

// Static uploads folder
const uploadsPath = path.join(__dirname, 'uploads');
app.use('/uploads', express.static(uploadsPath));

// Static parent assets folder (for logo, sample images, etc.)
const parentAssetsPath = path.join(__dirname, '..', 'assets');
app.use('/assets', express.static(parentAssetsPath));

// Mount Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/departments', require('./routes/departments'));
app.use('/api/events', require('./routes/events'));
app.use('/api/registrations', require('./routes/registrations'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/audit-logs', require('./routes/auditLogs'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/upload', require('./routes/upload'));
app.use('/api/backup', require('./routes/backup'));

// Serve frontend web portal statically
app.use(express.static(path.join(__dirname, '..')));

// 404 Fallback
app.use((req, res) => {
  res.status(404).json({ error: `Cannot ${req.method} ${req.url}. Endpoint not found on RIT API.` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error'
  });
});

async function startServer() {
  try {
    await connectDB();
    return app.listen(PORT, () => {
      console.log('================================================================');
      console.log('RIT Central Event Management Portal - Backend Server Running');
      console.log(`REST API URL: http://localhost:${PORT}/api`);
      console.log(`Health Check: http://localhost:${PORT}/api/health`);
      console.log('================================================================');
    });
  } catch (error) {
    console.error('Could not connect to MongoDB:', error.message);
    process.exit(1);
  }
}

app.startServer = startServer;

// Start Server when executed directly
if (require.main === module && process.env.NODE_ENV !== 'test') {
  startServer();
}

module.exports = app;
