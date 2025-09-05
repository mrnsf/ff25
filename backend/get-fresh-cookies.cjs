#!/usr/bin/env node

// Script to get fresh ESPN cookies using username/password
require('dotenv').config({ path: '../.env' });

async function getFreshCookies() {
  console.log('🔑 Getting Fresh ESPN Cookies');
  console.log('=' .repeat(40));
  
  const username = process.env.espn_username;
  const password = process.env.espn_password;
  
  if (!username || !password) {
    console.log('❌ Missing ESPN username or password in .env file');
    return false;
  }
  
  console.log(`👤 Username: ${username}`);
  console.log(`🔒 Password: ${'*'.repeat(password.length)}`);
  console.log('');
  
  const axios = require('axios');
  
  try {
    console.log('🌐 Step 1: Getting login page...');
    
    // First, get the login page to establish session
    const loginPageResponse = await axios.get('https://www.espn.com/login', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      maxRedirects: 5,
      timeout: 10000
    });
    
    console.log(`   Status: ${loginPageResponse.status}`);
    
    // Extract any initial cookies
    let initialCookies = '';
    if (loginPageResponse.headers['set-cookie']) {
      initialCookies = loginPageResponse.headers['set-cookie']
        .map(cookie => cookie.split(';')[0])
        .join('; ');
      console.log(`   Initial cookies: ${initialCookies.length} chars`);
    }
    
    console.log('🔐 Step 2: Attempting login...');
    
    // Try different login endpoints
    const loginEndpoints = [
      'https://registerdisney.go.com/jgc/v8/client/ESPN-ONESITE.WEB-PROD/guest/login',
      'https://ha.registerdisney.go.com/jgc/v8/client/ESPN-ONESITE.WEB-PROD/guest/login',
      'https://www.espn.com/login/submit'
    ];
    
    for (const endpoint of loginEndpoints) {
      console.log(`   Trying: ${endpoint}`);
      
      try {
        const loginData = {
          loginValue: username,
          password: password
        };
        
        const loginResponse = await axios.post(endpoint, loginData, {
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
            'Referer': 'https://www.espn.com/login',
            'Origin': 'https://www.espn.com',
            'Cookie': initialCookies
          },
          timeout: 15000,
          maxRedirects: 0,
          validateStatus: (status) => status < 400
        });
        
        console.log(`   Response: ${loginResponse.status}`);
        
        // Check for cookies in response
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
            
            // Test the cookies
            console.log('🧪 Step 3: Testing fresh cookies...');
            
            const testUrl = `https://fantasy.espn.com/apis/v3/games/ffl/seasons/2024/segments/0/leagues/${process.env.LEAGUE_ID}`;
            const testResponse = await axios.get(testUrl, {
              headers: {
                'Cookie': `SWID=${newSwid}; espn_s2=${newEspnS2}`,
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
                'Accept': 'application/json'
              },
              timeout: 10000,
              validateStatus: (status) => status < 500
            });
            
            if (testResponse.status === 200 && testResponse.data && testResponse.data.teams) {
              console.log('🎉 Fresh cookies work! League data retrieved');
              console.log(`📊 Found ${testResponse.data.teams.length} teams`);
              
              console.log('\n🔄 Update your .env file with these fresh cookies:');
              console.log(`SWID="${newSwid}"`);
              console.log(`ESPN_S2="${newEspnS2}"`);
              
              return { swid: newSwid, espnS2: newEspnS2 };
            } else {
              console.log(`❌ Fresh cookies don't work (Status: ${testResponse.status})`);
            }
          } else {
            console.log('   No SWID/ESPN_S2 cookies found in response');
          }
        } else {
          console.log('   No cookies in response');
        }
        
      } catch (error) {
        console.log(`   Failed: ${error.message}`);
      }
    }
    
    console.log('\n❌ All login attempts failed');
    console.log('');
    console.log('💡 Manual cookie extraction required:');
    console.log('1. Go to https://fantasy.espn.com/ in your browser');
    console.log('2. Log in with your ESPN account');
    console.log('3. Navigate to your league');
    console.log('4. Open Developer Tools (F12)');
    console.log('5. Go to Application → Cookies → fantasy.espn.com');
    console.log('6. Copy SWID and espn_s2 values');
    console.log('7. Update your .env file');
    
    return false;
    
  } catch (error) {
    console.log(`❌ Unexpected error: ${error.message}`);
    return false;
  }
}

// Run the script
getFreshCookies()
  .then(result => {
    if (result) {
      console.log('\n✅ Fresh cookies obtained successfully!');
      process.exit(0);
    } else {
      console.log('\n❌ Could not get fresh cookies automatically.');
      process.exit(1);
    }
  })
  .catch(error => {
    console.error('\n💥 Unexpected error:', error.message);
    process.exit(1);
  });