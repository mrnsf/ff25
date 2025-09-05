const logger = require('../utils/logger');

// Redact sensitive data from strings (for logging and error messages)
const redactSensitiveData = (text) => {
  if (typeof text !== 'string') return text;
  
  // Redact SWID patterns
  text = text.replace(/SWID[=:]\s*["{]?[A-F0-9-]{36}["}]?/gi, 'SWID=[REDACTED]');
  
  // Redact espn_s2 patterns (long base64-like strings)
  text = text.replace(/espn_s2[=:]\s*[A-Za-z0-9+/=%]+/gi, 'espn_s2=[REDACTED]');
  
  // Redact Cookie headers
  text = text.replace(/Cookie:\s*[^\r\n]+/gi, 'Cookie: [REDACTED]');
  
  // Redact Authorization headers
  text = text.replace(/Authorization:\s*[^\r\n]+/gi, 'Authorization: [REDACTED]');
  
  return text;
};

// Middleware to redact sensitive data from request/response
const redactMiddleware = (req, res, next) => {
  // Store original methods
  const originalSend = res.send;
  const originalJson = res.json;
  
  // Override res.send to redact sensitive data
  res.send = function(data) {
    if (typeof data === 'string') {
      data = redactSensitiveData(data);
    }
    return originalSend.call(this, data);
  };
  
  // Override res.json to redact sensitive data
  res.json = function(data) {
    if (typeof data === 'object' && data !== null) {
      data = redactSensitiveObject(data);
    }
    return originalJson.call(this, data);
  };
  
  next();
};

// Redact sensitive data from objects
const redactSensitiveObject = (obj) => {
  if (typeof obj !== 'object' || obj === null) return obj;
  
  const sensitiveKeys = ['swid', 'espn_s2', 'cookie', 'authorization', 'password', 'token'];
  const redacted = Array.isArray(obj) ? [...obj] : { ...obj };
  
  for (const key in redacted) {
    if (sensitiveKeys.some(sensitive => key.toLowerCase().includes(sensitive))) {
      redacted[key] = '[REDACTED]';
    } else if (typeof redacted[key] === 'object' && redacted[key] !== null) {
      redacted[key] = redactSensitiveObject(redacted[key]);
    }
  }
  
  return redacted;
};

// Validate ESPN credentials format
const validateESPNCredentials = (swid, espnS2) => {
  const errors = [];
  
  if (!swid || !espnS2) {
    errors.push('Both SWID and espn_s2 are required for private leagues');
    return { valid: false, errors };
  }
  
  // SWID should be a UUID in braces
  const swidPattern = /^{[A-F0-9]{8}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{12}}$/i;
  if (!swidPattern.test(swid)) {
    errors.push('SWID must be a valid UUID format in braces: {XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}');
  }
  
  // espn_s2 should be a long base64-like string
  if (espnS2.length < 50) {
    errors.push('espn_s2 appears to be too short, please verify the full cookie value');
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
};

// Create secure cookie header for ESPN requests
const createESPNCookieHeader = (swid, espnS2) => {
  const validation = validateESPNCredentials(swid, espnS2);
  
  if (!validation.valid) {
    throw new Error(`Invalid ESPN credentials: ${validation.errors.join(', ')}`);
  }
  
  return `SWID=${swid}; espn_s2=${espnS2}`;
};

// Middleware to validate ESPN credentials in requests
const validateESPNAuth = (req, res, next) => {
  const { swid, espn_s2 } = req.body || req.query || {};
  
  if (swid || espn_s2) {
    const validation = validateESPNCredentials(swid, espn_s2);
    
    if (!validation.valid) {
      logger.security('Invalid ESPN credentials provided', {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        errors: validation.errors
      });
      
      return res.status(400).json({
        error: 'Invalid ESPN credentials',
        details: validation.errors
      });
    }
  }
  
  next();
};

// Rate limiting for ESPN API calls
const espnRateLimit = (() => {
  const requests = new Map();
  const WINDOW_MS = 60000; // 1 minute
  const MAX_REQUESTS = 30; // Max requests per window
  
  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    
    if (!requests.has(key)) {
      requests.set(key, []);
    }
    
    const userRequests = requests.get(key);
    
    // Remove old requests outside the window
    const validRequests = userRequests.filter(time => now - time < WINDOW_MS);
    
    if (validRequests.length >= MAX_REQUESTS) {
      logger.security('ESPN API rate limit exceeded', {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        requestCount: validRequests.length
      });
      
      return res.status(429).json({
        error: 'Rate limit exceeded',
        message: `Maximum ${MAX_REQUESTS} requests per minute allowed`
      });
    }
    
    validRequests.push(now);
    requests.set(key, validRequests);
    
    next();
  };
})();

// Security headers middleware
const securityHeaders = (req, res, next) => {
  // Prevent credential leakage in error responses
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '1; mode=block',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  
  next();
};

// Clean up expired rate limit entries periodically
setInterval(() => {
  const now = Date.now();
  const WINDOW_MS = 60000;
  
  // This would be implemented if we had access to the requests Map
  // For now, it's handled within the rate limiter
}, 300000); // Clean up every 5 minutes

module.exports = {
  redactSensitiveData,
  redactMiddleware,
  redactSensitiveObject,
  validateESPNCredentials,
  createESPNCookieHeader,
  validateESPNAuth,
  espnRateLimit,
  securityHeaders
};