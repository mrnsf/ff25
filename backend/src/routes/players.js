const express = require('express');
const Joi = require('joi');
const { asyncHandler, validate } = require('../middleware/errorHandler');
const db = require('../config/database');
const logger = require('../utils/logger');

const router = express.Router();

// Validation schemas
const playerQuerySchema = Joi.object({
  position: Joi.string().valid('QB', 'RB', 'WR', 'TE', 'K', 'D/ST').optional(),
  team: Joi.string().length(3).optional(),
  injured: Joi.boolean().optional(),
  limit: Joi.number().integer().min(1).max(100).default(50),
  offset: Joi.number().integer().min(0).default(0),
  search: Joi.string().min(2).max(50).optional()
});

const playerIdSchema = Joi.object({
  playerId: Joi.number().integer().positive().required()
});

// GET /api/players
// Get players with filtering and pagination
router.get('/',
  validate(playerQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { position, team, injured, limit, offset, search } = req.query;
    
    let whereConditions = [];
    let queryParams = [];
    let paramIndex = 1;
    
    // Build WHERE conditions
    if (position) {
      const positionMap = {
        'QB': 1, 'RB': 2, 'WR': 3, 'TE': 4, 'K': 5, 'D/ST': 16
      };
      whereConditions.push(`p.default_position_id = $${paramIndex}`);
      queryParams.push(positionMap[position]);
      paramIndex++;
    }
    
    if (team) {
      whereConditions.push(`p.pro_team = $${paramIndex}`);
      queryParams.push(team.toUpperCase());
      paramIndex++;
    }
    
    if (injured !== undefined) {
      whereConditions.push(`p.injured = $${paramIndex}`);
      queryParams.push(injured);
      paramIndex++;
    }
    
    if (search) {
      whereConditions.push(`(p.full_name ILIKE $${paramIndex} OR p.first_name ILIKE $${paramIndex} OR p.last_name ILIKE $${paramIndex})`);
      queryParams.push(`%${search}%`);
      paramIndex++;
    }
    
    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
    
    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM players p
      ${whereClause}
    `;
    
    const countResult = await db.all(countQuery, queryParams);
    const total = parseInt(countResult[0].total);
    
    // Get players with pagination
    const playersQuery = `
      SELECT 
        p.*,
        CASE 
          WHEN p.default_position_id = 1 THEN 'QB'
          WHEN p.default_position_id = 2 THEN 'RB'
          WHEN p.default_position_id = 3 THEN 'WR'
          WHEN p.default_position_id = 4 THEN 'TE'
          WHEN p.default_position_id = 5 THEN 'K'
          WHEN p.default_position_id = 16 THEN 'D/ST'
          ELSE 'UNKNOWN'
        END as position,
        r.team_id,
        r.lineup_slot_id,
        fa.ownership_percentage,
        fa.added_watch_percentage
      FROM players p
      LEFT JOIN rosters r ON p.espn_id = r.player_id
      LEFT JOIN free_agents fa ON p.espn_id = fa.player_id
      ${whereClause}
      ORDER BY p.full_name
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    
    queryParams.push(limit, offset);
    
    const playersResult = await db.all(playersQuery, queryParams);
    
    logger.info('Players fetched', {
      filters: { position, team, injured, search },
      total,
      returned: playersResult.length,
      limit,
      offset
    });
    
    res.json({
      success: true,
      data: playersResult,
      meta: {
        pagination: {
          total,
          limit,
          offset,
          count: playersResult.length,
          hasMore: offset + limit < total
        },
        filters: {
          position: position || null,
          team: team || null,
          injured: injured !== undefined ? injured : null,
          search: search || null
        },
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/players/:playerId
// Get specific player details
router.get('/:playerId',
  validate(playerIdSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { playerId } = req.params;
    
    const playerQuery = `
      SELECT 
        p.*,
        CASE 
          WHEN p.default_position_id = 1 THEN 'QB'
          WHEN p.default_position_id = 2 THEN 'RB'
          WHEN p.default_position_id = 3 THEN 'WR'
          WHEN p.default_position_id = 4 THEN 'TE'
          WHEN p.default_position_id = 5 THEN 'K'
          WHEN p.default_position_id = 16 THEN 'D/ST'
          ELSE 'UNKNOWN'
        END as position,
        r.team_id,
        r.lineup_slot_id,
        r.acquisition_date,
        fa.ownership_percentage,
        fa.added_watch_percentage,
        t.name as team_name,
        t.abbrev as team_abbrev
      FROM players p
      LEFT JOIN rosters r ON p.espn_id = r.player_id
      LEFT JOIN teams t ON r.team_id = t.id
      LEFT JOIN free_agents fa ON p.espn_id = fa.player_id
      WHERE p.espn_id = $1
    `;
    
    const playerResult = await db.all(playerQuery, [playerId]);
    
    if (playerResult.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Player not found',
        timestamp: new Date().toISOString()
      });
    }
    
    const player = playerResult[0];
    
    // Get player stats
    const statsQuery = `
      SELECT *
      FROM player_stats
      WHERE player_id = $1
      ORDER BY season DESC, week DESC
      LIMIT 20
    `;
    
    const statsResult = await db.all(statsQuery, [playerId]);
    
    // Get recent news
    const newsQuery = `
      SELECT 
        url,
        title,
        outlet,
        published_at,
        injury_status,
        practice_participation,
        role_change,
        coach_sentiment,
        weather_flag,
        impact_percentage,
        outlet_trusted
      FROM news_articles
      WHERE player_id = $1
        AND published_at > NOW() - INTERVAL '7 days'
      ORDER BY published_at DESC
      LIMIT 10
    `;
    
    const newsResult = await db.all(newsQuery, [playerId]);
    
    logger.info('Player details fetched', {
      playerId,
      hasStats: statsResult.length > 0,
      newsCount: newsResult.length
    });
    
    res.json({
      success: true,
      data: {
        player,
        stats: statsResult,
        news: newsResult
      },
      meta: {
        playerId: parseInt(playerId),
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/players/:playerId/stats
// Get player statistics with filtering
router.get('/:playerId/stats',
  validate(playerIdSchema, 'params'),
  validate(Joi.object({
    season: Joi.number().integer().min(2020).max(2030).optional(),
    week: Joi.number().integer().min(1).max(18).optional(),
    limit: Joi.number().integer().min(1).max(50).default(20)
  }), 'query'),
  asyncHandler(async (req, res) => {
    const { playerId } = req.params;
    const { season, week, limit } = req.query;
    
    let whereConditions = ['player_id = $1'];
    let queryParams = [playerId];
    let paramIndex = 2;
    
    if (season) {
      whereConditions.push(`season = $${paramIndex}`);
      queryParams.push(season);
      paramIndex++;
    }
    
    if (week) {
      whereConditions.push(`week = $${paramIndex}`);
      queryParams.push(week);
      paramIndex++;
    }
    
    const statsQuery = `
      SELECT *
      FROM player_stats
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY season DESC, week DESC
      LIMIT $${paramIndex}
    `;
    
    queryParams.push(limit);
    
    const statsResult = await db.all(statsQuery, queryParams);
    
    logger.info('Player stats fetched', {
      playerId,
      season,
      week,
      count: statsResult.length
    });
    
    res.json({
      success: true,
      data: statsResult,
      meta: {
        playerId: parseInt(playerId),
        filters: { season, week },
        count: statsResult.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/players/:playerId/news
// Get player news
router.get('/:playerId/news',
  validate(playerIdSchema, 'params'),
  validate(Joi.object({
    days: Joi.number().integer().min(1).max(30).default(7),
    limit: Joi.number().integer().min(1).max(50).default(20),
    trustedOnly: Joi.boolean().default(false)
  }), 'query'),
  asyncHandler(async (req, res) => {
    const { playerId } = req.params;
    const { days, limit, trustedOnly } = req.query;
    
    let whereConditions = [
      'player_id = $1',
      `published_at > NOW() - INTERVAL '${days} days'`
    ];
    let queryParams = [playerId];
    
    if (trustedOnly) {
      whereConditions.push('outlet_trusted = true');
    }
    
    const newsQuery = `
      SELECT 
        url,
        title,
        outlet,
        published_at,
        injury_status,
        practice_participation,
        role_change,
        coach_sentiment,
        weather_flag,
        impact_percentage,
        outlet_trusted,
        processed
      FROM news_articles
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY published_at DESC
      LIMIT $2
    `;
    
    queryParams.push(limit);
    
    const newsResult = await db.all(newsQuery, queryParams);
    
    logger.info('Player news fetched', {
      playerId,
      days,
      trustedOnly,
      count: newsResult.length
    });
    
    res.json({
      success: true,
      data: newsResult,
      meta: {
        playerId: parseInt(playerId),
        filters: { days, trustedOnly },
        count: newsResult.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/players/search/:query
// Search players by name
router.get('/search/:query',
  validate(Joi.object({
    query: Joi.string().min(2).max(50).required()
  }), 'params'),
  validate(Joi.object({
    limit: Joi.number().integer().min(1).max(20).default(10)
  }), 'query'),
  asyncHandler(async (req, res) => {
    const { query } = req.params;
    const { limit } = req.query;
    
    const searchQuery = `
      SELECT 
        p.espn_id,
        p.full_name,
        p.first_name,
        p.last_name,
        CASE 
          WHEN p.default_position_id = 1 THEN 'QB'
          WHEN p.default_position_id = 2 THEN 'RB'
          WHEN p.default_position_id = 3 THEN 'WR'
          WHEN p.default_position_id = 4 THEN 'TE'
          WHEN p.default_position_id = 5 THEN 'K'
          WHEN p.default_position_id = 16 THEN 'D/ST'
          ELSE 'UNKNOWN'
        END as position,
        p.pro_team,
        p.injured,
        r.team_id,
        fa.ownership_percentage
      FROM players p
      LEFT JOIN rosters r ON p.espn_id = r.player_id
      LEFT JOIN free_agents fa ON p.espn_id = fa.player_id
      WHERE p.full_name ILIKE $1 
         OR p.first_name ILIKE $1 
         OR p.last_name ILIKE $1
      ORDER BY 
        CASE WHEN p.full_name ILIKE $2 THEN 1 ELSE 2 END,
        p.full_name
      LIMIT $3
    `;
    
    const searchResult = await db.all(searchQuery, [
      `%${query}%`,
      `${query}%`, // Exact prefix match gets priority
      limit
    ]);
    
    logger.info('Player search performed', {
      query,
      results: searchResult.length
    });
    
    res.json({
      success: true,
      data: searchResult,
      meta: {
        query,
        count: searchResult.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

module.exports = router;