#!/usr/bin/env python3

"""
FF25 News Service - Python/FastAPI
Fetches and processes NFL player news using Google News RSS and local LLM
"""

import asyncio
import json
import logging
import os
import sys
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any
from urllib.parse import quote_plus

import asyncpg
import feedparser
import httpx
from bs4 import BeautifulSoup
from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import uvicorn

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

# Configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "5432"))
DB_NAME = os.getenv("DB_NAME", "ff25_db")
DB_USER = os.getenv("DB_USER", "ff25_user")
DB_PASSWORD = os.getenv("DB_PASSWORD", "ff25_pass")

LLM_HOST = os.getenv("LLM_HOST", "localhost")
LLM_PORT = int(os.getenv("LLM_PORT", "1234"))
LLM_MODEL = os.getenv("LLM_MODEL", "llama3.1:8b-instruct")

NEWS_WINDOW_DAYS = int(os.getenv("NEWS_WINDOW_DAYS", "7"))
CACHE_DIR = "/app/cache"

# Ensure cache directory exists
os.makedirs(CACHE_DIR, exist_ok=True)

# FastAPI app
app = FastAPI(
    title="FF25 News Service",
    description="NFL player news fetching and analysis service",
    version="1.0.0"
)

# Pydantic models
class NewsArticle(BaseModel):
    url: str
    title: str
    outlet: str
    published_at: datetime
    content: Optional[str] = None
    
class ProcessedNews(BaseModel):
    injury_status: Optional[str] = Field(None, description="OUT, DOUBTFUL, QUESTIONABLE, FULL, N/A")
    practice_participation: Optional[Dict[str, str]] = Field(None, description="Wed/Thu/Fri practice status")
    role_change: Optional[str] = Field(None, description="up, down, none")
    coach_sentiment: Optional[str] = Field(None, description="positive, neutral, negative")
    weather_flag: bool = Field(False, description="Severe weather conditions")
    impact_percentage: Optional[float] = Field(None, description="Suggested impact percentage")

class PlayerNewsRequest(BaseModel):
    player_ids: List[int]
    days: int = Field(7, ge=1, le=30)
    force_refresh: bool = False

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

async def close_db_pool():
    """Close database connection pool"""
    global db_pool
    if db_pool:
        await db_pool.close()
        logger.info("Database connection pool closed")

# Startup and shutdown events
@app.on_event("startup")
async def startup_event():
    await init_db_pool()

@app.on_event("shutdown")
async def shutdown_event():
    await close_db_pool()

# Utility functions
def log_structured(level: str, message: str, **kwargs):
    """Structured logging for better observability"""
    log_entry = {
        "timestamp": datetime.utcnow().isoformat(),
        "level": level,
        "service": "news-service",
        "message": message,
        **kwargs
    }
    
    if level.upper() == "ERROR":
        logger.error(json.dumps(log_entry))
    elif level.upper() == "WARN":
        logger.warning(json.dumps(log_entry))
    elif level.upper() == "DEBUG":
        logger.debug(json.dumps(log_entry))
    else:
        logger.info(json.dumps(log_entry))

async def get_trusted_outlets() -> List[str]:
    """Get list of trusted news outlets from database"""
    try:
        async with db_pool.acquire() as conn:
            result = await conn.fetchval(
                "SELECT value FROM user_preferences WHERE key = 'trusted_outlets'"
            )
            
            if result:
                return json.loads(result)
            
            # Default trusted outlets
            return [
                "espn.com",
                "nfl.com", 
                "fantasypros.com",
                "rotoworld.com",
                "profootballtalk.nbcsports.com",
                "bleacherreport.com",
                "cbssports.com",
                "si.com"
            ]
    except Exception as e:
        log_structured("error", "Failed to get trusted outlets", error=str(e))
        return []

async def get_blocked_outlets() -> List[str]:
    """Get list of blocked news outlets from database"""
    try:
        async with db_pool.acquire() as conn:
            result = await conn.fetchval(
                "SELECT value FROM user_preferences WHERE key = 'blocked_outlets'"
            )
            
            if result:
                return json.loads(result)
            
            return []
    except Exception as e:
        log_structured("error", "Failed to get blocked outlets", error=str(e))
        return []

async def fetch_google_news_rss(player_name: str, team: str, position: str) -> List[NewsArticle]:
    """Fetch news articles from Google News RSS"""
    try:
        # Build search query
        query = f'"{player_name}" {team} {position} NFL fantasy football'
        encoded_query = quote_plus(query)
        
        # Google News RSS URL
        rss_url = f"https://news.google.com/rss/search?q={encoded_query}&hl=en-US&gl=US&ceid=US:en"
        
        log_structured("debug", "Fetching Google News RSS", 
                      player=player_name, team=team, url=rss_url)
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(rss_url)
            response.raise_for_status()
            
        # Parse RSS feed
        feed = feedparser.parse(response.content)
        
        articles = []
        cutoff_date = datetime.now() - timedelta(days=NEWS_WINDOW_DAYS)
        
        for entry in feed.entries[:20]:  # Limit to 20 most recent
            try:
                # Parse publication date
                pub_date = datetime(*entry.published_parsed[:6])
                
                if pub_date < cutoff_date:
                    continue
                
                # Extract outlet from source
                outlet = entry.get('source', {}).get('title', 'Unknown')
                
                # Clean title
                title = entry.title.replace(' - ' + outlet, '')
                
                article = NewsArticle(
                    url=entry.link,
                    title=title,
                    outlet=outlet,
                    published_at=pub_date,
                    content=entry.get('summary', '')
                )
                
                articles.append(article)
                
            except Exception as e:
                log_structured("warn", "Failed to parse RSS entry", 
                              player=player_name, error=str(e))
                continue
        
        log_structured("info", "Google News RSS fetched", 
                      player=player_name, articles=len(articles))
        
        return articles
        
    except Exception as e:
        log_structured("error", "Failed to fetch Google News RSS", 
                      player=player_name, error=str(e))
        return []

async def fetch_article_content(url: str) -> Optional[str]:
    """Fetch full article content from URL"""
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(url, follow_redirects=True)
            response.raise_for_status()
            
        # Parse HTML content
        soup = BeautifulSoup(response.content, 'html.parser')
        
        # Remove script and style elements
        for script in soup(["script", "style"]):
            script.decompose()
            
        # Extract text content
        text = soup.get_text()
        
        # Clean up whitespace
        lines = (line.strip() for line in text.splitlines())
        chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
        text = ' '.join(chunk for chunk in chunks if chunk)
        
        # Limit content length
        if len(text) > 5000:
            text = text[:5000] + "..."
            
        return text
        
    except Exception as e:
        log_structured("warn", "Failed to fetch article content", 
                      url=url, error=str(e))
        return None

async def call_local_llm(prompt: str, max_tokens: int = 500) -> Optional[str]:
    """Call local LLM for news analysis"""
    try:
        llm_url = f"http://{LLM_HOST}:{LLM_PORT}/v1/chat/completions"
        
        payload = {
            "model": LLM_MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": "You are an expert NFL fantasy football analyst. Analyze news articles and extract structured information about player status, injuries, and role changes. Be conservative and only extract information you are confident about."
                },
                {
                    "role": "user", 
                    "content": prompt
                }
            ],
            "max_tokens": max_tokens,
            "temperature": 0.1,
            "stream": False
        }
        
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(llm_url, json=payload)
            response.raise_for_status()
            
        result = response.json()
        
        if "choices" in result and len(result["choices"]) > 0:
            return result["choices"][0]["message"]["content"].strip()
            
        return None
        
    except Exception as e:
        log_structured("error", "Failed to call local LLM", error=str(e))
        return None

async def analyze_news_with_llm(article: NewsArticle) -> ProcessedNews:
    """Analyze news article using local LLM"""
    try:
        # Build analysis prompt
        prompt = f"""
Analyze this NFL news article and extract the following information in JSON format:

Article Title: {article.title}
Outlet: {article.outlet}
Content: {article.content[:2000]}

Extract:
1. injury_status: "OUT", "DOUBTFUL", "QUESTIONABLE", "FULL", or "N/A"
2. practice_participation: {{"wed": "DNP/LP/FP", "thu": "DNP/LP/FP", "fri": "DNP/LP/FP"}} or null
3. role_change: "up", "down", or "none"
4. coach_sentiment: "positive", "neutral", or "negative"
5. weather_flag: true if severe weather mentioned, false otherwise
6. impact_percentage: number between -25 and 25 representing fantasy impact, or null

Only include fields where you have high confidence. Return valid JSON only.
"""

        llm_response = await call_local_llm(prompt, max_tokens=300)
        
        if not llm_response:
            return ProcessedNews()
            
        # Try to parse JSON response
        try:
            parsed = json.loads(llm_response)
            
            # Validate and clean the response
            processed = ProcessedNews(
                injury_status=parsed.get("injury_status"),
                practice_participation=parsed.get("practice_participation"),
                role_change=parsed.get("role_change"),
                coach_sentiment=parsed.get("coach_sentiment"),
                weather_flag=parsed.get("weather_flag", False),
                impact_percentage=parsed.get("impact_percentage")
            )
            
            # Validate impact percentage bounds
            if processed.impact_percentage is not None:
                processed.impact_percentage = max(-25, min(25, processed.impact_percentage))
                
            return processed
            
        except json.JSONDecodeError:
            log_structured("warn", "Failed to parse LLM JSON response", 
                          response=llm_response[:200])
            return ProcessedNews()
            
    except Exception as e:
        log_structured("error", "Failed to analyze news with LLM", 
                      url=article.url, error=str(e))
        return ProcessedNews()

async def store_news_article(player_id: int, article: NewsArticle, processed: ProcessedNews):
    """Store news article and analysis in database"""
    try:
        # Check if outlet is trusted
        trusted_outlets = await get_trusted_outlets()
        blocked_outlets = await get_blocked_outlets()
        
        outlet_trusted = any(trusted in article.outlet.lower() for trusted in trusted_outlets)
        outlet_blocked = any(blocked in article.outlet.lower() for blocked in blocked_outlets)
        
        if outlet_blocked:
            log_structured("debug", "Skipping blocked outlet", 
                          outlet=article.outlet, url=article.url)
            return
            
        async with db_pool.acquire() as conn:
            await conn.execute("""
                INSERT INTO news_articles (
                    player_id, url, title, outlet, published_at, content,
                    injury_status, practice_participation, role_change,
                    coach_sentiment, weather_flag, impact_percentage,
                    processed, outlet_trusted
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
                ON CONFLICT (url) DO UPDATE SET
                    injury_status = EXCLUDED.injury_status,
                    practice_participation = EXCLUDED.practice_participation,
                    role_change = EXCLUDED.role_change,
                    coach_sentiment = EXCLUDED.coach_sentiment,
                    weather_flag = EXCLUDED.weather_flag,
                    impact_percentage = EXCLUDED.impact_percentage,
                    processed = EXCLUDED.processed,
                    updated_at = CURRENT_TIMESTAMP
            """, 
                player_id, article.url, article.title, article.outlet,
                article.published_at, article.content,
                processed.injury_status, 
                json.dumps(processed.practice_participation) if processed.practice_participation else None,
                processed.role_change, processed.coach_sentiment,
                processed.weather_flag, processed.impact_percentage,
                True, outlet_trusted
            )
            
        log_structured("debug", "News article stored", 
                      player_id=player_id, url=article.url)
        
    except Exception as e:
        log_structured("error", "Failed to store news article", 
                      player_id=player_id, url=article.url, error=str(e))

# API endpoints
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
    
    # Test LLM connection
    try:
        llm_response = await call_local_llm("Test", max_tokens=10)
        llm_status = "healthy" if llm_response else "unhealthy"
    except Exception:
        llm_status = "unhealthy"
    
    overall_status = "healthy" if db_status == "healthy" and llm_status == "healthy" else "unhealthy"
    
    return {
        "status": overall_status,
        "timestamp": datetime.utcnow().isoformat(),
        "checks": {
            "database": db_status,
            "llm": llm_status
        },
        "version": "1.0.0"
    }

@app.post("/players/news/fetch")
async def fetch_player_news(request: PlayerNewsRequest, background_tasks: BackgroundTasks):
    """Fetch news for specified players"""
    log_structured("info", "News fetch requested", 
                  player_count=len(request.player_ids), 
                  days=request.days)
    
    try:
        # Get player information
        async with db_pool.acquire() as conn:
            players = await conn.fetch("""
                SELECT espn_id, full_name, 
                       CASE 
                           WHEN default_position_id = 1 THEN 'QB'
                           WHEN default_position_id = 2 THEN 'RB'
                           WHEN default_position_id = 3 THEN 'WR'
                           WHEN default_position_id = 4 THEN 'TE'
                           WHEN default_position_id = 5 THEN 'K'
                           WHEN default_position_id = 16 THEN 'D/ST'
                           ELSE 'UNKNOWN'
                       END as position,
                       pro_team
                FROM players
                WHERE espn_id = ANY($1)
            """, request.player_ids)
        
        if not players:
            raise HTTPException(status_code=404, detail="No players found")
        
        # Schedule background news fetching
        background_tasks.add_task(
            fetch_news_for_players, 
            players, 
            request.days, 
            request.force_refresh
        )
        
        return {
            "success": True,
            "message": f"News fetching started for {len(players)} players",
            "players": [dict(p) for p in players],
            "timestamp": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        log_structured("error", "News fetch request failed", error=str(e))
        raise HTTPException(status_code=500, detail=str(e))

async def fetch_news_for_players(players, days: int, force_refresh: bool):
    """Background task to fetch news for players"""
    log_structured("info", "Starting background news fetch", 
                  player_count=len(players), days=days)
    
    for player in players:
        try:
            player_id = player['espn_id']
            player_name = player['full_name']
            position = player['position']
            team = player['pro_team'] or 'NFL'
            
            # Skip if recently fetched (unless force refresh)
            if not force_refresh:
                async with db_pool.acquire() as conn:
                    recent_fetch = await conn.fetchval("""
                        SELECT COUNT(*) FROM news_articles
                        WHERE player_id = $1 
                        AND created_at > NOW() - INTERVAL '2 hours'
                    """, player_id)
                    
                    if recent_fetch > 0:
                        log_structured("debug", "Skipping recent fetch", 
                                      player_id=player_id, player=player_name)
                        continue
            
            # Fetch news articles
            articles = await fetch_google_news_rss(player_name, team, position)
            
            processed_count = 0
            for article in articles:
                try:
                    # Fetch full content if available
                    if not article.content or len(article.content) < 100:
                        full_content = await fetch_article_content(article.url)
                        if full_content:
                            article.content = full_content
                    
                    # Analyze with LLM
                    processed = await analyze_news_with_llm(article)
                    
                    # Store in database
                    await store_news_article(player_id, article, processed)
                    
                    processed_count += 1
                    
                    # Rate limiting
                    await asyncio.sleep(1)
                    
                except Exception as e:
                    log_structured("warn", "Failed to process article", 
                                  player_id=player_id, url=article.url, error=str(e))
                    continue
            
            log_structured("info", "Player news processed", 
                          player_id=player_id, player=player_name,
                          articles_found=len(articles), processed=processed_count)
            
            # Rate limiting between players
            await asyncio.sleep(2)
            
        except Exception as e:
            log_structured("error", "Failed to fetch news for player", 
                          player_id=player.get('espn_id'), 
                          player=player.get('full_name'), 
                          error=str(e))
            continue
    
    log_structured("info", "Background news fetch completed", 
                  player_count=len(players))

@app.get("/players/{player_id}/news")
async def get_player_news(player_id: int, days: int = 7, trusted_only: bool = False):
    """Get news articles for a specific player"""
    try:
        where_conditions = ["player_id = $1", "published_at > NOW() - INTERVAL '%s days'" % days]
        params = [player_id]
        
        if trusted_only:
            where_conditions.append("outlet_trusted = true")
        
        async with db_pool.acquire() as conn:
            articles = await conn.fetch(f"""
                SELECT url, title, outlet, published_at, 
                       injury_status, practice_participation, role_change,
                       coach_sentiment, weather_flag, impact_percentage,
                       outlet_trusted, processed
                FROM news_articles
                WHERE {' AND '.join(where_conditions)}
                ORDER BY published_at DESC
                LIMIT 50
            """, *params)
        
        return {
            "success": True,
            "data": [dict(article) for article in articles],
            "meta": {
                "player_id": player_id,
                "days": days,
                "trusted_only": trusted_only,
                "count": len(articles),
                "timestamp": datetime.utcnow().isoformat()
            }
        }
        
    except Exception as e:
        log_structured("error", "Failed to get player news", 
                      player_id=player_id, error=str(e))
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/news/summary")
async def get_news_summary(days: int = 7):
    """Get news summary statistics"""
    try:
        async with db_pool.acquire() as conn:
            stats = await conn.fetchrow("""
                SELECT 
                    COUNT(*) as total_articles,
                    COUNT(DISTINCT player_id) as players_with_news,
                    COUNT(*) FILTER (WHERE outlet_trusted = true) as trusted_articles,
                    COUNT(*) FILTER (WHERE processed = true) as processed_articles,
                    COUNT(*) FILTER (WHERE injury_status IS NOT NULL) as injury_updates,
                    COUNT(*) FILTER (WHERE role_change = 'up') as positive_role_changes,
                    COUNT(*) FILTER (WHERE role_change = 'down') as negative_role_changes
                FROM news_articles
                WHERE published_at > NOW() - INTERVAL '%s days'
            """ % days)
        
        return {
            "success": True,
            "data": dict(stats),
            "meta": {
                "days": days,
                "timestamp": datetime.utcnow().isoformat()
            }
        }
        
    except Exception as e:
        log_structured("error", "Failed to get news summary", error=str(e))
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    uvicorn.run(
        "app:app",
        host="0.0.0.0",
        port=8000,
        log_level="info",
        access_log=True
    )