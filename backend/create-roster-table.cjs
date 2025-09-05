#!/usr/bin/env node

// Create roster table to link players to teams
const db = require('./src/config/database-local');

async function createRosterTable() {
  console.log('🔧 Creating Roster Table');
  console.log('=' .repeat(40));
  
  try {
    // Create roster table
    await db.run(`
      CREATE TABLE IF NOT EXISTS rosters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id INTEGER NOT NULL,
        player_id INTEGER NOT NULL,
        lineup_slot_id INTEGER,
        acquisition_date TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (team_id) REFERENCES teams (espn_team_id),
        FOREIGN KEY (player_id) REFERENCES players (espn_id),
        UNIQUE(team_id, player_id)
      )
    `);
    
    console.log('✅ Roster table created');
    
    // Add team_id column to players table if it doesn't exist
    try {
      await db.run('ALTER TABLE players ADD COLUMN team_id INTEGER DEFAULT 0');
      console.log('✅ Added team_id column to players table');
    } catch (error) {
      if (error.message.includes('duplicate column name')) {
        console.log('⚠️  team_id column already exists in players table');
      } else {
        console.log(`❌ Failed to add team_id column: ${error.message}`);
      }
    }
    
    console.log('');
    console.log('✅ Database schema updated for rosters!');
    console.log('');
    console.log('💡 Now run the sync script again to populate rosters:');
    console.log('   node espn-v3-sync.cjs');
    
  } catch (error) {
    console.log(`❌ Failed to create roster table: ${error.message}`);
  }
  
  process.exit(0);
}

createRosterTable();