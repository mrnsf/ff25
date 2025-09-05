const express = require('express');
const Joi = require('joi');
const { asyncHandler, validate } = require('../middleware/errorHandler');
const { validateESPNAuth, espnRateLimit } = require('../middleware/security');
const espnService = require('../services/espnService');
const logger = require('../utils/logger');

const router = express.Router();

// Validation schemas
const leagueParamsSchema = Joi.object({
  leagueId: Joi.number().integer().positive().default(1000540),
  season: Joi.number().integer().min(2020).max(2030).default(2025)
});

const authSchema = Joi.object({
  swid: Joi.string().pattern(/^{[A-F0-9]{8}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{12}}$/i),
  espn_s2: Joi.string().min(50)
}).and('swid', 'espn_s2'); // Both required if either is provided

const freeAgentsQuerySchema = Joi.object({
  position: Joi.string().valid('QB', 'RB', 'WR', 'TE', 'K', 'D/ST').optional(),
  limit: Joi.number().integer().min(1).max(100).default(50),
  offset: Joi.number().integer().min(0).default(0),
  sortBy: Joi.string().valid('ownership', 'adp', 'projections').default('ownership')
});

// Apply rate limiting to all ESPN routes
router.use(espnRateLimit);

// GET /api/espn/league/:leagueId/:season/teams
// Fetch all teams in the league
router.get('/league/:leagueId/:season/teams',
  validate(leagueParamsSchema, 'params'),
  validate(authSchema, 'query'),
  validateESPNAuth,
  asyncHandler(async (req, res) => {
    const { leagueId, season } = req.params;
    const { swid, espn_s2 } = req.query;
    
    logger.info('Fetching league teams', { leagueId, season });
    
    const teams = await espnService.getTeams(leagueId, season, swid, espn_s2);
    
    res.json({
      success: true,
      data: teams,
      meta: {
        leagueId: parseInt(leagueId),
        season: parseInt(season),
        count: teams.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/espn/league/:leagueId/:season/rosters
// Fetch all team rosters
router.get('/league/:leagueId/:season/rosters',
  validate(leagueParamsSchema, 'params'),
  validate(authSchema, 'query'),
  validateESPNAuth,
  asyncHandler(async (req, res) => {
    const { leagueId, season } = req.params;
    const { swid, espn_s2 } = req.query;
    
    logger.info('Fetching league rosters', { leagueId, season });
    
    const rosters = await espnService.getRosters(leagueId, season, swid, espn_s2);
    
    res.json({
      success: true,
      data: rosters,
      meta: {
        leagueId: parseInt(leagueId),
        season: parseInt(season),
        teamCount: Object.keys(rosters).length,
        totalPlayers: Object.values(rosters).reduce((sum, roster) => sum + roster.length, 0),
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/espn/league/:leagueId/:season/roster/:teamId
// Fetch specific team roster
router.get('/league/:leagueId/:season/roster/:teamId',
  validate(leagueParamsSchema, 'params'),
  validate(Joi.object({ teamId: Joi.number().integer().positive().required() }), 'params'),
  validate(authSchema, 'query'),
  validateESPNAuth,
  asyncHandler(async (req, res) => {
    const { leagueId, season, teamId } = req.params;
    const { swid, espn_s2 } = req.query;
    
    logger.info('Fetching team roster', { leagueId, season, teamId });
    
    const roster = await espnService.getTeamRoster(leagueId, season, teamId, swid, espn_s2);
    
    res.json({
      success: true,
      data: roster,
      meta: {
        leagueId: parseInt(leagueId),
        season: parseInt(season),
        teamId: parseInt(teamId),
        playerCount: roster.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/espn/league/:leagueId/:season/free-agents
// Fetch free agents with pagination
router.get('/league/:leagueId/:season/free-agents',
  validate(leagueParamsSchema, 'params'),
  validate(freeAgentsQuerySchema, 'query'),
  validate(authSchema, 'query'),
  validateESPNAuth,
  asyncHandler(async (req, res) => {
    const { leagueId, season } = req.params;
    const { position, limit, offset, sortBy, swid, espn_s2 } = req.query;
    
    logger.info('Fetching free agents', { 
      leagueId, 
      season, 
      position, 
      limit, 
      offset, 
      sortBy 
    });
    
    const result = await espnService.getFreeAgents(
      leagueId, 
      season, 
      { position, limit, offset, sortBy },
      swid, 
      espn_s2
    );
    
    res.json({
      success: true,
      data: result.players,
      meta: {
        leagueId: parseInt(leagueId),
        season: parseInt(season),
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          count: result.players.length,
          hasMore: result.hasMore,
          total: result.total
        },
        filters: {
          position: position || 'all',
          sortBy
        },
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/espn/league/:leagueId/:season/settings
// Fetch league settings (scoring, roster positions, etc.)
router.get('/league/:leagueId/:season/settings',
  validate(leagueParamsSchema, 'params'),
  validate(authSchema, 'query'),
  validateESPNAuth,
  asyncHandler(async (req, res) => {
    const { leagueId, season } = req.params;
    const { swid, espn_s2 } = req.query;
    
    logger.info('Fetching league settings', { leagueId, season });
    
    const settings = await espnService.getLeagueSettings(leagueId, season, swid, espn_s2);
    
    res.json({
      success: true,
      data: settings,
      meta: {
        leagueId: parseInt(leagueId),
        season: parseInt(season),
        timestamp: new Date().toISOString()
      }
    });
  })
);

// POST /api/espn/sync
// Sync all league data (teams, rosters, free agents)
router.post('/sync',
  validate(Joi.object({
    leagueId: Joi.number().integer().positive().default(1000540),
    season: Joi.number().integer().min(2020).max(2030).default(2025),
    swid: Joi.string().pattern(/^{[A-F0-9]{8}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{12}}$/i),
    espn_s2: Joi.string().min(50),
    forceRefresh: Joi.boolean().default(false)
  }).and('swid', 'espn_s2')),
  validateESPNAuth,
  asyncHandler(async (req, res) => {
    const { leagueId = 1000540, season = 2025, swid, espn_s2, forceRefresh = false } = req.body;
    
    logger.info('Starting ESPN data sync', { 
      leagueId, 
      season, 
      forceRefresh,
      hasAuth: !!(swid && espn_s2)
    });
    
    const syncResult = await espnService.syncLeagueData(
      leagueId, 
      season, 
      swid, 
      espn_s2, 
      forceRefresh
    );
    
    res.json({
      success: true,
      data: syncResult,
      meta: {
        leagueId,
        season,
        syncedAt: new Date().toISOString(),
        forceRefresh
      }
    });
  })
);

// GET /api/espn/health
// Health check for ESPN API connectivity
router.get('/health',
  asyncHandler(async (req, res) => {
    const health = await espnService.healthCheck();
    
    res.status(health.status === 'healthy' ? 200 : 503).json({
      success: health.status === 'healthy',
      data: health,
      timestamp: new Date().toISOString()
    });
  })
);

module.exports = router;