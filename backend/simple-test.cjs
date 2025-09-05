#!/usr/bin/env node

// Simple test to check .env loading
const path = require('path');
const fs = require('fs');

console.log('🔍 Checking .env file...');

const envPath = path.join(__dirname, '../.env');
console.log(`📁 .env path: ${envPath}`);
console.log(`📄 .env exists: ${fs.existsSync(envPath)}`);

if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  console.log(`📏 .env size: ${envContent.length} characters`);
  console.log(`📝 .env lines: ${envContent.split('\n').length}`);
  
  // Check for ESPN credentials
  const hasUsername = envContent.includes('espn_username');
  const hasPassword = envContent.includes('espn_password');
  
  console.log(`🔑 Has espn_username: ${hasUsername}`);
  console.log(`🔑 Has espn_password: ${hasPassword}`);
  
  if (hasUsername || hasPassword) {
    console.log('\n📋 ESPN credential lines:');
    envContent.split('\n').forEach((line, index) => {
      if (line.includes('espn_')) {
        console.log(`  Line ${index + 1}: ${line}`);
      }
    });
  }
}

// Now try loading with dotenv
console.log('\n🔄 Loading with dotenv...');
require('dotenv').config({ path: envPath });

console.log(`✅ LEAGUE_ID: ${process.env.LEAGUE_ID || 'NOT SET'}`);
console.log(`✅ SEASON: ${process.env.SEASON || 'NOT SET'}`);
console.log(`✅ espn_username: ${process.env.espn_username || 'NOT SET'}`);
console.log(`✅ espn_password: ${process.env.espn_password ? 'SET' : 'NOT SET'}`);

// Try manual parsing
console.log('\n🔧 Manual parsing...');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  const lines = envContent.split('\n');
  
  lines.forEach(line => {
    if (line.startsWith('espn_username=')) {
      const value = line.split('=')[1];
      console.log(`📝 Found espn_username: ${value}`);
    }
    if (line.startsWith('espn_password=')) {
      const value = line.split('=')[1];
      console.log(`📝 Found espn_password: ${value ? 'SET' : 'NOT SET'}`);
    }
  });
}