const winston = require('winston');
const path = require('path');

// Custom format for structured logging
const customFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, service = 'backend', ...meta }) => {
    // Redact sensitive information
    const sanitizedMeta = redactSensitiveInfo(meta);
    
    return JSON.stringify({
      timestamp,
      level,
      service,
      message,
      ...sanitizedMeta
    });
  })
);

// Function to redact sensitive information from logs
const redactSensitiveInfo = (obj) => {
  const sensitiveKeys = ['swid', 'espn_s2', 'password', 'token', 'authorization', 'cookie'];
  const redacted = { ...obj };
  
  const redactRecursive = (item) => {
    if (typeof item === 'object' && item !== null) {
      for (const key in item) {
        if (sensitiveKeys.some(sensitive => key.toLowerCase().includes(sensitive))) {
          item[key] = '[REDACTED]';
        } else if (typeof item[key] === 'object') {
          redactRecursive(item[key]);
        }
      }
    }
  };
  
  redactRecursive(redacted);
  return redacted;
};

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: customFormat,
  defaultMeta: { service: 'ff25-backend' },
  transports: [
    // Console transport for development
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// Add file transport for production
if (process.env.NODE_ENV === 'production') {
  logger.add(new winston.transports.File({
    filename: path.join(__dirname, '../../logs/error.log'),
    level: 'error',
    maxsize: 5242880, // 5MB
    maxFiles: 5
  }));
  
  logger.add(new winston.transports.File({
    filename: path.join(__dirname, '../../logs/combined.log'),
    maxsize: 5242880, // 5MB
    maxFiles: 5
  }));
}

// Database logging helper
const logToDatabase = async (level, message, metadata = {}) => {
  try {
    const db = require('../config/database');
    await db.all(
      'INSERT INTO app_logs (level, service, message, metadata) VALUES ($1, $2, $3, $4)',
      [level, 'backend', message, JSON.stringify(redactSensitiveInfo(metadata))]
    );
  } catch (error) {
    // Don't log database errors to avoid infinite loops
    console.error('Failed to log to database:', error.message);
  }
};

// Enhanced logger methods that also log to database in production
const enhancedLogger = {
  error: (message, meta = {}) => {
    logger.error(message, meta);
    if (process.env.NODE_ENV === 'production') {
      logToDatabase('error', message, meta).catch(() => {});
    }
  },
  
  warn: (message, meta = {}) => {
    logger.warn(message, meta);
    if (process.env.NODE_ENV === 'production') {
      logToDatabase('warn', message, meta).catch(() => {});
    }
  },
  
  info: (message, meta = {}) => {
    logger.info(message, meta);
  },
  
  debug: (message, meta = {}) => {
    logger.debug(message, meta);
  },
  
  // ESPN specific logging (with extra security)
  espnRequest: (url, method = 'GET', statusCode, responseTime, meta = {}) => {
    // Remove any cookies or sensitive headers from URL and meta
    const sanitizedUrl = url.replace(/[?&](SWID|espn_s2)=[^&]*/g, '');
    const sanitizedMeta = redactSensitiveInfo(meta);
    
    logger.info('ESPN API Request', {
      url: sanitizedUrl,
      method,
      statusCode,
      responseTime: `${responseTime}ms`,
      ...sanitizedMeta
    });
  },
  
  // Performance logging
  performance: (operation, duration, meta = {}) => {
    logger.info('Performance Metric', {
      operation,
      duration: `${duration}ms`,
      ...meta
    });
  },
  
  // Security logging
  security: (event, details = {}) => {
    const securityLog = {
      event,
      timestamp: new Date().toISOString(),
      ...redactSensitiveInfo(details)
    };
    
    logger.warn('Security Event', securityLog);
    
    if (process.env.NODE_ENV === 'production') {
      logToDatabase('warn', `Security Event: ${event}`, securityLog).catch(() => {});
    }
  }
};

module.exports = enhancedLogger;