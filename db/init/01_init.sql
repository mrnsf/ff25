-- Fantasy Football Database Schema
-- Phase 0: Initial setup with security and logging

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Teams table (ESPN league data)
CREATE TABLE teams (
    id INTEGER PRIMARY KEY,
    abbrev VARCHAR(10),
    location VARCHAR(100),
    nickname VARCHAR(100),
    name VARCHAR(200),
    primary_owner VARCHAR(100),
    owners JSONB,
    logo VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Players table (consolidated player data)
CREATE TABLE players (
    id INTEGER PRIMARY KEY,
    espn_id INTEGER UNIQUE NOT NULL,
    nflverse_id VARCHAR(50),
    full_name VARCHAR(200) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    default_position_id INTEGER,
    position VARCHAR(10),
    pro_team_id INTEGER,
    pro_team VARCHAR(10),
    injured BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Rosters table (team rosters with lineup slots)
CREATE TABLE rosters (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    team_id INTEGER REFERENCES teams(id),
    player_id INTEGER REFERENCES players(espn_id),
    lineup_slot_id INTEGER,
    acquisition_date TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(team_id, player_id)
);

-- Free agents table (available players)
CREATE TABLE free_agents (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    player_id INTEGER REFERENCES players(espn_id),
    ownership_percentage DECIMAL(5,2),
    added_watch_percentage DECIMAL(5,2),
    average_draft_position DECIMAL(8,2),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(player_id)
);

-- Player stats table (nflverse data)
CREATE TABLE player_stats (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    player_id INTEGER REFERENCES players(espn_id),
    season INTEGER NOT NULL,
    week INTEGER,
    -- Usage metrics
    snap_count INTEGER,
    route_participation DECIMAL(5,2),
    target_share DECIMAL(5,2),
    rush_share DECIMAL(5,2),
    red_zone_opportunities INTEGER,
    -- Efficiency metrics
    fantasy_points_per_snap DECIMAL(8,4),
    fantasy_points_per_touch DECIMAL(8,4),
    yards_per_route_run DECIMAL(8,4),
    epa_per_play DECIMAL(8,4),
    -- Raw stats
    fantasy_points DECIMAL(8,2),
    passing_yards INTEGER,
    passing_tds INTEGER,
    rushing_yards INTEGER,
    rushing_tds INTEGER,
    receiving_yards INTEGER,
    receiving_tds INTEGER,
    receptions INTEGER,
    targets INTEGER,
    carries INTEGER,
    -- Metadata
    data_version VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(player_id, season, week)
);

-- Defense vs position stats
CREATE TABLE defense_stats (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    team VARCHAR(10) NOT NULL,
    position VARCHAR(10) NOT NULL,
    season INTEGER NOT NULL,
    week INTEGER,
    -- Allowed stats
    fantasy_points_allowed DECIMAL(8,2),
    yards_allowed INTEGER,
    tds_allowed INTEGER,
    -- Rolling averages
    fp_allowed_4wk_avg DECIMAL(8,2),
    fp_allowed_season_avg DECIMAL(8,2),
    -- Metadata
    games_played INTEGER,
    data_version VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(team, position, season, week)
);

-- News articles table
CREATE TABLE news_articles (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    player_id INTEGER REFERENCES players(espn_id),
    url VARCHAR(1000) UNIQUE NOT NULL,
    title VARCHAR(500),
    outlet VARCHAR(200),
    published_at TIMESTAMP,
    content TEXT,
    -- LLM extracted data
    injury_status VARCHAR(20), -- OUT, DOUBTFUL, QUESTIONABLE, FULL, N/A
    practice_participation JSONB, -- {wed: "DNP", thu: "LP", fri: "FP"}
    role_change VARCHAR(10), -- up, down, none
    coach_sentiment VARCHAR(10), -- positive, neutral, negative
    weather_flag BOOLEAN DEFAULT FALSE,
    impact_percentage DECIMAL(5,2), -- bounded impact suggestion
    -- Metadata
    processed BOOLEAN DEFAULT FALSE,
    outlet_trusted BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Decision engine results
CREATE TABLE lineup_decisions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    team_id INTEGER REFERENCES teams(id),
    player_id INTEGER REFERENCES players(espn_id),
    lineup_slot_id INTEGER,
    season INTEGER,
    week INTEGER,
    -- Scoring components
    baseline_projection DECIMAL(8,2),
    matchup_adjustment DECIMAL(8,2),
    news_adjustment DECIMAL(8,2),
    risk_penalty DECIMAL(8,2),
    final_score DECIMAL(8,2),
    confidence DECIMAL(5,2),
    -- Decision
    recommended_action VARCHAR(20), -- START, BENCH, FLEX
    reasoning JSONB,
    -- Settings used
    news_weight DECIMAL(3,2),
    risk_tolerance VARCHAR(10),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Application logs (structured logging)
CREATE TABLE app_logs (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    level VARCHAR(10) NOT NULL,
    service VARCHAR(50),
    message TEXT,
    metadata JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- User preferences
CREATE TABLE user_preferences (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    key VARCHAR(100) UNIQUE NOT NULL,
    value JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- User team selections
CREATE TABLE user_teams (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id VARCHAR(100) DEFAULT 'default_user',
    team_id INTEGER REFERENCES teams(id),
    league_id INTEGER NOT NULL,
    season INTEGER NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    team_name VARCHAR(200),
    owner_name VARCHAR(200),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, league_id, season)
);

-- Actual game results for accuracy tracking
CREATE TABLE actual_results (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    player_id INTEGER REFERENCES players(espn_id),
    season INTEGER NOT NULL,
    week INTEGER NOT NULL,
    actual_fantasy_points DECIMAL(8,2),
    was_started BOOLEAN DEFAULT FALSE,
    lineup_slot_id INTEGER,
    team_id INTEGER REFERENCES teams(id),
    -- Game context
    opponent_team VARCHAR(10),
    home_game BOOLEAN,
    weather_conditions VARCHAR(100),
    -- Data source
    data_source VARCHAR(50) DEFAULT 'espn',
    verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(player_id, season, week)
);

-- ML model predictions vs actual results
CREATE TABLE prediction_accuracy (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    decision_id UUID REFERENCES lineup_decisions(id),
    player_id INTEGER REFERENCES players(espn_id),
    season INTEGER NOT NULL,
    week INTEGER NOT NULL,
    -- Predictions
    predicted_points DECIMAL(8,2),
    predicted_confidence DECIMAL(5,2),
    recommended_action VARCHAR(20),
    -- Actuals
    actual_points DECIMAL(8,2),
    actual_action VARCHAR(20), -- what user actually did
    -- Accuracy metrics
    points_error DECIMAL(8,2), -- actual - predicted
    absolute_error DECIMAL(8,2), -- abs(actual - predicted)
    percentage_error DECIMAL(8,2), -- (actual - predicted) / actual * 100
    decision_correct BOOLEAN, -- whether start/sit recommendation was correct
    -- Model info
    model_version VARCHAR(50),
    model_type VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Model performance summaries
CREATE TABLE model_performance (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    model_version VARCHAR(50) NOT NULL,
    model_type VARCHAR(50) NOT NULL,
    season INTEGER NOT NULL,
    week INTEGER,
    position VARCHAR(10),
    -- Accuracy metrics
    total_predictions INTEGER DEFAULT 0,
    correct_decisions INTEGER DEFAULT 0,
    decision_accuracy DECIMAL(5,2), -- correct_decisions / total_predictions
    mean_absolute_error DECIMAL(8,4),
    root_mean_square_error DECIMAL(8,4),
    mean_percentage_error DECIMAL(8,4),
    -- Confidence calibration
    avg_confidence DECIMAL(5,2),
    confidence_accuracy DECIMAL(5,2),
    -- Performance by confidence buckets
    high_conf_accuracy DECIMAL(5,2), -- confidence > 0.8
    med_conf_accuracy DECIMAL(5,2),  -- confidence 0.5-0.8
    low_conf_accuracy DECIMAL(5,2),  -- confidence < 0.5
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(model_version, model_type, season, week, position)
);

-- Indexes for performance
CREATE INDEX idx_players_espn_id ON players(espn_id);
CREATE INDEX idx_players_nflverse_id ON players(nflverse_id);
CREATE INDEX idx_rosters_team_player ON rosters(team_id, player_id);
CREATE INDEX idx_player_stats_player_season_week ON player_stats(player_id, season, week);
CREATE INDEX idx_defense_stats_team_pos_season ON defense_stats(team, position, season);
CREATE INDEX idx_news_articles_player_published ON news_articles(player_id, published_at);
CREATE INDEX idx_lineup_decisions_team_week ON lineup_decisions(team_id, season, week);
CREATE INDEX idx_app_logs_level_created ON app_logs(level, created_at);
CREATE INDEX idx_user_teams_user_league ON user_teams(user_id, league_id, season);
CREATE INDEX idx_actual_results_player_week ON actual_results(player_id, season, week);
CREATE INDEX idx_prediction_accuracy_week ON prediction_accuracy(season, week);
CREATE INDEX idx_model_performance_version ON model_performance(model_version, season, week);

-- Update triggers
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_teams_updated_at BEFORE UPDATE ON teams FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_players_updated_at BEFORE UPDATE ON players FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_rosters_updated_at BEFORE UPDATE ON rosters FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_free_agents_updated_at BEFORE UPDATE ON free_agents FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_player_stats_updated_at BEFORE UPDATE ON player_stats FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_defense_stats_updated_at BEFORE UPDATE ON defense_stats FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_news_articles_updated_at BEFORE UPDATE ON news_articles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_user_preferences_updated_at BEFORE UPDATE ON user_preferences FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_user_teams_updated_at BEFORE UPDATE ON user_teams FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_model_performance_updated_at BEFORE UPDATE ON model_performance FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();