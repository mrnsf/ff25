const axios = require('axios');
const logger = require('../utils/logger');
const db = require('../config/database-local');

class ESPNServiceLocal {
  constructor() {
    this.baseURL = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
    this.loginURL = 'https://registerdisney.go.com/jgc/v8/client/ESPN-ONESITE.WEB-PROD/guest/login';
    this.defaultHeaders = {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'Referer': 'https://fantasy.espn.com/',
      'X-Fantasy-Source': 'kona'
    };
    this.cookieJar = null; // Will store session cookies
  }

  // Create ESPN cookie header with better handling
  createESPNCookieHeader(swid, espnS2) {
    // Clean up SWID - ensure it has curly braces
    let cleanSwid = swid;
    if (!cleanSwid.startsWith('{')) {
      cleanSwid = `{${cleanSwid}}`;
    }

    // Handle espnS2 - decode URL encoding
    let cleanEspnS2 = espnS2;
    
    // Always try to decode if it contains % characters
    if (espnS2.includes('%')) {
      try {
        cleanEspnS2 = decodeURIComponent(espnS2);
        logger.debug('Successfully decoded ESPN_S2', { 
          originalLength: espnS2.length,
          decodedLength: cleanEspnS2.length
        });
      } catch (e) {
        logger.warn('Failed to decode ESPN_S2, using as-is', { error: e.message });
        cleanEspnS2 = espnS2;
      }
    }

    // Create cookie header with proper formatting
    const cookieHeader = `SWID=${cleanSwid}; espn_s2=${cleanEspnS2}`;
    
    logger.debug('Created ESPN cookie header', {
      swid: cleanSwid.substring(0, 15) + '...',
      espnS2Length: cleanEspnS2.length,
      cookieLength: cookieHeader.length,
      hasSpecialChars: /[+/=]/.test(cleanEspnS2)
    });

    return cookieHeader;
  }

  // Make authenticated request to ESPN API
  async makeRequest(url, swid = null, espnS2 = null) {
    const headers = { ...this.defaultHeaders };

    // Add authentication if provided
    if (swid && espnS2) {
      const cookieHeader = this.createESPNCookieHeader(swid, espnS2);
      headers.Cookie = cookieHeader;
      logger.debug('ESPN Cookie header:', { cookie: cookieHeader.substring(0, 100) + '...' });
    }

    logger.info('Making ESPN API request:', { url, hasAuth: !!(swid && espnS2) });

    try {
      const response = await axios.get(url, {
        headers,
        timeout: 15000,
        validateStatus: (status) => status < 500 // Don't throw on 4xx errors
      });

      logger.debug('ESPN API response:', {
        status: response.status,
        contentType: response.headers['content-type'],
        dataType: typeof response.data,
        dataLength: JSON.stringify(response.data).length
      });

      // Check if response is HTML (indicates auth failure or wrong endpoint)
      if (typeof response.data === 'string' && response.data.includes('<!DOCTYPE html>')) {
        logger.error('Received HTML response - likely auth issue or wrong endpoint');
        throw new Error('Received HTML response instead of JSON - likely authentication issue');
      }

      // Check for ESPN error responses
      if (response.status === 401) {
        throw new Error('Unauthorized - check ESPN credentials');
      }

      if (response.status === 404) {
        throw new Error('League not found - check league ID');
      }

      if (response.status >= 400) {
        throw new Error(`ESPN API error: ${response.status} ${response.statusText}`);
      }

      return response.data;
    } catch (error) {
      if (error.response) {
        logger.error('ESPN API error:', {
          status: error.response.status,
          statusText: error.response.statusText,
          url,
          error: error.message,
          responseType: typeof error.response.data,
          responseSnippet: typeof error.response.data === 'string' ?
            error.response.data.substring(0, 200) : 'Non-string response'
        });
        throw new Error(`ESPN API error: ${error.response.status} - ${error.response.statusText}`);
      }

      logger.error('Network error:', { url, error: error.message });
      throw new Error(`Network error: ${error.message}`);
    }
  }

  // Get comprehensive league data with teams, rosters, and settings
  async getCompleteLeagueData(leagueId, season, swid = null, espnS2 = null) {
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&view=mSettings&view=mMembers`;

    try {
      const data = await this.makeRequest(url, swid, espnS2);

      if (!data.teams || !Array.isArray(data.teams)) {
        logger.error('No teams data in ESPN response');
        return { teams: [], settings: null, members: [], currentWeek: 1, seasonId: season };
      }

      // Team name mapping based on ESPN team IDs
      const teamNameMap = {
        1: 'Jaguars Defense',
        4: 'The Gooners',
        5: 'The Groomer',
        10: 'Arabian Domination',
        11: 'Houston, We Have CMC',
        13: 'The German Doc',
        14: 'BRRRRROOONNNCCCOOOOSSSS',
        15: 'Charlie\'s Big Boys',
        16: 'Team Muschi',
        17: 'TicTacTao',
        18: 'Rashee\'s Doing Traffic School',
        19: 'Amon Drugs'
      };

      // Process teams with complete information
      const teams = data.teams.map(team => {
        const customName = teamNameMap[team.id];
        const location = team.location || 'Team';
        const nickname = team.nickname || `${team.id}`;
        const teamName = customName || 
                        (location && nickname ? `${location} ${nickname}` : 
                        team.name || `Team ${team.id}`);
        
        return {
          id: team.id,
          name: teamName,
          location: location,
          nickname: nickname,
          owner: this.getTeamOwner(team, data.members),
          wins: team.record?.overall?.wins || 0,
          losses: team.record?.overall?.losses || 0,
          ties: team.record?.overall?.ties || 0,
          points_for: team.record?.overall?.pointsFor || 0,
          points_against: team.record?.overall?.pointsAgainst || 0,
          playoff_seed: team.playoffSeed || 0,
          abbrev: team.abbrev || location?.substring(0, 4).toUpperCase() || 'TEAM',
          roster: team.roster ? this.processRoster(team.roster) : []
        };
      });

      logger.info('Successfully fetched complete league data', {
        leagueId,
        season,
        teamCount: teams.length,
        hasSettings: !!data.settings,
        memberCount: data.members ? data.members.length : 0
      });

      return {
        teams,
        settings: data.settings,
        members: data.members,
        currentWeek: data.scoringPeriodId,
        seasonId: data.seasonId
      };
    } catch (error) {
      logger.error('Failed to fetch complete league data', { leagueId, season, error: error.message });
      throw error;
    }
  }

  // Get all teams from league (backward compatibility)
  async getLeagueTeams(leagueId, season, swid = null, espnS2 = null) {
    try {
      const leagueData = await this.getCompleteLeagueData(leagueId, season, swid, espnS2);
      return leagueData.teams;
    } catch (error) {
      logger.error('Failed to fetch league teams', { leagueId, season, error: error.message });
      throw error;
    }
  }

  // Helper method to get team owner information
  getTeamOwner(team, members) {
    if (!members || !Array.isArray(members)) {
      return team.primaryOwner || 'Unknown Owner';
    }

    const owner = members.find(member => member.id === team.primaryOwner);
    if (owner) {
      return owner.displayName || owner.firstName + ' ' + owner.lastName || 'Unknown Owner';
    }

    return team.primaryOwner || 'Unknown Owner';
  }

  // Helper method to process roster data
  processRoster(roster) {
    if (!roster.entries || !Array.isArray(roster.entries)) {
      return [];
    }

    return roster.entries.map(entry => {
      const player = entry.playerPoolEntry?.player;
      if (!player) return null;

      return {
        espn_id: player.id,
        name: player.fullName || 'Unknown Player',
        position: this.getPositionName(player.defaultPositionId),
        team: this.getTeamAbbrev(player.proTeamId),
        projected_points: this.getProjectedPoints(player.stats),
        actual_points: this.getActualPoints(player.stats),
        ownership: player.ownership?.percentOwned || 0,
        trend: player.ownership?.percentChange > 0 ? 'up' :
          player.ownership?.percentChange < 0 ? 'down' : 'stable',
        status: player.injured ? 'injured' : 'active',
        lineup_slot: entry.lineupSlotId,
        acquisition_date: entry.acquisitionDate,
        acquisition_type: entry.acquisitionType
      };
    }).filter(player => player !== null);
  }

  // Get all players from league
  async getLeaguePlayers(leagueId, season, swid = null, espnS2 = null) {
    // Use roster view to get all players from all teams
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}?view=mRoster&view=mTeam`;

    try {
      const data = await this.makeRequest(url, swid, espnS2);

      logger.info('ESPN API response structure:', {
        hasPlayers: !!data.players,
        playersType: typeof data.players,
        playersLength: data.players ? data.players.length : 0,
        keys: Object.keys(data).slice(0, 10),
        sampleData: JSON.stringify(data).substring(0, 500)
      });

      if (!data.players || !Array.isArray(data.players)) {
        // Try alternative approach - get roster data instead
        return await this.getPlayersFromRosters(leagueId, season, swid, espnS2);
      }

      const players = data.players.map(player => ({
        espn_id: player.id,
        name: player.player?.fullName || 'Unknown Player',
        position: this.getPositionName(player.player?.defaultPositionId),
        team: this.getTeamAbbrev(player.player?.proTeamId),
        projected_points: this.getProjectedPoints(player.player?.stats),
        actual_points: this.getActualPoints(player.player?.stats),
        ownership: player.player?.ownership?.percentOwned || 0,
        trend: player.player?.ownership?.percentChange > 0 ? 'up' :
          player.player?.ownership?.percentChange < 0 ? 'down' : 'stable',
        status: player.player?.injured ? 'injured' : 'active',
        on_team_id: player.onTeamId || 0 // 0 means free agent
      }));

      logger.info('Successfully fetched league players', {
        leagueId,
        season,
        playerCount: players.length
      });

      return players;
    } catch (error) {
      logger.error('Failed to fetch league players', { leagueId, season, error: error.message });
      throw error;
    }
  }

