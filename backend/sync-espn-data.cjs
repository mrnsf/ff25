#!/usr/bin/env node

// Script to sync ESPN data into the local database
require('dotenv').config({ path: '../.env' });

const espnService = require('./src/services/espnService-local');
const db = require('./src/config/database-local');
const logger = require('./src/utils/logger');

async function syncESPNData() {
  console.log('🏈 Syncing ESPN Data to Local Database');
  console.log('=' .repeat(60));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = parseInt(process.env.SEASON) || 2024;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`📅 Season: ${season}`);
  console.log(`🔑 Authentication: ${swid && espnS2 ? 'Ready' : 'Missing'}`);
  console.log('');
  
  if (!leagueId || !swid || !espnS2) {
    console.log('❌ Missing required configuration');
    console.log('   Please ensure LEAGUE_ID, SWID, and ESPN_S2 are set in .env');
    process.exit(1);
  }
  
  try {
    // Step 1: Test ESPN connection
    console.log('🔍 Step 1: Testing ESPN Connection');
    console.log('-'.repeat(40));
    
    const credentialsTest = await espnService.testCredentials(leagueId, season, swid, espnS2);
    if (!credentialsTest.success) {
      console.log('❌ ESPN credentials test failed');
      console.log(`   Error: ${credentialsTest.error}`);
      process.exit(1);
    }
    console.log('✅ ESPN connection successful');
    console.log('');
    
    // Step 2: Sync Teams
    console.log('🏆 Step 2: Syncing Teams');
    console.log('-'.repeat(40));
    
    const teams = await espnService.getLeagueTeams(leagueId, season, swid, espnS2);
    console.log(`   Found ${teams.length} teams`);
    
    // Clear existing teams for this league
    await db.run('DELETE FROM teams WHERE league_id = ?', [leagueId]);
    
    // Insert teams
    let teamsSynced = 0;
    for (const team of teams) {
      try {
        await db.run(`
          INSERT INTO teams (
            name, owner, league_id, espn_team_id, wins, losses, 
            points_for, points_against, playoff_seed, synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `, [
          team.name,
          team.owner,
          leagueId,
          team.id,
          team.wins,
          team.losses,
          team.points_for,
          team.points_against,
          team.playoff_seed
        ]);
        teamsSynced++;
        
        // Show your teams
        if (team.id === 1 || team.id === 11) {
          console.log(`   ⭐ Your team: ${team.name} (${team.wins}-${team.losses})`);
        }
      } catch (error) {
        console.log(`   ❌ Failed to sync team: ${team.name}`);
      }
    }
    
    console.log(`✅ Synced ${teamsSynced}/${teams.length} teams`);
    console.log('');
    
    // Step 3: Sync Players
    console.log('👥 Step 3: Syncing Players');
    console.log('-'.repeat(40));
    
    const players = await espnService.getLeaguePlayers(leagueId, season, swid, espnS2);
    console.log(`   Found ${players.length} players`);
    
    // Clear existing players
    await db.run('DELETE FROM players');
    
    // Insert players
    let playersSynced = 0;
    for (const player of players) {
      try {
        await db.run(`
          INSERT INTO players (
            espn_id, name, position, team, projected_points, actual_points,
            ownership, trend, status, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `, [
          player.espn_id,
          player.name,
          player.position,
          player.team,
          player.projected_points || 0,
          player.actual_points || 0,
          player.ownership || 0,
          player.trend || 'stable',
          player.status || 'active'
        ]);
        playersSynced++;
      } catch (error) {
        console.log(`   ❌ Failed to sync player: ${player.name}`);
      }
    }
    
    console.log(`✅ Synced ${playersSynced}/${players.length} players`);
    
    // Show some stats
    const positionCounts = {};
    players.forEach(p => {
      positionCounts[p.position] = (positionCounts[p.position] || 0) + 1;
    });
    
    console.log('   Position breakdown:');
    Object.entries(positionCounts).forEach(([pos, count]) => {
      console.log(`     ${pos}: ${count} players`);
    });
    console.log('');
    
    // Step 4: Get Recent Activity
    console.log('📰 Step 4: Syncing Recent Activity');
    console.log('-'.repeat(40));
    
    try {
      const activity = await espnService.getRecentActivity(leagueId, season, swid, espnS2);
      console.log(`   Found ${activity.length} recent transactions`);
      
      if (activity.length > 0) {
        console.log('   Recent activity:');
        activity.slice(0, 5).forEach(act => {
          console.log(`     ${act.type}: ${act.players.map(p => p.player_name).join(', ')}`);
        });
      }
    } catch (error) {
      console.log(`   ⚠️  Could not fetch recent activity: ${error.message}`);
    }
    console.log('');
    
    // Step 5: Summary
    console.log('📋 Step 5: Sync Summary');
    console.log('-'.repeat(40));
    console.log(`✅ Teams synced: ${teamsSynced}`);
    console.log(`✅ Players synced: ${playersSynced}`);
    console.log(`✅ League: ${teams[0]?.name || 'Unknown'} (${leagueId})`);
    console.log(`✅ Season: ${season}`);
    console.log('');
    console.log('🎉 ESPN data sync completed successfully!');
    console.log('');
    console.log('💡 Next steps:');
    console.log('   1. Start your backend server: npm run local');
    console.log('   2. Start your frontend: cd ../frontend && npm run dev');
    console.log('   3. Access the interface at http://localhost:3000');
    
    process.exit(0);
    
  } catch (error) {
    console.log(`❌ Sync failed: ${error.message}`);
    console.log('');
    console.log('🔧 Troubleshooting:');
    console.log('   1. Check your ESPN cookies are fresh');
    console.log('   2. Verify league ID is correct');
    console.log('   3. Ensure you have access to the league');
    process.exit(1);
  }
}

// Run the sync
syncESPNData()
  .catch(error => {
    console.error('💥 Unexpected error:', error.message);
    process.exit(1);
  });