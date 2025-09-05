const express = require('express');
const cors = require('cors');
const path = require('path');
const axios = require('axios');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const logger = require('./utils/logger');
const db = require('./config/database-local');
const espnService = require('./services/espnService-local');

// ML and News service configuration
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';
const NEWS_SERVICE_URL = process.env.NEWS_SERVICE_URL || 'http://localhost:8001';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:3002'],
  credentials: true
}));
app.use(express.json());

// ML Service Proxy Endpoints
app.post('/api/ml/lineup/optimize', async (req, res) => {
  try {
    const response = await axios.post(`${ML_SERVICE_URL}/predict/lineup`, req.body, {
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' }
    });
    res.json(response.data);
  } catch (error) {
    logger.error('ML service error:', error.message);
    res.status(500).json({ error: 'ML service unavailable', details: error.message });
  }
});

app.get('/api/ml/models/status', async (req, res) => {
  try {
    const response = await axios.get(`${ML_SERVICE_URL}/models/status`, { timeout: 10000 });
    res.json(response.data);
  } catch (error) {
    logger.error('ML service error:', error.message);
    res.status(500).json({ error: 'ML service unavailable', details: error.message });
  }
});

app.post('/api/ml/train', async (req, res) => {
  try {
    const response = await axios.post(`${ML_SERVICE_URL}/train`, req.body, {
      timeout: 300000, // 5 minutes for training
      headers: { 'Content-Type': 'application/json' }
    });
    res.json(response.data);
  } catch (error) {
    logger.error('ML training error:', error.message);
    res.status(500).json({ error: 'ML training failed', details: error.message });
  }
});

// News Service Proxy Endpoints
app.get('/api/news/player/:playerId', async (req, res) => {
  try {
    const { playerId } = req.params;
    const { days = 7 } = req.query;
    const response = await axios.get(`${NEWS_SERVICE_URL}/news/player/${playerId}?days=${days}`, {
      timeout: 15000
    });
    res.json(response.data);
  } catch (error) {
    logger.error('News service error:', error.message);
    res.status(500).json({ error: 'News service unavailable', details: error.message });
  }
});

app.post('/api/news/analyze', async (req, res) => {
  try {
    const response = await axios.post(`${NEWS_SERVICE_URL}/news/analyze`, req.body, {
      timeout: 20000,
      headers: { 'Content-Type': 'application/json' }
    });
    res.json(response.data);
  } catch (error) {
    logger.error('News analysis error:', error.message);
    res.status(500).json({ error: 'News analysis failed', details: error.message });
  }
});

app.get('/api/news/injuries', async (req, res) => {
  try {
    const response = await axios.get(`${NEWS_SERVICE_URL}/news/injuries`, { timeout: 10000 });
    res.json(response.data);
  } catch (error) {
    logger.error('Injury report error:', error.message);
    res.status(500).json({ error: 'Injury report unavailable', details: error.message });
  }
});

// Get synced teams from database
app.get('/api/teams/synced', async (req, res) => {
  try {
    const result = await db.all(`
      SELECT 
        id,
        name,
        owner,
        league_id,
        espn_team_id,
        synced_at,
        created_at,
        updated_at
      FROM teams 
      ORDER BY name ASC
    `);
    
    const teams = result;
    logger.info('Retrieved synced teams', { teamCount: teams.length });
    
    res.json({
      success: true,
      teams: teams,
      count: teams.length
    });
    
  } catch (error) {
    logger.error('Failed to get synced teams', { error: error.message });
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Get user's configured teams
app.get('/api/teams', async (req, res) => {
  try {
    const result = await db.all(`
      SELECT 
        espn_team_id as id,
        name,
        owner,
        wins,
        losses,
        points_for,
        points_against,
        playoff_seed,
        synced_at,
        created_at
      FROM teams 
      ORDER BY playoff_seed ASC, points_for DESC
    `);
    
    logger.info('Retrieved teams', { teamCount: result.length });
    res.json(result);
  } catch (error) {
    logger.error('Error fetching teams:', error);
    res.status(500).json({ error: 'Failed to fetch teams' });
  }
});

// Get all league teams from ESPN (synced data)
app.get('/api/league/teams', async (req, res) => {
  try {
    logger.info('Fetching league teams from synced database');
    
    const result = await db.all(`
      SELECT 
        espn_team_id as id,
        name,
        owner,
        wins,
        losses,
        points_for,
        points_against,
        playoff_seed,
        synced_at
      FROM teams 
      WHERE league_id = ? 
      ORDER BY 
        CASE WHEN playoff_seed > 0 THEN playoff_seed ELSE 999 END ASC,
        points_for DESC
    `, [process.env.LEAGUE_ID || '1000540']);
    
    if (result.length > 0) {
      logger.info('Returning synced teams from database', { teamCount: result.length });
      
      // Format the data properly for the frontend
      const formattedTeams = result.map(team => ({
        id: team.id,
        name: team.name || `Team ${team.id}`,
        owner: team.owner || 'Unknown Owner',
        wins: team.wins || 0,
        losses: team.losses || 0,
        points_for: parseFloat(team.points_for) || 0,
        points_against: parseFloat(team.points_against) || 0,
        playoff_seed: team.playoff_seed || 0,
        record: `${team.wins || 0}-${team.losses || 0}`,
        synced_at: team.synced_at
      }));
      
      res.json(formattedTeams);
    } else {
      logger.warn('No synced teams found in database - run sync first');
      res.status(404).json({ 
        error: 'No teams found. Please run the ESPN sync first.',
        message: 'Run: node espn-v3-sync.cjs'
      });
    }
  } catch (error) {
    logger.error('Error fetching league teams:', error);
    res.status(500).json({ error: 'Failed to fetch league teams' });
  }
});

// Get specific team's roster
app.get('/api/teams/:teamId/roster', async (req, res) => {
  try {
    const { teamId } = req.params;
    
    // Get roster for specific team using proper joins
    const result = await db.all(`
      SELECT 
        p.espn_id as id,
        p.name,
        p.position,
        p.team as proTeam,
        p.projected_points as projectedPoints,
        p.actual_points as actualPoints,
        p.ownership,
        p.trend,
        p.status,
        r.lineup_slot_id as lineupSlot,
        r.acquisition_date as acquisitionDate
      FROM players p
      INNER JOIN rosters r ON p.espn_id = r.player_id
      WHERE r.team_id = ?
      ORDER BY 
        CASE p.position
          WHEN 'QB' THEN 1
          WHEN 'RB' THEN 2  
          WHEN 'WR' THEN 3
          WHEN 'TE' THEN 4
          WHEN 'K' THEN 5
          WHEN 'D/ST' THEN 6
          ELSE 7
        END,
        r.lineup_slot_id ASC,
        p.projected_points DESC
    `, [teamId]);
    
    logger.info('Retrieved team roster', { teamId, playerCount: result.length });
    res.json(result);
  } catch (error) {
    logger.error('Error fetching team roster:', error);
    res.status(500).json({ error: 'Failed to fetch team roster' });
  }
});

// Get all free agents
app.get('/api/free-agents', async (req, res) => {
  try {
    const { position, limit = 50 } = req.query;
    
    let query = `
      SELECT 
        p.espn_id as id,
        p.name,
        p.position,
        p.team as proTeam,
        p.projected_points as projectedPoints,
        p.ownership,
        p.trend,
        p.status,
        fa.ownership_percentage,
        fa.add_percentage,
        fa.trending
      FROM players p
      INNER JOIN free_agents fa ON p.espn_id = fa.player_id
      WHERE p.team_id = 0
    `;
    
    const params = [];
    
    if (position) {
      query += ' AND p.position = ?';
      params.push(position);
    }
    
    query += `
      ORDER BY 
        fa.trending DESC,
        fa.ownership_percentage DESC,
        p.projected_points DESC
      LIMIT ?
    `;
    params.push(parseInt(limit));
    
    const result = await db.all(query, params);
    
    logger.info('Retrieved free agents', { 
      position: position || 'all', 
      playerCount: result.length 
    });
    
    res.json(result);
  } catch (error) {
    logger.error('Error fetching free agents:', error);
    res.status(500).json({ error: 'Failed to fetch free agents' });
  }
});

// Add team route with auto-sync
app.post('/api/teams', async (req, res) => {
  try {
    const { name, owner, leagueId, espnTeamId, swid, espnS2 } = req.body;
    
    const result = await db.run(
      `INSERT INTO teams (name, owner, league_id, espn_team_id, swid, espn_s2, synced_at) 
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [name, owner, leagueId, espnTeamId, swid, espnS2]
    );
    
    const newTeam = await db.all('SELECT * FROM teams WHERE id = ?', [result.lastID]);
    const team = newTeam[0];
    
    // Auto-sync players in background
    if (leagueId && swid && espnS2) {
      espnService.autoSyncPlayers({ leagueId, espnTeamId, swid, espnS2 })
        .then(() => logger.info('Players auto-synced for new team', { teamId: result.lastID }))
        .catch(error => logger.error('Failed to auto-sync players', { error: error.message }));
    }
    
    res.status(201).json(team);
  } catch (error) {
    logger.error('Error creating team:', error);
    res.status(500).json({ error: 'Failed to create team' });
  }
});

// Get specific team details
app.get('/api/teams/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get team info
    const teamResult = await db.all(`
      SELECT 
        espn_team_id as id,
        name,
        owner,
        wins,
        losses,
        points_for,
        points_against,
        playoff_seed,
        synced_at
      FROM teams 
      WHERE espn_team_id = ?
    `, [id]);
    
    if (teamResult.length === 0) {
      return res.status(404).json({ error: 'Team not found' });
    }
    
    const team = teamResult[0];
    
    // Get team's roster
    const rosterResult = await db.all(`
      SELECT 
        p.espn_id as id,
        p.name,
        p.position,
        p.team as pro_team,
        p.projected_points,
        p.actual_points,
        p.ownership,
        p.trend,
        p.status,
        r.lineup_slot_id,
        r.acquisition_date
      FROM rosters r
      JOIN players p ON r.player_id = p.espn_id
      WHERE r.team_id = ?
      ORDER BY r.lineup_slot_id ASC, p.position ASC
    `, [id]);
    
    const teamData = {
      ...team,
      roster: rosterResult,
      rosterSize: rosterResult.length
    };
    
    logger.info('Retrieved team details', { teamId: id, teamName: team.name });
    res.json(teamData);
  } catch (error) {
    logger.error('Error fetching team details:', error);
    res.status(500).json({ error: 'Failed to fetch team details' });
  }
});

// Delete team route
app.delete('/api/teams/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await db.run('DELETE FROM teams WHERE espn_team_id = ?', [id]);
    res.json({ message: 'Team deleted successfully' });
  } catch (error) {
    logger.error('Error deleting team:', error);
    res.status(500).json({ error: 'Failed to delete team' });
  }
});

// ESPN sync teams route - sync teams to database
app.post('/api/espn/sync-teams', async (req, res) => {
  try {
    const { leagueId, useRealData = false } = req.body;
    const season = 2024;
    
    logger.info('Starting team sync', { leagueId, season, useRealData });
    
    let teams = [];
    
    if (useRealData) {
      // Try to get real data from ESPN
      try {
        const swid = process.env.SWID;
        const espnS2 = process.env.ESPN_S2;
        
        if (swid && espnS2) {
          teams = await espnService.getLeagueTeams(leagueId, season, swid, espnS2);
          logger.info('Successfully fetched real ESPN data', { teamCount: teams.length });
        } else {
          throw new Error('ESPN credentials not found in environment');
        }
      } catch (error) {
        logger.warn('Failed to fetch real ESPN data, checking database for synced data', { error: error.message });
        useRealData = false;
      }
    }
    
    if (!useRealData || teams.length === 0) {
      // Try to get synced data from database instead of mock data
      try {
        const result = await db.all(`
          SELECT 
            name,
            owner,
            league_id,
            espn_team_id
          FROM teams 
          WHERE league_id = ?
          ORDER BY espn_team_id ASC
        `, [leagueId]);
        
        if (result.length > 0) {
          teams = result;
          logger.info('Using synced team data from database', { teamCount: teams.length });
        } else {
          logger.warn('No synced teams found in database - run sync first');
          teams = [];
        }
      } catch (dbError) {
        logger.error('Failed to get synced teams from database', { error: dbError.message });
        teams = [];
      }
    }
    
    // Store teams in database
    let syncedCount = 0;
    for (const team of teams) {
      try {
        await db.run(`
          INSERT OR REPLACE INTO teams (
            name, owner, league_id, espn_team_id, synced_at, updated_at
          ) VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
        `, [
          team.name,
          team.owner,
          team.league_id || leagueId,
          team.espn_team_id || team.id
        ]);
        syncedCount++;
      } catch (error) {
        logger.error('Failed to sync team', { team: team.name, error: error.message });
      }
    }
    
    logger.info('Team sync completed', { 
      totalTeams: teams.length, 
      syncedCount,
      dataSource: useRealData ? 'ESPN API' : 'Mock Data'
    });
    
    res.json({
      success: true,
      message: `Teams synced successfully (${useRealData ? 'real ESPN data' : 'synced database data'})`,
      teamCount: syncedCount,
      dataSource: useRealData ? 'ESPN API' : 'Database',
      teams: teams.slice(0, 5) // Show first 5 teams as preview
    });
    
  } catch (error) {
    logger.error('Team sync failed', { error: error.message });
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ESPN debug route - test different approaches
app.post('/api/espn/debug', async (req, res) => {
  try {
    const leagueId = '1000540';
    const season = 2024;
    const swid = process.env.SWID;
    const espnS2 = process.env.ESPN_S2;
    
    const axios = require('axios');
    const results = [];
    
    // Test 1: Try without authentication (public league check)
    try {
      const publicUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
      const publicResponse = await axios.get(publicUrl, {
        timeout: 5000,
        validateStatus: (status) => status < 500
      });
      
      results.push({
        test: 'Public Access',
        status: publicResponse.status,
        success: publicResponse.status === 200 && publicResponse.data && typeof publicResponse.data === 'object',
        dataType: typeof publicResponse.data,
        hasTeams: !!(publicResponse.data && publicResponse.data.teams)
      });
    } catch (error) {
      results.push({
        test: 'Public Access',
        success: false,
        error: error.message,
        status: error.response?.status
      });
    }
    
    // Test 2: Try with cookies (current approach)
    try {
      let decodedEspnS2 = espnS2;
      if (espnS2.includes('%')) {
        decodedEspnS2 = decodeURIComponent(espnS2);
      }
      
      const cookieUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
      const cookieResponse = await axios.get(cookieUrl, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        },
        timeout: 5000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      results.push({
        test: 'Cookie Auth',
        status: cookieResponse.status,
        success: cookieResponse.status === 200 && cookieResponse.data && typeof cookieResponse.data === 'object',
        dataType: typeof cookieResponse.data,
        hasTeams: !!(cookieResponse.data && cookieResponse.data.teams),
        isRedirect: cookieResponse.status === 302
      });
    } catch (error) {
      results.push({
        test: 'Cookie Auth',
        success: false,
        error: error.message,
        status: error.response?.status
      });
    }
    
    // Test 3: Try different season (2023)
    try {
      let decodedEspnS2 = espnS2;
      if (espnS2.includes('%')) {
        decodedEspnS2 = decodeURIComponent(espnS2);
      }
      
      const season2023Url = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2023/segments/0/leagues/${leagueId}`;
      const season2023Response = await axios.get(season2023Url, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        },
        timeout: 5000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      results.push({
        test: '2023 Season',
        status: season2023Response.status,
        success: season2023Response.status === 200 && season2023Response.data && typeof season2023Response.data === 'object',
        dataType: typeof season2023Response.data,
        hasTeams: !!(season2023Response.data && season2023Response.data.teams)
      });
    } catch (error) {
      results.push({
        test: '2023 Season',
        success: false,
        error: error.message,
        status: error.response?.status
      });
    }
    
    res.json({
      success: true,
      leagueId,
      credentials: {
        hasSwid: !!swid,
        hasEspnS2: !!espnS2,
        swidLength: swid ? swid.length : 0,
        espnS2Length: espnS2 ? espnS2.length : 0
      },
      results
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Quick ESPN test - get your real league data
app.get('/api/espn/quick-test', async (req, res) => {
  try {
    const leagueId = process.env.LEAGUE_ID;
    const season = process.env.SEASON || 2024;
    const swid = process.env.SWID;
    const espnS2 = process.env.ESPN_S2;
    
    console.log('🚀 Quick ESPN test starting...');
    console.log(`League: ${leagueId}, Season: ${season}`);
    
    // Test the connection and get teams
    const teams = await espnService.getLeagueTeams(leagueId, season, swid, espnS2);
    
    if (teams && teams.length > 0) {
      // Find your team (ID 11 based on your .env)
      const yourTeam = teams.find(t => t.id === 11) || teams[0];
      
      res.json({
        success: true,
        message: 'Real ESPN data retrieved successfully!',
        leagueId,
        season,
        totalTeams: teams.length,
        yourTeam: {
          id: yourTeam.id,
          name: yourTeam.name,
          owner: yourTeam.owner,
          record: `${yourTeam.wins}-${yourTeam.losses}`,
          points: yourTeam.points_for
        },
        allTeams: teams.map(t => ({
          id: t.id,
          name: t.name,
          record: `${t.wins}-${t.losses}`
        }))
      });
    } else {
      res.json({
        success: false,
        message: 'No teams found - check credentials or league access'
      });
    }
    
  } catch (error) {
    console.log('❌ Quick test failed:', error.message);
    res.status(500).json({
      success: false,
      error: error.message,
      message: 'ESPN API test failed'
    });
  }
});

// ESPN test route - try real API with your credentials
app.post('/api/espn/test-real', async (req, res) => {
  try {
    const leagueId = '1000540';
    const season = 2024;
    
    // Use credentials from environment
    const swid = process.env.SWID;
    const espnS2 = process.env.ESPN_S2;
    
    logger.info('Testing ESPN API with real credentials', { 
      leagueId,
      season,
      hasSwid: !!swid,
      hasEspnS2: !!espnS2,
      swidPreview: swid ? swid.substring(0, 15) + '...' : 'none',
      espnS2Length: espnS2 ? espnS2.length : 0
    });
    
    // Try a simpler ESPN API endpoint first
    const axios = require('axios');
    const simpleUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
    
    // Create cookie header
    let decodedEspnS2 = espnS2;
    try {
      if (espnS2.includes('%')) {
        decodedEspnS2 = decodeURIComponent(espnS2);
      }
    } catch (e) {
      // Use as-is
    }
    
    const cookieHeader = `SWID=${swid}; espn_s2=${decodedEspnS2}`;
    
    logger.info('Trying simple ESPN API endpoint', {
      url: simpleUrl,
      cookieLength: cookieHeader.length
    });
    
    const response = await axios.get(simpleUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'Cookie': cookieHeader,
        'Referer': 'https://fantasy.espn.com/',
        'X-Fantasy-Source': 'kona',
        'X-Fantasy-Filter': JSON.stringify({
          "teams": {
            "filterActive": true
          }
        })
      },
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: (status) => status < 500
    });
    
    logger.info('Simple ESPN API response', {
      status: response.status,
      contentType: response.headers['content-type'],
      dataType: typeof response.data,
      hasTeams: !!(response.data && response.data.teams),
      hasSettings: !!(response.data && response.data.settings)
    });
    
    if (response.data && typeof response.data === 'object' && !response.data.includes) {
      // We got JSON data
      const teams = response.data.teams || [];
      
      if (teams.length > 0) {
        // Success! We got real team data
        const processedTeams = teams.map(team => ({
          id: team.id,
          name: `${team.location} ${team.nickname}`,
          owner: team.primaryOwner || 'Unknown',
          abbrev: team.abbrev || team.location?.substring(0, 4).toUpperCase()
        }));
        
        return { success: true, teams: processedTeams, leagueName: response.data.settings?.name };
      }
    }
    
    // Fallback to the service method
    const teams = await espnService.getLeagueTeams(leagueId, season, swid, espnS2);
    
    // Check if we got data from the direct API call
    if (typeof teams === 'object' && teams.success) {
      res.json({
        success: true,
        message: 'ESPN API test successful with real data!',
        teamCount: teams.teams.length,
        teams: teams.teams.slice(0, 3), // Show first 3 teams as preview
        leagueName: teams.leagueName
      });
    } else if (teams && teams.length > 0) {
      res.json({
        success: true,
        message: 'ESPN API test successful with real data!',
        teamCount: teams.length,
        teams: teams.slice(0, 3) // Show first 3 teams as preview
      });
    } else {
      res.json({
        success: false,
        message: 'ESPN API call succeeded but no teams returned',
        teamCount: 0
      });
    }
    
  } catch (error) {
    logger.error('ESPN API test with real credentials failed', {
      error: error.message
    });
    
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ESPN test route - direct API test
app.post('/api/espn/test', async (req, res) => {
  try {
    const { leagueId, swid, espnS2 } = req.body;
    const season = 2024; // Use 2024 season
    
    const axios = require('axios');
    const url = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam`;
    
    // Decode the ESPN_S2 cookie
    let decodedEspnS2 = espnS2;
    try {
      decodedEspnS2 = decodeURIComponent(espnS2);
    } catch (e) {
      // Use as-is if decode fails
    }
    
    const cookieHeader = `SWID=${swid}; espn_s2=${decodedEspnS2}`;
    
    logger.info('Testing direct ESPN API call', { 
      url, 
      cookieLength: cookieHeader.length,
      swid: swid.substring(0, 10) + '...',
      espnS2Length: decodedEspnS2.length
    });
    
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'Cookie': cookieHeader,
        'Referer': 'https://fantasy.espn.com/'
      },
      timeout: 10000,
      maxRedirects: 5, // Follow redirects
      validateStatus: (status) => status < 500
    });
    
    logger.info('ESPN API response received', {
      status: response.status,
      contentType: response.headers['content-type'],
      dataType: typeof response.data,
      hasTeams: !!(response.data && response.data.teams)
    });
    
    if (response.data && response.data.teams) {
      res.json({
        success: true,
        message: 'ESPN API test successful',
        teamCount: response.data.teams.length,
        leagueName: response.data.settings?.name || 'Unknown'
      });
    } else {
      // Show more details about what we got back
      const responsePreview = typeof response.data === 'string' ? 
        response.data.substring(0, 500) : JSON.stringify(response.data).substring(0, 500);
      
      res.json({
        success: false,
        message: 'ESPN API responded but no team data found',
        status: response.status,
        dataType: typeof response.data,
        contentType: response.headers['content-type'],
        responsePreview: responsePreview,
        isHTML: typeof response.data === 'string' && response.data.includes('<html')
      });
    }
    
  } catch (error) {
    logger.error('ESPN API test failed', {
      error: error.message,
      status: error.response?.status,
      statusText: error.response?.statusText
    });
    
    res.status(500).json({
      success: false,
      error: error.message,
      status: error.response?.status,
      statusText: error.response?.statusText
    });
  }
});

// ESPN validation route
app.post('/api/espn/validate', async (req, res) => {
  try {
    const { leagueId, teamId, swid, espnS2, username, password } = req.body;
    
    if (!leagueId || !teamId) {
      return res.status(400).json({ error: 'League ID and Team ID are required' });
    }
    
    // Test ESPN credentials (will try public access first, then authenticated)
    const season = process.env.SEASON || new Date().getFullYear();
    const isValid = await espnService.testCredentials(leagueId, season, swid, espnS2, username, password);
    
    if (isValid) {
      res.json({ valid: true, message: 'ESPN credentials validated successfully' });
    } else {
      // If no credentials provided, suggest what's needed
      if (!swid && !espnS2 && !username && !password) {
        res.status(401).json({ 
          valid: false, 
          error: 'League appears to be private. Please provide either SWID and ESPN_S2 cookies OR username and password' 
        });
      } else {
        res.status(401).json({ valid: false, error: 'Invalid ESPN credentials or league access denied' });
      }
    }
  } catch (error) {
    logger.error('Error validating ESPN credentials:', error);
    res.status(500).json({ error: 'Failed to validate ESPN credentials' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    environment: 'local'
  });
});

// Players route with real ESPN data
app.get('/api/players', async (req, res) => {
  try {
    const { teamId, position, search } = req.query;
    
    let query = `
      SELECT 
        espn_id as id,
        name,
        position,
        team,
        projected_points,
        actual_points,
        ownership,
        trend,
        status,
        updated_at
      FROM players 
      WHERE 1=1
    `;
    
    const params = [];
    
    // Filter by team if specified
    if (teamId) {
      // Get players from specific team roster (this would need roster table)
      // For now, return all players
    }
    
    // Filter by position if specified
    if (position && position !== 'ALL') {
      query += ` AND position = ?`;
      params.push(position);
    }
    
    // Search by name if specified
    if (search) {
      query += ` AND name LIKE ?`;
      params.push(`%${search}%`);
    }
    
    query += ` ORDER BY projected_points DESC, ownership DESC`;
    
    const result = await db.all(query, params);
    
    logger.info('Retrieved players', { 
      playerCount: result.length,
      filters: { teamId, position, search }
    });
    
    res.json(result);
  } catch (error) {
    logger.error('Error fetching players:', error);
    res.status(500).json({ error: 'Failed to fetch players' });
  }
});

// Waivers route with real ESPN data
app.get('/api/waivers', async (req, res) => {
  try {
    // Get team credentials for ESPN API
    const teamsResult = await db.all('SELECT * FROM teams LIMIT 1');
    
    if (teamsResult.length === 0) {
      return res.json([]); // No teams configured
    }
    
    const team = teamsResult[0];
    const waivers = await espnService.getWaiverWirePlayers(
      team.league_id,
      process.env.SEASON || new Date().getFullYear(),
      team.swid,
      team.espn_s2
    );
    
    res.json(waivers);
  } catch (error) {
    logger.error('Error fetching waivers:', error);
    res.status(500).json({ error: 'Failed to fetch waivers' });
  }
});

// Recent activity route
app.get('/api/activity', async (req, res) => {
  try {
    // Get team credentials for ESPN API
    const teamsResult = await db.all('SELECT * FROM teams LIMIT 1');
    
    if (teamsResult.length === 0) {
      return res.json([]); // No teams configured
    }
    
    const team = teamsResult[0];
    const activity = await espnService.getRecentActivity(
      team.league_id,
      process.env.SEASON || new Date().getFullYear(),
      team.swid,
      team.espn_s2
    );
    
    res.json(activity);
  } catch (error) {
    logger.error('Error fetching recent activity:', error);
    res.status(500).json({ error: 'Failed to fetch recent activity' });
  }
});

// Manual sync endpoint
app.post('/api/sync', async (req, res) => {
  try {
    const teamsResult = await db.all('SELECT * FROM teams');
    
    if (teamsResult.length === 0) {
      return res.status(400).json({ error: 'No teams configured' });
    }
    
    let totalPlayers = 0;
    
    for (const team of teamsResult) {
      try {
        const players = await espnService.autoSyncPlayers({
          leagueId: team.league_id,
          espnTeamId: team.espn_team_id,
          swid: team.swid,
          espnS2: team.espn_s2
        });
        totalPlayers += players.length;
        
        // Update team sync timestamp
        await db.run(
          'UPDATE teams SET synced_at = datetime("now") WHERE id = ?',
          [team.id]
        );
      } catch (teamError) {
        logger.error('Failed to sync team:', { teamId: team.id, error: teamError.message });
      }
    }
    
    res.json({
      message: 'Sync completed',
      teamsProcessed: teamsResult.length,
      totalPlayers,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error during manual sync:', error);
    res.status(500).json({ error: 'Failed to sync data' });
  }
});

// Manual sync route
app.post('/api/sync', async (req, res) => {
  try {
    const teams = await db.all('SELECT * FROM teams WHERE swid IS NOT NULL AND espn_s2 IS NOT NULL');
    
    if (teams.length === 0) {
      return res.status(400).json({ error: 'No teams configured with ESPN credentials' });
    }
    
    let totalSynced = 0;
    
    for (const team of teams) {
      try {
        const players = await espnService.autoSyncPlayers({
          leagueId: team.league_id,
          espnTeamId: team.espn_team_id,
          swid: team.swid,
          espnS2: team.espn_s2
        });
        totalSynced += players.length;
        
        // Update team sync timestamp
        await db.run('UPDATE teams SET synced_at = datetime("now") WHERE id = ?', [team.id]);
      } catch (error) {
        logger.error('Failed to sync team', { teamId: team.id, error: error.message });
      }
    }
    
    res.json({ 
      message: 'Sync completed', 
      teamsProcessed: teams.length,
      playersUpdated: totalSynced
    });
  } catch (error) {
    logger.error('Error during manual sync:', error);
    res.status(500).json({ error: 'Failed to sync data' });
  }
});

// Recent activity route
app.get('/api/activity', async (req, res) => {
  try {
    const teams = await db.all('SELECT * FROM teams WHERE swid IS NOT NULL AND espn_s2 IS NOT NULL LIMIT 1');
    
    if (teams.length === 0) {
      return res.json([]);
    }
    
    const team = teams[0];
    const season = process.env.SEASON || new Date().getFullYear();
    
    const activity = await espnService.getRecentActivity(
      team.league_id,
      season,
      team.swid,
      team.espn_s2
    );
    
    res.json(activity);
  } catch (error) {
    logger.error('Error fetching recent activity:', error);
    res.status(500).json({ error: 'Failed to fetch recent activity' });
  }
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    name: 'FF25 Backend API (Local)',
    version: '1.0.0',
    status: 'running',
    timestamp: new Date().toISOString()
  });
});

// Error handling
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Test ESPN connection on startup
async function testESPNConnection() {
  try {
    console.log('🔍 Testing ESPN connection...');
    
    const leagueId = process.env.LEAGUE_ID;
    const season = process.env.SEASON || new Date().getFullYear();
    const swid = process.env.SWID;
    const espnS2 = process.env.ESPN_S2;
    const username = process.env.espn_username;
    const password = process.env.espn_password;
    
    if (!leagueId) {
      console.log('⚠️  No LEAGUE_ID configured - ESPN features will be limited');
      return;
    }
    
    console.log(`🏈 Testing league ${leagueId} for season ${season}`);
    console.log(`🔐 Auth method: ${swid && espnS2 ? 'cookies' : username && password ? 'login' : 'none'}`);
    
    // Test credentials with multiple methods
    let credentialsValid = false;
    
    // First try with cookies if available
    if (swid && espnS2) {
      console.log('🍪 Testing with ESPN cookies...');
      credentialsValid = await espnService.testCredentials(leagueId, season, swid, espnS2);
    }
    
    // If cookies failed and we have login credentials, try those
    if (!credentialsValid && username && password) {
      console.log('🔑 Testing with ESPN login credentials...');
      credentialsValid = await espnService.testCredentials(leagueId, season, null, null, username, password);
    }
    
    // If no auth worked, try public access
    if (!credentialsValid) {
      console.log('🌐 Testing public league access...');
      credentialsValid = await espnService.testCredentials(leagueId, season);
    }
    
    if (credentialsValid) {
      console.log('✅ ESPN connection successful');
      
      // Try to fetch some basic data
      const teams = await espnService.getLeagueTeams(leagueId, season, swid, espnS2);
      console.log(`📊 Found ${teams.length} teams in league`);
      
      if (teams.length > 0) {
        console.log(`🏆 Sample team: ${teams[0].name} (${teams[0].wins}-${teams[0].losses})`);
        
        // Store teams in database
        for (const team of teams) {
          await db.run(`
            INSERT OR REPLACE INTO teams (
              id, name, owner, league_id, wins, losses, points_for, points_against, playoff_seed, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          `, [
            team.id, team.name, team.owner, leagueId, team.wins, team.losses,
            team.points_for, team.points_against, team.playoff_seed
          ]);
        }
        
        // Try to fetch players too
        console.log('👥 Fetching league players...');
        const players = await espnService.getLeaguePlayers(leagueId, season, swid, espnS2);
        console.log(`🏃 Found ${players.length} players in league`);
        
        // Store a sample of players
        const samplePlayers = players.slice(0, 10);
        for (const player of samplePlayers) {
          await db.run(`
            INSERT OR REPLACE INTO players (
              espn_id, name, position, team, projected_points, actual_points, 
              ownership, trend, status, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          `, [
            player.espn_id, player.name, player.position, player.team,
            player.projected_points, player.actual_points, player.ownership,
            player.trend, player.status
          ]);
        }
      }
      
    } else {
      console.log('❌ ESPN connection failed - all authentication methods failed');
      console.log('💡 Check your LEAGUE_ID, SWID, ESPN_S2, or login credentials');
    }
  } catch (error) {
    console.log('❌ ESPN connection error:', error.message);
    console.log('🔍 Error details:', error.stack);
  }
}

// Start server
app.listen(PORT, async () => {
  logger.info(`FF25 Backend API running locally on port ${PORT}`);
  logger.info('Environment: local development');
  
  // Test ESPN connection after server starts
  await testESPNConnection();
});

module.exports = app;