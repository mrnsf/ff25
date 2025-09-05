#!/usr/bin/env node

// Comprehensive ESPN Fantasy v3 API sync with improved data handling
require('dotenv').config({ path: '../.env' });

const db = require('./src/config/database-local');
const espnService = require('./src/services/espnService-local');
const logger = require('./src/utils/logger');

async function comprehensiveESPNSync() {
  console.log('🏈 Comprehensive ESPN Fantasy Data Sync');
  console.log('=' .repeat(60));
  
  const leagueId = process.env.LEAGUE_ID;
  const season = parseInt(process.env.SEASON) || 2025;
  const swid = process.env.SWID;
  const espnS2 = process.env.ESPN_S2;
  
  console.log(`📊 League ID: ${leagueId}`);
  console.log(`📅 Season: ${season}`);
  console.log(`🔑 SWID: ${swid ? 'Present' : 'Missing'}`);
  console.log(`🔑 ESPN_S2: ${espnS2 ? 'Present (' + espnS2.length + ' chars)' : 'Missing'}`);
  console.log('');
  
  if (!leagueId || !swid || !espnS2) {
    console.log('❌ Missing required ESPN credentials');
    console.log('💡 Please check your .env file and ensure LEAGUE_ID, SWID, and ESPN_S2 are set');
    process.exit(1);
  }
  
  try {
    // Step 1: Test credentials and fetch complete league data
    console.log('🔍 Step 1: Fetching Complete League Data');
    console.log('-'.repeat(50));
    
    const leagueData = await espnService.getCompleteLeagueData(leagueId, season, swid, espnS2);
    
    console.log('✅ League data retrieved successfully!');
    console.log(`   League Name: ${leagueData.settings?.name || 'Unknown'}`);
    console.log(`   Teams: ${leagueData.teams.length}`);
    console.log(`   Members: ${leagueData.members?.length || 0}`);
    console.log(`   Current Week: ${leagueData.currentWeek || 'Unknown'}`);
    console.log('');
    
    // Step 2: Sync Teams
    console.log('🏆 Step 2: Syncing Teams');
    console.log('-'.repeat(50));
    
    // Clear existing teams for this league
    await db.run('DELETE FROM teams WHERE league_id = ?', [leagueId]);
    
    let teamsSynced = 0;
    for (const team of leagueData.teams) {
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
        console.log(`   ✅ ${team.name} (${team.wins}-${team.losses}) - ${team.owner}`);
        
      } catch (error) {
        console.log(`   ❌ Failed to sync team: ${team.name} - ${error.message}`);
      }
    }
    
    console.log(`\n✅ Synced ${teamsSynced}/${leagueData.teams.length} teams`);
    console.log('');
    
    // Step 3: Sync Players and Rosters
    console.log('👥 Step 3: Syncing Players and Rosters');
    console.log('-'.repeat(50));
    
    // Clear existing data
    await db.run('DELETE FROM rosters');
    await db.run('DELETE FROM players');
    
    let totalPlayersSynced = 0;
    let totalRosterEntries = 0;
    
    for (const team of leagueData.teams) {
      if (team.roster && team.roster.length > 0) {
        console.log(`   Processing ${team.name} roster (${team.roster.length} players)`);
        
        for (const player of team.roster) {
          try {
            // Insert/update player
            await db.run(`
              INSERT OR REPLACE INTO players (
                espn_id, name, position, team, projected_points, actual_points,
                ownership, trend, status, team_id, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            `, [
              player.espn_id,
              player.name,
              player.position,
              player.team,
              player.projected_points || 0,
              player.actual_points || 0,
              player.ownership || 0,
              player.trend || 'stable',
              player.status || 'active',
              team.id
            ]);
            
            // Insert roster entry
            await db.run(`
              INSERT OR REPLACE INTO rosters (
                team_id, player_id, lineup_slot_id, acquisition_date
              ) VALUES (?, ?, ?, ?)
            `, [
              team.id,
              player.espn_id,
              player.lineup_slot || 0,
              player.acquisition_date ? new Date(player.acquisition_date).toISOString() : null
            ]);
            
            totalPlayersSynced++;
            totalRosterEntries++;
            
          } catch (error) {
            console.log(`     ❌ Failed to sync player: ${player.name} - ${error.message}`);
          }
        }
      }
    }
    
    console.log(`\n✅ Synced ${totalPlayersSynced} players`);
    console.log(`✅ Created ${totalRosterEntries} roster entries`);
    console.log('');
    
    // Step 4: Sync Free Agents
    console.log('🆓 Step 4: Syncing Free Agents');
    console.log('-'.repeat(50));
    
    try {
      const freeAgents = await espnService.getWaiverWirePlayers(leagueId, season, swid, espnS2);
      
      console.log(`   Found ${freeAgents.length} potential free agents`);
      
      // Clear existing free agents
      await db.run('DELETE FROM free_agents');
      
      let freeAgentsSynced = 0;
      for (const player of freeAgents) {
        try {
          // Insert/update player if not already exists
          await db.run(`
            INSERT OR IGNORE INTO players (
              espn_id, name, position, team, projected_points, actual_points,
              ownership, trend, status, team_id, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          `, [
            player.id,
            player.name,
            player.position,
            player.team,
            player.projectedPoints || 0,
            0, // No actual points for free agents
            player.ownership || 0,
            player.trending ? 'up' : 'stable',
            player.status || 'active',
            0 // 0 means free agent
          ]);
          
          // Insert free agent entry
          await db.run(`
            INSERT OR REPLACE INTO free_agents (
              player_id, ownership_percentage, add_percentage, trending
            ) VALUES (?, ?, ?, ?)
          `, [
            player.id,
            player.ownership || 0,
            player.addPercentage || 0,
            player.trending ? 1 : 0
          ]);
          
          freeAgentsSynced++;
          
          // Log some successful syncs
          if (freeAgentsSynced <= 5) {
            console.log(`   ✅ ${player.name} (${player.position}) - ${player.ownership}% owned`);
          }
          
        } catch (error) {
          console.log(`   ❌ Failed to sync free agent: ${player.name} - ${error.message}`);
        }
      }
      
      console.log(`✅ Synced ${freeAgentsSynced} free agents`);
      
      if (freeAgentsSynced > 0) {
        console.log('   Top free agents by ownership:');
        const topFreeAgents = freeAgents.slice(0, 5);
        topFreeAgents.forEach(player => {
          console.log(`     ${player.name} (${player.position}) - ${player.ownership}% owned`);
        });
      }
      
    } catch (error) {
      console.log(`⚠️  Could not fetch free agents: ${error.message}`);
    }
    
    console.log('');
    
    // Step 5: Get Recent Activity
    console.log('📰 Step 5: Fetching Recent Activity');
    console.log('-'.repeat(50));
    
    try {
      const activity = await espnService.getRecentActivity(leagueId, season, swid, espnS2);
      console.log(`✅ Found ${activity.length} recent transactions`);
      
      if (activity.length > 0) {
        console.log('   Recent activity:');
        activity.slice(0, 5).forEach(act => {
          const playerNames = act.players.map(p => p.player_name).join(', ');
          console.log(`     ${act.type}: ${playerNames}`);
        });
      }
    } catch (error) {
      console.log(`⚠️  Could not fetch recent activity: ${error.message}`);
    }
    
    console.log('');
    
    // Step 6: Summary and Statistics
    console.log('📋 Step 6: Sync Summary');
    console.log('-'.repeat(50));
    
    // Get final counts from database
    const teamCount = await db.query('SELECT COUNT(*) as count FROM teams WHERE league_id = ?', [leagueId]);
    const playerCount = await db.query('SELECT COUNT(*) as count FROM players');
    const rosterCount = await db.query('SELECT COUNT(*) as count FROM rosters');
    const freeAgentCount = await db.query('SELECT COUNT(*) as count FROM free_agents');
    
    console.log(`✅ Teams synced: ${teamCount.rows[0].count}`);
    console.log(`✅ Players synced: ${playerCount.rows[0].count}`);
    console.log(`✅ Roster entries: ${rosterCount.rows[0].count}`);
    console.log(`✅ Free agents: ${freeAgentCount.rows[0].count}`);
    console.log(`✅ League: ${leagueData.settings?.name || 'Unknown'} (${leagueId})`);
    console.log(`✅ Season: ${season}`);
    console.log('');
    console.log('🎉 ESPN data sync completed successfully!');
    console.log('');
    console.log('💡 Next steps:');
    console.log('   1. Start your backend server: npm run dev');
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
    console.log('   4. Check network connectivity');
    console.log('');
    console.log('📝 Error details:', error.stack);
    process.exit(1);
  }
}

// Run the sync
comprehensiveESPNSync()
  .catch(error => {
    console.error('💥 Unexpected error:', error.message);
    process.exit(1);
  });