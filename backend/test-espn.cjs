#!/usr/bin/env node

// Simple script to test ESPN connection with your real data
require('dotenv').config({ path: '../.env' });

// Debug: check if env vars are loaded
console.log('🔍 Debug - Environment variables:');
console.log(`  LEAGUE_ID: ${process.env.LEAGUE_ID}`);
console.log(`  SEASON: ${process.env.SEASON}`);
console.log(`  espn_username: ${process.env.espn_username ? 'SET' : 'NOT SET'}`);
console.log(`  espn_password: ${process.env.espn_password ? 'SET' : 'NOT SET'}`);
console.log('');

async function testESPNConnection() {
  console.log('🏈 Testing ESPN Connection with Your Real League Data');
  console.log('=' .repeat(60));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = 2024; // Force 2024 season
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  const username = process.env.espn_username;
  const password = process.env.espn_password;
  
  console.log(`League ID: ${leagueId}`);
  console.log(`Season: ${season} (from env: ${process.env.SEASON})`);
  console.log(`SWID: ${swid ? swid.substring(0, 15) + '...' : 'Not set'}`);
  console.log(`ESPN_S2: ${espnS2 ? espnS2.length + ' characters' : 'Not set'}`);
  console.log(`Username: ${username ? username.substring(0, 3) + '***' : 'Not set'}`);
  console.log(`Password: ${password ? '***' : 'Not set'}`);
  console.log('');
  
  if (!leagueId) {
    console.log('❌ No LEAGUE_ID found in .env file');
    return;
  }
  
  // Import axios
  const axios = require('axios');
  
  // Test 1: Try without authentication (public league)
  console.log('🌐 Test 1: Checking if league is public...');
  try {
    const publicUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
    const publicResponse = await axios.get(publicUrl, {
      timeout: 10000,
      validateStatus: (status) => status < 500
    });
    
    if (publicResponse.status === 200 && publicResponse.data && publicResponse.data.teams) {
      console.log('✅ League is public! No authentication needed');
      console.log(`📊 Found ${publicResponse.data.teams.length} teams`);
      
      // Show your team
      const yourTeam = publicResponse.data.teams.find(t => t.id === 11);
      if (yourTeam) {
        console.log(`🏆 Your team: ${yourTeam.location} ${yourTeam.nickname}`);
        console.log(`📈 Record: ${yourTeam.record?.overall?.wins || 0}-${yourTeam.record?.overall?.losses || 0}`);
      }
      return true;
    }
  } catch (error) {
    console.log(`❌ League is private (${error.response?.status || error.message})`);
  }
  
  // Test 2: Try with your cookies
  if (swid && espnS2) {
    console.log('🍪 Test 2: Trying with your ESPN cookies...');
    
    try {
      // Decode ESPN_S2 if it's URL encoded
      let decodedEspnS2 = espnS2;
      if (espnS2.includes('%')) {
        decodedEspnS2 = decodeURIComponent(espnS2);
        console.log(`🔧 Decoded ESPN_S2 (${decodedEspnS2.length} chars)`);
      }
      
      const cookieUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
      const cookieResponse = await axios.get(cookieUrl, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json',
          'Referer': 'https://fantasy.espn.com/',
          'X-Fantasy-Source': 'kona'
        },
        timeout: 10000,
        maxRedirects: 0, // Don't follow redirects
        validateStatus: (status) => status < 500
      });
      
      console.log(`📡 Response status: ${cookieResponse.status}`);
      console.log(`📄 Response type: ${typeof cookieResponse.data}`);
      console.log(`📏 Response length: ${typeof cookieResponse.data === 'string' ? cookieResponse.data.length : JSON.stringify(cookieResponse.data).length}`);
      
      // Check for redirect
      if (cookieResponse.status === 302) {
        console.log(`🔄 Redirect location: ${cookieResponse.headers.location || 'Not provided'}`);
      }
      
      if (cookieResponse.status === 200 && cookieResponse.data && cookieResponse.data.teams) {
        console.log('✅ Cookie authentication successful!');
        console.log(`📊 Found ${cookieResponse.data.teams.length} teams`);
        console.log(`🏆 League: ${cookieResponse.data.settings?.name || 'Unknown League'}`);
        
        // Show all teams
        console.log('\n📋 All Teams:');
        cookieResponse.data.teams.forEach(team => {
          const isYourTeam = team.id === 11 ? ' ⭐ (YOU)' : '';
          console.log(`  ${team.id}: ${team.location} ${team.nickname}${isYourTeam}`);
          console.log(`      Record: ${team.record?.overall?.wins || 0}-${team.record?.overall?.losses || 0}, Points: ${team.record?.overall?.pointsFor || 0}`);
        });
        
        return true;
      } else {
        console.log(`❌ Cookie auth failed (Status: ${cookieResponse.status})`);
        if (typeof cookieResponse.data === 'string') {
          if (cookieResponse.data.includes('<html')) {
            console.log('   Got HTML response - likely authentication issue');
          }
          console.log(`   Response preview: ${cookieResponse.data.substring(0, 200)}...`);
        } else {
          console.log(`   Response preview: ${JSON.stringify(cookieResponse.data).substring(0, 200)}...`);
        }
      }
    } catch (error) {
      console.log(`❌ Cookie authentication failed: ${error.message}`);
      if (error.response?.status) {
        console.log(`   HTTP Status: ${error.response.status}`);
      }
    }
  } else {
    console.log('⚠️  No ESPN cookies found in .env file');
  }
  
  // Test 3: Try with username/password login
  if (username && password) {
    console.log('🔑 Test 3: Trying ESPN login with username/password...');
    try {
      const loginUrl = 'https://registerdisney.go.com/jgc/v8/client/ESPN-ONESITE.WEB-PROD/guest/login';
      const loginData = {
        loginValue: username,
        password: password
      };
      
      const loginResponse = await axios.post(loginUrl, loginData, {
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Referer': 'https://www.espn.com/',
          'Origin': 'https://www.espn.com'
        },
        timeout: 10000,
        maxRedirects: 0,
        validateStatus: (status) => status < 400
      });
      
      console.log(`🔐 Login response: ${loginResponse.status}`);
      
      // Extract cookies from login response
      const cookies = loginResponse.headers['set-cookie'];
      if (cookies) {
        let newSwid = null;
        let newEspnS2 = null;
        
        cookies.forEach(cookie => {
          if (cookie.includes('SWID=')) {
            newSwid = cookie.match(/SWID=([^;]+)/)?.[1];
          }
          if (cookie.includes('espn_s2=')) {
            newEspnS2 = cookie.match(/espn_s2=([^;]+)/)?.[1];
          }
        });
        
        if (newSwid && newEspnS2) {
          console.log('✅ Login successful! Got fresh cookies');
          console.log(`🍪 New SWID: ${newSwid.substring(0, 15)}...`);
          console.log(`🍪 New ESPN_S2: ${newEspnS2.length} characters`);
          
          // Try API call with new cookies
          const freshCookieUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
          const freshResponse = await axios.get(freshCookieUrl, {
            headers: {
              'Cookie': `SWID=${newSwid}; espn_s2=${newEspnS2}`,
              'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
              'Accept': 'application/json'
            },
            timeout: 10000,
            validateStatus: (status) => status < 500
          });
          
          if (freshResponse.status === 200 && freshResponse.data && freshResponse.data.teams) {
            console.log('🎉 Fresh cookies work! League data retrieved');
            console.log(`📊 Found ${freshResponse.data.teams.length} teams`);
            
            console.log('\n🔄 Update your .env file with these fresh cookies:');
            console.log(`SWID="${newSwid}"`);
            console.log(`ESPN_S2="${newEspnS2}"`);
            
            return true;
          }
        }
      }
      
      console.log('❌ Login succeeded but no valid cookies received');
    } catch (error) {
      console.log(`❌ Login failed: ${error.message}`);
    }
  }
  
  // Test 4: Try different season
  if (season == 2024) {
    console.log('🔄 Test 3: Trying 2023 season...');
    try {
      let decodedEspnS2 = espnS2;
      if (espnS2 && espnS2.includes('%')) {
        decodedEspnS2 = decodeURIComponent(espnS2);
      }
      
      const season2023Url = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2023/segments/0/leagues/${leagueId}`;
      const season2023Response = await axios.get(season2023Url, {
        headers: swid && espnS2 ? {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        } : {},
        timeout: 10000,
        validateStatus: (status) => status < 500
      });
      
      if (season2023Response.status === 200 && season2023Response.data && season2023Response.data.teams) {
        console.log('✅ 2023 season data available!');
        console.log(`📊 Found ${season2023Response.data.teams.length} teams in 2023`);
        return true;
      }
    } catch (error) {
      console.log(`❌ 2023 season failed: ${error.message}`);
    }
  }
  
  console.log('\n💡 Troubleshooting Tips:');
  console.log('1. Make sure your LEAGUE_ID is correct');
  console.log('2. Check if your ESPN cookies (SWID, ESPN_S2) are up to date');
  console.log('3. Try logging into ESPN Fantasy in your browser and getting fresh cookies');
  console.log('4. Your league might be set to private - check league settings');
  
  return false;
}

// Run the test
testESPNConnection()
  .then(success => {
    if (success) {
      console.log('\n🎉 ESPN connection successful! Your real data is accessible.');
    } else {
      console.log('\n❌ ESPN connection failed. Check the troubleshooting tips above.');
    }
    process.exit(success ? 0 : 1);
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });