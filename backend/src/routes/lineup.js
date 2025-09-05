const express = require('express');
const Joi = require('joi');
const axios = require('axios');
const { asyncHandler, validate } = require('../middleware/errorHandler');
const db = require('../config/database');
const logger = require('../utils/logger');

const router = express.Router();

// ML Engine configuration
const ML_ENGINE_URL = process.env.ML_ENGINE_URL || 'http://ml-engine:8000';
const STATS_SERVICE_URL = process.env.STATS_SERVICE_URL || 'http://stats-service:8000';
const NEWS_SERVICE_URL = process.env.NEWS_SERVICE_URL || 'http://news-service:8000';

// Validation schemas
const lineupRequestSchema = Joi.object({
  teamId: Joi.number().integer().positive().required(),
  season: Joi.number().integer().min(2020).max(2030).default(2025),
  week: Joi.number().integer().min(1).max(18).required(),
  newsWeight: Joi.number().min(0).max(0.3).default(0.2),
  riskTolerance: Joi.string().valid('low', 'medium', 'high').default('medium')
});

const decisionParamsSchema = Joi.object({
  teamId: Joi.number().integer().positive().required(),
  season: Joi.number().integer().min(2020).max(2030).default(2025),
  week: Joi.number().integer().min(1).max(18).required()
});

