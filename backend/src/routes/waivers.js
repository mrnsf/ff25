const express = require('express');
const Joi = require('joi');
const { asyncHandler, validate } = require('../middleware/errorHandler');
const db = require('../config/database');
const logger = require('../utils/logger');

const router = express.Router();

// Validation schemas
const waiversRequestSchema = Joi.object({
  teamId: Joi.number().integer().positive().required(),
  season: Joi.number().integer().min(2020).max(2030).default(2025),
  week: Joi.number().integer().min(1).max(18).required(),
  position: Joi.string().valid('QB', 'RB', 'WR', 'TE', 'K', 'D/ST', 'ALL').default('ALL'),
  limit: Joi.number().integer().min(1).max(20).default(10),
  minOwnership: Joi.number().min(0).max(100).default(0),
  maxOwnership: Joi.number().min(0).max(100).default(50)
});

// POST /api/waivers/recommendations
// Generate waiver wire recommendations
router.post('/recommendations',
  validate(waiversRequestSchema),
  asyncHandler(async (req, res) => {
    const { teamId, season, week, position, limit, minOwnership, maxOwnership } = req.body;
    
    logger.info('Generating waiver recommendations', {
      teamId,
      season,
      week,
      position,
      limit,
      ownershipRange: `${minOwnership}-${maxOwnership}%`
    });
    
    // Get team roster to identify needs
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
        p.injured,
        r.lineup_slot_id
      FROM rosters r
      JOIN players p ON r.player_id = p.espn_id
      WHERE r.team_id = $1
    `;
    
    const rosterResult = await db.all(rosterQuery, [teamId]);
    
    if (rosterResult.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Team roster not found',
        timestamp: new Date().toISOString()
      });
    }
    
    // Analyze roster composition
    const rosterAnalysis = analyzeRoster(rosterResult);
    
    // Build free agent query with filters
    let whereConditions = [
      'fa.ownership_percentage >= $2',
      'fa.ownership_percentage <= $3'
    ];
    let queryParams = [teamId, minOwnership, maxOwnership];
    let paramIndex = 4;
    
    if (position !== 'ALL') {
      const positionMap = {
        'QB': 1, 'RB': 2, 'WR': 3, 'TE': 4, 'K': 5, 'D/ST': 16
      };
      whereConditions.push(`p.default_position_id = $${paramIndex}`);
      queryParams.push(positionMap[position]);
      paramIndex++;
    }
    
    // Get free agents with recent performance data
    const freeAgentsQuery = `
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
        fa.ownership_percentage,
        fa.added_watch_percentage,
        -- Recent performance metrics
        (
          SELECT AVG(ps.fantasy_points)
          FROM player_stats ps
          WHERE ps.player_id = p.espn_id
            AND ps.season = $1
            AND ps.week >= GREATEST(1, $${paramIndex} - 4)
            AND ps.week < $${paramIndex}
        ) as avg_recent_points,
        (
          SELECT ps.fantasy_points
          FROM player_stats ps
          WHERE ps.player_id = p.espn_id
            AND ps.season = $1
            AND ps.week = $${paramIndex} - 1
        ) as last_week_points,
        -- Trending metrics
        (
          SELECT COUNT(*)
          FROM news_articles na
          WHERE na.player_id = p.espn_id
            AND na.published_at > NOW() - INTERVAL '3 days'
            AND na.role_change = 'up'
        ) as positive_news_count,
        -- Injury concerns
        (
          SELECT COUNT(*)
          FROM news_articles na
          WHERE na.player_id = p.espn_id
            AND na.published_at > NOW() - INTERVAL '7 days'
            AND na.injury_status IN ('QUESTIONABLE', 'DOUBTFUL')
        ) as injury_concern_count
      FROM free_agents fa
      JOIN players p ON fa.player_id = p.espn_id
      WHERE ${whereConditions.join(' AND ')}
        AND NOT EXISTS (
          SELECT 1 FROM rosters r WHERE r.player_id = p.espn_id AND r.team_id = $1
        )
      ORDER BY 
        COALESCE(avg_recent_points, 0) DESC,
        fa.ownership_percentage DESC,
        positive_news_count DESC
      LIMIT $${paramIndex + 1}
    `;
    
    queryParams.push(season, week, limit);
    
    const freeAgentsResult = await db.all(freeAgentsQuery, queryParams);
    
    // Generate recommendations with add/drop suggestions
    const recommendations = [];
    
    for (const freeAgent of freeAgentsResult) {
      const recommendation = {
        player: freeAgent,
        priority: calculatePriority(freeAgent, rosterAnalysis),
        reasoning: generateReasoning(freeAgent, rosterAnalysis),
        suggestedDrop: suggestDrop(freeAgent, rosterResult),
        projectedImpact: calculateProjectedImpact(freeAgent),
        riskLevel: calculateRiskLevel(freeAgent),
        byeWeekValue: calculateByeWeekValue(freeAgent, week)
      };
      
      recommendations.push(recommendation);
    }
    
    // Sort by priority
    recommendations.sort((a, b) => b.priority - a.priority);
    
    logger.info('Waiver recommendations generated', {
      teamId,
      season,
      week,
      position,
      recommendationCount: recommendations.length,
      topPriority: recommendations[0]?.priority || 0
    });
    
    res.json({
      success: true,
      data: {
        recommendations,
        rosterAnalysis,
        filters: {
          position,
          ownershipRange: `${minOwnership}-${maxOwnership}%`,
          limit
        }
      },
      meta: {
        teamId,
        season,
        week,
        generatedAt: new Date().toISOString(),
        count: recommendations.length
      }
    });
  })
);

// GET /api/waivers/trending
// Get trending players on waivers
router.get('/trending',
  validate(Joi.object({
    position: Joi.string().valid('QB', 'RB', 'WR', 'TE', 'K', 'D/ST', 'ALL').default('ALL'),
    limit: Joi.number().integer().min(1).max(50).default(20),
    days: Joi.number().integer().min(1).max(7).default(3)
  }), 'query'),
  asyncHandler(async (req, res) => {
    const { position, limit, days } = req.query;
    
    let whereConditions = ['fa.ownership_percentage < 50'];
    let queryParams = [days, limit];
    let paramIndex = 3;
    
    if (position !== 'ALL') {
      const positionMap = {
        'QB': 1, 'RB': 2, 'WR': 3, 'TE': 4, 'K': 5, 'D/ST': 16
      };
      whereConditions.push(`p.default_position_id = $${paramIndex}`);
      queryParams.push(positionMap[position]);
      paramIndex++;
    }
    
    const trendingQuery = `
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
        p.pro_team,
        fa.ownership_percentage,
        fa.added_watch_percentage,
        -- Trending metrics
        (
          SELECT COUNT(*)
          FROM news_articles na
          WHERE na.player_id = p.espn_id
            AND na.published_at > NOW() - INTERVAL '$1 days'
        ) as news_mentions,
        (
          SELECT COUNT(*)
          FROM news_articles na
          WHERE na.player_id = p.espn_id
            AND na.published_at > NOW() - INTERVAL '$1 days'
            AND na.role_change = 'up'
        ) as positive_news,
        (
          SELECT AVG(ps.fantasy_points)
          FROM player_stats ps
          WHERE ps.player_id = p.espn_id
            AND ps.week >= (SELECT MAX(week) - 2 FROM player_stats WHERE season = 2025)
        ) as recent_avg_points
      FROM free_agents fa
      JOIN players p ON fa.player_id = p.espn_id
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY 
        positive_news DESC,
        news_mentions DESC,
        fa.added_watch_percentage DESC,
        COALESCE(recent_avg_points, 0) DESC
      LIMIT $2
    `;
    
    const trendingResult = await db.all(trendingQuery, queryParams);
    
    logger.info('Trending players retrieved', {
      position,
      days,
      count: trendingResult.length
    });
    
    res.json({
      success: true,
      data: trendingResult,
      meta: {
        position,
        days,
        count: trendingResult.length,
        timestamp: new Date().toISOString()
      }
    });
  })
);

// Helper functions
function analyzeRoster(roster) {
  const analysis = {
    positionCounts: {},
    injuredPlayers: 0,
    benchDepth: 0,
    weakPositions: []
  };
  
  // Count players by position
  for (const player of roster) {
    analysis.positionCounts[player.position] = (analysis.positionCounts[player.position] || 0) + 1;
    
    if (player.injured) {
      analysis.injuredPlayers++;
    }
    
    if (player.lineup_slot_id === 20) { // Bench
      analysis.benchDepth++;
    }
  }
  
  // Identify weak positions (fewer than 2 players)
  const minCounts = { QB: 2, RB: 4, WR: 4, TE: 2, K: 1, 'D/ST': 1 };
  for (const [position, minCount] of Object.entries(minCounts)) {
    if ((analysis.positionCounts[position] || 0) < minCount) {
      analysis.weakPositions.push(position);
    }
  }
  
  return analysis;
}

function calculatePriority(freeAgent, rosterAnalysis) {
  let priority = 0;
  
  // Base priority on recent performance
  if (freeAgent.avg_recent_points) {
    priority += freeAgent.avg_recent_points * 2;
  }
  
  // Boost for positional need
  if (rosterAnalysis.weakPositions.includes(freeAgent.position)) {
    priority += 10;
  }
  
  // Boost for positive trending
  priority += (freeAgent.positive_news_count || 0) * 3;
  
  // Penalty for injury concerns
  priority -= (freeAgent.injury_concern_count || 0) * 5;
  
  // Boost for low ownership (potential breakout)
  if (freeAgent.ownership_percentage < 10) {
    priority += 5;
  }
  
  return Math.max(0, priority);
}

function generateReasoning(freeAgent, rosterAnalysis) {
  const reasons = [];
  
  if (freeAgent.avg_recent_points > 10) {
    reasons.push(`Strong recent performance (${freeAgent.avg_recent_points.toFixed(1)} avg points)`);
  }
  
  if (rosterAnalysis.weakPositions.includes(freeAgent.position)) {
    reasons.push(`Addresses ${freeAgent.position} depth need`);
  }
  
  if (freeAgent.positive_news_count > 0) {
    reasons.push(`Positive recent news (${freeAgent.positive_news_count} mentions)`);
  }
  
  if (freeAgent.ownership_percentage < 10) {
    reasons.push('Low ownership - potential breakout candidate');
  }
  
  if (freeAgent.added_watch_percentage > 5) {
    reasons.push(`Trending up (${freeAgent.added_watch_percentage}% add rate)`);
  }
  
  if (freeAgent.injury_concern_count > 0) {
    reasons.push(`⚠️ Recent injury concerns (${freeAgent.injury_concern_count} reports)`);
  }
  
  return reasons.length > 0 ? reasons : ['Available depth option'];
}

function suggestDrop(freeAgent, roster) {
  // Find the weakest player at the same position or on bench
  const samePositionPlayers = roster.filter(p => 
    p.position === freeAgent.position && p.lineup_slot_id === 20 // Bench only
  );
  
  const benchPlayers = roster.filter(p => p.lineup_slot_id === 20);
  
  // Prefer dropping same position players first
  if (samePositionPlayers.length > 0) {
    return samePositionPlayers[0]; // Simple logic - take first bench player of same position
  }
  
  // Otherwise suggest any bench player
  if (benchPlayers.length > 0) {
    return benchPlayers[0];
  }
  
  return null;
}

function calculateProjectedImpact(freeAgent) {
  // Simple projection based on recent performance
  const baseProjection = freeAgent.avg_recent_points || 5;
  const trendingBonus = (freeAgent.positive_news_count || 0) * 2;
  const injuryPenalty = (freeAgent.injury_concern_count || 0) * 3;
  
  return Math.max(0, baseProjection + trendingBonus - injuryPenalty);
}

function calculateRiskLevel(freeAgent) {
  let riskScore = 0;
  
  // High ownership = lower risk
  if (freeAgent.ownership_percentage > 25) {
    riskScore -= 2;
  } else if (freeAgent.ownership_percentage < 5) {
    riskScore += 3;
  }
  
  // Injury concerns = higher risk
  riskScore += (freeAgent.injury_concern_count || 0) * 2;
  
  // Inconsistent performance = higher risk
  if (!freeAgent.avg_recent_points || freeAgent.avg_recent_points < 5) {
    riskScore += 2;
  }
  
  if (riskScore <= 0) return 'Low';
  if (riskScore <= 3) return 'Medium';
  return 'High';
}

function calculateByeWeekValue(freeAgent, currentWeek) {
  // Simple bye week calculation - players are more valuable before their bye
  // This would be enhanced with actual NFL schedule data
  const estimatedByeWeek = 7 + (freeAgent.espn_id % 6); // Placeholder logic
  
  if (currentWeek < estimatedByeWeek && estimatedByeWeek - currentWeek <= 2) {
    return 'High - Before bye week';
  } else if (currentWeek > estimatedByeWeek) {
    return 'Medium - Post bye week';
  }
  
  return 'Low';
}

module.exports = router;