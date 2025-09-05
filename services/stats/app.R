#!/usr/bin/env Rscript

# FF25 Stats Service - R/Plumber API
# Provides nflverse data processing and matchup analysis

library(plumber)
library(nflreadr)
library(dplyr)
library(DBI)
library(RPostgres)
library(jsonlite)
library(httr)
library(lubridate)
library(tidyr)
library(purrr)

# Configuration
DB_HOST <- Sys.getenv("DB_HOST", "localhost")
DB_PORT <- as.integer(Sys.getenv("DB_PORT", "5432"))
DB_NAME <- Sys.getenv("DB_NAME", "ff25_db")
DB_USER <- Sys.getenv("DB_USER", "ff25_user")
DB_PASSWORD <- Sys.getenv("DB_PASSWORD", "ff25_pass")
CACHE_DIR <- "/app/cache"
CURRENT_SEASON <- as.integer(Sys.getenv("SEASON", "2025"))

# Ensure cache directory exists
if (!dir.exists(CACHE_DIR)) {
  dir.create(CACHE_DIR, recursive = TRUE)
}

# Database connection
get_db_connection <- function() {
  tryCatch({
    dbConnect(
      RPostgres::Postgres(),
      host = DB_HOST,
      port = DB_PORT,
      dbname = DB_NAME,
      user = DB_USER,
      password = DB_PASSWORD
    )
  }, error = function(e) {
    cat("Database connection failed:", e$message, "\n")
    NULL
  })
}

# Logging function
log_message <- function(level, message, ...) {
  timestamp <- format(Sys.time(), "%Y-%m-%d %H:%M:%S")
  extra_info <- list(...)
  
  log_entry <- list(
    timestamp = timestamp,
    level = level,
    service = "stats-service",
    message = message
  )
  
  if (length(extra_info) > 0) {
    log_entry <- c(log_entry, extra_info)
  }
  
  cat(toJSON(log_entry, auto_unbox = TRUE), "\n")
}

# Cache management
get_cache_path <- function(key) {
  file.path(CACHE_DIR, paste0(key, ".rds"))
}

get_cached_data <- function(key, max_age_hours = 6) {
  cache_path <- get_cache_path(key)
  
  if (file.exists(cache_path)) {
    file_age <- difftime(Sys.time(), file.mtime(cache_path), units = "hours")
    
    if (file_age < max_age_hours) {
      log_message("debug", "Using cached data", key = key, age_hours = as.numeric(file_age))
      return(readRDS(cache_path))
    }
  }
  
  return(NULL)
}

set_cached_data <- function(key, data) {
  cache_path <- get_cache_path(key)
  
  tryCatch({
    saveRDS(data, cache_path)
    log_message("debug", "Data cached", key = key, size_mb = round(object.size(data) / 1024^2, 2))
  }, error = function(e) {
    log_message("warn", "Failed to cache data", key = key, error = e$message)
  })
}

# NFL data fetching functions
get_nfl_player_stats <- function(seasons = CURRENT_SEASON, stat_type = "passing") {
  cache_key <- paste("nfl_stats", paste(seasons, collapse = "_"), stat_type, sep = "_")
  
  # Try cache first
  cached_data <- get_cached_data(cache_key, max_age_hours = 2)
  if (!is.null(cached_data)) {
    return(cached_data)
  }
  
  log_message("info", "Fetching NFL player stats", seasons = seasons, stat_type = stat_type)
  
  tryCatch({
    # Fetch data based on stat type
    if (stat_type == "passing") {
      data <- load_player_stats(seasons = seasons, stat_type = "pass")
    } else if (stat_type == "rushing") {
      data <- load_player_stats(seasons = seasons, stat_type = "rush")
    } else if (stat_type == "receiving") {
      data <- load_player_stats(seasons = seasons, stat_type = "rec")
    } else {
      # Get all stats
      pass_stats <- load_player_stats(seasons = seasons, stat_type = "pass")
      rush_stats <- load_player_stats(seasons = seasons, stat_type = "rush")
      rec_stats <- load_player_stats(seasons = seasons, stat_type = "rec")
      
      # Combine stats
      data <- pass_stats %>%
        full_join(rush_stats, by = c("player_id", "player_name", "position", "team", "season", "week")) %>%
        full_join(rec_stats, by = c("player_id", "player_name", "position", "team", "season", "week"))
    }
    
    # Cache the data
    set_cached_data(cache_key, data)
    
    log_message("info", "NFL stats fetched successfully", 
                seasons = seasons, 
                stat_type = stat_type,
                rows = nrow(data))
    
    return(data)
  }, error = function(e) {
    log_message("error", "Failed to fetch NFL stats", error = e$message)
    return(data.frame())
  })
}

get_defense_vs_position <- function(seasons = CURRENT_SEASON) {
  cache_key <- paste("defense_vs_pos", paste(seasons, collapse = "_"), sep = "_")
  
  # Try cache first
  cached_data <- get_cached_data(cache_key, max_age_hours = 6)
  if (!is.null(cached_data)) {
    return(cached_data)
  }
  
  log_message("info", "Calculating defense vs position stats", seasons = seasons)
  
  tryCatch({
    # Get all player stats
    all_stats <- get_nfl_player_stats(seasons, "all")
    
    if (nrow(all_stats) == 0) {
      return(data.frame())
    }
    
    # Calculate fantasy points (standard scoring)
    fantasy_stats <- all_stats %>%
      mutate(
        fantasy_points = 
          # Passing
          (passing_yards * 0.04) + (passing_tds * 4) + (interceptions * -2) +
          # Rushing  
          (rushing_yards * 0.1) + (rushing_tds * 6) +
          # Receiving
          (receiving_yards * 0.1) + (receiving_tds * 6) + (receptions * 1) +
          # Fumbles
          (fumbles_lost * -2)
      ) %>%
      filter(!is.na(fantasy_points))
    
    # Calculate defense vs position
    defense_stats <- fantasy_stats %>%
      group_by(season, week, opponent_team = team, position) %>%
      summarise(
        fantasy_points_allowed = sum(fantasy_points, na.rm = TRUE),
        players_faced = n(),
        avg_points_allowed = mean(fantasy_points, na.rm = TRUE),
        .groups = "drop"
      ) %>%
      group_by(opponent_team, position) %>%
      arrange(season, week) %>%
      mutate(
        # Rolling 4-week average
        fp_allowed_4wk_avg = zoo::rollmean(fantasy_points_allowed, k = 4, fill = NA, align = "right"),
        # Season average
        fp_allowed_season_avg = cummean(fantasy_points_allowed),
        games_played = row_number()
      ) %>%
      ungroup()
    
    # Cache the data
    set_cached_data(cache_key, defense_stats)
    
    log_message("info", "Defense vs position calculated", 
                seasons = seasons,
                rows = nrow(defense_stats))
    
    return(defense_stats)
  }, error = function(e) {
    log_message("error", "Failed to calculate defense vs position", error = e$message)
    return(data.frame())
  })
}

