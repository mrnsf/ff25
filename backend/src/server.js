const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
require('dotenv').config();

const logger = require('./utils/logger');
const db = require('./config/database');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { redactSensitiveData } = require('./middleware/security');

// Import routes
const espnRoutes = require('./routes/espn');
const playersRoutes = require('./routes/players');
const lineupRoutes = require('./routes/lineup');
const waiversRoutes = require('./routes/waivers');
const teamsRoutes = require('./routes/teams');
const healthRoutes = require('./routes/health');

const app = express();
const PORT = process.env.PORT || 3000;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));

// Compression and parsing
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging middleware with sensitive data redaction
app.use(morgan('combined', {
  stream: {
    write: (message) => {
      const redacted = redactSensitiveData(message);
      logger.info(redacted.trim());
    }
  }
}));

// Routes
app.use('/api/health', healthRoutes);
app.use('/api/espn', espnRoutes);
app.use('/api/players', playersRoutes);
app.use('/api/lineup', lineupRoutes);
app.use('/api/waivers', waiversRoutes);
app.use('/api/teams', teamsRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    name: 'FF25 Backend API',
    version: '1.0.0',
    status: 'running',
    timestamp: new Date().toISOString()
  });
});

// Error handling
app.use(notFound);
app.use(errorHandler);

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  
  try {
    await db.end();
    logger.info('Database connections closed');
    process.exit(0);
  } catch (error) {
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully');
  
  try {
    await db.end();
    logger.info('Database connections closed');
    process.exit(0);
  } catch (error) {
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
});

// Start server
app.listen(PORT, () => {
  logger.info(`FF25 Backend API running on port ${PORT}`);
  logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
  
  // Test database connection
  db.all('SELECT NOW()', (err, result) => {
    if (err) {
      logger.error('Database connection failed:', err);
    } else {
      logger.info('Database connected successfully');
    }
  });
});

module.exports = app;