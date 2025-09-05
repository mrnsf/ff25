#!/usr/bin/env node

// Full ESPN integration test with working endpoint
require('dotenv').config({ path: '../.env' });

async function testFullESPNIntegration() {
  console.log('🏈 Full ESPN Integration Test');
  console.log('=' .repeat(60));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`📅 Season: ${season}`);
  console.log(`🔑 Authentication: Ready`);
  console.log('');
  
  const axios = require('axios');
  
  // Use the working endpoint
  const baseUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
  const headers = {
    'Cookie': `SWID=${swid}; espn_s2=${espnS2}`,
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json',
    'Referer': 'https://fantasy.espn.com/',
    'X-Fantasy-Source': 'kona'
  };
  
  try {
    // Test 1: Basic League Info
    console.log('📋 Test 1: Basic League Information');
    console.log('-'.repeat(40));
    
    const basicResponse = await axios.get(baseUrl, { headers, timeout: 10000 });
    
    if (basicResponse.status === 200 && basicResponse.data) {
      const league = basicResponse.data;
      console.log('✅ League data retrieved successfully!');
      console.log(`   League Name: ${league.settings?.name || 'Unknown League'}`);
      console.log(`   League Size: ${league.settings?.size || 0} teams`);
      console.log(`   Current Week: ${league.scoringPeriodId || 'Unknown'}`);
      console.log(`   Season Status: ${league.status?.isActive ? 'Active' : 'Inactive'}`);
      console.log(`   Teams Found: ${league.teams?.length || 0}`);
      console.log('');
    } else {
      console.log('❌ Failed to retrieve basic league info');
      return false;
    }
    
    // Test 2: Teams with Details
    console.log('🏆 Test 2: Teams Data');
    console.log('-'.repeat(40));
    
    const teamsResponse = await axios.get(`${baseUrl}?view=mTeam`, { headers, timeout: 10000 });
    
    if (teamsResponse.status === 200 && teamsResponse.data?.teams) {
      console.log('✅ Teams data retrieved successfully!');
      console.log(`   Found ${teamsResponse.data.teams.length} teams:`);
      
      teamsResponse.data.teams.forEach((team, index) => {
        const record = team.record?.overall;
        const isYourTeam = team.id === parseInt(process.env.TEAM_ID) || team.id === 11 ? ' ⭐ (YOU)' : '';
        
        console.log(`   ${index + 1}. ${team.location || 'Team'} ${team.nickname || team.id}${isYourTeam}`);
        console.log(`      ID: ${team.id}, Record: ${record?.wins || 0}-${record?.losses || 0}-${record?.ties || 0}`);
        console.log(`      Points For: ${record?.pointsFor?.toFixed(1) || '0.0'}, Against: ${record?.pointsAgainst?.toFixed(1) || '0.0'}`);
      });
      console.log('');
    } else {
      console.log('❌ Failed to retrieve teams data');
      return false;
    }
    
    // Test 3: Rosters
    console.log('👥 Test 3: Rosters Data');
    console.log('-'.repeat(40));
    
    const rostersResponse = await axios.get(`${baseUrl}?view=mRoster`, { headers, timeout: 10000 });
    
    if (rostersResponse.status === 200 && rostersResponse.data?.teams) {
      console.log('✅ Rosters data retrieved successfully!');
      
      let totalPlayers = 0;
      let yourTeamRoster = null;
      
      rostersResponse.data.teams.forEach(team => {
        if (team.roster?.entries) {
          totalPlayers += team.roster.entries.length;
          
          // Find your team
          if (team.id === parseInt(process.env.TEAM_ID) || team.id === 11) {
            yourTeamRoster = team;
          }
        }
      });
      
      console.log(`   Total players across all teams: ${totalPlayers}`);
      console.log(`   Average roster size: ${(totalPlayers / rostersResponse.data.teams.length).toFixed(1)}`);
      
      if (yourTeamRoster) {
        console.log(`   ⭐ Your team (${yourTeamRoster.location} ${yourTeamRoster.nickname}) roster:`);
        
        const roster = yourTeamRoster.roster.entries || [];
        const starters = roster.filter(entry => entry.lineupSlotId < 20); // Starters typically have slot IDs < 20
        const bench = roster.filter(entry => entry.lineupSlotId >= 20);
        
        console.log(`      Starters (${starters.length}):`);
        starters.slice(0, 9).forEach(entry => {
          const player = entry.playerPoolEntry?.player;
          if (player) {
            console.log(`        ${player.fullName} (${getPositionName(player.defaultPositionId)}) - Slot ${entry.lineupSlotId}`);
          }
        });
        
        console.log(`      Bench (${bench.length}):`);
        bench.slice(0, 5).forEach(entry => {
          const player = entry.playerPoolEntry?.player;
          if (player) {
            console.log(`        ${player.fullName} (${getPositionName(player.defaultPositionId)})`);
          }
        });
        
        if (bench.length > 5) {
          console.log(`        ... and ${bench.length - 5} more bench players`);
        }
      }
      console.log('');
    } else {
      console.log('❌ Failed to retrieve rosters data');
      return false;
    }
    
    // Test 4: Free Agents
    console.log('🆓 Test 4: Free Agents');
    console.log('-'.repeat(40));
    
    const freeAgentsResponse = await axios.get(`${baseUrl}?view=kona_player_info&players.limit=50&players.offset=0`, { headers, timeout: 10000 });
    
    if (freeAgentsResponse.status === 200 && freeAgentsResponse.data?.players) {
      const allPlayers = freeAgentsResponse.data.players;
      const freeAgents = allPlayers.filter(player => player.onTeamId === 0);
      
      console.log('✅ Free agents data retrieved successfully!');
      console.log(`   Total players in response: ${allPlayers.length}`);
      console.log(`   Free agents available: ${freeAgents.length}`);
      
      // Group by position
      const byPosition = {};
      freeAgents.forEach(player => {
        const pos = getPositionName(player.player?.defaultPositionId);
        if (!byPosition[pos]) byPosition[pos] = [];
        byPosition[pos].push(player);
      });
      
      console.log('   Top free agents by position:');
      Object.keys(byPosition).forEach(pos => {
        const players = byPosition[pos].slice(0, 3);
        console.log(`     ${pos} (${byPosition[pos].length} available):`);
        players.forEach(player => {
          const ownership = player.player?.ownership?.percentOwned || 0;
          console.log(`       ${player.player?.fullName} - ${ownership.toFixed(1)}% owned`);
        });
      });
      console.log('');
    } else {
      console.log('❌ Failed to retrieve free agents data');
      return false;
    }
    
    // Test 5: League Settings
    console.log('⚙️  Test 5: League Settings');
    console.log('-'.repeat(40));
    
    const settingsResponse = await axios.get(baseUrl, { headers, timeout: 10000 });
    
    if (settingsResponse.status === 200 && settingsResponse.data?.settings) {
      console.log('✅ League settings retrieved successfully!');
      const settings = settingsResponse.data.settings;
      
      console.log(`   League Name: ${settings.name}`);
      console.log(`   League Size: ${settings.size} teams`);
      console.log(`   Scoring Type: ${getScoringType(settings.scoringSettings)}`);
      console.log(`   Playoff Teams: ${settings.playoffTeamCount || 'Unknown'}`);
      console.log(`   Trade Deadline: Week ${settings.tradeDeadline || 'Unknown'}`);
      console.log(`   Waiver Type: ${getWaiverType(settings.acquisitionSettings)}`);
      console.log('');
    } else {
      console.log('❌ Failed to retrieve league settings');
      return false;
    }
    
    // Summary
    console.log('🎉 Integration Test Summary');
    console.log('-'.repeat(40));
    console.log('✅ ESPN Authentication: Working');
    console.log('✅ League Information: Available');
    console.log('✅ Teams Data: Available');
    console.log('✅ Rosters Data: Available');
    console.log('✅ Free Agents Data: Available');
    console.log('✅ League Settings: Available');
    console.log('');
    console.log('🚀 Your ESPN integration is fully functional!');
    console.log('');
    console.log('Next steps:');
    console.log('1. Start your backend server: npm run local');
    console.log('2. Your app will now pull real league data');
    console.log('3. All teams, players, and rosters are accessible');
    console.log('4. Free agent data is available for recommendations');
    
    return true;
    
  } catch (error) {
    console.log(`❌ Integration test failed: ${error.message}`);
    if (error.response?.status) {
      console.log(`   HTTP Status: ${error.response.status}`);
    }
    return false;
  }
}

// Helper functions
function getPositionName(positionId) {
  const positions = {
    1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST'
  };
  return positions[positionId] || 'Unknown';
}

function getScoringType(scoringSettings) {
  if (!scoringSettings) return 'Unknown';
  
  // Check for PPR settings (stat ID 53 is receptions)
  if (scoringSettings['53']) {
    const ppr = scoringSettings['53'];
    if (ppr === 1) return 'Full PPR';
    if (ppr === 0.5) return 'Half PPR';
    return `${ppr} PPR`;
  }
  
  return 'Standard';
}

function getWaiverType(acquisitionSettings) {
  if (!acquisitionSettings) return 'Unknown';
  
  if (acquisitionSettings.waiverProcessDays) {
    return `${acquisitionSettings.waiverProcessDays} day waivers`;
  }
  
  return 'Standard waivers';
}

// Run the test
testFullESPNIntegration()
  .then(success => {
    if (success) {
      console.log('\n✅ Full ESPN integration test passed!');
      process.exit(0);
    } else {
      console.log('\n❌ ESPN integration test failed.');
      process.exit(1);
    }
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });