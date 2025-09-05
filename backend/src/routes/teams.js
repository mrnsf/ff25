const express = require('express');
const Joi = require('joi');
const { asyncHandler, validate } = require('../middleware/errorHandler');
const db = require('../config/database');
const espnService = require('../services/espnService');
const logger = require('../utils/logger');

const router = express.Router();

// Validation schemas
const teamSelectionSchema = Joi.object({
  userId: Joi.string().default('default_user'),
  leagueId: Joi.number().integer().positive().default(1000540),
  season: Joi.number().integer().min(2020).max(2030).default(2025),
  teamId: Joi.number().integer().positive().required()
});

const leagueParamsSchema = Joi.object({
  leagueId: Joi.number().integer().positive().default(1000540),
  season: Joi.number().integer().min(2020).max(2030).default(2025)
});

// GET /api/teams/league/:leagueId/:season
// Get all teams in a league for selection
router.get('/league/:leagueId/:season',
  validate(leagueParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const { leagueId, season } = req.params;
    const { swid, espn_s2 } = req.query;
    
    logger.info('Fetching teams for selection', { leagueId, season });
    
    try {
      // First try to get from database
      const dbTeamsQuery = `
        SELECT 
          t.*,
          ut.is_active as user_selected,
          ut.user_id
        FROM teams t
        LEFT JOIN user_teams ut ON t.id = ut.team_id 
          AND ut.league_id = $1 
          AND ut.season = $2
        ORDER BY t.id
      `;
      
      const dbResult = await db.all(dbTeamsQuery, [leagueId, season]);
      
      // If no teams in DB or force refresh, fetch from ESPN
      if (dbResult.length === 0) {
        logger.info('No teams in database, fetching from ESPN', { leagueId, season });
        
        const espnTeams = await espnService.getTeams(leagueId, season, swid, espn_s2);
        
        if (espnTeams.length === 0) {
          return res.status(404).json({
            success: false,
            error: 'No teams found in league',
            timestamp: new Date().toISOString()
          });
        }
        
        // Return ESPN teams with selection status
        const teamsWithSelection = espnTeams.map(team => ({
          ...team,
          user_selected: false,
          user_id: null
        }));
        
        return res.json({
          success: true,
          data: teamsWithSelection,
          meta: {
            leagueId: parseInt(leagueId),
            season: parseInt(season),
            source: 'espn',
            count: teamsWithSelection.length,
            timestamp: new Date().toISOString()
          }
        });
      }
      
      // Return teams from database
      res.json({
        success: true,
        data: dbResult,
        meta: {
          leagueId: parseInt(leagueId),
          season: parseInt(season),
          source: 'database',
          count: dbResult.length,
          timestamp: new Date().toISOString()
        }
      });
      
    } catch (error) {
      logger.error('Failed to fetch teams', { leagueId, season, error: error.message });
      throw error;
    }
  })
);

// POST /api/teams/select
// Select a team for the user
router.post('/select',
  validate(teamSelectionSchema),
  asyncHandler(async (req, res) => {
    const { userId, leagueId, season, teamId } = req.body;
    
    logger.info('Selecting team for user', { userId, leagueId, season, teamId });
    
    try {
      // Get team information
      const teamQuery = `
        SELECT id, name, abbrev, location, nickname, primary_owner, owners
        FROM teams
        WHERE id = $1
      `;
      
      const teamResult = await db.all(teamQuery, [teamId]);
      
      if (teamResult.length === 0) {
        return res.status(404).json({
          success: false,
          error: 'Team not found',
          timestamp: new Date().toISOString()
        });
      }
      
      const team = teamResult[0];
      
      // Insert or update user team selection
      await db.transaction(async (client) => {
        // Deactivate any existing selections for this user/league/season
        await client.query(`
          UPDATE user_teams 
          SET is_active = false, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = $1 AND league_id = $2 AND season = $3
        `, [userId, leagueId, season]);
        
        // Insert new selection
        await client.query(`
          INSERT INTO user_teams (
            user_id, team_id, league_id, season, is_active,
            team_name, owner_name
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (user_id, league_id, season) DO UPDATE SET
            team_id = EXCLUDED.team_id,
            is_active = EXCLUDED.is_active,
            team_name = EXCLUDED.team_name,
            owner_name = EXCLUDED.owner_name,
            updated_at = CURRENT_TIMESTAMP
        `, [
          userId,
          teamId,
          leagueId,
          season,
          true,
          team.name,
          team.primary_owner || (team.owners && team.owners[0]) || 'Unknown'
        ]);
      });
      
      logger.info('Team selection updated', { userId, teamId, teamName: team.name });
      
      res.json({
        success: true,
        data: {
          userId,
          teamId,
          leagueId,
          season,
          teamName: team.name,
          ownerName: team.primary_owner || (team.owners && team.owners[0]) || 'Unknown'
        },
        meta: {
          timestamp: new Date().toISOString()
        }
      });
      
    } catch (error) {
      logger.error('Failed to select team', { userId, teamId, error: error.message });
      throw error;
    }
  })
);

// GET /api/teams/selected/:userId
// Get currently selected team for user
router.get('/selected/:userId',
  asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const { leagueId = 1000540, season = 2025 } = req.query;
    
    try {
      const selectedTeamQuery = `
        SELECT 
          ut.*,
          t.name as team_name,
          t.abbrev,
          t.location,
          t.nickname,
          t.primary_owner,
          t.logo
        FROM user_teams ut
        JOIN teams t ON ut.team_id = t.id
        WHERE ut.user_id = $1 
          AND ut.league_id = $2 
          AND ut.season = $3 
          AND ut.is_active = true
      `;
      
      const result = await db.all(selectedTeamQuery, [userId, leagueId, season]);
      
      if (result.length === 0) {
        return res.json({
          success: true,
          data: null,
          meta: {
            message: 'No team selected',
            userId,
            leagueId: parseInt(leagueId),
            season: parseInt(season),
            timestamp: new Date().toISOString()
          }
        });
      }
      
      res.json({
        success: true,
        data: result[0],
        meta: {
          userId,
          leagueId: parseInt(leagueId),
          season: parseInt(season),
          timestamp: new Date().toISOString()
        }
      });
      
    } catch (error) {
      logger.error('Failed to get selected team', { userId, error: error.message });
      throw error;
    }
  })
);

// POST /api/teams/results/record
// Record actual results for accuracy tracking
router.post('/results/record',
  validate(Joi.object({
    season: Joi.number().integer().min(2020).max(2030).required(),
    week: Joi.number().integer().min(1).max(18).required(),
    results: Joi.array().items(Joi.object({
      playerId: Joi.number().integer().positive().required(),
      actualPoints: Joi.number().min(0).required(),
      wasStarted: Joi.boolean().required(),
      lineupSlotId: Joi.number().integer().optional(),
      opponentTeam: Joi.string().max(10).optional(),
      homeGame: Joi.boolean().optional()
    })).required()
  })),
  asyncHandler(async (req, res) => {
    const { season, week, results } = req.body;
    
    logger.info('Recording actual results', { season, week, resultCount: results.length });
    
    try {
      await db.transaction(async (client) => {
        for (const result of results) {
          // Insert actual result
          await client.query(`
            INSERT INTO actual_results (
              player_id, season, week, actual_fantasy_points,
              was_started, lineup_slot_id, opponent_team, home_game
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (player_id, season, week) DO UPDATE SET
              actual_fantasy_points = EXCLUDED.actual_fantasy_points,
              was_started = EXCLUDED.was_started,
              lineup_slot_id = EXCLUDED.lineup_slot_id,
              opponent_team = EXCLUDED.opponent_team,
              home_game = EXCLUDED.home_game,
              verified = true
          `, [
            result.playerId,
            season,
            week,
            result.actualPoints,
            result.wasStarted,
            result.lineupSlotId || null,
            result.opponentTeam || null,
            result.homeGame || null
          ]);
          
          // Update prediction accuracy if we have predictions for this player/week
          await client.query(`
            INSERT INTO prediction_accuracy (
              player_id, season, week, actual_points, actual_action,
              predicted_points, predicted_confidence, recommended_action,
              points_error, absolute_error, percentage_error, decision_correct
            )
            SELECT 
              ld.player_id,
              ld.season,
              ld.week,
              $4 as actual_points,
              CASE WHEN $5 THEN 'START' ELSE 'BENCH' END as actual_action,
              ld.final_score as predicted_points,
              ld.confidence as predicted_confidence,
              ld.recommended_action,
              ($4 - ld.final_score) as points_error,
              ABS($4 - ld.final_score) as absolute_error,
              CASE 
                WHEN $4 > 0 THEN (($4 - ld.final_score) / $4 * 100)
                ELSE 0
              END as percentage_error,
              CASE 
                WHEN ld.recommended_action = 'START' AND $5 THEN true
                WHEN ld.recommended_action = 'BENCH' AND NOT $5 THEN true
                ELSE false
              END as decision_correct
            FROM lineup_decisions ld
            WHERE ld.player_id = $1 
              AND ld.season = $2 
              AND ld.week = $3
            ON CONFLICT (player_id, season, week) DO UPDATE SET
              actual_points = EXCLUDED.actual_points,
              actual_action = EXCLUDED.actual_action,
              points_error = EXCLUDED.points_error,
              absolute_error = EXCLUDED.absolute_error,
              percentage_error = EXCLUDED.percentage_error,
              decision_correct = EXCLUDED.decision_correct
          `, [
            result.playerId,
            season,
            week,
            result.actualPoints,
            result.wasStarted
          ]);
        }
      });
      
      // Trigger model performance update
      await updateModelPerformance(season, week);
      
      logger.info('Actual results recorded successfully', { season, week, count: results.length });
      
      res.json({
        success: true,
        data: {
          season,
          week,
          recordedResults: results.length
        },
        meta: {
          timestamp: new Date().toISOString()
        }
      });
      
    } catch (error) {
      logger.error('Failed to record actual results', { season, week, error: error.message });
      throw error;
    }
  })
);

