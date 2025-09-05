#!/usr/bin/env node

// Test if 2025 season exists for the league
require('dotenv').config({ path: '../.env' });

async function test2025Season() {
  console.log('🔍 Testing 2025 Season Availability');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  const axios = require('axios');
  
  // Decode ESPN_S2 if URL encoded
  let decodedEspnS2 = espnS2;
  if (espnS2.includes('%')) {
    decodedEspnS2 = decodeURIComponent(espnS2);
  }
  
  const cookieHeader = `SWID=${swid}; espn_s2=${decodedEspnS2}`;
  
  const seasons = [2025, 2024, 2023];
  
  for (const season of seasons) {
    console.log(`\n📅 Testing Season ${season}:`);
    
    try {
      const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
      
      const response = await axios.get(url, {
        headers: {
          'Cookie': cookieHeader,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Accept': 'application/json'
        },
        timeout: 10000,
        validateStatus: (status) => status < 500
      });
      
      console.log(`   Status: ${response.status}`);
      
      if (response.status === 200 && response.data) {
        console.log(`   ✅ Season ${season} EXISTS`);
        console.log(`   League Name: ${response.data.settings?.name || 'Unknown'}`);
        console.log(`   Teams: ${response.data.teams?.length || 0}`);
        console.log(`   Current Week: ${response.data.scoringPeriodId || 'Unknown'}`);
        console.log(`   Status: ${response.data.status?.isActive ? 'Active' : 'Inactive'}`);
        
        if (response.data.teams && response.data.teams.length > 0) {
          const yourTeams = response.data.teams.filter(t => t.id === 1 || t.id === 11);
          if (yourTeams.length > 0) {
            console.log(`   Your teams in ${season}:`);
            yourTeams.forEach(team => {
              const record = team.record?.overall;
              console.log(`     Team ${team.id}: ${record?.wins || 0}-${record?.losses || 0} (${record?.pointsFor?.toFixed(1) || '0.0'} pts)`);
            });
          }
        }
      } else {
        console.log(`   ❌ Season ${season} not available (Status: ${response.status})`);
      }
      
    } catch (error) {
      console.log(`   ❌ Season ${season} failed: ${error.message}`);
    }
  }
  
  console.log('\n💡 Recommendation:');
  console.log('   Use the season that shows as "Active" with current data');
}

test2025Season();