// POST /api/lineup/recommend
// Generate lineup recommendations using ML engine
router.post('/recommend',
  validate(lineupRequestSchema),
  asyncHandler(async (req, res) => {
    const { teamId, season, week, newsWeight, riskTolerance } = req.body;
    
    logger.info('Generating ML-powered lineup recommendations', {
      teamId,
      season,
      week,
      newsWeight,
      riskTolerance
    });
    
    try {
      // Get team roster with enhanced data
      const rosterQuery = `
        SELECT 
          p.espn_id,
          p.full_name,
          p.default_position_id,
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
          r.lineup_slot_id,
          -- Recent performance metrics
          (
            SELECT AVG(ps.fantasy_points)
            FROM player_stats ps
            WHERE ps.player_id = p.espn_id
              AND ps.season = $2
              AND ps.week >= GREATEST(1, $3 - 4)
              AND ps.week < $3
          ) as avg_recent_points,
          (
            SELECT STDDEV(ps.fantasy_points)
            FROM player_stats ps
            WHERE ps.player_id = p.espn_id
              AND ps.season = $2
              AND ps.week >= GREATEST(1, $3 - 4)
              AND ps.week < $3
          ) as recent_variance,
          -- Season averages
          (
            SELECT AVG(ps.fantasy_points)
            FROM player_stats ps
            WHERE ps.player_id = p.espn_id
              AND ps.season = $2
              AND ps.week < $3
          ) as season_avg_points,
          (
            SELECT COUNT(*)
            FROM player_stats ps
            WHERE ps.player_id = p.espn_id
              AND ps.season = $2
              AND ps.week < $3
          ) as games_played,
          -- Usage metrics
          (
            SELECT AVG(ps.target_share)
            FROM player_stats ps
            WHERE ps.player_id = p.espn_id
              AND ps.season = $2
              AND ps.week >= GREATEST(1, $3 - 4)
              AND ps.week < $3
          ) as avg_target_share,
          (
            SELECT AVG(ps.rush_share)
            FROM player_stats ps
            WHERE ps.player_id = p.espn_id
              AND ps.season = $2
              AND ps.week >= GREATEST(1, $3 - 4)
              AND ps.week < $3
          ) as avg_rush_share
        FROM rosters r
        JOIN players p ON r.player_id = p.espn_id
        WHERE r.team_id = $1
        ORDER BY p.default_position_id, p.full_name
      `;
      
      const rosterResult = await db.all(rosterQuery, [teamId, season, week]);
      
      if (rosterResult.length === 0) {
        return res.status(404).json({
          success: false,
          error: 'Team roster not found',
          timestamp: new Date().toISOString()
        });
      }
      
      // Prepare player features for ML engine
      const playerFeatures = await Promise.all(
        rosterResult.map(async (player) => {
          // Get news sentiment for player
          const newsData = await getPlayerNewsSentiment(player.espn_id);
          
          // Get matchup data
          const matchupData = await getPlayerMatchupData(player.espn_id, player.pro_team, week);
          
          return {
            player_id: player.espn_id,
            position: player.position,
            team: player.pro_team || 'UNK',
            opponent: matchupData.opponent || 'UNK',
            home_game: matchupData.home_game || true,
            
            // Usage metrics
            snap_share: 0.7, // Placeholder - would come from stats service
            target_share: player.avg_target_share || 0.0,
            rush_share: player.avg_rush_share || 0.0,
            red_zone_share: 0.15, // Placeholder
            
            // Performance metrics
            avg_fantasy_points: player.avg_recent_points || 0.0,
            fantasy_points_variance: player.recent_variance || 0.0,
            trend_slope: 0.0, // Would calculate from recent games
            
            // Matchup metrics
            defense_rank_vs_position: matchupData.defense_rank || 16,
            defense_fp_allowed_avg: matchupData.fp_allowed || 0.0,
            defense_fp_allowed_trend: 0.0,
            
            // News sentiment
            news_sentiment_score: newsData.sentiment_score || 0.0,
            injury_risk_score: newsData.injury_risk || 0.0,
            role_change_score: newsData.role_change || 0.0,
            
            // Weather
            weather_score: 0.0, // Placeholder
            
            // Historical
            season_avg_points: player.season_avg_points || 0.0,
            games_played: player.games_played || 0,
            consistency_score: calculateConsistency(player.avg_recent_points, player.recent_variance)
          };
        })
      );
      
      // Call ML engine for predictions
      const mlRequest = {
        team_id: teamId,
        season: season,
        week: week,
        players: playerFeatures,
        settings: {
          news_weight: newsWeight,
          risk_tolerance: riskTolerance,
          lineup_constraints: {
            QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, 'D/ST': 1, K: 1
          }
        }
      };
      
      logger.info('Calling ML engine for predictions', {
        teamId,
        playerCount: playerFeatures.length
      });
      
      const mlResponse = await axios.post(`${ML_ENGINE_URL}/predict/lineup`, mlRequest, {
        timeout: 30000
      });
      
      if (!mlResponse.data.success) {
        throw new Error('ML engine prediction failed');
      }
      
      const { predictions, recommendation } = mlResponse.data.data;
      
      // Store decisions in database
      const decisionId = await storeMLLineupDecision(
        teamId,
        season,
        week,
        predictions,
        recommendation,
        newsWeight,
        riskTolerance
      );
      
      logger.info('ML-powered lineup recommendations generated', {
        teamId,
        season,
        week,
        decisionId,
        totalProjectedPoints: recommendation.total_projected_points,
        confidence: recommendation.confidence
      });
      
      res.json({
        success: true,
        data: {
          decisionId,
          predictions,
          recommendation,
          settings: {
            newsWeight,
            riskTolerance,
            season,
            week
          }
        },
        meta: {
          teamId,
          season,
          week,
          generatedAt: new Date().toISOString(),
          mlEngine: true
        }
      });
      
    } catch (error) {
      logger.error('ML lineup recommendation failed', {
        teamId,
        season,
        week,
        error: error.message
      });
      
      // Fallback to simple logic if ML engine fails
      return generateFallbackRecommendations(req, res);
    }
  })
);

// GET /api/lineup/:teamId/:season/:week
// Get existing lineup decisions
router.get('/:teamId/:season/:week',
  validate(decisionParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { teamId, season, week } = req.params;
    
    const decisionsQuery = `
      SELECT 
        ld.*,
        p.full_name,
        p.default_position_id,
        CASE 
          WHEN p.default_position_id = 1 THEN 'QB'
          WHEN p.default_position_id = 2 THEN 'RB'
          WHEN p.default_position_id = 3 THEN 'WR'
          WHEN p.default_position_id = 4 THEN 'TE'
          WHEN p.default_position_id = 5 THEN 'K'
          WHEN p.default_position_id = 16 THEN 'D/ST'
          ELSE 'UNKNOWN'
        END as position
      FROM lineup_decisions ld
      JOIN players p ON ld.player_id = p.espn_id
      WHERE ld.team_id = $1 
        AND ld.season = $2 
        AND ld.week = $3
      ORDER BY ld.created_at DESC, ld.lineup_slot_id
    `;
    
    const decisionsResult = await db.all(decisionsQuery, [teamId, season, week]);
    
    logger.info('Lineup decisions retrieved', {
      teamId,
      season,
      week,
      count: decisionsResult.length
    });
    
    res.json({
      success: true,
      data: decisionsResult,
      meta: {
        teamId: parseInt(teamId),
        season: parseInt(season),
        week: parseInt(week),
        count: decisionsResult.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

// GET /api/lineup/:teamId/:season/:week/audit
// Get detailed audit trail for lineup decisions
router.get('/:teamId/:season/:week/audit',
  validate(decisionParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { teamId, season, week } = req.params;
    
    const auditQuery = `
      SELECT 
        ld.*,
        p.full_name,
        p.default_position_id,
        CASE 
          WHEN p.default_position_id = 1 THEN 'QB'
          WHEN p.default_position_id = 2 THEN 'RB'
          WHEN p.default_position_id = 3 THEN 'WR'
          WHEN p.default_position_id = 4 THEN 'TE'
          WHEN p.default_position_id = 5 THEN 'K'
          WHEN p.default_position_id = 16 THEN 'D/ST'
          ELSE 'UNKNOWN'
        END as position,
        -- Get recent stats
        (
          SELECT json_agg(
            json_build_object(
              'week', ps.week,
              'fantasy_points', ps.fantasy_points,
              'snap_count', ps.snap_count,
              'target_share', ps.target_share
            )
          )
          FROM player_stats ps
          WHERE ps.player_id = ld.player_id
            AND ps.season = ld.season
            AND ps.week < ld.week
          ORDER BY ps.week DESC
          LIMIT 4
        ) as recent_stats,
        -- Get recent news
        (
          SELECT json_agg(
            json_build_object(
              'title', na.title,
              'outlet', na.outlet,
              'published_at', na.published_at,
              'injury_status', na.injury_status,
              'impact_percentage', na.impact_percentage
            )
          )
          FROM news_articles na
          WHERE na.player_id = ld.player_id
            AND na.published_at > NOW() - INTERVAL '7 days'
          ORDER BY na.published_at DESC
          LIMIT 5
        ) as recent_news
      FROM lineup_decisions ld
      JOIN players p ON ld.player_id = p.espn_id
      WHERE ld.team_id = $1 
        AND ld.season = $2 
        AND ld.week = $3
      ORDER BY ld.final_score DESC
    `;
    
    const auditResult = await db.all(auditQuery, [teamId, season, week]);
    
    logger.info('Lineup audit retrieved', {
      teamId,
      season,
      week,
      count: auditResult.length
    });
    
    res.json({
      success: true,
      data: auditResult,
      meta: {
        teamId: parseInt(teamId),
        season: parseInt(season),
        week: parseInt(week),
        count: auditResult.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

// DELETE /api/lineup/:teamId/:season/:week
// Clear lineup decisions for re-generation
router.delete('/:teamId/:season/:week',
  validate(decisionParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { teamId, season, week } = req.params;
    
    const deleteResult = await db.all(`
      DELETE FROM lineup_decisions
      WHERE team_id = $1 AND season = $2 AND week = $3
    `, [teamId, season, week]);
    
    logger.info('Lineup decisions cleared', {
      teamId,
      season,
      week,
      deletedCount: deleteResult.rowCount
    });
    
    res.json({
      success: true,
      data: {
        deletedCount: deleteResult.rowCount
      },
      meta: {
        teamId: parseInt(teamId),
        season: parseInt(season),
        week: parseInt(week),
        timestamp: new Date().toISOString()
      }
    });
  })
);

// Helper function to store lineup decision
async function storeLineupDecision(teamId, season, week, startingLineup, newsWeight, riskTolerance) {
  const decisionId = require('uuid').v4();
  
  await db.transaction(async (client) => {
    // Clear existing decisions for this team/week
    await client.query(`
      DELETE FROM lineup_decisions
      WHERE team_id = $1 AND season = $2 AND week = $3
    `, [teamId, season, week]);
    
    // Insert new decisions
    for (const [slotId, decision] of Object.entries(startingLineup)) {
      await client.query(`
        INSERT INTO lineup_decisions (
          team_id, player_id, lineup_slot_id, season, week,
          baseline_projection, matchup_adjustment, news_adjustment,
          risk_penalty, final_score, confidence, recommended_action,
          reasoning, news_weight, risk_tolerance
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      `, [
        teamId,
        decision.player.espn_id,
        parseInt(slotId),
        season,
        week,
        decision.baselineProjection,
        decision.matchupAdjustment,
        decision.newsAdjustment,
        decision.riskPenalty,
        decision.finalScore,
        decision.confidence,
        'START',
        JSON.stringify(decision.reasoning),
        newsWeight,
        riskTolerance
      ]);
    }
  });
  
  return decisionId;
}

module.exports = router;

// Helper functions for ML-enhanced lineup recommendations

async function getPlayerNewsSentiment(playerId) {
  try {
    const response = await axios.get(`${NEWS_SERVICE_URL}/players/${playerId}/news`, {
      params: { days: 7, trusted_only: true },
      timeout: 5000
    });
    
    if (response.data.success && response.data.data.length > 0) {
      const articles = response.data.data;
      
      // Calculate sentiment scores
      let sentimentScore = 0;
      let injuryRisk = 0;
      let roleChange = 0;
      
      for (const article of articles) {
        // Sentiment scoring
        if (article.coach_sentiment === 'positive') sentimentScore += 0.2;
        else if (article.coach_sentiment === 'negative') sentimentScore -= 0.2;
        
        // Injury risk
        if (article.injury_status === 'OUT') injuryRisk += 1.0;
        else if (article.injury_status === 'DOUBTFUL') injuryRisk += 0.7;
        else if (article.injury_status === 'QUESTIONABLE') injuryRisk += 0.3;
        
        // Role change
        if (article.role_change === 'up') roleChange += 0.3;
        else if (article.role_change === 'down') roleChange -= 0.3;
      }
      
      return {
        sentiment_score: Math.max(-1, Math.min(1, sentimentScore)),
        injury_risk: Math.max(0, Math.min(1, injuryRisk)),
        role_change: Math.max(-1, Math.min(1, roleChange))
      };
    }
    
    return { sentiment_score: 0, injury_risk: 0, role_change: 0 };
  } catch (error) {
    logger.warn('Failed to get news sentiment', { playerId, error: error.message });
    return { sentiment_score: 0, injury_risk: 0, role_change: 0 };
  }
}

async function getPlayerMatchupData(playerId, team, week) {
  try {
    // Get opponent from schedule (placeholder logic)
    const opponent = getOpponentForWeek(team, week);
    
    // Get defense stats from stats service
    const response = await axios.get(`${STATS_SERVICE_URL}/defense/matchups`, {
      params: {
        teams: opponent,
        positions: 'QB,RB,WR,TE',
        season: 2025
      },
      timeout: 5000
    });
    
    if (response.data.success && response.data.data.length > 0) {
      const defenseData = response.data.data[0];
      
      return {
        opponent: opponent,
        home_game: Math.random() > 0.5, // Placeholder
        defense_rank: Math.floor(Math.random() * 32) + 1, // Placeholder
        fp_allowed: defenseData.season_avg_allowed || 0
      };
    }
    
    return {
      opponent: opponent,
      home_game: true,
      defense_rank: 16,
      fp_allowed: 0
    };
  } catch (error) {
    logger.warn('Failed to get matchup data', { playerId, team, error: error.message });
    return {
      opponent: 'UNK',
      home_game: true,
      defense_rank: 16,
      fp_allowed: 0
    };
  }
}

function getOpponentForWeek(team, week) {
  // Placeholder opponent mapping - would use real NFL schedule
  const opponents = {
    'BUF': 'MIA', 'MIA': 'BUF', 'NE': 'NYJ', 'NYJ': 'NE',
    'BAL': 'CIN', 'CIN': 'BAL', 'CLE': 'PIT', 'PIT': 'CLE',
    'HOU': 'IND', 'IND': 'HOU', 'JAX': 'TEN', 'TEN': 'JAX',
    'DEN': 'KC', 'KC': 'DEN', 'LV': 'LAC', 'LAC': 'LV'
  };
  
  return opponents[team] || 'UNK';
}

function calculateConsistency(avgPoints, variance) {
  if (!avgPoints || !variance || variance === 0) return 0.5;
  
  // Coefficient of variation inverse (lower variance = higher consistency)
  const cv = variance / avgPoints;
  return Math.max(0, Math.min(1, 1 - cv));
}

async function storeMLLineupDecision(teamId, season, week, predictions, recommendation, newsWeight, riskTolerance) {
  const decisionId = require('uuid').v4();
  
  try {
    await db.transaction(async (client) => {
      // Clear existing decisions
      await client.query(`
        DELETE FROM lineup_decisions
        WHERE team_id = $1 AND season = $2 AND week = $3
      `, [teamId, season, week]);
      
      // Store predictions for each player
      for (const prediction of predictions) {
        const lineupSlot = getLineupSlotForPosition(prediction.player_id, recommendation.lineup);
        const isStarting = Object.values(recommendation.lineup).includes(prediction.player_id);
        
        await client.query(`
          INSERT INTO lineup_decisions (
            team_id, player_id, lineup_slot_id, season, week,
            baseline_projection, matchup_adjustment, news_adjustment,
            risk_penalty, final_score, confidence, recommended_action,
            reasoning, news_weight, risk_tolerance
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        `, [
          teamId,
          prediction.player_id,
          lineupSlot,
          season,
          week,
          prediction.predicted_points,
          0, // matchup adjustment (included in ML prediction)
          0, // news adjustment (included in ML prediction)
          0, // risk penalty (included in ML prediction)
          prediction.predicted_points,
          prediction.confidence,
          isStarting ? 'START' : 'BENCH',
          JSON.stringify(prediction.reasoning),
          newsWeight,
          riskTolerance
        ]);
      }
    });
    
    return decisionId;
  } catch (error) {
    logger.error('Failed to store ML lineup decision', { error: error.message });
    throw error;
  }
}

function getLineupSlotForPosition(playerId, lineup) {
  // Find which slot this player is assigned to
  for (const [slot, assignedPlayerId] of Object.entries(lineup)) {
    if (assignedPlayerId === playerId) {
      const slotMap = {
        'QB': 0, 'RB': 2, 'WR': 4, 'TE': 6, 'FLEX': 23, 'D/ST': 16, 'K': 17
      };
      return slotMap[slot] || 20; // 20 = bench
    }
  }
  return 20; // bench
}

async function generateFallbackRecommendations(req, res) {
  // Fallback to original simple logic if ML engine fails
  const { teamId, season, week, newsWeight, riskTolerance } = req.body;
  
  logger.warn('Using fallback recommendation logic', { teamId, season, week });
  
  // Get basic roster data
  const rosterQuery = `
    SELECT 
      p.espn_id,
      p.full_name,
      CASE 
        WHEN p.default_position_id = 1 THEN 'QB'
        WHEN p.default_position_id = 2 THEN 'RB'
        WHEN p.default_position_id = 3 THEN 'WR'
        WHEN p.default_position_id = 4 THEN 'TE'
        WHEN p.default_position_id = 5 THEN 'K'
        WHEN p.default_position_id = 16 THEN 'D/ST'
        ELSE 'UNKNOWN'
      END as position,
      p.injured,
      COALESCE((
        SELECT AVG(ps.fantasy_points)
        FROM player_stats ps
        WHERE ps.player_id = p.espn_id
          AND ps.season = $2
          AND ps.week >= GREATEST(1, $3 - 4)
      ), 8.0) as avg_points
    FROM rosters r
    JOIN players p ON r.player_id = p.espn_id
    WHERE r.team_id = $1
    ORDER BY position, avg_points DESC
  `;
  
  const rosterResult = await db.all(rosterQuery, [teamId, season, week]);
  
  // Simple position-based recommendations
  const lineup = {};
  const used = new Set();
  
  // Fill required positions
  const positions = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'K', 'D/ST'];
  
  for (const pos of positions) {
    const available = rosterResult.filter(p => 
      p.position === pos && !p.injured && !used.has(p.espn_id)
    );
    
    if (available.length > 0) {
      const best = available[0];
      lineup[pos] = best.espn_id;
      used.add(best.espn_id);
    }
  }
  
  // FLEX position (best remaining RB/WR/TE)
  const flexEligible = rosterResult.filter(p => 
    ['RB', 'WR', 'TE'].includes(p.position) && !p.injured && !used.has(p.espn_id)
  );
  
  if (flexEligible.length > 0) {
    lineup['FLEX'] = flexEligible[0].espn_id;
  }
  
  res.json({
    success: true,
    data: {
      lineup,
      fallback: true,
      message: 'Generated using fallback logic due to ML engine unavailability'
    },
    meta: {
      teamId,
      season,
      week,
      generatedAt: new Date().toISOString()
    }
  });
}