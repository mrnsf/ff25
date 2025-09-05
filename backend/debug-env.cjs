#!/usr/bin/env node

// Debug environment variables
require('dotenv').config({ path: '../.env' });

console.log('🔍 Environment Variables Debug');
console.log('=' .repeat(40));
console.log(`LEAGUE_ID: ${process.env.LEAGUE_ID}`);
console.log(`SEASON: ${process.env.SEASON}`);
console.log(`TEAM_ID: ${process.env.TEAM_ID}`);
console.log(`SWID: ${process.env.SWID ? 'Present' : 'Missing'}`);
console.log(`ESPN_S2: ${process.env.ESPN_S2 ? 'Present' : 'Missing'}`);
console.log('');
console.log(`Parsed season: ${parseInt(process.env.SEASON) || 2025}`);
console.log(`Default fallback: ${parseInt(process.env.SEASON) || 2025}`);