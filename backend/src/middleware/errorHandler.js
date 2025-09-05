const logger = require('../utils/logger');
const { redactSensitiveData } = require('./security');

// Custom error class for application errors
class AppError extends Error {
  constructor(message, statusCode = 500, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.name = this.constructor.name;
    
    Error.captureStackTrace(this, this.constructor);
  }
}

// ESPN API specific error class
class ESPNError extends AppError {
  constructor(message, statusCode = 500, espnStatusCode = null) {
    super(message, statusCode);
    this.espnStatusCode = espnStatusCode;
    this.name = 'ESPNError';
  }
}

// Database error class
class DatabaseError extends AppError {
  constructor(message, originalError = null) {
    super(message, 500);
    this.originalError = originalError;
    this.name = 'DatabaseError';
  }
}

// Validation error class
class ValidationError extends AppError {
  constructor(message, field = null) {
    super(message, 400);
    this.field = field;
    this.name = 'ValidationError';
  }
}

// Handle different types of errors
const handleDatabaseError = (error) => {
  logger.error('Database error:', {
    code: error.code,
    message: redactSensitiveData(error.message),
    detail: error.detail ? redactSensitiveData(error.detail) : null
  });
  
  // Common PostgreSQL error codes
  switch (error.code) {
    case '23505': // Unique violation
      return new AppError('Duplicate entry found', 409);
    case '23503': // Foreign key violation
      return new AppError('Referenced record not found', 400);
    case '23502': // Not null violation
      return new AppError('Required field missing', 400);
    case '42P01': // Undefined table
      return new AppError('Database table not found', 500);
    case '42703': // Undefined column
      return new AppError('Database column not found', 500);
    case 'ECONNREFUSED':
      return new AppError('Database connection refused', 503);
    case 'ETIMEDOUT':
      return new AppError('Database connection timeout', 503);
    default:
      return new AppError('Database operation failed', 500);
  }
};

const handleESPNError = (error, statusCode) => {
  logger.error('ESPN API error:', {
    statusCode,
    message: redactSensitiveData(error.message || 'Unknown ESPN error'),
    url: error.config ? redactSensitiveData(error.config.url) : null
  });
  
  switch (statusCode) {
    case 401:
      return new ESPNError('ESPN authentication failed. Please check your SWID and espn_s2 cookies.', 401, statusCode);
    case 403:
      return new ESPNError('Access denied to ESPN league. Verify league privacy settings and credentials.', 403, statusCode);
    case 404:
      return new ESPNError('ESPN league or resource not found. Check league ID and season.', 404, statusCode);
    case 429:
      return new ESPNError('ESPN API rate limit exceeded. Please try again later.', 429, statusCode);
    case 500:
    case 502:
    case 503:
    case 504:
      return new ESPNError('ESPN API is currently unavailable. Please try again later.', 503, statusCode);
    default:
      return new ESPNError(`ESPN API error (${statusCode})`, 500, statusCode);
  }
};

const handleValidationError = (error) => {
  if (error.details && Array.isArray(error.details)) {
    const messages = error.details.map(detail => detail.message);
    return new ValidationError(messages.join(', '));
  }
  
  return new ValidationError(error.message || 'Validation failed');
};

// Main error handler middleware
const errorHandler = (error, req, res, next) => {
  let appError = error;
  
  // Convert known error types to AppError instances
  if (error.code && (error.code.startsWith('23') || error.code.startsWith('42') || ['ECONNREFUSED', 'ETIMEDOUT'].includes(error.code))) {
    appError = handleDatabaseError(error);
  } else if (error.response && error.response.status) {
    // Axios error from ESPN API
    appError = handleESPNError(error, error.response.status);
  } else if (error.isJoi || error.name === 'ValidationError') {
    appError = handleValidationError(error);
  } else if (!error.isOperational) {
    // Unknown error - log full details but don't expose to client
    logger.error('Unexpected error:', {
      message: redactSensitiveData(error.message),
      stack: error.stack,
      url: req.originalUrl,
      method: req.method,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });
    
    appError = new AppError('Internal server error', 500);
  }
  
  // Log operational errors
  if (appError.isOperational && appError.statusCode >= 500) {
    logger.error('Operational error:', {
      message: redactSensitiveData(appError.message),
      statusCode: appError.statusCode,
      url: req.originalUrl,
      method: req.method,
      ip: req.ip
    });
  }
  
  // Prepare error response
  const errorResponse = {
    error: redactSensitiveData(appError.message),
    statusCode: appError.statusCode,
    timestamp: new Date().toISOString()
  };
  
  // Add additional fields for development
  if (process.env.NODE_ENV === 'development') {
    errorResponse.stack = appError.stack;
    
    if (appError.field) {
      errorResponse.field = appError.field;
    }
    
    if (appError.espnStatusCode) {
      errorResponse.espnStatusCode = appError.espnStatusCode;
    }
  }
  
  // Send error response
  res.status(appError.statusCode || 500).json(errorResponse);
};

// 404 handler
const notFound = (req, res, next) => {
  const error = new AppError(`Route ${req.originalUrl} not found`, 404);
  next(error);
};

// Async error wrapper
const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Validation middleware using Joi
const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    const { error } = schema.validate(req[property], {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: true
    });
    
    if (error) {
      return next(new ValidationError(error.details.map(detail => detail.message).join(', ')));
    }
    
    next();
  };
};

module.exports = {
  AppError,
  ESPNError,
  DatabaseError,
  ValidationError,
  errorHandler,
  notFound,
  asyncHandler,
  validate
};