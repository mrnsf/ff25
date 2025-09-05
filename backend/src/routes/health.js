const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const db = require('../config/database');
const espnService = require('../services/espnService');
const logger = require('../utils/logger');

const router = express.Router();

// GET /api/health
// Overall application health check
router.get('/', asyncHandler(async (req, res) => {
  const startTime = Date.now();
  const checks = {};
  let overallStatus = 'healthy';
  
  try {
    // Database health check
    const dbHealth = await db.healthCheck();
    checks.database = dbHealth;
    
    if (dbHealth.status !== 'healthy') {
      overallStatus = 'degraded';
    }
  } catch (error) {
    checks.database = {
      status: 'unhealthy',
      error: error.message
    };
    overallStatus = 'unhealthy';
  }
  
  try {
    // ESPN API health check
    const espnHealth = await espnService.healthCheck();
    checks.espn = espnHealth;
    
    if (espnHealth.status !== 'healthy') {
      overallStatus = overallStatus === 'unhealthy' ? 'unhealthy' : 'degraded';
    }
  } catch (error) {
    checks.espn = {
      status: 'unhealthy',
      error: error.message
    };
    overallStatus = 'unhealthy';
  }
  
  // System information
  checks.system = {
    status: 'healthy',
    uptime: process.uptime(),
    memory: {
      used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
      external: Math.round(process.memoryUsage().external / 1024 / 1024)
    },
    cpu: process.cpuUsage(),
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch
  };
  
  const responseTime = Date.now() - startTime;
  
  const healthResponse = {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    responseTime: `${responseTime}ms`,
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    checks
  };
  
  // Log health check if not healthy
  if (overallStatus !== 'healthy') {
    logger.warn('Health check failed', {
      status: overallStatus,
      checks: Object.keys(checks).filter(key => checks[key].status !== 'healthy')
    });
  }
  
  const statusCode = overallStatus === 'healthy' ? 200 : 
                    overallStatus === 'degraded' ? 200 : 503;
  
  res.status(statusCode).json(healthResponse);
}));

// GET /api/health/database
// Database-specific health check
router.get('/database', asyncHandler(async (req, res) => {
  const health = await db.healthCheck();
  
  res.status(health.status === 'healthy' ? 200 : 503).json({
    ...health,
    timestamp: new Date().toISOString()
  });
}));

// GET /api/health/espn
// ESPN API-specific health check
router.get('/espn', asyncHandler(async (req, res) => {
  const health = await espnService.healthCheck();
  
  res.status(health.status === 'healthy' ? 200 : 503).json({
    ...health,
    timestamp: new Date().toISOString()
  });
}));

// GET /api/health/detailed
// Detailed health information for debugging
router.get('/detailed', asyncHandler(async (req, res) => {
  const startTime = Date.now();
  
  // Get database statistics
  const dbStats = await db.all(`
    SELECT 
      schemaname,
      tablename,
      n_tup_ins as inserts,
      n_tup_upd as updates,
      n_tup_del as deletes,
      n_live_tup as live_tuples,
      n_dead_tup as dead_tuples,
      last_vacuum,
      last_autovacuum,
      last_analyze,
      last_autoanalyze
    FROM pg_stat_user_tables 
    ORDER BY n_live_tup DESC
  `);
  
  // Get recent logs
  const recentLogs = await db.all(`
    SELECT level, message, created_at
    FROM app_logs 
    WHERE created_at > NOW() - INTERVAL '1 hour'
    ORDER BY created_at DESC 
    LIMIT 10
  `);
  
  // Get user preferences
  const preferences = await db.all(`
    SELECT key, value, updated_at
    FROM user_preferences
    ORDER BY updated_at DESC
  `);
  
  const responseTime = Date.now() - startTime;
  
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    responseTime: `${responseTime}ms`,
    database: {
      tables: dbStats,
      recentLogs: recentLogs,
      preferences: preferences
    },
    system: {
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      cpu: process.cpuUsage(),
      versions: process.versions,
      env: {
        nodeEnv: process.env.NODE_ENV,
        logLevel: process.env.LOG_LEVEL,
        leagueId: process.env.LEAGUE_ID,
        season: process.env.SEASON
      }
    }
  });
}));

module.exports = router;