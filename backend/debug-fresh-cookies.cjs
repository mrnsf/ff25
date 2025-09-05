#!/usr/bin/env node

// Debug the fresh cookies with different approaches
require('dotenv').config({ path: '../.env' });

async function debugFreshCookies() {
  console.log('🔍 Debugging Fresh ESPN Cookies');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`🔑 SWID: ${swid}`);
  console.log(`🔑 ESPN_S2 length: ${espnS2.length}`);
  console.log(`🔑 ESPN_S2 preview: ${espnS2.substring(0, 50)}...`);
  console.log('');
  
  const axios = require('axios');
  
  // Test different URL formats and approaches
  const testUrls = [
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`,
    `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`,
    `https://fantasy.espn.com/apis/v3/games/ffl/leagueHistory/${leagueId}?seasonId=${season}`,
    `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/leagues/${leagueId}`
  ];
  
  // Test different cookie formats
  const cookieFormats = [
    `SWID=${swid}; espn_s2=${espnS2}`,
    `SWID=${swid}; espn_s2=${decodeURIComponent(espnS2)}`,
    `espn_s2=${espnS2}; SWID=${swid}`,
    `SWID=${swid}; espn_s2=${espnS2}; Path=/; Domain=.espn.com`
  ];
  
  for (let urlIndex = 0; urlIndex < testUrls.length; urlIndex++) {
    const testUrl = testUrls[urlIndex];
    console.log(`🌐 Testing URL ${urlIndex + 1}: ${testUrl.replace(leagueId, 'XXXXX')}`);
    
    for (let cookieIndex = 0; cookieIndex < cookieFormats.length; cookieIndex++) {
      const cookieHeader = cookieFormats[cookieIndex];
      console.log(`   Cookie format ${cookieIndex + 1}:`);
      
      try {
        const response = await axios.get(testUrl, {
          headers: {
            'Cookie': cookieHeader,
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json',
            'Referer': 'https://fantasy.espn.com/',
            'X-Fantasy-Source': 'kona',
            'X-Fantasy-Platform': 'kona-PROD-ac85d0b5b8e6c7e5b5e8e5b5e8e5b5e8e5b5e8e5'
          },
          timeout: 15000,
          maxRedirects: 0,
          validateStatus: (status) => status < 500
        });
        
        console.log(`     Status: ${response.status}`);
        console.log(`     Content-Type: ${response.headers['content-type']}`);
        
        if (response.status === 200) {
          if (typeof response.data === 'object' && response.data.teams) {
            console.log(`     ✅ SUCCESS! Found ${response.data.teams.length} teams`);
            console.log(`     League: ${response.data.settings?.name || 'Unknown'}`);
            
            // Show a few teams
            response.data.teams.slice(0, 3).forEach(team => {
              console.log(`       - ${team.location} ${team.nickname} (ID: ${team.id})`);
            });
            
            return { success: true, url: testUrl, cookieFormat: cookieHeader };
          } else if (typeof response.data === 'string') {
            console.log(`     📄 Got string response (${response.data.length} chars)`);
            if (response.data.includes('<html')) {
              console.log('       HTML content - likely auth issue');
            } else {
              console.log(`       Preview: ${response.data.substring(0, 100)}...`);
            }
          } else {
            console.log(`     📊 Got object but no teams: ${Object.keys(response.data || {}).join(', ')}`);
          }
        } else if (response.status === 302) {
          console.log(`     🔄 Redirect to: ${response.headers.location}`);
        } else {
          console.log(`     ❌ Status ${response.status}`);
        }
        
      } catch (error) {
        if (error.response?.status === 302) {
          console.log(`     🔄 Redirect to: ${error.response.headers.location}`);
        } else {
          console.log(`     ❌ Error: ${error.message}`);
        }
      }
    }
    console.log('');
  }
  
  // Test if league is public
  console.log('🌐 Testing if league is public (no auth needed)...');
  try {
    const publicUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
    const publicResponse = await axios.get(publicUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 10000,
      validateStatus: (status) => status < 500
    });
    
    if (publicResponse.status === 200 && publicResponse.data && publicResponse.data.teams) {
      console.log('✅ League is actually PUBLIC! No authentication needed');
      console.log(`   Found ${publicResponse.data.teams.length} teams`);
      return { success: true, isPublic: true };
    } else {
      console.log(`❌ League is private (Status: ${publicResponse.status})`);
    }
  } catch (error) {
    console.log(`❌ League is private: ${error.message}`);
  }
  
  console.log('\n🤔 Troubleshooting suggestions:');
  console.log('1. Double-check that you copied the cookies correctly');
  console.log('2. Make sure you\'re logged into the correct ESPN account');
  console.log('3. Verify you can access the league in your browser');
  console.log('4. Try getting cookies again (they might expire quickly)');
  console.log('5. Check if the league ID is correct');
  
  return { success: false };
}

// Run the debug
debugFreshCookies()
  .then(result => {
    if (result.success) {
      console.log('\n🎉 Found working configuration!');
      if (result.isPublic) {
        console.log('✅ Your league is public - no cookies needed');
      } else {
        console.log('✅ Authentication is working');
      }
    } else {
      console.log('\n❌ No working configuration found');
    }
    process.exit(result.success ? 0 : 1);
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });