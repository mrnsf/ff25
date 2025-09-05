#!/usr/bin/env node

// Deep debug of ESPN API connection
require('dotenv').config({ path: '../.env' });

async function debugESPNConnection() {
  console.log('🔍 Deep ESPN API Debug');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = parseInt(process.env.SEASON) || 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`📅 Season: ${season}`);
  console.log(`🔑 SWID: ${swid}`);
  console.log(`🔑 ESPN_S2 length: ${espnS2 ? espnS2.length : 0}`);
  console.log(`🔑 ESPN_S2 preview: ${espnS2 ? espnS2.substring(0, 50) + '...' : 'None'}`);
  console.log('');
  
  const axios = require('axios');
  
  // Test 1: Try the exact URL with different approaches
  const baseUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
  
  console.log('🌐 Test 1: Public access (no cookies)');
  try {
    const publicResponse = await axios.get(baseUrl, {
      timeout: 10000,
      validateStatus: (status) => status < 500
    });
    
    console.log(`   Status: ${publicResponse.status}`);
    console.log(`   Content-Type: ${publicResponse.headers['content-type']}`);
    console.log(`   Data type: ${typeof publicResponse.data}`);
    
    if (publicResponse.status === 200 && publicResponse.data && publicResponse.data.teams) {
      console.log('   ✅ Public access works!');
      console.log(`   Teams found: ${publicResponse.data.teams.length}`);
      return true;
    } else {
      console.log('   ❌ Public access failed or no teams data');
    }
  } catch (error) {
    console.log(`   ❌ Public access error: ${error.message}`);
  }
  
  console.log('');
  console.log('🍪 Test 2: With cookies (raw)');
  try {
    const cookieResponse = await axios.get(baseUrl, {
      headers: {
        'Cookie': `SWID=${swid}; espn_s2=${espnS2}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: (status) => status < 500
    });
    
    console.log(`   Status: ${cookieResponse.status}`);
    console.log(`   Content-Type: ${cookieResponse.headers['content-type']}`);
    console.log(`   Location header: ${cookieResponse.headers.location || 'None'}`);
    console.log(`   Data type: ${typeof cookieResponse.data}`);
    console.log(`   Data preview: ${typeof cookieResponse.data === 'string' ? cookieResponse.data.substring(0, 100) : JSON.stringify(cookieResponse.data).substring(0, 100)}`);
    
    if (cookieResponse.status === 200 && cookieResponse.data && cookieResponse.data.teams) {
      console.log('   ✅ Raw cookies work!');
      return true;
    }
  } catch (error) {
    console.log(`   ❌ Raw cookies error: ${error.message}`);
  }
  
  console.log('');
  console.log('🔧 Test 3: With decoded cookies');
  try {
    let decodedEspnS2 = espnS2;
    if (espnS2.includes('%')) {
      decodedEspnS2 = decodeURIComponent(espnS2);
      console.log(`   Decoded ESPN_S2 length: ${decodedEspnS2.length}`);
    }
    
    const decodedResponse = await axios.get(baseUrl, {
      headers: {
        'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'application/json',
        'Referer': 'https://fantasy.espn.com/'
      },
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: (status) => status < 500
    });
    
    console.log(`   Status: ${decodedResponse.status}`);
    console.log(`   Content-Type: ${decodedResponse.headers['content-type']}`);
    console.log(`   Location header: ${decodedResponse.headers.location || 'None'}`);
    
    if (decodedResponse.status === 200 && decodedResponse.data && decodedResponse.data.teams) {
      console.log('   ✅ Decoded cookies work!');
      return true;
    }
  } catch (error) {
    console.log(`   ❌ Decoded cookies error: ${error.message}`);
  }
  
  console.log('');
  console.log('📅 Test 4: Try different seasons');
  const seasonsToTry = [2024, 2023, 2025];
  
  for (const testSeason of seasonsToTry) {
    console.log(`   Testing season ${testSeason}...`);
    try {
      let decodedEspnS2 = espnS2;
      if (espnS2.includes('%')) {
        decodedEspnS2 = decodeURIComponent(espnS2);
      }
      
      const seasonUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${testSeason}/segments/0/leagues/${leagueId}`;
      const seasonResponse = await axios.get(seasonUrl, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        },
        timeout: 10000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      console.log(`     Status: ${seasonResponse.status}`);
      
      if (seasonResponse.status === 200 && seasonResponse.data && seasonResponse.data.teams) {
        console.log(`   ✅ Season ${testSeason} works!`);
        console.log(`     Teams: ${seasonResponse.data.teams.length}`);
        console.log(`     League: ${seasonResponse.data.settings?.name || 'Unknown'}`);
        return true;
      }
    } catch (error) {
      console.log(`     ❌ Season ${testSeason} failed: ${error.message}`);
    }
  }
  
  console.log('');
  console.log('🔍 Test 5: Check if league exists at all');
  try {
    // Try a known public league for comparison
    const publicLeagueUrl = 'https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/1';
    const publicLeagueResponse = await axios.get(publicLeagueUrl, {
      timeout: 5000,
      validateStatus: (status) => status < 500
    });
    
    console.log(`   Public league test status: ${publicLeagueResponse.status}`);
    
    if (publicLeagueResponse.status === 200) {
      console.log('   ✅ ESPN API is working in general');
    } else {
      console.log('   ⚠️  ESPN API might have issues');
    }
  } catch (error) {
    console.log(`   ❌ ESPN API general test failed: ${error.message}`);
  }
  
  return false;
}

// Run the debug
debugESPNConnection()
  .then(success => {
    if (success) {
      console.log('\n🎉 Found a working configuration!');
    } else {
      console.log('\n❌ All tests failed. Possible issues:');
      console.log('   1. ESPN cookies are expired');
      console.log('   2. League is private and requires fresh authentication');
      console.log('   3. League ID might be incorrect');
      console.log('   4. ESPN API might be having issues');
    }
    process.exit(success ? 0 : 1);
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });