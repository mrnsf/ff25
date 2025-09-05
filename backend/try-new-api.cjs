#!/usr/bin/env node

// Try newer ESPN API patterns and different approaches
require('dotenv').config({ path: '../.env' });

async function tryNewAPI() {
  console.log('🔍 Trying New ESPN API Patterns');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  let decodedEspnS2 = espnS2;
  if (espnS2.includes('%')) {
    decodedEspnS2 = decodeURIComponent(espnS2);
  }
  
  const axios = require('axios');
  
  // Try different API patterns that might work
  const apiPatterns = [
    // Current year without segments
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/leagues/${leagueId}`,
    
    // With different view parameters
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}?view=mLiveScoring&view=mMatchupScore&view=mRoster&view=mSettings&view=mStandings&view=mStatus&view=mTeam&view=modular&view=mNav`,
    
    // Scoreboard endpoint
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}?view=mScoreboard`,
    
    // Team specific
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&teamId=11`,
    
    // Different base URL
    `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}`,
    
    // Mobile API
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&view=mMatchup&view=mSettings`,
    
    // With scoringPeriodId
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}?scoringPeriodId=1&view=mTeam`,
    
    // Try the web client endpoint
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}?view=mLiveScoring&view=mMatchupScore&view=mRoster&view=mSettings&view=mStandings&view=mStatus&view=mTeam&view=modular&view=mNav&view=mMatchupScore`,
  ];
  
  for (let i = 0; i < apiPatterns.length; i++) {
    const url = apiPatterns[i];
    console.log(`\n🔗 Test ${i + 1}: ${url.replace(leagueId, 'XXXXX').substring(0, 80)}...`);
    
    try {
      const response = await axios.get(url, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          'Referer': 'https://fantasy.espn.com/',
          'Origin': 'https://fantasy.espn.com',
          'X-Fantasy-Source': 'kona',
          'X-Fantasy-Platform': 'kona-PROD-6c9f9e0b6b9aab7c0d9a7a0b6b9aab7c0d9a7a0b',
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        },
        timeout: 15000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      console.log(`   Status: ${response.status}`);
      console.log(`   Content-Type: ${response.headers['content-type']}`);
      
      if (response.status === 200) {
        if (typeof response.data === 'object' && response.data) {
          console.log(`   Data type: object`);
          console.log(`   Keys: ${Object.keys(response.data).slice(0, 5).join(', ')}`);
          
          if (response.data.teams) {
            console.log(`   ✅ SUCCESS! Found ${response.data.teams.length} teams`);
            console.log(`   League: ${response.data.settings?.name || 'Unknown'}`);
            
            // Show your team
            const yourTeam = response.data.teams.find(t => t.id === 11);
            if (yourTeam) {
              console.log(`   Your team: ${yourTeam.location} ${yourTeam.nickname}`);
            }
            
            return { success: true, url, data: response.data };
          } else if (response.data.status) {
            console.log(`   📊 Got status data: ${JSON.stringify(response.data.status)}`);
          } else {
            console.log(`   📄 Got data but no teams`);
          }
        } else {
          console.log(`   Data type: ${typeof response.data}`);
        }
      } else if (response.status === 302) {
        console.log(`   🔄 Redirect to: ${response.headers.location}`);
      } else {
        console.log(`   ❌ Status ${response.status}`);
      }
      
    } catch (error) {
      if (error.response?.status === 302) {
        console.log(`   🔄 Redirect to: ${error.response.headers.location}`);
      } else if (error.code === 'ECONNABORTED') {
        console.log(`   ⏱️  Timeout`);
      } else {
        console.log(`   ❌ Error: ${error.message}`);
      }
    }
  }
  
  return { success: false };
}

// Run the test
tryNewAPI()
  .then(result => {
    if (result.success) {
      console.log('\n🎉 Found working ESPN API endpoint!');
      console.log(`✅ Working URL: ${result.url}`);
      console.log('');
      console.log('🚀 You can now use this endpoint in your app!');
    } else {
      console.log('\n❌ No working API endpoints found.');
      console.log('');
      console.log('🤔 This suggests ESPN may have:');
      console.log('   1. Changed their Fantasy Football API authentication');
      console.log('   2. Moved to a different API structure');
      console.log('   3. Added additional security measures');
      console.log('');
      console.log('💡 Next steps:');
      console.log('   1. Check if you can access your league in the browser');
      console.log('   2. Look at network requests in DevTools when viewing your league');
      console.log('   3. Consider using a different ESPN API library');
    }
    process.exit(result.success ? 0 : 1);
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });