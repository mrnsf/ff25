#!/usr/bin/env node

// Proper ESPN Fantasy v3 API implementation
require('dotenv').config({ path: '../.env' });

async function syncESPNv3Data() {
  console.log('🏈 ESPN Fantasy v3 API Data Sync');
  console.log('=' .repeat(60));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = parseInt(process.env.SEASON) || 2025;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`📅 Season: ${season}`);
  console.log(`🔑 SWID: ${swid ? 'Present' : 'Missing'}`);
  console.log(`🔑 ESPN_S2: ${espnS2 ? 'Present (' + espnS2.length + ' chars)' : 'Missing'}`);
  console.log('');
  
  if (!leagueId || !swid || !espnS2) {
    console.log('❌ Missing required ESPN credentials');
    process.exit(1);
  }
  
  const axios = require('axios');
  const db = require('./src/config/database-local');
  
  try {
    // Step 1: Get comprehensive league data with single API call
    console.log('🔍 Step 1: Fetching Complete League Data');
    console.log('-'.repeat(50));
    
    const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&view=mSettings&view=mMembers`;
    
    console.log(`📡 URL: ${url}`);
    
    // Decode ESPN_S2 if URL encoded
    let decodedEspnS2 = espnS2;
    if (espnS2.includes('%')) {
      decodedEspnS2 = decodeURIComponent(espnS2);
      console.log(`🔧 Decoded ESPN_S2 (${decodedEspnS2.length} chars)`);
    }
    
    const cookieHeader = `SWID=${swid}; espn_s2=${decodedEspnS2}`;
    console.log(`🍪 Cookie header length: ${cookieHeader.length} chars`);
    
    const response = await axios.get(url, {
      headers: {
        'Cookie': cookieHeader,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'Referer': 'https://fantasy.espn.com/',
        'X-Fantasy-Source': 'kona'
      },
      timeout: 15000,
      validateStatus: (status) => status < 500
    });
    
    console.log(`📊 Response Status: ${response.status}`);
    console.log(`📄 Content-Type: ${response.headers['content-type']}`);
    console.log(`📏 Response Size: ${JSON.stringify(response.data).length} chars`);
    
    if (response.status !== 200) {
      console.log('❌ Failed to fetch league data');
      console.log(`   Status: ${response.status}`);
      if (response.status === 302) {
        console.log('   ESPN cookies are expired - get fresh cookies');
      }
      process.exit(1);
    }
    
    const leagueData = response.data;
    
    // Validate response structure
    if (!leagueData.teams || !Array.isArray(leagueData.teams)) {
      console.log('❌ Invalid response structure - no teams array');
      console.log('   Available keys:', Object.keys(leagueData));
      process.exit(1);
    }
    
    console.log('✅ League data retrieved successfully!');
    console.log(`   League Name: ${leagueData.settings?.name || 'Unknown'}`);
    console.log(`   Teams: ${leagueData.teams.length}`);
    console.log(`   Members: ${leagueData.members?.length || 0}`);
    console.log(`   Current Week: ${leagueData.scoringPeriodId || 'Unknown'}`);
    console.log('');
    
    // Step 2: Process and sync teams
    console.log('🏆 Step 2: Processing Teams');
    console.log('-'.repeat(50));
    
    // Clear existing teams
    await db.run('DELETE FROM teams WHERE league_id = ?', [leagueId]);
    
    let teamsSynced = 0;
    const processedTeams = [];
    
    for (const team of leagueData.teams) {
      const teamData = {
        id: team.id,
        name: `${team.location || 'Team'} ${team.nickname || team.id}`,
        location: team.location || 'Team',
        nickname: team.nickname || team.id.toString(),
        owner: team.primaryOwner || 'Unknown Owner',
        wins: team.record?.overall?.wins || 0,
        losses: team.record?.overall?.losses || 0,
        ties: team.record?.overall?.ties || 0,
        pointsFor: team.record?.overall?.pointsFor || 0,
        pointsAgainst: team.record?.overall?.pointsAgainst || 0,
        playoffSeed: team.playoffSeed || 0,
        abbrev: team.abbrev || team.location?.substring(0, 4).toUpperCase() || 'TEAM'
      };
      
      processedTeams.push(teamData);
      
      try {
        await db.run(`
          INSERT INTO teams (
            name, owner, league_id, espn_team_id, wins, losses, 
            points_for, points_against, playoff_seed, synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `, [
          teamData.name,
          teamData.owner,
          leagueId,
          teamData.id,
          teamData.wins,
          teamData.losses,
          teamData.pointsFor,
          teamData.pointsAgainst,
          teamData.playoffSeed
        ]);
        
        teamsSynced++;
        
        // Highlight your teams
        if (teamData.id === 1 || teamData.id === 11) {
          console.log(`   ⭐ Your team: ${teamData.name} (${teamData.wins}-${teamData.losses})`);
          console.log(`      Points: ${teamData.pointsFor.toFixed(1)} for, ${teamData.pointsAgainst.toFixed(1)} against`);
        }
        
      } catch (error) {
        console.log(`   ❌ Failed to sync team: ${teamData.name} - ${error.message}`);
      }
    }
    
    console.log(`✅ Synced ${teamsSynced}/${leagueData.teams.length} teams`);
    console.log('');
    
    // Step 3: Process and sync players from rosters
    console.log('👥 Step 3: Processing Players from Rosters');
    console.log('-'.repeat(50));
    
    // Clear existing players
    await db.run('DELETE FROM players');
    
    let playersSynced = 0;
    const processedPlayers = [];
    const positionCounts = {};
    
    for (const team of leagueData.teams) {
      if (team.roster && team.roster.entries) {
        console.log(`   Processing ${team.location} ${team.nickname} roster (${team.roster.entries.length} players)`);
        
        for (const entry of team.roster.entries) {
          const playerPoolEntry = entry.playerPoolEntry;
          if (!playerPoolEntry || !playerPoolEntry.player) continue;
          
          const player = playerPoolEntry.player;
          const playerData = {
            espnId: player.id,
            name: player.fullName || `${player.firstName || ''} ${player.lastName || ''}`.trim() || 'Unknown Player',
            firstName: player.firstName || '',
            lastName: player.lastName || '',
            position: getPositionName(player.defaultPositionId),
            proTeam: getTeamAbbrev(player.proTeamId),
            injured: player.injured || false,
            injuryStatus: player.injuryStatus || null,
            teamId: team.id,
            lineupSlotId: entry.lineupSlotId,
            acquisitionDate: entry.acquisitionDate,
            acquisitionType: entry.acquisitionType,
            // Stats
            projectedPoints: getProjectedPoints(player.stats),
            actualPoints: getActualPoints(player.stats),
            ownership: player.ownership?.percentOwned || 0,
            percentStarted: player.ownership?.percentStarted || 0,
            percentChange: player.ownership?.percentChange || 0
          };
          
          processedPlayers.push(playerData);
          
          // Count positions
          positionCounts[playerData.position] = (positionCounts[playerData.position] || 0) + 1;
          
          try {
            // Insert/update player
            await db.run(`
              INSERT OR REPLACE INTO players (
                espn_id, name, position, team, projected_points, actual_points,
                ownership, trend, status, team_id, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            `, [
              playerData.espnId,
              playerData.name,
              playerData.position,
              playerData.proTeam,
              playerData.projectedPoints,
              playerData.actualPoints,
              playerData.ownership,
              playerData.percentChange > 0 ? 'up' : playerData.percentChange < 0 ? 'down' : 'stable',
              playerData.injured ? 'injured' : 'active',
              playerData.teamId
            ]);
            
            // Insert roster entry
            await db.run(`
              INSERT OR REPLACE INTO rosters (
                team_id, player_id, lineup_slot_id, acquisition_date
              ) VALUES (?, ?, ?, ?)
            `, [
              playerData.teamId,
              playerData.espnId,
              playerData.lineupSlotId,
              playerData.acquisitionDate ? new Date(playerData.acquisitionDate).toISOString() : null
            ]);
            
            playersSynced++;
            
          } catch (error) {
            console.log(`     ❌ Failed to sync player: ${playerData.name} - ${error.message}`);
          }
        }
      }
    }
    
    console.log(`✅ Synced ${playersSynced}/${processedPlayers.length} players`);
    console.log('');
    console.log('   Position breakdown:');
    Object.entries(positionCounts).forEach(([pos, count]) => {
      console.log(`     ${pos}: ${count} players`);
    });
    console.log('');
    
    // Step 4: Get free agents with separate call
    console.log('🆓 Step 4: Fetching Free Agents');
    console.log('-'.repeat(50));
    
    try {
      const freeAgentsUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=kona_player_info&players.limit=100&players.offset=0`;
      
      const freeAgentsResponse = await axios.get(freeAgentsUrl, {
        headers: {
          'Cookie': cookieHeader,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Accept': 'application/json',
          'X-Fantasy-Filter': JSON.stringify({
            "players": {
              "filterSlotIds": {"value": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]},
              "filterStatsForTopScoringPeriodIds": {"value": 2, "additionalValue": ["002024", "102024", "002023", "012024"]}
            }
          })
        },
        timeout: 15000
      });
      
      if (freeAgentsResponse.status === 200 && freeAgentsResponse.data.players) {
        const freeAgents = freeAgentsResponse.data.players.filter(p => p.onTeamId === 0);
        console.log(`   Found ${freeAgents.length} free agents`);
        
        // Show top free agents by ownership
        const topFreeAgents = freeAgents
          .filter(p => p.player?.ownership?.percentOwned > 0)
          .sort((a, b) => (b.player?.ownership?.percentOwned || 0) - (a.player?.ownership?.percentOwned || 0))
          .slice(0, 10);
        
        console.log('   Top free agents by ownership:');
        topFreeAgents.forEach((player, i) => {
          const p = player.player;
          console.log(`     ${i + 1}. ${p.fullName} (${getPositionName(p.defaultPositionId)}) - ${(p.ownership?.percentOwned || 0).toFixed(1)}% owned`);
        });
      }
    } catch (error) {
      console.log(`   ⚠️  Could not fetch free agents: ${error.message}`);
    }
    
    console.log('');
    
    // Step 5: Summary
    console.log('📋 Step 5: Sync Summary');
    console.log('-'.repeat(50));
    console.log(`✅ League: ${leagueData.settings?.name || 'Unknown'} (${leagueId})`);
    console.log(`✅ Season: ${season}`);
    console.log(`✅ Teams synced: ${teamsSynced}`);
    console.log(`✅ Players synced: ${playersSynced}`);
    console.log(`✅ Current week: ${leagueData.scoringPeriodId || 'Unknown'}`);
    console.log('');
    
    // Show your teams summary
    const yourTeams = processedTeams.filter(t => t.id === 1 || t.id === 11);
    if (yourTeams.length > 0) {
      console.log('⭐ Your Teams Summary:');
      yourTeams.forEach(team => {
        console.log(`   ${team.name}: ${team.wins}-${team.losses} (${team.pointsFor.toFixed(1)} pts)`);
      });
      console.log('');
    }
    
    console.log('🎉 ESPN Fantasy v3 sync completed successfully!');
    console.log('');
    console.log('💡 Next steps:');
    console.log('   1. Start backend: npm run local');
    console.log('   2. Start frontend: cd ../frontend && npm run dev');
    console.log('   3. Access interface: http://localhost:3000');
    
  } catch (error) {
    console.log(`❌ Sync failed: ${error.message}`);
    if (error.response?.status === 302) {
      console.log('   ESPN cookies are expired - get fresh cookies from browser');
    }
    process.exit(1);
  }
}

// Helper functions
function getPositionName(positionId) {
  const positions = {
    1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST'
  };
  return positions[positionId] || 'UNKNOWN';
}

function getTeamAbbrev(proTeamId) {
  const teams = {
    1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET',
    9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN',
    17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC',
    25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU'
  };
  return teams[proTeamId] || 'FA';
}

function getProjectedPoints(stats) {
  if (!stats || !Array.isArray(stats)) return 0;
  const projectedStat = stats.find(stat => stat.statSourceId === 1);
  return projectedStat?.appliedTotal || 0;
}

function getActualPoints(stats) {
  if (!stats || !Array.isArray(stats)) return 0;
  const actualStat = stats.find(stat => stat.statSourceId === 0);
  return actualStat?.appliedTotal || 0;
}

// Run the sync
syncESPNv3Data();