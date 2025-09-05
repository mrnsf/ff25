#!/usr/bin/env node

// Script to update database schema with missing columns
const db = require('./src/config/database-local');

async function updateSchema() {
  console.log('🔧 Updating Database Schema');
  console.log('=' .repeat(40));
  
  try {
    // Add missing columns to teams table
    const columnsToAdd = [
      'ALTER TABLE teams ADD COLUMN wins INTEGER DEFAULT 0',
      'ALTER TABLE teams ADD COLUMN losses INTEGER DEFAULT 0', 
      'ALTER TABLE teams ADD COLUMN points_for REAL DEFAULT 0',
      'ALTER TABLE teams ADD COLUMN points_against REAL DEFAULT 0',
      'ALTER TABLE teams ADD COLUMN playoff_seed INTEGER DEFAULT 0'
    ];
    
    for (const sql of columnsToAdd) {
      try {
        await db.run(sql);
        console.log(`✅ Added column: ${sql.split(' ')[4]}`);
      } catch (error) {
        if (error.message.includes('duplicate column name')) {
          console.log(`⚠️  Column already exists: ${sql.split(' ')[4]}`);
        } else {
          console.log(`❌ Failed to add column: ${error.message}`);
        }
      }
    }
    
    console.log('');
    console.log('✅ Database schema updated successfully!');
    console.log('');
    console.log('💡 Now run the sync script again:');
    console.log('   node sync-espn-data.cjs');
    
  } catch (error) {
    console.log(`❌ Schema update failed: ${error.message}`);
  }
  
  process.exit(0);
}

updateSchema();