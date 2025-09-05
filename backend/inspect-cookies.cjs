#!/usr/bin/env node

// Inspect cookies in detail and try to understand the authentication issue
require('dotenv').config({ path: '../.env' });

async function inspectCookies() {
  console.log('🔍 Detailed Cookie Inspection');
  console.log('=' .repeat(50));
  
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log('📊 Cookie Analysis:');
  console.log(`   SWID: ${swid}`);
  console.log(`   SWID length: ${swid.length}`);
  console.log(`   SWID format: ${swid.startsWith('{') && swid.endsWith('}') ? 'Correct' : 'Incorrect'}`);
  console.log('');
  console.log(`   ESPN_S2 length: ${espnS2.length}`);
  console.log(`   ESPN_S2 preview: ${espnS2.substring(0, 50)}...`);
  console.log(`   ESPN_S2 ending: ...${espnS2.substring(espnS2.length - 20)}`);
  console.log(`   Has URL encoding: ${espnS2.includes('%')}`);
  console.log(`   Has base64 chars: ${/[A-Za-z0-9+/=]/.test(espnS2)}`);
  
  // Decode ESPN_S2
  let decodedEspnS2 = espnS2;
  if (espnS2.includes('%')) {
    try {
      decodedEspnS2 = decodeURIComponent(espnS2);
      console.log(`   Decoded length: ${decodedEspnS2.length}`);
      console.log(`   Decoded preview: ${decodedEspnS2.substring(0, 50)}...`);
    } catch (e) {
      console.log(`   ❌ Failed to decode: ${e.message}`);
    }
  }
  
  console.log('');
  
  const axios = require('axios');
  
  // Test with a simple ESPN endpoint first
  console.log('🔍 Testing with ESPN main site...');
  try {
    const mainSiteResponse = await axios.get('https://www.espn.com/', {
      headers: {
        'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 10000,
      maxRedirects: 5
    });
    
    console.log(`   Status: ${mainSiteResponse.status}`);
    console.log(`   Cookies in response: ${mainSiteResponse.headers['set-cookie'] ? 'Yes' : 'No'}`);
    
    // Check if we're logged in by looking for user info in the response
    if (typeof mainSiteResponse.data === 'string') {
      const hasUserInfo = mainSiteResponse.data.includes('user') || mainSiteResponse.data.includes('profile');
      console.log(`   Appears logged in: ${hasUserInfo ? 'Yes' : 'No'}`);
    }
  } catch (error) {
    console.log(`   ❌ Main site error: ${error.message}`);
  }
  
  // Test with fantasy main page
  console.log('\n🔍 Testing with Fantasy main page...');
  try {
    const fantasyResponse = await axios.get('https://fantasy.espn.com/', {
      headers: {
        'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 10000,
      maxRedirects: 5
    });
    
    console.log(`   Status: ${fantasyResponse.status}`);
    
    if (typeof fantasyResponse.data === 'string') {
      const hasLogin = fantasyResponse.data.includes('login') || fantasyResponse.data.includes('sign-in');
      const hasUser = fantasyResponse.data.includes('user') || fantasyResponse.data.includes('profile');
      console.log(`   Has login prompt: ${hasLogin ? 'Yes' : 'No'}`);
      console.log(`   Has user info: ${hasUser ? 'Yes' : 'No'}`);
    }
  } catch (error) {
    console.log(`   ❌ Fantasy site error: ${error.message}`);
  }
  
  // Try a different approach - check if cookies work with a different API endpoint
  console.log('\n🔍 Testing with different ESPN API endpoints...');
  
  const testEndpoints = [
    'https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/1', // Public league
    'https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams', // NFL teams API
    'https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagueHistory/1000540'
  ];
  
  for (const endpoint of testEndpoints) {
    console.log(`   Testing: ${endpoint.replace('1000540', 'XXXXX')}`);
    try {
      const response = await axios.get(endpoint, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        },
        timeout: 10000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      console.log(`     Status: ${response.status}`);
      if (response.status === 200 && typeof response.data === 'object') {
        console.log(`     ✅ Got JSON response!`);
        if (response.data.teams) {
          console.log(`     Teams: ${response.data.teams.length}`);
        }
      }
    } catch (error) {
      console.log(`     ❌ ${error.message}`);
    }
  }
  
  // Final test - try to see what ESPN expects
  console.log('\n🔍 Analyzing ESPN response headers...');
  try {
    const leagueId = process.env.LEAGUE_ID;
    const response = await axios.get(`https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}`, {
      headers: {
        'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: (status) => status < 500
    });
    
    console.log('   Response Headers:');
    Object.keys(response.headers).forEach(key => {
      console.log(`     ${key}: ${response.headers[key]}`);
    });
    
  } catch (error) {
    if (error.response) {
      console.log('   Error Response Headers:');
      Object.keys(error.response.headers).forEach(key => {
        console.log(`     ${key}: ${error.response.headers[key]}`);
      });
    }
  }
  
  console.log('\n💡 Recommendations:');
  console.log('1. Verify you can access your league at https://fantasy.espn.com/ with these cookies');
  console.log('2. Check if the cookies are for the correct ESPN account');
  console.log('3. Try getting fresh cookies from the browser while logged into the league');
  console.log('4. Verify the league ID by checking the URL when viewing your league');
}

// Run inspection
inspectCookies()
  .then(() => {
    console.log('\n🔍 Cookie inspection complete.');
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
  });