# ESPN player ID mapping
get_player_id_mapping <- function() {
  cache_key <- "player_id_mapping"
  
  # Try cache first (longer cache for ID mapping)
  cached_data <- get_cached_data(cache_key, max_age_hours = 24)
  if (!is.null(cached_data)) {
    return(cached_data)
  }
  
  log_message("info", "Building player ID mapping")
  
  tryCatch({
    # Get ESPN players from database
    con <- get_db_connection()
    if (is.null(con)) {
      return(data.frame())
    }
    
    espn_players <- dbGetQuery(con, "
      SELECT espn_id, full_name, first_name, last_name, 
             default_position_id, pro_team_id
      FROM players
    ")
    
    dbDisconnect(con)
    
    # Get nflverse player data
    nfl_players <- load_players()
    
    # Create mapping based on name matching and position
    mapping <- espn_players %>%
      left_join(
        nfl_players %>%
          select(gsis_id, display_name, first_name, last_name, position, team_abbr),
        by = c("first_name", "last_name")
      ) %>%
      # Add fuzzy matching for names that don't match exactly
      mutate(
        match_score = case_when(
          !is.na(gsis_id) ~ 1.0,  # Exact match
          TRUE ~ 0.0
        )
      )
    
    # Cache the mapping
    set_cached_data(cache_key, mapping)
    
    coverage <- sum(!is.na(mapping$gsis_id)) / nrow(mapping) * 100
    
    log_message("info", "Player ID mapping built", 
                espn_players = nrow(espn_players),
                nfl_players = nrow(nfl_players),
                mapped = sum(!is.na(mapping$gsis_id)),
                coverage_pct = round(coverage, 2))
    
    return(mapping)
  }, error = function(e) {
    log_message("error", "Failed to build player ID mapping", error = e$message)
    return(data.frame())
  })
}

# API endpoints
#* @apiTitle FF25 Stats Service
#* @apiDescription NFL statistics and matchup analysis service

#* Health check
#* @get /health
function() {
  tryCatch({
    # Test database connection
    con <- get_db_connection()
    db_status <- if (!is.null(con)) {
      dbDisconnect(con)
      "healthy"
    } else {
      "unhealthy"
    }
    
    # Test nflreadr
    nfl_status <- tryCatch({
      load_schedules(seasons = CURRENT_SEASON, rows = 1)
      "healthy"
    }, error = function(e) "unhealthy")
    
    overall_status <- if (db_status == "healthy" && nfl_status == "healthy") {
      "healthy"
    } else {
      "unhealthy"
    }
    
    list(
      status = overall_status,
      timestamp = Sys.time(),
      checks = list(
        database = db_status,
        nflreadr = nfl_status
      ),
      version = "1.0.0",
      cache_files = length(list.files(CACHE_DIR))
    )
  }, error = function(e) {
    list(
      status = "unhealthy",
      error = e$message,
      timestamp = Sys.time()
    )
  })
}

#* Get player statistics with usage and efficiency metrics
#* @param player_ids ESPN player IDs (comma-separated)
#* @param season Season year
#* @param weeks Weeks to include (comma-separated, optional)
#* @get /players/stats
function(player_ids, season = CURRENT_SEASON, weeks = NULL) {
  log_message("info", "Player stats requested", 
              player_ids = player_ids, 
              season = season, 
              weeks = weeks)
  
  tryCatch({
    # Parse inputs
    espn_ids <- as.integer(strsplit(player_ids, ",")[[1]])
    season <- as.integer(season)
    
    week_filter <- NULL
    if (!is.null(weeks) && weeks != "") {
      week_filter <- as.integer(strsplit(weeks, ",")[[1]])
    }
    
    # Get player mapping
    mapping <- get_player_id_mapping()
    
    # Filter to requested players
    player_mapping <- mapping %>%
      filter(espn_id %in% espn_ids, !is.na(gsis_id))
    
    if (nrow(player_mapping) == 0) {
      return(list(
        success = FALSE,
        error = "No players found with valid mapping",
        data = list()
      ))
    }
    
    # Get NFL stats
    nfl_stats <- get_nfl_player_stats(seasons = season, stat_type = "all")
    
    # Filter and enhance stats
    player_stats <- nfl_stats %>%
      filter(player_id %in% player_mapping$gsis_id) %>%
      {if (!is.null(week_filter)) filter(., week %in% week_filter) else .} %>%
      left_join(
        player_mapping %>% select(espn_id, gsis_id),
        by = c("player_id" = "gsis_id")
      ) %>%
      mutate(
        # Calculate fantasy points
        fantasy_points = 
          (passing_yards * 0.04) + (passing_tds * 4) + (interceptions * -2) +
          (rushing_yards * 0.1) + (rushing_tds * 6) +
          (receiving_yards * 0.1) + (receiving_tds * 6) + (receptions * 1) +
          (fumbles_lost * -2),
        
        # Usage metrics (placeholders - would need snap count data)
        snap_count = coalesce(rushing_attempts + targets, 0),
        route_participation = case_when(
          position %in% c("WR", "TE") ~ targets / pmax(team_pass_attempts, 1),
          TRUE ~ NA_real_
        ),
        target_share = case_when(
          position %in% c("WR", "TE", "RB") ~ targets / pmax(team_pass_attempts, 1),
          TRUE ~ NA_real_
        ),
        rush_share = case_when(
          position %in% c("RB", "QB") ~ rushing_attempts / pmax(team_rush_attempts, 1),
          TRUE ~ NA_real_
        ),
        
        # Efficiency metrics
        fantasy_points_per_snap = fantasy_points / pmax(snap_count, 1),
        fantasy_points_per_touch = fantasy_points / pmax(rushing_attempts + targets, 1),
        yards_per_route_run = case_when(
          position %in% c("WR", "TE") ~ receiving_yards / pmax(targets, 1),
          TRUE ~ NA_real_
        )
      ) %>%
      select(
        espn_id, player_name, position, team, season, week,
        fantasy_points, snap_count, route_participation, target_share, rush_share,
        fantasy_points_per_snap, fantasy_points_per_touch, yards_per_route_run,
        passing_yards, passing_tds, interceptions,
        rushing_yards, rushing_tds, rushing_attempts,
        receiving_yards, receiving_tds, receptions, targets
      )
    
    log_message("info", "Player stats processed", 
                requested_players = length(espn_ids),
                found_players = nrow(player_mapping),
                stat_rows = nrow(player_stats))
    
    list(
      success = TRUE,
      data = player_stats,
      meta = list(
        season = season,
        weeks = week_filter,
        requested_players = length(espn_ids),
        found_players = nrow(player_mapping),
        stat_rows = nrow(player_stats),
        data_version = "nflreadr-2025",
        timestamp = Sys.time()
      )
    )
  }, error = function(e) {
    log_message("error", "Player stats request failed", error = e$message)
    list(
      success = FALSE,
      error = e$message,
      data = list()
    )
  })
}

#* Get defense vs position matchup data
#* @param teams Team abbreviations (comma-separated)
#* @param positions Positions to analyze (comma-separated)
#* @param season Season year
#* @get /defense/matchups
function(teams, positions, season = CURRENT_SEASON) {
  log_message("info", "Defense matchups requested", 
              teams = teams, 
              positions = positions, 
              season = season)
  
  tryCatch({
    # Parse inputs
    team_list <- strsplit(teams, ",")[[1]]
    position_list <- strsplit(positions, ",")[[1]]
    season <- as.integer(season)
    
    # Get defense vs position data
    defense_data <- get_defense_vs_position(seasons = season)
    
    # Filter to requested teams and positions
    matchup_data <- defense_data %>%
      filter(
        opponent_team %in% team_list,
        position %in% position_list,
        season == !!season
      ) %>%
      arrange(opponent_team, position, week) %>%
      group_by(opponent_team, position) %>%
      summarise(
        season_avg_allowed = mean(fantasy_points_allowed, na.rm = TRUE),
        recent_4wk_avg = mean(tail(fantasy_points_allowed, 4), na.rm = TRUE),
        games_played = n(),
        trend = case_when(
          recent_4wk_avg > season_avg_allowed * 1.1 ~ "favorable",
          recent_4wk_avg < season_avg_allowed * 0.9 ~ "difficult", 
          TRUE ~ "neutral"
        ),
        .groups = "drop"
      )
    
    log_message("info", "Defense matchups processed", 
                teams = length(team_list),
                positions = length(position_list),
                matchups = nrow(matchup_data))
    
    list(
      success = TRUE,
      data = matchup_data,
      meta = list(
        season = season,
        teams = team_list,
        positions = position_list,
        matchups = nrow(matchup_data),
        timestamp = Sys.time()
      )
    )
  }, error = function(e) {
    log_message("error", "Defense matchups request failed", error = e$message)
    list(
      success = FALSE,
      error = e$message,
      data = list()
    )
  })
}

#* Get player ID mapping coverage report
#* @get /mapping/coverage
function() {
  tryCatch({
    mapping <- get_player_id_mapping()
    
    coverage_stats <- mapping %>%
      group_by(position = case_when(
        default_position_id == 1 ~ "QB",
        default_position_id == 2 ~ "RB", 
        default_position_id == 3 ~ "WR",
        default_position_id == 4 ~ "TE",
        default_position_id == 5 ~ "K",
        default_position_id == 16 ~ "D/ST",
        TRUE ~ "OTHER"
      )) %>%
      summarise(
        total_players = n(),
        mapped_players = sum(!is.na(gsis_id)),
        coverage_pct = round(mapped_players / total_players * 100, 2),
        .groups = "drop"
      )
    
    overall_coverage <- sum(coverage_stats$mapped_players) / sum(coverage_stats$total_players) * 100
    
    list(
      success = TRUE,
      data = list(
        overall_coverage = round(overall_coverage, 2),
        by_position = coverage_stats,
        total_espn_players = nrow(mapping),
        total_mapped = sum(!is.na(mapping$gsis_id))
      ),
      meta = list(
        timestamp = Sys.time(),
        target_coverage = 99.5
      )
    )
  }, error = function(e) {
    log_message("error", "Mapping coverage request failed", error = e$message)
    list(
      success = FALSE,
      error = e$message
    )
  })
}

#* Clear cache
#* @post /cache/clear
function() {
  tryCatch({
    cache_files <- list.files(CACHE_DIR, full.names = TRUE)
    file.remove(cache_files)
    
    log_message("info", "Cache cleared", files_removed = length(cache_files))
    
    list(
      success = TRUE,
      message = paste("Cleared", length(cache_files), "cache files"),
      timestamp = Sys.time()
    )
  }, error = function(e) {
    log_message("error", "Cache clear failed", error = e$message)
    list(
      success = FALSE,
      error = e$message
    )
  })
}

# Start the API server
log_message("info", "Starting FF25 Stats Service", 
            port = 8000, 
            season = CURRENT_SEASON,
            cache_dir = CACHE_DIR)

pr() %>%
  pr_run(host = "0.0.0.0", port = 8000)