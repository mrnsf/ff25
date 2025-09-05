const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const logger = require('../utils/logger');

// Create database file path
const dbPath = path.join(__dirname, '../../data/ff25.db');

// Create database connection
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    logger.error('Error opening database:', err);
  } else {
    logger.info('Connected to SQLite database');
    initializeTables();
  }
});

// Initialize tables
function initializeTables() {
  const tables = [
    `CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      owner TEXT NOT NULL,
      league_id TEXT NOT NULL,
      espn_team_id INTEGER,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      points_for REAL DEFAULT 0,
      points_against REAL DEFAULT 0,
      playoff_seed INTEGER DEFAULT 0,
      swid TEXT,
      espn_s2 TEXT,
      synced_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    
    `CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      espn_id INTEGER UNIQUE,
      name TEXT NOT NULL,
      position TEXT NOT NULL,
      team TEXT,
      projected_points REAL,
      actual_points REAL,
      status TEXT DEFAULT 'active',
      ownership REAL,
      trend TEXT,
      team_id INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    
    `CREATE TABLE IF NOT EXISTS rosters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL,
      player_id INTEGER NOT NULL,
      lineup_slot_id INTEGER,
      acquisition_date TEXT,
      acquisition_type TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (team_id) REFERENCES teams (espn_team_id),
      FOREIGN KEY (player_id) REFERENCES players (espn_id),
      UNIQUE(team_id, player_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS free_agents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER UNIQUE,
      ownership_percentage REAL,
      add_percentage REAL,
      trending BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (player_id) REFERENCES players (espn_id)
    )`,
    
    `CREATE TABLE IF NOT EXISTS user_teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT DEFAULT 'default_user',
      team_id INTEGER,
      league_id TEXT,
      season INTEGER,
      is_active BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (team_id) REFERENCES teams (id)
    )`
  ];

  tables.forEach((sql, index) => {
    db.run(sql, (err) => {
      if (err) {
        logger.error(`Error creating table ${index + 1}:`, err);
      } else {
        logger.debug(`Table ${index + 1} created/verified`);
      }
    });
  });
}

// Helper function to promisify database operations
const query = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        logger.error('Database query error:', { sql, error: err.message });
        reject(err);
      } else {
        resolve({ rows });
      }
    });
  });
};

const run = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) {
        logger.error('Database run error:', { sql, error: err.message });
        reject(err);
      } else {
        resolve({ 
          lastID: this.lastID, 
          changes: this.changes,
          rowCount: this.changes 
        });
      }
    });
  });
};

const all = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        logger.error('Database query error:', err);
        reject(err);
      } else {
        resolve(rows);
      }
    });
  });
};

module.exports = {
  query,
  run,
  all,
  db
};