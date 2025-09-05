#!/usr/bin/env node

// Check ESPN connection and guide user through getting fresh cookies
require('dotenv').config({ path: '../.env' });

async function checkESPNConnection() {
  console.log('🏈 ESPN League Connection Checker');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = parseInt(process.env.SEASON) || 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`📅 Season: ${season}`);
  console.log(`🔑 SWID: ${swid ? 'Present' : 'Missing'}`);
  console.log(`🔑 ESPN_S2: ${espnS2 ? 'Present' : 'Missing'}`);
  console.log('');
  
  if (!leagueId) {
    console.log('❌ No LEAGUE_ID found in .env file');
    return false;
  }
  
  if (!swid || !espnS2) {
    console.log('❌ Missing ESPN credentials in .env file');
    console.log('💡 Add SWID and ESPN_S2 to your .env file');
    return false;
  }
  
  const axios = require('axios');
  
  try {
    console.log('🔍 Testing ESPN API connection...');
    
    // Decode ESPN_S2 if URL encoded
    let decodedEspnS2 = espnS2;
    if (espnS2.includes('%')) {
      decodedEspnS2 = decodeURIComponent(espnS2);
    }
    
    const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
    const response = await axios.get(url, {
      headers: {
        'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'application/json'
      },
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: (status) => status < 500
    });
    
    if (response.status === 200 && response.data && response.data.teams) {
      console.log('✅ ESPN connection successful!');
      console.log(`🏆 League: ${response.data.settings?.name || 'Unknown League'}`);
      console.log(`👥 Teams: ${response.data.teams.length}`);
      
      // Find your team
      const yourTeam = response.data.teams.find(t => t.id === parseInt(process.env.TEAM_ID) || t.id === 11);
      if (yourTeam) {
        console.log(`⭐ Your team: ${yourTeam.location} ${yourTeam.nickname}`);
        console.log(`📈 Record: ${yourTeam.record?.overall?.wins || 0}-${yourTeam.record?.overall?.losses || 0}`);
      }
      
      console.log('\n🎉 Ready to use real ESPN data!');
      return true;
      
    } else if (response.status === 302) {
      console.log('❌ ESPN cookies are expired (redirecting to login)');
      console.log('');
      console.log('🔄 To fix this:');
      console.log('1. Go to https://fantasy.espn.com/ in your browser');
      console.log('2. Log in with your ESPN account');
      console.log('3. Navigate to your league');
      console.log('4. Open Developer Tools (F12)');
      console.log('5. Go to Application → Cookies → fantasy.espn.com');
      console.log('6. Copy the SWID and espn_s2 values');
      console.log('7. Update your .env file with the new values');
      console.log('');
      console.log('📖 See get-cookies.md for detailed instructions');
      return false;
      
    } else {
      console.log(`❌ Unexpected response: ${response.status}`);
      if (typeof response.data === 'string' && response.data.includes('<html')) {
        console.log('   Got HTML instead of JSON - likely authentication issue');
      }
      return false;
    }
    
  } catch (error) {
    if (error.code === 'ECONNABORTED') {
      console.log('❌ Request timeout - ESPN API might be slow');
    } else if (error.response?.status === 302) {
      console.log('❌ ESPN cookies are expired (302 redirect)');
      console.log('');
      console.log('🔄 Get fresh cookies:');
      console.log('1. Go to https://fantasy.espn.com/');
      console.log('2. Log in and navigate to your league');
      console.log('3. Get fresh SWID and espn_s2 cookies');
      console.log('4. Update your .env file');
    } else {
      console.log(`❌ Connection failed: ${error.message}`);
    }
    return false;
  }
}

// Run the check
checkESPNConnection()
  .then(success => {
    if (success) {
      console.log('\n✅ ESPN connection is working! You can now start your app.');
      console.log('');
      console.log('🚀 Next steps:');
      console.log('   cd ff25/backend');
      console.log('   npm start');
    } else {
      console.log('\n❌ ESPN connection failed. Fix the issues above and try again.');
    }
    process.exit(success ? 0 : 1);
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });