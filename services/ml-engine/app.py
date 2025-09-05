#!/usr/bin/env python3

"""
FF25 ML Engine - Advanced Fantasy Football Decision Engine
Implements multiple ML models for optimal lineup decisions
"""

import asyncio
import json
import logging
import os
import sys
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional, Tuple
import warnings

import asyncpg
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, BackgroundTasks
from pydantic import BaseModel, Field
import uvicorn

# ML Libraries
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.model_selection import cross_val_score, TimeSeriesSplit
from sklearn.metrics import mean_absolute_error, mean_squared_error, accuracy_score
import lightgbm as lgb
import catboost as cb
import xgboost as xgb
import optuna
import joblib

# Suppress warnings
warnings.filterwarnings('ignore')

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger(__name__)

# Configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "5432"))
DB_NAME = os.getenv("DB_NAME", "ff25_db")
DB_USER = os.getenv("DB_USER", "ff25_user")
DB_PASSWORD = os.getenv("DB_PASSWORD", "ff25_pass")

MODELS_DIR = "/app/models"
CACHE_DIR = "/app/cache"

# Ensure directories exist
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(CACHE_DIR, exist_ok=True)

# FastAPI app
app = FastAPI(
    title="FF25 ML Engine",
    description="Advanced Fantasy Football Decision Engine with Multiple ML Models",
    version="1.0.0"
)

# Pydantic models
class PlayerFeatures(BaseModel):
    player_id: int
    position: str
    team: str
    opponent: str
    home_game: bool
    
    # Usage metrics
    snap_share: float = 0.0
    target_share: float = 0.0
    rush_share: float = 0.0
    red_zone_share: float = 0.0
    
    # Performance metrics (last 4 weeks)
    avg_fantasy_points: float = 0.0
    fantasy_points_variance: float = 0.0
    trend_slope: float = 0.0
    
    # Matchup metrics
    defense_rank_vs_position: int = 16
    defense_fp_allowed_avg: float = 0.0
    defense_fp_allowed_trend: float = 0.0
    
    # News sentiment
    news_sentiment_score: float = 0.0
    injury_risk_score: float = 0.0
    role_change_score: float = 0.0
    
    # Weather (for outdoor games)
    weather_score: float = 0.0
    
    # Historical
    season_avg_points: float = 0.0
    games_played: int = 0
    consistency_score: float = 0.0

class LineupRequest(BaseModel):
    team_id: int
    season: int = 2025
    week: int
    players: List[PlayerFeatures]
    settings: Dict[str, Any] = Field(default_factory=dict)

class ModelPrediction(BaseModel):
    player_id: int
    predicted_points: float
    confidence: float
    ceiling: float
    floor: float
    start_probability: float
    reasoning: List[str]

class LineupRecommendation(BaseModel):
    lineup: Dict[str, int]  # position -> player_id
    total_projected_points: float
    confidence: float
    alternatives: Dict[str, List[int]]
    reasoning: Dict[str, List[str]]

# Database connection pool
db_pool = None

async def init_db_pool():
    """Initialize database connection pool"""
    global db_pool
    try:
        db_pool = await asyncpg.create_pool(
            host=DB_HOST,
            port=DB_PORT,
            database=DB_NAME,
            user=DB_USER,
            password=DB_PASSWORD,
            min_size=2,
            max_size=10
        )
        logger.info("Database connection pool initialized")
    except Exception as e:
        logger.error(f"Failed to initialize database pool: {e}")
        raise

@app.on_event("startup")
async def startup_event():
    await init_db_pool()

@app.on_event("shutdown")
async def shutdown_event():
    if db_pool:
        await db_pool.close()

class FantasyMLEngine:
    """Advanced ML Engine for Fantasy Football Decisions"""
    
    def __init__(self):
        self.models = {}
        self.scalers = {}
        self.feature_columns = []
        self.is_trained = False
        
    def log_structured(self, level: str, message: str, **kwargs):
        """Structured logging"""
        log_entry = {
            "timestamp": datetime.utcnow().isoformat(),
            "level": level,
            "service": "ml-engine",
            "message": message,
            **kwargs
        }
        
        if level.upper() == "ERROR":
            logger.error(json.dumps(log_entry))
        elif level.upper() == "WARN":
            logger.warning(json.dumps(log_entry))
        else:
            logger.info(json.dumps(log_entry))
    
    async def load_training_data(self, seasons: List[int] = [2023, 2024]) -> pd.DataFrame:
        """Load historical data for model training"""
        try:
            async with db_pool.acquire() as conn:
                # Get player stats with fantasy points
                query = """
                SELECT 
                    ps.player_id,
                    p.full_name,
                    CASE 
                        WHEN p.default_position_id = 1 THEN 'QB'
                        WHEN p.default_position_id = 2 THEN 'RB'
                        WHEN p.default_position_id = 3 THEN 'WR'
                        WHEN p.default_position_id = 4 THEN 'TE'
                        WHEN p.default_position_id = 5 THEN 'K'
                        WHEN p.default_position_id = 16 THEN 'D/ST'
                    END as position,
                    ps.season,
                    ps.week,
                    ps.fantasy_points,
                    ps.snap_count,
                    ps.target_share,
                    ps.rush_share,
                    ps.fantasy_points_per_snap,
                    ps.fantasy_points_per_touch,
                    ps.passing_yards,
                    ps.passing_tds,
                    ps.rushing_yards,
                    ps.rushing_tds,
                    ps.receiving_yards,
                    ps.receiving_tds,
                    ps.receptions,
                    ps.targets,
                    ps.carries
                FROM player_stats ps
                JOIN players p ON ps.player_id = p.espn_id
                WHERE ps.season = ANY($1)
                    AND ps.fantasy_points IS NOT NULL
                    AND ps.fantasy_points > 0
                ORDER BY ps.season, ps.week, ps.player_id
                """
                
                rows = await conn.fetch(query, seasons)
                
                if not rows:
                    return pd.DataFrame()
                
                df = pd.DataFrame([dict(row) for row in rows])
                
                self.log_structured("info", "Training data loaded", 
                                  seasons=seasons, rows=len(df))
                
                return df
                
        except Exception as e:
            self.log_structured("error", "Failed to load training data", error=str(e))
            return pd.DataFrame()
    
    def engineer_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Engineer features for ML models"""
        try:
            # Sort by player and week for time-based features
            df = df.sort_values(['player_id', 'season', 'week'])
            
            # Rolling averages (last 4 games)
            df['fp_4game_avg'] = df.groupby('player_id')['fantasy_points'].rolling(4, min_periods=1).mean().reset_index(0, drop=True)
            df['fp_4game_std'] = df.groupby('player_id')['fantasy_points'].rolling(4, min_periods=1).std().fillna(0).reset_index(0, drop=True)
            
            # Trend (slope of last 4 games)
            def calculate_trend(series):
                if len(series) < 2:
                    return 0
                x = np.arange(len(series))
                return np.polyfit(x, series, 1)[0]
            
            df['fp_trend'] = df.groupby('player_id')['fantasy_points'].rolling(4, min_periods=2).apply(calculate_trend).reset_index(0, drop=True)
            
            # Season averages
            df['fp_season_avg'] = df.groupby(['player_id', 'season'])['fantasy_points'].expanding().mean().reset_index(0, drop=True)
            
            # Consistency score (inverse of coefficient of variation)
            df['consistency'] = df['fp_4game_avg'] / (df['fp_4game_std'] + 0.1)
            
            # Position-based features
            df['is_qb'] = (df['position'] == 'QB').astype(int)
            df['is_rb'] = (df['position'] == 'RB').astype(int)
            df['is_wr'] = (df['position'] == 'WR').astype(int)
            df['is_te'] = (df['position'] == 'TE').astype(int)
            
            # Usage intensity
            df['usage_score'] = (df['target_share'].fillna(0) + df['rush_share'].fillna(0)) * 100
            
            # Efficiency metrics
            df['efficiency_score'] = df['fantasy_points_per_touch'].fillna(0) * 10
            
            # Week-based features (bye weeks, playoffs)
            df['is_late_season'] = (df['week'] >= 14).astype(int)
            df['is_playoffs'] = (df['week'] >= 15).astype(int)
            
            # Remove rows with insufficient data
            df = df.dropna(subset=['fp_4game_avg', 'fp_trend'])
            
            self.log_structured("info", "Feature engineering completed", 
                              features=len(df.columns), rows=len(df))
            
            return df
            
        except Exception as e:
            self.log_structured("error", "Feature engineering failed", error=str(e))
            return df
    
    def prepare_model_data(self, df: pd.DataFrame) -> Tuple[np.ndarray, np.ndarray, List[str]]:
        """Prepare data for ML models"""
        try:
            # Define feature columns
            feature_columns = [
                'fp_4game_avg', 'fp_4game_std', 'fp_trend', 'fp_season_avg',
                'consistency', 'usage_score', 'efficiency_score',
                'is_qb', 'is_rb', 'is_wr', 'is_te',
                'is_late_season', 'is_playoffs',
                'snap_count', 'target_share', 'rush_share'
            ]
            
            # Filter to available columns
            available_columns = [col for col in feature_columns if col in df.columns]
            
            X = df[available_columns].fillna(0).values
            y = df['fantasy_points'].values
            
            self.feature_columns = available_columns
            
            self.log_structured("info", "Model data prepared", 
                              features=len(available_columns), samples=len(X))
            
            return X, y, available_columns
            
        except Exception as e:
            self.log_structured("error", "Model data preparation failed", error=str(e))
            return np.array([]), np.array([]), []
    
    def train_ensemble_models(self, X: np.ndarray, y: np.ndarray) -> Dict[str, Any]:
        """Train ensemble of ML models"""
        try:
            # Split data for validation
            split_idx = int(len(X) * 0.8)
            X_train, X_val = X[:split_idx], X[split_idx:]
            y_train, y_val = y[:split_idx], y[split_idx:]
            
            # Scale features
            scaler = StandardScaler()
            X_train_scaled = scaler.fit_transform(X_train)
            X_val_scaled = scaler.transform(X_val)
            
            self.scalers['main'] = scaler
            
            models = {}
            scores = {}
            
            # 1. Gradient Boosting (LightGBM) - Primary model
            self.log_structured("info", "Training LightGBM model")
            lgb_model = lgb.LGBMRegressor(
                n_estimators=200,
                learning_rate=0.1,
                max_depth=6,
                num_leaves=31,
                subsample=0.8,
                colsample_bytree=0.8,
                random_state=42,
                verbose=-1
            )
            lgb_model.fit(X_train, y_train)
            lgb_pred = lgb_model.predict(X_val)
            lgb_mae = mean_absolute_error(y_val, lgb_pred)
            
            models['lightgbm'] = lgb_model
            scores['lightgbm'] = lgb_mae
            
            # 2. CatBoost - Secondary model
            self.log_structured("info", "Training CatBoost model")
            cat_model = cb.CatBoostRegressor(
                iterations=200,
                learning_rate=0.1,
                depth=6,
                random_seed=42,
                verbose=False
            )
            cat_model.fit(X_train, y_train)
            cat_pred = cat_model.predict(X_val)
            cat_mae = mean_absolute_error(y_val, cat_pred)
            
            models['catboost'] = cat_model
            scores['catboost'] = cat_mae
            
            # 3. Random Forest - Baseline
            self.log_structured("info", "Training Random Forest model")
            rf_model = RandomForestRegressor(
                n_estimators=100,
                max_depth=10,
                random_state=42,
                n_jobs=-1
            )
            rf_model.fit(X_train, y_train)
            rf_pred = rf_model.predict(X_val)
            rf_mae = mean_absolute_error(y_val, rf_pred)
            
            models['random_forest'] = rf_model
            scores['random_forest'] = rf_mae
            
            # 4. Linear model for interpretability
            self.log_structured("info", "Training Ridge regression model")
            ridge_model = Ridge(alpha=1.0, random_state=42)
            ridge_model.fit(X_train_scaled, y_train)
            ridge_pred = ridge_model.predict(X_val_scaled)
            ridge_mae = mean_absolute_error(y_val, ridge_pred)
            
            models['ridge'] = ridge_model
            scores['ridge'] = ridge_mae
            
            # 5. Ensemble model (weighted average)
            ensemble_pred = (
                lgb_pred * 0.4 + 
                cat_pred * 0.3 + 
                rf_pred * 0.2 + 
                ridge_pred * 0.1
            )
            ensemble_mae = mean_absolute_error(y_val, ensemble_pred)
            scores['ensemble'] = ensemble_mae
            
            self.models = models
            self.is_trained = True
            
            # Save models
            for name, model in models.items():
                model_path = os.path.join(MODELS_DIR, f"{name}_model.joblib")
                joblib.dump(model, model_path)
            
            # Save scaler
            scaler_path = os.path.join(MODELS_DIR, "scaler.joblib")
            joblib.dump(scaler, scaler_path)
            
            self.log_structured("info", "Model training completed", 
                              models=list(models.keys()), scores=scores)
            
            return {
                "success": True,
                "models_trained": list(models.keys()),
                "validation_scores": scores,
                "best_model": min(scores.items(), key=lambda x: x[1])[0],
                "ensemble_score": ensemble_mae
            }
            
        except Exception as e:
            self.log_structured("error", "Model training failed", error=str(e))
            return {"success": False, "error": str(e)}
    
    def predict_player_performance(self, features: PlayerFeatures) -> ModelPrediction:
        """Predict individual player performance"""
        try:
            if not self.is_trained:
                raise ValueError("Models not trained yet")
            
            # Convert features to array
            feature_dict = {
                'fp_4game_avg': features.avg_fantasy_points,
                'fp_4game_std': features.fantasy_points_variance,
                'fp_trend': features.trend_slope,
                'fp_season_avg': features.season_avg_points,
                'consistency': features.consistency_score,
                'usage_score': features.target_share + features.rush_share,
                'efficiency_score': features.avg_fantasy_points / max(features.games_played, 1),
                'is_qb': 1 if features.position == 'QB' else 0,
                'is_rb': 1 if features.position == 'RB' else 0,
                'is_wr': 1 if features.position == 'WR' else 0,
                'is_te': 1 if features.position == 'TE' else 0,
                'is_late_season': 0,  # Would be calculated based on week
                'is_playoffs': 0,     # Would be calculated based on week
                'snap_count': features.snap_share * 70,  # Estimate
                'target_share': features.target_share,
                'rush_share': features.rush_share
            }
            
            # Create feature array
            X = np.array([[feature_dict.get(col, 0) for col in self.feature_columns]])
            
            # Get predictions from all models
            predictions = {}
            
            # LightGBM prediction
            if 'lightgbm' in self.models:
                predictions['lightgbm'] = self.models['lightgbm'].predict(X)[0]
            
            # CatBoost prediction
            if 'catboost' in self.models:
                predictions['catboost'] = self.models['catboost'].predict(X)[0]
            
            # Random Forest prediction
            if 'random_forest' in self.models:
                predictions['random_forest'] = self.models['random_forest'].predict(X)[0]
            
            # Ridge prediction (scaled)
            if 'ridge' in self.models and 'main' in self.scalers:
                X_scaled = self.scalers['main'].transform(X)
                predictions['ridge'] = self.models['ridge'].predict(X_scaled)[0]
            
            # Ensemble prediction
            if predictions:
                ensemble_pred = (
                    predictions.get('lightgbm', 0) * 0.4 +
                    predictions.get('catboost', 0) * 0.3 +
                    predictions.get('random_forest', 0) * 0.2 +
                    predictions.get('ridge', 0) * 0.1
                )
            else:
                ensemble_pred = features.avg_fantasy_points  # Fallback
            
            # Calculate confidence based on model agreement
            pred_values = list(predictions.values())
            if len(pred_values) > 1:
                pred_std = np.std(pred_values)
                confidence = max(0.1, 1.0 - (pred_std / max(ensemble_pred, 1.0)))
            else:
                confidence = 0.5
            
            # Calculate ceiling and floor
            ceiling = ensemble_pred * 1.5
            floor = max(0, ensemble_pred * 0.5)
            
            # Start probability based on predicted points and position
            position_thresholds = {
                'QB': 15, 'RB': 10, 'WR': 8, 'TE': 6, 'K': 5, 'D/ST': 8
            }
            threshold = position_thresholds.get(features.position, 8)
            start_prob = min(0.95, max(0.05, ensemble_pred / threshold))
            
            # Generate reasoning
            reasoning = []
            if features.avg_fantasy_points > 12:
                reasoning.append(f"Strong recent performance ({features.avg_fantasy_points:.1f} avg)")
            if features.trend_slope > 1:
                reasoning.append("Positive trending performance")
            if features.news_sentiment_score > 0.1:
                reasoning.append("Positive news sentiment")
            if features.injury_risk_score > 0.5:
                reasoning.append("⚠️ Elevated injury risk")
            
            return ModelPrediction(
                player_id=features.player_id,
                predicted_points=round(ensemble_pred, 2),
                confidence=round(confidence, 3),
                ceiling=round(ceiling, 2),
                floor=round(floor, 2),
                start_probability=round(start_prob, 3),
                reasoning=reasoning
            )
            
        except Exception as e:
            self.log_structured("error", "Player prediction failed", 
                              player_id=features.player_id, error=str(e))
            
            # Fallback prediction
            return ModelPrediction(
                player_id=features.player_id,
                predicted_points=features.avg_fantasy_points,
                confidence=0.3,
                ceiling=features.avg_fantasy_points * 1.5,
                floor=features.avg_fantasy_points * 0.5,
                start_probability=0.5,
                reasoning=["Fallback prediction - model error"]
            )
    
    def optimize_lineup(self, predictions: List[ModelPrediction], 
                       lineup_constraints: Dict[str, int]) -> LineupRecommendation:
        """Optimize lineup using predictions and constraints"""
        try:
            # Simple greedy optimization for now
            # TODO: Implement proper optimization (knapsack, genetic algorithm, etc.)
            
            # Group predictions by position
            by_position = {}
            for pred in predictions:
                # Get position from player data (would need to join with player info)
                position = "FLEX"  # Placeholder
                if position not in by_position:
                    by_position[position] = []
                by_position[position].append(pred)
            
            # Sort by predicted points within each position
            for position in by_position:
                by_position[position].sort(key=lambda x: x.predicted_points, reverse=True)
            
            # Build lineup (simplified)
            lineup = {}
            total_points = 0
            reasoning = {}
            
            # Standard lineup slots
            slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'D/ST', 'K']
            
            for slot in slots:
                if slot in by_position and by_position[slot]:
                    best_player = by_position[slot][0]
                    lineup[slot] = best_player.player_id
                    total_points += best_player.predicted_points
                    reasoning[slot] = best_player.reasoning
                    by_position[slot].remove(best_player)
            
            # Calculate alternatives
            alternatives = {}
            for position, players in by_position.items():
                alternatives[position] = [p.player_id for p in players[:3]]
            
            return LineupRecommendation(
                lineup=lineup,
                total_projected_points=round(total_points, 2),
                confidence=0.75,  # Average confidence
                alternatives=alternatives,
                reasoning=reasoning
            )
            
        except Exception as e:
            self.log_structured("error", "Lineup optimization failed", error=str(e))
            raise

# Global ML engine instance
ml_engine = FantasyMLEngine()

# API Routes
@app.get("/health")
async def health_check():
    """Health check endpoint"""
    try:
        # Test database connection
        async with db_pool.acquire() as conn:
            await conn.fetchval("SELECT 1")
        db_status = "healthy"
    except Exception:
        db_status = "unhealthy"
    
    return {
        "status": "healthy" if db_status == "healthy" else "unhealthy",
        "timestamp": datetime.utcnow().isoformat(),
        "checks": {
            "database": db_status,
            "models_trained": ml_engine.is_trained
        },
        "models": list(ml_engine.models.keys()) if ml_engine.is_trained else [],
        "version": "1.0.0"
    }

@app.post("/train")
async def train_models(background_tasks: BackgroundTasks, seasons: List[int] = [2023, 2024]):
    """Train ML models on historical data"""
    background_tasks.add_task(train_models_background, seasons)
    
    return {
        "success": True,
        "message": "Model training started in background",
        "seasons": seasons,
        "timestamp": datetime.utcnow().isoformat()
    }

async def train_models_background(seasons: List[int]):
    """Background task for model training"""
    try:
        ml_engine.log_structured("info", "Starting model training", seasons=seasons)
        
        # Load training data
        df = await ml_engine.load_training_data(seasons)
        
        if df.empty:
            ml_engine.log_structured("error", "No training data available")
            return
        
        # Engineer features
        df_features = ml_engine.engineer_features(df)
        
        # Prepare model data
        X, y, feature_columns = ml_engine.prepare_model_data(df_features)
        
        if len(X) == 0:
            ml_engine.log_structured("error", "No valid training samples")
            return
        
        # Train models
        result = ml_engine.train_ensemble_models(X, y)
        
        ml_engine.log_structured("info", "Model training completed", result=result)
        
    except Exception as e:
        ml_engine.log_structured("error", "Model training failed", error=str(e))

@app.post("/predict/lineup")
async def predict_lineup(request: LineupRequest):
    """Generate lineup predictions using ML models"""
    try:
        if not ml_engine.is_trained:
            raise HTTPException(status_code=400, detail="Models not trained yet")
        
        # Get predictions for all players
        predictions = []
        for player_features in request.players:
            prediction = ml_engine.predict_player_performance(player_features)
            predictions.append(prediction)
        
        # Optimize lineup
        lineup_constraints = request.settings.get('lineup_constraints', {})
        recommendation = ml_engine.optimize_lineup(predictions, lineup_constraints)
        
        return {
            "success": True,
            "data": {
                "predictions": [pred.dict() for pred in predictions],
                "recommendation": recommendation.dict()
            },
            "meta": {
                "team_id": request.team_id,
                "week": request.week,
                "season": request.season,
                "player_count": len(request.players),
                "timestamp": datetime.utcnow().isoformat()
            }
        }
        
    except Exception as e:
        ml_engine.log_structured("error", "Lineup prediction failed", error=str(e))
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/models/status")
async def get_models_status():
    """Get status of trained models"""
    return {
        "trained": ml_engine.is_trained,
        "models": list(ml_engine.models.keys()),
        "feature_count": len(ml_engine.feature_columns),
        "features": ml_engine.feature_columns,
        "timestamp": datetime.utcnow().isoformat()
    }

if __name__ == "__main__":
    uvicorn.run(
        "app:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info"
    )