// GET /api/teams/accuracy/:season/:week?
// Get model accuracy metrics
router.get('/accuracy/:season/:week?',
  asyncHandler(async (req, res) => {
    const { season, week } = req.params;
    
    try {
      let whereClause = 'WHERE pa.season = $1';
      let params = [season];
      
      if (week) {
        whereClause += ' AND pa.week = $2';
        params.push(week);
      }
      
      // Get detailed accuracy metrics
      const accuracyQuery = `
        SELECT 
          pa.season,
          pa.week,
          COUNT(*) as total_predictions,
          COUNT(*) FILTER (WHERE pa.decision_correct = true) as correct_decisions,
          ROUND(
            COUNT(*) FILTER (WHERE pa.decision_correct = true)::decimal / COUNT(*) * 100, 
            2
          ) as decision_accuracy_pct,
          ROUND(AVG(pa.absolute_error), 2) as mean_absolute_error,
          ROUND(SQRT(AVG(pa.points_error * pa.points_error)), 2) as rmse,
          ROUND(AVG(pa.predicted_confidence), 3) as avg_confidence,
          -- Accuracy by position
          COUNT(*) FILTER (WHERE p.default_position_id = 1) as qb_predictions,
          COUNT(*) FILTER (WHERE p.default_position_id = 1 AND pa.decision_correct = true) as qb_correct,
          COUNT(*) FILTER (WHERE p.default_position_id = 2) as rb_predictions,
          COUNT(*) FILTER (WHERE p.default_position_id = 2 AND pa.decision_correct = true) as rb_correct,
          COUNT(*) FILTER (WHERE p.default_position_id = 3) as wr_predictions,
          COUNT(*) FILTER (WHERE p.default_position_id = 3 AND pa.decision_correct = true) as wr_correct,
          COUNT(*) FILTER (WHERE p.default_position_id = 4) as te_predictions,
          COUNT(*) FILTER (WHERE p.default_position_id = 4 AND pa.decision_correct = true) as te_correct
        FROM prediction_accuracy pa
        JOIN players p ON pa.player_id = p.espn_id
        ${whereClause}
        GROUP BY pa.season, pa.week
        ORDER BY pa.season DESC, pa.week DESC
      `;
      
      const accuracyResult = await db.all(accuracyQuery, params);
      
      // Get confidence calibration
      const calibrationQuery = `
        SELECT 
          CASE 
            WHEN pa.predicted_confidence >= 0.8 THEN 'High (0.8+)'
            WHEN pa.predicted_confidence >= 0.6 THEN 'Medium (0.6-0.8)'
            WHEN pa.predicted_confidence >= 0.4 THEN 'Low (0.4-0.6)'
            ELSE 'Very Low (<0.4)'
          END as confidence_bucket,
          COUNT(*) as predictions,
          COUNT(*) FILTER (WHERE pa.decision_correct = true) as correct,
          ROUND(
            COUNT(*) FILTER (WHERE pa.decision_correct = true)::decimal / COUNT(*) * 100, 
            2
          ) as accuracy_pct,
          ROUND(AVG(pa.predicted_confidence), 3) as avg_confidence
        FROM prediction_accuracy pa
        ${whereClause}
        GROUP BY 
          CASE 
            WHEN pa.predicted_confidence >= 0.8 THEN 'High (0.8+)'
            WHEN pa.predicted_confidence >= 0.6 THEN 'Medium (0.6-0.8)'
            WHEN pa.predicted_confidence >= 0.4 THEN 'Low (0.4-0.6)'
            ELSE 'Very Low (<0.4)'
          END
        ORDER BY avg_confidence DESC
      `;
      
      const calibrationResult = await db.all(calibrationQuery, params);
      
      res.json({
        success: true,
        data: {
          overall: accuracyResult,
          calibration: calibrationResult
        },
        meta: {
          season: parseInt(season),
          week: week ? parseInt(week) : null,
          timestamp: new Date().toISOString()
        }
      });
      
    } catch (error) {
      logger.error('Failed to get accuracy metrics', { season, week, error: error.message });
      throw error;
    }
  })
);

// Helper function to update model performance summaries
async function updateModelPerformance(season, week) {
  try {
    await db.all(`
      INSERT INTO model_performance (
        model_version, model_type, season, week, position,
        total_predictions, correct_decisions, decision_accuracy,
        mean_absolute_error, root_mean_square_error,
        avg_confidence, high_conf_accuracy, med_conf_accuracy, low_conf_accuracy
      )
      SELECT 
        'v1.0' as model_version,
        'ensemble' as model_type,
        pa.season,
        pa.week,
        CASE 
          WHEN p.default_position_id = 1 THEN 'QB'
          WHEN p.default_position_id = 2 THEN 'RB'
          WHEN p.default_position_id = 3 THEN 'WR'
          WHEN p.default_position_id = 4 THEN 'TE'
          WHEN p.default_position_id = 5 THEN 'K'
          WHEN p.default_position_id = 16 THEN 'D/ST'
          ELSE 'OTHER'
        END as position,
        COUNT(*) as total_predictions,
        COUNT(*) FILTER (WHERE pa.decision_correct = true) as correct_decisions,
        ROUND(COUNT(*) FILTER (WHERE pa.decision_correct = true)::decimal / COUNT(*) * 100, 2) as decision_accuracy,
        ROUND(AVG(pa.absolute_error), 4) as mean_absolute_error,
        ROUND(SQRT(AVG(pa.points_error * pa.points_error)), 4) as root_mean_square_error,
        ROUND(AVG(pa.predicted_confidence), 2) as avg_confidence,
        ROUND(AVG(CASE WHEN pa.predicted_confidence > 0.8 AND pa.decision_correct THEN 1.0 ELSE 0.0 END) * 100, 2) as high_conf_accuracy,
        ROUND(AVG(CASE WHEN pa.predicted_confidence BETWEEN 0.5 AND 0.8 AND pa.decision_correct THEN 1.0 ELSE 0.0 END) * 100, 2) as med_conf_accuracy,
        ROUND(AVG(CASE WHEN pa.predicted_confidence < 0.5 AND pa.decision_correct THEN 1.0 ELSE 0.0 END) * 100, 2) as low_conf_accuracy
      FROM prediction_accuracy pa
      JOIN players p ON pa.player_id = p.espn_id
      WHERE pa.season = $1 AND pa.week = $2
      GROUP BY pa.season, pa.week, p.default_position_id
      ON CONFLICT (model_version, model_type, season, week, position) DO UPDATE SET
        total_predictions = EXCLUDED.total_predictions,
        correct_decisions = EXCLUDED.correct_decisions,
        decision_accuracy = EXCLUDED.decision_accuracy,
        mean_absolute_error = EXCLUDED.mean_absolute_error,
        root_mean_square_error = EXCLUDED.root_mean_square_error,
        avg_confidence = EXCLUDED.avg_confidence,
        high_conf_accuracy = EXCLUDED.high_conf_accuracy,
        med_conf_accuracy = EXCLUDED.med_conf_accuracy,
        low_conf_accuracy = EXCLUDED.low_conf_accuracy,
        updated_at = CURRENT_TIMESTAMP
    `, [season, week]);
    
    logger.info('Model performance updated', { season, week });
  } catch (error) {
    logger.error('Failed to update model performance', { season, week, error: error.message });
  }
}

module.exports = router;