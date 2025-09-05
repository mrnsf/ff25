-- Seed data for Fantasy Football application

-- Insert default user preferences
INSERT INTO user_preferences (key, value) VALUES
('news_weight', '0.2'),
('risk_tolerance', '"medium"'),
('news_window_days', '7'),
('trusted_outlets', '["espn.com", "nfl.com", "fantasypros.com", "rotoworld.com", "profootballtalk.nbcsports.com"]'),
('blocked_outlets', '["clickbait-sports.com", "fake-news-fantasy.net"]'),
('cache_ttl_minutes', '30'),
('max_concurrent_requests', '5');

-- Insert lineup slot mappings (ESPN standard)
-- This helps map lineup_slot_id to position names
INSERT INTO user_preferences (key, value) VALUES
('lineup_slots', '{
    "0": "QB",
    "2": "RB", 
    "4": "WR",
    "6": "TE",
    "23": "FLEX",
    "16": "D/ST",
    "17": "K",
    "20": "BENCH",
    "21": "IR"
}');

-- Insert position mappings (ESPN position IDs to abbreviations)
INSERT INTO user_preferences (key, value) VALUES
('position_mappings', '{
    "1": "QB",
    "2": "RB",
    "3": "WR", 
    "4": "TE",
    "5": "K",
    "16": "D/ST"
}');

-- Insert default risk tolerance settings
INSERT INTO user_preferences (key, value) VALUES
('risk_profiles', '{
    "low": {
        "injury_penalty_multiplier": 2.0,
        "volatility_penalty": 1.5,
        "weather_penalty": 1.2,
        "prefer_floor": true
    },
    "medium": {
        "injury_penalty_multiplier": 1.0,
        "volatility_penalty": 1.0,
        "weather_penalty": 1.0,
        "prefer_floor": false
    },
    "high": {
        "injury_penalty_multiplier": 0.5,
        "volatility_penalty": 0.7,
        "weather_penalty": 0.8,
        "prefer_floor": false
    }
}');

-- Insert news impact caps and bounds
INSERT INTO user_preferences (key, value) VALUES
('news_impact_settings', '{
    "max_article_impact": 15.0,
    "max_total_impact": 25.0,
    "decay_rate_per_day": 0.1,
    "min_confidence_threshold": 0.3
}');

-- Insert scoring settings (will be overridden by ESPN league settings)
INSERT INTO user_preferences (key, value) VALUES
('default_scoring', '{
    "passing_yards": 0.04,
    "passing_tds": 4.0,
    "interceptions": -2.0,
    "rushing_yards": 0.1,
    "rushing_tds": 6.0,
    "receiving_yards": 0.1,
    "receiving_tds": 6.0,
    "receptions": 1.0,
    "fumbles": -2.0,
    "two_point_conversions": 2.0
}');