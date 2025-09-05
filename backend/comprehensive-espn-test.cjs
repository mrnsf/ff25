#!/usr/bin/env node

// Comprehensive ESPN authentication and data retrieval test
require('dotenv').config({ path: '../.env' });

async function comprehensiveESPNTest() {
  console.log('🏈 Comprehensive ESPN Integration Test');
  console.log('=' .repeat(60));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = parseInt(process.env.SEASON) || 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`📅 Season: ${season}`);
  console.log(`🔑 SWID: ${swid ? 'Present (' + swid.length + ' chars)' : 'Missing'}`);
  console.log(`🔑 ESPN_S2: ${espnS2 ? 'Present (' + espnS2.length + ' chars)' : 'Missing'}`);
  console.log('');
  
  if (!leagueId) {
    console.log('❌ No LEAGUE_ID found in .env file');
    return false;
  }
  
  const axios = require('axios');
  
  // Step 1: Check if cookies are working
  console.log('🔍 Step 1: Testing Current ESPN Cookies');
  console.log('-'.repeat(40));
  
  if (!swid || !espnS2) {
    console.log('❌ Missing ESPN credentials (SWID or ESPN_S2)');
    console.log('');
    console.log('🔄 To get fresh cookies:');
    console.log('1. Go to https://fantasy.espn.com/ in your browser');
    console.log('2. Log in with your ESPN account');
    console.log('3. Navigate to your league');
    console.log('4. Open Developer Tools (F12)');
    console.log('5. Go to Application → Cookies → fantasy.espn.com');
    console.log('6. Copy SWID and espn_s2 values');
    console.log('7. Update your .env file');
    console.log('');
    return false;
  }
  
  try {
    // Decode ESPN_S2 if URL encoded
    let decodedEspnS2 = espnS2;
    if (espnS2.includes('%')) {
      decodedEspnS2 = decodeURIComponent(espnS2);
      console.log(`🔧 Decoded ESPN_S2 (${decodedEspnS2.length} chars)`);
    }
    
    const baseUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
    const headers = {
      'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Referer': 'https://fantasy.espn.com/',
      'X-Fantasy-Source': 'kona'
    };
    
    // Test basic league info
    console.log('   Testing basic league access...');
    const basicResponse = await axios.get(baseUrl, {
      headers,
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: (status) => status < 500
    });
    
    if (basicResponse.status === 302) {
      console.log('❌ Cookies are expired (302 redirect)');
      console.log('   Redirect location:', basicResponse.headers.location || 'Not provided');
      console.log('');
      console.log('🔄 Your cookies have expired. Please get fresh ones:');
      console.log('1. Go to https://fantasy.espn.com/');
      console.log('2. Log in with your ESPN account');
      console.log('3. Navigate to your league');
      console.log('4. Open Developer Tools (F12)');
      console.log('5. Go to Application → Cookies → fantasy.espn.com');
      console.log('6. Copy the new SWID and espn_s2 values');
      console.log('7. Update your .env file with the new values');
      console.log('');
      return false;
    }
    
    if (basicResponse.status !== 200 || !basicResponse.data || !basicResponse.data.teams) {
      console.log(`❌ Unexpected response: ${basicResponse.status}`);
      if (typeof basicResponse.data === 'string' && basicResponse.data.includes('<html')) {
        console.log('   Got HTML instead of JSON - likely authentication issue');
      }
      return false;
    }
    
    console.log('✅ Basic league access successful!');
    const leagueData = basicResponse.data;
    console.log(`   League: ${leagueData.settings?.name || 'Unknown League'}`);
    console.log(`   Teams: ${leagueData.teams.length}`);
    console.log('');
    
    // Step 2: Test Teams Data
    console.log('🏆 Step 2: Testing Teams Data');
    console.log('-'.repeat(40));
    
    const teamsUrl = `${baseUrl}?view=mTeam`;
    const teamsResponse = await axios.get(teamsUrl, { headers, timeout: 10000 });
    
    if (teamsResponse.status === 200 && teamsResponse.data && teamsResponse.data.teams) {
      console.log('✅ Teams data retrieved successfully!');
      console.log(`   Found ${teamsResponse.data.teams.length} teams:`);
      
      teamsResponse.data.teams.forEach((team, index) => {
        const isYourTeam = team.id === parseInt(process.env.TEAM_ID) || team.id === 11 ? ' ⭐ (YOU)' : '';
        console.log(`   ${index + 1}. ${team.location} ${team.nickname}${isYourTeam}`);
        console.log(`      ID: ${team.id}, Record: ${team.record?.overall?.wins || 0}-${team.record?.overall?.losses || 0}`);
      });
      console.log('');
    } else {
      console.log('❌ Failed to retrieve teams data');
      return false;
    }
    
    // Step 3: Test Rosters Data
    console.log('👥 Step 3: Testing Rosters Data');
    console.log('-'.repeat(40));
    
    const rostersUrl = `${baseUrl}?view=mRoster`;
    const rostersResponse = await axios.get(rostersUrl, { headers, timeout: 10000 });
    
    if (rostersResponse.status === 200 && rostersResponse.data && rostersResponse.data.teams) {
      console.log('✅ Rosters data retrieved successfully!');
      
      let totalPlayers = 0;
      let teamsWithRosters = 0;
      
      rostersResponse.data.teams.forEach(team => {
        if (team.roster && team.roster.entries && team.roster.entries.length > 0) {
          teamsWithRosters++;
          totalPlayers += team.roster.entries.length;
          
          // Show your team's roster
          if (team.id === parseInt(process.env.TEAM_ID) || team.id === 11) {
            console.log(`   ⭐ Your team (${team.location} ${team.nickname}) roster:`);
            team.roster.entries.slice(0, 5).forEach(entry => {
              const player = entry.playerPoolEntry?.player;
              if (player) {
                console.log(`      ${player.fullName} (${getPositionName(player.defaultPositionId)})`);
              }
            });
            if (team.roster.entries.length > 5) {
              console.log(`      ... and ${team.roster.entries.length - 5} more players`);
            }
          }
        }
      });
      
      console.log(`   Teams with rosters: ${teamsWithRosters}/${rostersResponse.data.teams.length}`);
      console.log(`   Total players: ${totalPlayers}`);
      console.log('');
    } else {
      console.log('❌ Failed to retrieve rosters data');
      return false;
    }
    
    // Step 4: Test Free Agents
    console.log('🆓 Step 4: Testing Free Agents Data');
    console.log('-'.repeat(40));
    
    const freeAgentsUrl = `${baseUrl}?view=kona_player_info&players.limit=20&players.offset=0`;
    const freeAgentsResponse = await axios.get(freeAgentsUrl, { headers, timeout: 10000 });
    
    if (freeAgentsResponse.status === 200 && freeAgentsResponse.data && freeAgentsResponse.data.players) {
      console.log('✅ Free agents data retrieved successfully!');
      
      const freeAgents = freeAgentsResponse.data.players.filter(player => player.onTeamId === 0);
      console.log(`   Found ${freeAgents.length} free agents (showing top 5):`);
      
      freeAgents.slice(0, 5).forEach((player, index) => {
        const playerInfo = player.player;
        if (playerInfo) {
          const ownership = playerInfo.ownership?.percentOwned || 0;
          console.log(`   ${index + 1}. ${playerInfo.fullName} (${getPositionName(playerInfo.defaultPositionId)}) - ${ownership.toFixed(1)}% owned`);
        }
      });
      console.log('');
    } else {
      console.log('❌ Failed to retrieve free agents data');
      return false;
    }
    
    // Step 5: Test League Settings
    console.log('⚙️  Step 5: Testing League Settings');
    console.log('-'.repeat(40));
    
    const settingsResponse = await axios.get(baseUrl, { headers, timeout: 10000 });
    
    if (settingsResponse.status === 200 && settingsResponse.data && settingsResponse.data.settings) {
      console.log('✅ League settings retrieved successfully!');
      const settings = settingsResponse.data.settings;
      
      console.log(`   League Name: ${settings.name || 'Unknown'}`);
      console.log(`   League Size: ${settings.size || 'Unknown'} teams`);
      console.log(`   Scoring Type: ${getScoringType(settings.scoringSettings)}`);
      console.log(`   Current Week: ${settingsResponse.data.scoringPeriodId || 'Unknown'}`);
      console.log(`   Season Status: ${settingsResponse.data.status?.isActive ? 'Active' : 'Inactive'}`);
      console.log('');
    } else {
      console.log('❌ Failed to retrieve league settings');
      return false;
    }
    
    // Step 6: Summary
    console.log('📋 Step 6: Integration Summary');
    console.log('-'.repeat(40));
    console.log('✅ ESPN Authentication: Working');
    console.log('✅ Teams Data: Available');
    console.log('✅ Rosters Data: Available');
    console.log('✅ Free Agents Data: Available');
    console.log('✅ League Settings: Available');
    console.log('');
    console.log('🎉 All ESPN integrations are working correctly!');
    console.log('');
    console.log('🚀 Next Steps:');
    console.log('   1. Your ESPN authentication is working');
    console.log('   2. All required data endpoints are accessible');
    console.log('   3. You can now start your backend server');
    console.log('   4. The app will be able to pull real league data');
    console.log('');
    console.log('💡 To start the backend:');
    console.log('   cd ff25/backend');
    console.log('   npm run local');
    
    return true;
    
  } catch (error) {
    if (error.response?.status === 302) {
      console.log('❌ ESPN cookies are expired (302 redirect)');
      console.log('');
      console.log('🔄 Get fresh cookies by:');
      console.log('1. Going to https://fantasy.espn.com/');
      console.log('2. Logging in with your ESPN account');
      console.log('3. Navigating to your league');
      console.log('4. Opening Developer Tools (F12)');
      console.log('5. Going to Application → Cookies → fantasy.espn.com');
      console.log('6. Copying the SWID and espn_s2 values');
      console.log('7. Updating your .env file');
    } else {
      console.log(`❌ Connection failed: ${error.message}`);
      if (error.code === 'ECONNABORTED') {
        console.log('   This might be a timeout issue - ESPN API can be slow');
      }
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
  
  // Check for PPR settings
  if (scoringSettings['53'] && scoringSettings['53'] > 0) {
    if (scoringSettings['53'] === 1) return 'Full PPR';
    if (scoringSettings['53'] === 0.5) return 'Half PPR';
    return `${scoringSettings['53']} PPR`;
  }
  
  return 'Standard';
}

// Run the comprehensive test
comprehensiveESPNTest()
  .then(success => {
    if (success) {
      console.log('\n✅ ESPN integration test completed successfully!');
      process.exit(0);
    } else {
      console.log('\n❌ ESPN integration test failed. Please fix the issues above.');
      process.exit(1);
    }
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });