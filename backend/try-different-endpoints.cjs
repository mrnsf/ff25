#!/usr/bin/env node

// Try different ESPN API endpoints and parameters
require('dotenv').config({ path: '../.env' });

async function tryDifferentEndpoints() {
  console.log('🔍 Trying Different ESPN API Endpoints');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  // Decode ESPN_S2
  let decodedEspnS2 = espnS2;
  if (espnS2.includes('%')) {
    decodedEspnS2 = decodeURIComponent(espnS2);
  }
  
  const axios = require('axios');
  
  const endpoints = [
    // Basic league info
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`,
    
    // With view parameters
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam`,
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mRoster`,
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mSettings`,
    
    // Multiple views
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster`,
    
    // Different format
    `https://fantasy.espn.com/apis/v3/games/ffl/leagueHistory/${leagueId}?seasonId=${season}`,
    
    // Try without segments
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/leagues/${leagueId}`,
  ];
  
  for (let i = 0; i < endpoints.length; i++) {
    const endpoint = endpoints[i];
    console.log(`\n🔗 Test ${i + 1}: ${endpoint.replace(leagueId, 'XXXXX')}`);
    
    try {
      const response = await axios.get(endpoint, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Accept': 'application/json',
          'X-Fantasy-Source': 'kona',
          'X-Fantasy-Platform': 'kona-PROD-6c9f9e0b6b9aab7c0d9a7a0b6b9aab7c0d9a7a0b'
        },
        timeout: 10000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      console.log(`   Status: ${response.status}`);
      console.log(`   Content-Type: ${response.headers['content-type']}`);
      
      if (response.status === 200) {
        if (typeof response.data === 'object' && response.data.teams) {
          console.log(`   ✅ SUCCESS! Found ${response.data.teams.length} teams`);
          console.log(`   League: ${response.data.settings?.name || 'Unknown'}`);
          
          // Show team info
          const yourTeam = response.data.teams.find(t => t.id === 11);
          if (yourTeam) {
            console.log(`   Your team: ${yourTeam.location} ${yourTeam.nickname}`);
          }
          
          return { success: true, endpoint, data: response.data };
        } else if (typeof response.data === 'object') {
          console.log(`   📊 Got JSON but no teams. Keys: ${Object.keys(response.data).slice(0, 5).join(', ')}`);
        } else {
          console.log(`   📄 Got non-JSON response (${typeof response.data})`);
        }
      } else if (response.status === 302) {
        console.log(`   🔄 Redirect to: ${response.headers.location}`);
      } else {
        console.log(`   ❌ Status ${response.status}`);
      }
      
    } catch (error) {
      if (error.response?.status === 302) {
        console.log(`   🔄 Redirect to: ${error.response.headers.location}`);
      } else {
        console.log(`   ❌ Error: ${error.message}`);
      }
    }
  }
  
  return { success: false };
}

// Run the test
tryDifferentEndpoints()
  .then(result => {
    if (result.success) {
      console.log('\n🎉 Found working endpoint!');
      console.log(`✅ Use this URL pattern: ${result.endpoint}`);
    } else {
      console.log('\n❌ No working endpoints found.');
      console.log('');
      console.log('🔄 This confirms your ESPN cookies are expired.');
      console.log('💡 You need to get fresh cookies from your browser:');
      console.log('   1. Go to https://fantasy.espn.com/');
      console.log('   2. Log in and navigate to your league');
      console.log('   3. Open DevTools → Application → Cookies');
      console.log('   4. Copy fresh SWID and espn_s2 values');
      console.log('   5. Update your .env file');
    }
    process.exit(result.success ? 0 : 1);
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });