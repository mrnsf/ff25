#!/usr/bin/env node

// Validate league ID and cookie format
require('dotenv').config({ path: '../.env' });

async function validateLeague() {
  console.log('🔍 Validating League ID and Cookie Format');
  console.log('=' .repeat(50));
  
  const leagueId = process.env.LEAGUE_ID;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`🔑 SWID format: ${swid}`);
  console.log(`🔑 ESPN_S2 length: ${espnS2.length}`);
  console.log(`🔑 ESPN_S2 starts with: ${espnS2.substring(0, 20)}...`);
  console.log(`🔑 ESPN_S2 ends with: ...${espnS2.substring(espnS2.length - 20)}`);
  console.log(`🔑 Has URL encoding: ${espnS2.includes('%')}`);
  console.log('');
  
  const axios = require('axios');
  
  // Test 1: Validate SWID format
  console.log('🔍 Test 1: SWID Format Validation');
  if (!swid.startsWith('{') || !swid.endsWith('}')) {
    console.log('   ⚠️  SWID should be wrapped in curly braces');
    console.log(`   Current: ${swid}`);
    console.log(`   Should be: {${swid.replace(/[{}]/g, '')}}`);
  } else {
    console.log('   ✅ SWID format looks correct');
  }
  
  // Test 2: Try different league IDs (in case there's a typo)
  console.log('\n🔍 Test 2: League ID Validation');
  const possibleLeagueIds = [
    leagueId,
    leagueId.toString(),
    parseInt(leagueId).toString()
  ];
  
  for (const testLeagueId of possibleLeagueIds) {
    console.log(`   Testing League ID: ${testLeagueId}`);
    
    try {
      // Try public access first to see if league exists
      const publicUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${testLeagueId}`;
      const publicResponse = await axios.get(publicUrl, {
        timeout: 5000,
        validateStatus: (status) => status < 500
      });
      
      console.log(`     Public access status: ${publicResponse.status}`);
      console.log(`     Content type: ${publicResponse.headers['content-type']}`);
      
      if (publicResponse.status === 200) {
        if (typeof publicResponse.data === 'object' && publicResponse.data.teams) {
          console.log(`     ✅ League exists and is public! Found ${publicResponse.data.teams.length} teams`);
          return { success: true, leagueId: testLeagueId, isPublic: true };
        } else if (typeof publicResponse.data === 'string' && publicResponse.data.includes('<html')) {
          console.log('     📄 League exists but is private (returns HTML)');
        } else {
          console.log('     📊 League exists but unexpected format');
        }
      }
    } catch (error) {
      console.log(`     ❌ Error: ${error.message}`);
    }
  }
  
  // Test 3: Try with different cookie formats
  console.log('\n🔍 Test 3: Cookie Format Testing');
  
  const cookieFormats = [
    // Original
    `SWID=${swid}; espn_s2=${espnS2}`,
    // Decoded
    `SWID=${swid}; espn_s2=${decodeURIComponent(espnS2)}`,
    // With quotes
    `SWID="${swid}"; espn_s2="${espnS2}"`,
    // Different order
    `espn_s2=${espnS2}; SWID=${swid}`,
    // With path and domain
    `SWID=${swid}; espn_s2=${espnS2}; Path=/; Domain=.espn.com`
  ];
  
  for (let i = 0; i < cookieFormats.length; i++) {
    const cookieHeader = cookieFormats[i];
    console.log(`   Format ${i + 1}: Testing cookie format...`);
    
    try {
      const testUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${leagueId}`;
      const response = await axios.get(testUrl, {
        headers: {
          'Cookie': cookieHeader,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Accept': 'application/json',
          'Referer': 'https://fantasy.espn.com/',
          'Origin': 'https://fantasy.espn.com'
        },
        timeout: 10000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      console.log(`     Status: ${response.status}`);
      
      if (response.status === 200 && response.data && response.data.teams) {
        console.log(`     ✅ SUCCESS! This cookie format works!`);
        console.log(`     Teams found: ${response.data.teams.length}`);
        return { success: true, cookieFormat: cookieHeader };
      } else if (response.status === 302) {
        console.log(`     🔄 Redirect to: ${response.headers.location}`);
      } else {
        console.log(`     📄 Status ${response.status}, content: ${typeof response.data}`);
      }
    } catch (error) {
      console.log(`     ❌ Error: ${error.message}`);
    }
  }
  
  // Test 4: Try different seasons
  console.log('\n🔍 Test 4: Season Testing');
  const seasons = [2024, 2023, 2025, 2022];
  
  let decodedEspnS2 = espnS2;
  if (espnS2.includes('%')) {
    decodedEspnS2 = decodeURIComponent(espnS2);
  }
  
  for (const season of seasons) {
    console.log(`   Testing season ${season}...`);
    
    try {
      const seasonUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${leagueId}`;
      const response = await axios.get(seasonUrl, {
        headers: {
          'Cookie': `SWID=${swid}; espn_s2=${decodedEspnS2}`,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        },
        timeout: 10000,
        maxRedirects: 0,
        validateStatus: (status) => status < 500
      });
      
      console.log(`     Status: ${response.status}`);
      
      if (response.status === 200 && response.data && response.data.teams) {
        console.log(`     ✅ Season ${season} works! Found ${response.data.teams.length} teams`);
        return { success: true, season };
      }
    } catch (error) {
      console.log(`     ❌ Season ${season} failed: ${error.message}`);
    }
  }
  
  return { success: false };
}

// Run validation
validateLeague()
  .then(result => {
    if (result.success) {
      console.log('\n🎉 Found working configuration!');
      if (result.isPublic) {
        console.log('✅ Your league is actually public - no cookies needed!');
      } else if (result.cookieFormat) {
        console.log('✅ Found working cookie format');
      } else if (result.season) {
        console.log(`✅ Season ${result.season} works`);
      }
    } else {
      console.log('\n❌ No working configuration found.');
      console.log('');
      console.log('🤔 Possible issues:');
      console.log('   1. League ID might be incorrect');
      console.log('   2. League might not exist for 2024 season');
      console.log('   3. ESPN might have changed their API');
      console.log('   4. Cookies might be for a different ESPN account');
      console.log('');
      console.log('💡 Try:');
      console.log('   - Double-check your League ID in ESPN Fantasy');
      console.log('   - Verify you can access the league in your browser');
      console.log('   - Check if the league is for 2024 season');
    }
    process.exit(result.success ? 0 : 1);
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });