const axios = require('axios');
const logger = require('../utils/logger');
const db = require('../config/database');
const { createESPNCookieHeader } = require('../middleware/security');
const { ESPNError } = require('../middleware/errorHandler');

class ESPNService {
  constructor() {
    this.baseURL = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
    this.defaultHeaders = {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Referer': 'https://fantasy.espn.com/',
      'X-Fantasy-Source': 'kona'
    };
    
    // Rate limiting
    this.lastRequestTime = 0;
    this.minRequestInterval = 100; // 100ms between requests
  }

  // Rate limiting helper
  async rateLimit() {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.minRequestInterval) {
      const delay = this.minRequestInterval - timeSinceLastRequest;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    
    this.lastRequestTime = Date.now();
  }

  // Make authenticated request to ESPN API
  async makeRequest(url, swid = null, espnS2 = null, retries = 3) {
    await this.rateLimit();
    
    const headers = { ...this.defaultHeaders };
    
    // Add authentication if provided
    if (swid && espnS2) {
      headers.Cookie = createESPNCookieHeader(swid, espnS2);
    }
    
    const startTime = Date.now();
    
    try {
      const response = await axios.get(url, { 
        headers,
        timeout: 10000 // 10 second timeout
      });
      
      const responseTime = Date.now() - startTime;
      
      logger.espnRequest(url, 'GET', response.status, responseTime, {
        dataSize: JSON.stringify(response.data).length
      });
      
      return response.data;
    } catch (error) {
      const responseTime = Date.now() - startTime;
      
      if (error.response) {
        logger.espnRequest(url, 'GET', error.response.status, responseTime, {
          error: error.message
        });
        
        // Handle specific ESPN errors
        if (error.response.status === 401) {
          throw new ESPNError('Authentication failed. Please verify your SWID and espn_s2 cookies.', 401);
        } else if (error.response.status === 403) {
          throw new ESPNError('Access denied. League may be private or credentials invalid.', 403);
        } else if (error.response.status === 404) {
          throw new ESPNError('League not found. Please verify league ID and season.', 404);
        } else if (error.response.status === 429) {
          // Retry with exponential backoff for rate limiting
          if (retries > 0) {
            const delay = Math.pow(2, 4 - retries) * 1000; // 2s, 4s, 8s
            logger.info(`Rate limited, retrying in ${delay}ms`, { retries, url });
            await new Promise(resolve => setTimeout(resolve, delay));
            return this.makeRequest(url, swid, espnS2, retries - 1);
          }
          throw new ESPNError('Rate limit exceeded. Please try again later.', 429);
        }
        
        throw new ESPNError(`ESPN API error: ${error.response.status}`, error.response.status);
      } else if (error.code === 'ECONNABORTED') {
        throw new ESPNError('Request timeout. ESPN API may be slow.', 408);
      } else {
        throw new ESPNError(`Network error: ${error.message}`, 503);
      }
    }
  }

  // Get all teams in the league
  async getTeams(leagueId, season, swid = null, espnS2 = null) {
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam`;
    
    try {
      const data = await this.makeRequest(url, swid, espnS2);
      
      if (!data.teams || !Array.isArray(data.teams)) {
        throw new ESPNError('Invalid response format from ESPN API', 500);
      }
      
      const teams = data.teams.map(team => ({
        id: team.id,
        abbrev: team.abbrev,
        location: team.location,
        nickname: team.nickname,
        name: `${team.location} ${team.nickname}`,
        primaryOwner: team.primaryOwner,
        owners: team.owners || [],
        logo: team.logo || null,
        record: {
          wins: team.record?.overall?.wins || 0,
          losses: team.record?.overall?.losses || 0,
          ties: team.record?.overall?.ties || 0,
          pointsFor: team.record?.overall?.pointsFor || 0,
          pointsAgainst: team.record?.overall?.pointsAgainst || 0
        }
      }));
      
      // Store teams in database
      await this.storeTeams(teams, leagueId, season);
      
      logger.info('Successfully fetched teams', { 
        leagueId, 
        season, 
        teamCount: teams.length 
      });
      
      return teams;
    } catch (error) {
      logger.error('Failed to fetch teams', { leagueId, season, error: error.message });
      throw error;
    }
  }

  // Get all rosters in the league
  async getRosters(leagueId, season, swid = null, espnS2 = null) {
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}?view=mRoster`;
    
    try {
      const data = await this.makeRequest(url, swid, espnS2);
      
      if (!data.teams || !Array.isArray(data.teams)) {
        throw new ESPNError('Invalid response format from ESPN API', 500);
      }
      
      const rosters = {};
      let totalPlayers = 0;
      
      for (const team of data.teams) {
        if (team.roster && team.roster.entries) {
          rosters[team.id] = team.roster.entries.map(entry => ({
            playerId: entry.playerId,
            playerPoolEntry: {
              id: entry.playerPoolEntry?.id,
              player: {
                id: entry.playerPoolEntry?.player?.id,
                fullName: entry.playerPoolEntry?.player?.fullName,
                firstName: entry.playerPoolEntry?.player?.firstName,
                lastName: entry.playerPoolEntry?.player?.lastName,
                defaultPositionId: entry.playerPoolEntry?.player?.defaultPositionId,
                eligibleSlots: entry.playerPoolEntry?.player?.eligibleSlots || [],
                proTeamId: entry.playerPoolEntry?.player?.proTeamId,
                injured: entry.playerPoolEntry?.player?.injured || false,
                injuryStatus: entry.playerPoolEntry?.player?.injuryStatus
              }
            },
            lineupSlotId: entry.lineupSlotId,
            acquisitionDate: entry.acquisitionDate,
            acquisitionType: entry.acquisitionType
          }));
          
          totalPlayers += rosters[team.id].length;
        } else {
          rosters[team.id] = [];
        }
      }
      
      // Store rosters in database
      await this.storeRosters(rosters, leagueId, season);
      
      logger.info('Successfully fetched rosters', { 
        leagueId, 
        season, 
        teamCount: Object.keys(rosters).length,
        totalPlayers 
      });
      
      return rosters;
    } catch (error) {
      logger.error('Failed to fetch rosters', { leagueId, season, error: error.message });
      throw error;
    }
  }

  // Get specific team roster
  async getTeamRoster(leagueId, season, teamId, swid = null, espnS2 = null) {
    const rosters = await this.getRosters(leagueId, season, swid, espnS2);
    
    if (!rosters[teamId]) {
      throw new ESPNError(`Team ${teamId} not found in league`, 404);
    }
    
    return rosters[teamId];
  }

  // Get free agents with pagination
  async getFreeAgents(leagueId, season, options = {}, swid = null, espnS2 = null) {
    const { position, limit = 50, offset = 0, sortBy = 'ownership' } = options;
    
    // Build filter for position if specified
    let filterParam = '';
    if (position) {
      const positionMap = {
        'QB': 1, 'RB': 2, 'WR': 3, 'TE': 4, 'K': 5, 'D/ST': 16
      };
      
      if (positionMap[position]) {
        filterParam = `&players={"filterSlotIds":{"value":[${positionMap[position]}]}}`;
      }
    }
    
    // Build sort parameter
    let sortParam = '';
    switch (sortBy) {
      case 'ownership':
        sortParam = '&players={"sortPercOwned":{"sortPriority":1,"sortAsc":false}}';
        break;
      case 'adp':
        sortParam = '&players={"sortDraftRanks":{"sortPriority":1,"sortAsc":true}}';
        break;
      case 'projections':
        sortParam = '&players={"sortAppliedStatTotal":{"sortPriority":1,"sortAsc":false}}';
        break;
    }
    
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}?view=kona_player_info&players.limit=${limit}&players.offset=${offset}${filterParam}${sortParam}`;
    
    try {
      const data = await this.makeRequest(url, swid, espnS2);
      
      if (!data.players || !Array.isArray(data.players)) {
        throw new ESPNError('Invalid response format from ESPN API', 500);
      }
      
      // Filter for free agents only
      const freeAgents = data.players
        .filter(player => player.onTeamId === 0) // 0 means free agent
        .map(player => ({
          id: player.id,
          player: {
            id: player.player?.id,
            fullName: player.player?.fullName,
            firstName: player.player?.firstName,
            lastName: player.player?.lastName,
            defaultPositionId: player.player?.defaultPositionId,
            eligibleSlots: player.player?.eligibleSlots || [],
            proTeamId: player.player?.proTeamId,
            injured: player.player?.injured || false,
            injuryStatus: player.player?.injuryStatus
          },
          ownership: {
            percentOwned: player.player?.ownership?.percentOwned || 0,
            percentStarted: player.player?.ownership?.percentStarted || 0,
            percentChange: player.player?.ownership?.percentChange || 0
          },
          ratings: player.ratings || {},
          projectedRawStats: player.player?.stats?.find(stat => stat.statSourceId === 1) || null,
          seasonStats: player.player?.stats?.find(stat => stat.statSourceId === 0) || null
        }));
      
      // Store free agents in database
      await this.storeFreeAgents(freeAgents, leagueId, season);
      
      logger.info('Successfully fetched free agents', { 
        leagueId, 
        season, 
        position: position || 'all',
        count: freeAgents.length,
        limit,
        offset 
      });
      
      return {
        players: freeAgents,
        hasMore: freeAgents.length === limit,
        total: data.players.length
      };
    } catch (error) {
      logger.error('Failed to fetch free agents', { 
        leagueId, 
        season, 
        position, 
        error: error.message 
      });
      throw error;
    }
  }

  // Get league settings (scoring, roster positions, etc.)
  async getLeagueSettings(leagueId, season, swid = null, espnS2 = null) {
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}`;
    
