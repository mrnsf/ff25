#!/usr/bin/env node

// Show all teams in your league to identify your team ID
require('dotenv').config({ path: '../.env' });

async function showTeams() {
  console.log('🏈 Your League Teams');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  let decodedEspnS2 = espnS2;
  if (espnS2.includes('%')) {
    decodedEspnS2 = decodeURIComponent(espnS2);
  }
  
  const axios = require('axios');
  
  try {
    const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&view=mSettings`;
    const response = await axios.get(url, {
      headers: {
        'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 10000
    });
    
    if (response.data && response.data.teams) {
      console.log(`🏆 League: ${response.data.settings?.name || 'Unknown'}`);
      console.log(`📊 Season: ${season}`);
      console.log(`👥 Teams: ${response.data.teams.length}`);
      console.log('');
      
      console.log('📋 All Teams:');
      response.data.teams.forEach(team => {
        const record = team.record?.overall;
        const wins = record?.wins || 0;
        const losses = record?.losses || 0;
        const points = record?.pointsFor || 0;
        
        console.log(`   ${team.id}: ${team.location} ${team.nickname}`);
        console.log(`      Record: ${wins}-${losses}, Points: ${points.toFixed(1)}`);
        console.log(`      Owner: ${team.primaryOwner || 'Unknown'}`);
        console.log('');
      });
      
      console.log('💡 Find your team above and update your .env file:');
      console.log('   TEAM_ID=your_team_id_here');
      
    } else {
      console.log('❌ No team data found');
    }
    
  } catch (error) {
    console.log(`❌ Error: ${error.message}`);
  }
}

showTeams();