  // Get recent activity/transactions
  async getRecentActivity(leagueId, season, swid = null, espnS2 = null) {
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}?view=mTransactions2`;

    try {
      const data = await this.makeRequest(url, swid, espnS2);

      if (!data.transactions || !Array.isArray(data.transactions)) {
        return []; // No transactions available
      }

      const activities = data.transactions
        .slice(0, 20) // Get last 20 transactions
        .map(transaction => ({
          id: transaction.id,
          type: this.getTransactionType(transaction.type),
          date: new Date(transaction.proposedDate || transaction.processDate),
          team_id: transaction.teamId,
          players: transaction.items?.map(item => ({
            player_id: item.playerId,
            player_name: item.playerName || 'Unknown Player',
            type: item.type === 'ADD' ? 'added' : 'dropped'
          })) || [],
          status: transaction.status === 'EXECUTED' ? 'completed' : 'pending'
        }))
        .sort((a, b) => b.date - a.date);

      logger.info('Successfully fetched recent activity', {
        leagueId,
        season,
        activityCount: activities.length
      });

      return activities;
    } catch (error) {
      logger.error('Failed to fetch recent activity', { leagueId, season, error: error.message });
      return []; // Return empty array on error
    }
  }

  // Get waiver wire players (free agents)
  async getWaiverWirePlayers(leagueId, season, swid = null, espnS2 = null) {
    try {
      // Use the players endpoint specifically for free agents
      const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}/players?view=kona_player_info&scoringPeriodId=0`;
      
      logger.info('Fetching free agents from ESPN players endpoint', { url });
      
      const data = await this.makeRequest(url, swid, espnS2);
      
      logger.info('Free agents API response structure:', {
        hasPlayers: !!data,
        dataType: typeof data,
        dataLength: Array.isArray(data) ? data.length : 0,
        sampleData: JSON.stringify(data).substring(0, 500)
      });

      if (!Array.isArray(data)) {
        logger.warn('No players array in free agents response, trying alternative approach');
        return await this.getFreeAgentsFromRosters(leagueId, season, swid, espnS2);
      }

      // Process free agents
      const freeAgents = data
        .filter(playerEntry => {
          const player = playerEntry.player;
          // Free agents have no onTeamId or onTeamId is 0
          return player && (!playerEntry.onTeamId || playerEntry.onTeamId === 0);
        })
        .map(playerEntry => {
          const player = playerEntry.player;
          return {
            id: player.id,
            name: player.fullName || 'Unknown Player',
            position: this.getPositionName(player.defaultPositionId),
            team: this.getTeamAbbrev(player.proTeamId),
            projectedPoints: this.getProjectedPoints(player.stats),
            ownership: player.ownership?.percentOwned || 0,
            addPercentage: player.ownership?.percentChange || 0,
            trending: Math.abs(player.ownership?.percentChange || 0) > 5,
            status: player.injured ? 'injured' : 'active'
          };
        })
        .filter(player => player.ownership > 0) // Only show players with some ownership
        .sort((a, b) => {
          // Sort by trending first, then by ownership
          if (a.trending && !b.trending) return -1;
          if (b.trending && !a.trending) return 1;
          return (b.ownership || 0) - (a.ownership || 0);
        })
        .slice(0, 100); // Top 100 free agents

      logger.info('Successfully fetched free agents', {
        leagueId,
        season,
        freeAgentCount: freeAgents.length
      });

      return freeAgents;
    } catch (error) {
      logger.error('Failed to fetch waiver wire players', { error: error.message });
      // Return mock data as fallback
      return [
        {
          id: 1,
          name: 'Jayden Daniels',
          position: 'QB',
          team: 'WAS',
          projectedPoints: 18.5,
          ownership: 45,
          addPercentage: 25,
          trending: true
        },
        {
          id: 2,
          name: 'Jordan Mason',
          position: 'RB',
          team: 'SF',
          projectedPoints: 12.3,
          ownership: 15,
          addPercentage: 40,
          trending: true
        }
      ];
    }
  }

  // Alternative method to get free agents by comparing all players to rosters
  async getFreeAgentsFromRosters(leagueId, season, swid = null, espnS2 = null) {
    try {
      // Get all rostered players
      const rosteredPlayers = await this.getPlayersFromRosters(leagueId, season, swid, espnS2);
      const rosteredPlayerIds = new Set(rosteredPlayers.map(p => p.espn_id));
      
      // Try to get all players from a broader search
      const allPlayersUrl = `${this.baseURL}/seasons/${season}/players?view=kona_player_info`;
      const allPlayersData = await this.makeRequest(allPlayersUrl, swid, espnS2);
      
      if (!Array.isArray(allPlayersData)) {
        logger.warn('Could not fetch all players for free agent comparison');
        return [];
      }
      
      // Filter out rostered players
      const freeAgents = allPlayersData
        .filter(playerEntry => {
          const player = playerEntry.player;
          return player && !rosteredPlayerIds.has(player.id) && (player.ownership?.percentOwned || 0) > 0;
        })
        .map(playerEntry => {
          const player = playerEntry.player;
          return {
            id: player.id,
            name: player.fullName || 'Unknown Player',
            position: this.getPositionName(player.defaultPositionId),
            team: this.getTeamAbbrev(player.proTeamId),
            projectedPoints: this.getProjectedPoints(player.stats),
            ownership: player.ownership?.percentOwned || 0,
            addPercentage: player.ownership?.percentChange || 0,
            trending: Math.abs(player.ownership?.percentChange || 0) > 5,
            status: player.injured ? 'injured' : 'active'
          };
        })
        .sort((a, b) => (b.ownership || 0) - (a.ownership || 0))
        .slice(0, 50);
        
      return freeAgents;
    } catch (error) {
      logger.error('Failed to get free agents from rosters comparison', { error: error.message });
      return [];
    }
  }

  // Alternative method to get players from team rosters
  async getPlayersFromRosters(leagueId, season, swid = null, espnS2 = null) {
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}?view=mRoster&view=mTeam`;

    try {
      const data = await this.makeRequest(url, swid, espnS2);

      logger.info('Roster API response structure:', {
        hasTeams: !!data.teams,
        teamsType: typeof data.teams,
        teamsLength: data.teams ? data.teams.length : 0,
        keys: Object.keys(data).slice(0, 10),
        sampleData: JSON.stringify(data).substring(0, 500)
      });

      if (!data.teams || !Array.isArray(data.teams)) {
        logger.error('No teams data in ESPN response');
        return [];
      }

      const players = [];

      for (const team of data.teams) {
        if (team.roster && team.roster.entries) {
          for (const entry of team.roster.entries) {
            const player = entry.playerPoolEntry?.player;
            if (player) {
              players.push({
                espn_id: player.id,
                name: player.fullName || 'Unknown Player',
                position: this.getPositionName(player.defaultPositionId),
                team: this.getTeamAbbrev(player.proTeamId),
                projected_points: this.getProjectedPoints(player.stats),
                actual_points: this.getActualPoints(player.stats),
                ownership: player.ownership?.percentOwned || 0,
                trend: player.ownership?.percentChange > 0 ? 'up' :
                  player.ownership?.percentChange < 0 ? 'down' : 'stable',
                status: player.injured ? 'injured' : 'active',
                on_team_id: team.id
              });
            }
          }
        }
      }

      logger.info('Successfully fetched players from rosters', {
        leagueId,
        season,
        playerCount: players.length
      });

      return players;
    } catch (error) {
      logger.error('Failed to fetch players from rosters', { leagueId, season, error: error.message });
      return [];
    }
  }

  // Helper methods
  getPositionName(positionId) {
    const positions = {
      1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST'
    };
    return positions[positionId] || 'UNKNOWN';
  }

  getTeamAbbrev(proTeamId) {
    const teams = {
      1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET',
      9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN',
      17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC',
      25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU'
    };
    return teams[proTeamId] || 'FA';
  }

  getProjectedPoints(stats) {
    if (!stats || !Array.isArray(stats)) return 0;
    const projectedStat = stats.find(stat => stat.statSourceId === 1);
    return projectedStat?.appliedTotal || 0;
  }

  getActualPoints(stats) {
    if (!stats || !Array.isArray(stats)) return 0;
    const actualStat = stats.find(stat => stat.statSourceId === 0);
    return actualStat?.appliedTotal || 0;
  }

  getTransactionType(type) {
    const types = {
      'WAIVER': 'waiver',
      'FREEAGENT': 'free_agent',
      'TRADE': 'trade',
      'DROP': 'drop'
    };
    return types[type] || 'unknown';
  }

  // Try to access league without authentication (for public leagues)
  async testPublicAccess(leagueId, season) {
    const url = `${this.baseURL}/seasons/${season}/segments/0/leagues/${leagueId}`;

    try {
      logger.info('Testing public league access', { leagueId, season });

      const response = await axios.get(url, {
        headers: this.defaultHeaders,
        timeout: 10000,
        validateStatus: (status) => status < 500
      });

      if (response.status === 200 && response.data && (response.data.id || response.data.settings)) {
        logger.info('Public league access successful', {
          leagueId: response.data.id || leagueId,
          leagueName: response.data.settings?.name || 'Unknown'
        });
        return { success: true, isPublic: true };
      }

      return { success: false, isPublic: false, status: response.status };
    } catch (error) {
      logger.info('League requires authentication', {
        leagueId,
        error: error.response?.status || error.message
      });
      return { success: false, isPublic: false, error: error.message };
    }
  }

  // Login with username and password to get session cookies
  async loginWithCredentials(username, password) {
    try {
      logger.info('Attempting ESPN login', { username: username.substring(0, 3) + '***' });

      // Try a simpler approach - direct API login
      const loginData = {
        loginValue: username,
        password: password
      };

      const loginResponse = await axios.post(this.loginURL, loginData, {
        headers: {
          ...this.defaultHeaders,
          'Content-Type': 'application/json',
          'Referer': 'https://www.espn.com/',
          'Origin': 'https://www.espn.com'
        },
        maxRedirects: 0,
        validateStatus: (status) => status < 400
      });

      // Extract cookies from response
      const cookies = loginResponse.headers['set-cookie'];
      if (cookies) {
        let swid = null;
        let espnS2 = null;

        cookies.forEach(cookie => {
          if (cookie.includes('SWID=')) {
            swid = cookie.match(/SWID=([^;]+)/)?.[1];
          }
          if (cookie.includes('espn_s2=')) {
            espnS2 = cookie.match(/espn_s2=([^;]+)/)?.[1];
          }
        });

        if (swid && espnS2) {
          logger.info('ESPN login successful', {
            swid: swid.substring(0, 10) + '...',
            espnS2Length: espnS2.length
          });

          this.cookieJar = { swid, espnS2 };
          return { success: true, swid, espnS2 };
        }
      }

      logger.warn('ESPN login - no cookies received, trying alternative method');

      // Alternative: Try to extract from response body or headers
      if (loginResponse.data && typeof loginResponse.data === 'object') {
        // Sometimes tokens are in the response body
        const responseStr = JSON.stringify(loginResponse.data);
        const swidMatch = responseStr.match(/"SWID":"([^"]+)"/);
        const espnS2Match = responseStr.match(/"espn_s2":"([^"]+)"/);

        if (swidMatch && espnS2Match) {
          const swid = swidMatch[1];
          const espnS2 = espnS2Match[1];

          logger.info('ESPN login successful (from response body)', {
            swid: swid.substring(0, 10) + '...',
            espnS2Length: espnS2.length
          });

          this.cookieJar = { swid, espnS2 };
          return { success: true, swid, espnS2 };
        }
      }

      return { success: false, error: 'Login succeeded but no session tokens found' };

    } catch (error) {
      logger.error('ESPN login error', {
        error: error.message,
        status: error.response?.status,
        statusText: error.response?.statusText
      });

      // Check if it's a redirect (which might be successful)
      if (error.response?.status === 302 || error.response?.status === 301) {
        const cookies = error.response.headers['set-cookie'];
        if (cookies) {
          let swid = null;
          let espnS2 = null;

          cookies.forEach(cookie => {
            if (cookie.includes('SWID=')) {
              swid = cookie.match(/SWID=([^;]+)/)?.[1];
            }
            if (cookie.includes('espn_s2=')) {
              espnS2 = cookie.match(/espn_s2=([^;]+)/)?.[1];
            }
          });

          if (swid && espnS2) {
            logger.info('ESPN login successful (from redirect)', {
              swid: swid.substring(0, 10) + '...',
              espnS2Length: espnS2.length
            });

            this.cookieJar = { swid, espnS2 };
            return { success: true, swid, espnS2 };
          }
        }
      }

      return { success: false, error: error.message };
    }
  }

  // Test ESPN credentials with a simple league info request
  async testCredentials(leagueId, season, swid = null, espnS2 = null, username = null, password = null) {
    // Try current season first, then fall back to 2024
    const seasonsToTry = [season, 2024];

    for (const testSeason of seasonsToTry) {
      // First, try public access (no authentication)
      const publicTest = await this.testPublicAccess(leagueId, testSeason);
      if (publicTest.success) {
        logger.info('League is public, no authentication needed', { leagueId, season: testSeason });
        return true;
      }

      // If we have cookies, test authenticated access
      if (swid && espnS2) {
        const url = `${this.baseURL}/seasons/${testSeason}/segments/0/leagues/${leagueId}`;

        try {
          logger.info('Testing ESPN authenticated access', {
            leagueId,
            season: testSeason,
            authMethod: 'cookies'
          });

          const data = await this.makeRequest(url, swid, espnS2);

          if (data && (data.id || data.settings)) {
            logger.info('ESPN credentials test successful', {
              leagueId: data.id || leagueId,
              leagueName: data.settings?.name || 'Unknown',
              season: testSeason,
              teamCount: data.teams ? data.teams.length : 0
            });
            return { success: true, data };
          }
        } catch (error) {
          logger.warn(`ESPN authenticated access failed for season ${testSeason}`, {
            error: error.message,
            leagueId,
            status: error.response?.status
          });
          
          // If we get a 302 redirect, cookies are likely expired
          if (error.message.includes('302') || error.message.includes('Redirect')) {
            logger.warn('ESPN cookies appear to be expired (302 redirect)');
            return { success: false, error: 'cookies_expired' };
          }
        }
      }
    }

    logger.error('All ESPN access methods failed', {
      leagueId,
      seasonsAttempted: seasonsToTry,
      hadCredentials: !!(swid && espnS2),
      hadLogin: !!(username && password)
    });

    return { success: false, error: 'all_methods_failed' };
  }

  // Auto-sync players for a team
  async autoSyncPlayers(teamData) {
    const { leagueId, espnTeamId, swid, espnS2 } = teamData;
    const season = process.env.SEASON || new Date().getFullYear();

    try {
      logger.info('Auto-syncing players for team', { leagueId, espnTeamId });

      // Test credentials first
      const credentialsValid = await this.testCredentials(leagueId, season, swid, espnS2);
      if (!credentialsValid) {
        throw new Error('ESPN credentials validation failed');
      }

      const players = await this.getLeaguePlayers(leagueId, season, swid, espnS2);

      // Store players in database
      for (const player of players) {
        await db.run(`
          INSERT OR REPLACE INTO players (
            espn_id, name, position, team, projected_points, actual_points, 
            ownership, trend, status, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `, [
          player.espn_id,
          player.name,
          player.position,
          player.team,
          player.projected_points,
          player.actual_points,
          player.ownership,
          player.trend,
          player.status
        ]);
      }

      logger.info('Successfully synced players', {
        leagueId,
        playerCount: players.length
      });

      return players;
    } catch (error) {
      logger.error('Failed to auto-sync players', { error: error.message });
      throw error;
    }
  }
}

module.exports = new ESPNServiceLocal();