    try {
      const data = await this.makeRequest(url, swid, espnS2);
      
      const settings = {
        id: data.id,
        name: data.settings?.name || 'Unknown League',
        size: data.settings?.size || 0,
        scoringPeriodId: data.scoringPeriodId,
        currentMatchupPeriod: data.status?.currentMatchupPeriod,
        isActive: data.status?.isActive || false,
        scoring: data.settings?.scoringSettings || {},
        rosterSettings: data.settings?.rosterSettings || {},
        scheduleSettings: data.settings?.scheduleSettings || {},
        tradeSettings: data.settings?.tradeSettings || {},
        waiverSettings: data.settings?.acquisitionSettings || {}
      };
      
      logger.info('Successfully fetched league settings', { leagueId, season });
      
      return settings;
    } catch (error) {
      logger.error('Failed to fetch league settings', { leagueId, season, error: error.message });
      throw error;
    }
  }

  // Store teams in database
  async storeTeams(teams, leagueId, season) {
    try {
      await db.transaction(async (client) => {
        // Clear existing teams for this league/season
        await client.query(
          'DELETE FROM teams WHERE id IN (SELECT DISTINCT team_id FROM rosters WHERE team_id = ANY($1))',
          [teams.map(t => t.id)]
        );
        
        // Insert teams
        for (const team of teams) {
          await client.query(`
            INSERT INTO teams (id, abbrev, location, nickname, name, primary_owner, owners, logo)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (id) DO UPDATE SET
              abbrev = EXCLUDED.abbrev,
              location = EXCLUDED.location,
              nickname = EXCLUDED.nickname,
              name = EXCLUDED.name,
              primary_owner = EXCLUDED.primary_owner,
              owners = EXCLUDED.owners,
              logo = EXCLUDED.logo,
              updated_at = CURRENT_TIMESTAMP
          `, [
            team.id,
            team.abbrev,
            team.location,
            team.nickname,
            team.name,
            team.primaryOwner,
            JSON.stringify(team.owners),
            team.logo
          ]);
        }
      });
      
      logger.debug('Teams stored in database', { count: teams.length });
    } catch (error) {
      logger.error('Failed to store teams in database', { error: error.message });
      throw error;
    }
  }

  // Store rosters in database
  async storeRosters(rosters, leagueId, season) {
    try {
      await db.transaction(async (client) => {
        // Clear existing rosters for this league/season
        const teamIds = Object.keys(rosters).map(id => parseInt(id));
        await client.query('DELETE FROM rosters WHERE team_id = ANY($1)', [teamIds]);
        
        // Insert players and rosters
        for (const [teamId, roster] of Object.entries(rosters)) {
          for (const entry of roster) {
            const player = entry.playerPoolEntry?.player;
            if (!player) continue;
            
            // Insert/update player
            await client.query(`
              INSERT INTO players (espn_id, full_name, first_name, last_name, default_position_id, pro_team_id, injured)
              VALUES ($1, $2, $3, $4, $5, $6, $7)
              ON CONFLICT (espn_id) DO UPDATE SET
                full_name = EXCLUDED.full_name,
                first_name = EXCLUDED.first_name,
                last_name = EXCLUDED.last_name,
                default_position_id = EXCLUDED.default_position_id,
                pro_team_id = EXCLUDED.pro_team_id,
                injured = EXCLUDED.injured,
                updated_at = CURRENT_TIMESTAMP
            `, [
              player.id,
              player.fullName,
              player.firstName,
              player.lastName,
              player.defaultPositionId,
              player.proTeamId,
              player.injured
            ]);
            
            // Insert roster entry
            await client.query(`
              INSERT INTO rosters (team_id, player_id, lineup_slot_id, acquisition_date)
              VALUES ($1, $2, $3, $4)
            `, [
              parseInt(teamId),
              player.id,
              entry.lineupSlotId,
              entry.acquisitionDate ? new Date(entry.acquisitionDate) : null
            ]);
          }
        }
      });
      
      const totalPlayers = Object.values(rosters).reduce((sum, roster) => sum + roster.length, 0);
      logger.debug('Rosters stored in database', { 
        teamCount: Object.keys(rosters).length,
        totalPlayers 
      });
    } catch (error) {
      logger.error('Failed to store rosters in database', { error: error.message });
      throw error;
    }
  }

  // Store free agents in database
  async storeFreeAgents(freeAgents, leagueId, season) {
    try {
      await db.transaction(async (client) => {
        // Clear existing free agents
        await client.query('DELETE FROM free_agents');
        
        for (const agent of freeAgents) {
          const player = agent.player;
          if (!player) continue;
          
          // Insert/update player
          await client.query(`
            INSERT INTO players (espn_id, full_name, first_name, last_name, default_position_id, pro_team_id, injured)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (espn_id) DO UPDATE SET
              full_name = EXCLUDED.full_name,
              first_name = EXCLUDED.first_name,
              last_name = EXCLUDED.last_name,
              default_position_id = EXCLUDED.default_position_id,
              pro_team_id = EXCLUDED.pro_team_id,
              injured = EXCLUDED.injured,
              updated_at = CURRENT_TIMESTAMP
          `, [
            player.id,
            player.fullName,
            player.firstName,
            player.lastName,
            player.defaultPositionId,
            player.proTeamId,
            player.injured
          ]);
          
          // Insert free agent entry
          await client.query(`
            INSERT INTO free_agents (player_id, ownership_percentage, added_watch_percentage)
            VALUES ($1, $2, $3)
            ON CONFLICT (player_id) DO UPDATE SET
              ownership_percentage = EXCLUDED.ownership_percentage,
              added_watch_percentage = EXCLUDED.added_watch_percentage,
              updated_at = CURRENT_TIMESTAMP
          `, [
            player.id,
            agent.ownership?.percentOwned || 0,
            agent.ownership?.percentChange || 0
          ]);
        }
      });
      
      logger.debug('Free agents stored in database', { count: freeAgents.length });
    } catch (error) {
      logger.error('Failed to store free agents in database', { error: error.message });
      throw error;
    }
  }

  // Sync all league data
  async syncLeagueData(leagueId, season, swid = null, espnS2 = null, forceRefresh = false) {
    const startTime = Date.now();
    
    try {
      logger.info('Starting league data sync', { leagueId, season, forceRefresh });
      
      // Check if we need to refresh based on cache
      if (!forceRefresh) {
        const lastSync = await this.getLastSyncTime(leagueId, season);
        const cacheAge = Date.now() - lastSync;
        const cacheLimit = parseInt(process.env.CACHE_TTL_MINUTES || 30) * 60 * 1000;
        
        if (cacheAge < cacheLimit) {
          logger.info('Using cached data', { 
            leagueId, 
            season, 
            cacheAge: Math.round(cacheAge / 1000) + 's' 
          });
          
          return {
            cached: true,
            lastSync: new Date(lastSync),
            cacheAge: Math.round(cacheAge / 1000)
          };
        }
      }
      
      // Fetch all data concurrently
      const [teams, rosters, settings] = await Promise.all([
        this.getTeams(leagueId, season, swid, espnS2),
        this.getRosters(leagueId, season, swid, espnS2),
        this.getLeagueSettings(leagueId, season, swid, espnS2)
      ]);
      
      // Update sync timestamp
      await this.updateSyncTime(leagueId, season);
      
      const duration = Date.now() - startTime;
      
      logger.performance('League data sync completed', duration, {
        leagueId,
        season,
        teamCount: teams.length,
        totalPlayers: Object.values(rosters).reduce((sum, roster) => sum + roster.length, 0)
      });
      
      return {
        cached: false,
        teams,
        rosters,
        settings,
        syncedAt: new Date(),
        duration
      };
    } catch (error) {
      logger.error('League data sync failed', { 
        leagueId, 
        season, 
        duration: Date.now() - startTime,
        error: error.message 
      });
      throw error;
    }
  }

  // Get last sync time from database
  async getLastSyncTime(leagueId, season) {
    try {
      const result = await db.all(`
        SELECT value->>'timestamp' as timestamp 
        FROM user_preferences 
        WHERE key = $1
      `, [`last_sync_${leagueId}_${season}`]);
      
      if (result.length > 0 && result.rows[0].timestamp) {
        return new Date(result[0].timestamp).getTime();
      }
      
      return 0; // Never synced
    } catch (error) {
      logger.error('Failed to get last sync time', { error: error.message });
      return 0;
    }
  }

  // Update sync time in database
  async updateSyncTime(leagueId, season) {
    try {
      await db.all(`
        INSERT INTO user_preferences (key, value)
        VALUES ($1, $2)
        ON CONFLICT (key) DO UPDATE SET
          value = EXCLUDED.value,
          updated_at = CURRENT_TIMESTAMP
      `, [
        `last_sync_${leagueId}_${season}`,
        JSON.stringify({ timestamp: new Date().toISOString() })
      ]);
    } catch (error) {
      logger.error('Failed to update sync time', { error: error.message });
    }
  }

  // Health check
  async healthCheck() {
    try {
      // Test with a simple public league request
      const testUrl = `${this.baseURL}/seasons/2025/segments/0/leagues/1000540?view=mTeam`;
      await this.makeRequest(testUrl);
      
      return {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        baseURL: this.baseURL
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }
}

module.exports = new ESPNService();