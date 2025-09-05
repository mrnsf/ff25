# FF25 Production Deployment Guide

## 🚀 Quick Production Setup

### Prerequisites
- Docker and Docker Compose installed
- ESPN league credentials (SWID, ESPN_S2)
- Domain name (optional)

### 1. Environment Configuration

Create production `.env` file:
```bash
cp .env.example .env
```

Update `.env` with your production values:
```env
# ESPN Configuration
LEAGUE_ID=1000540
SEASON=2025
SWID=your_swid_here
ESPN_S2=your_espn_s2_cookie_here

# Production Settings
NODE_ENV=production
PORT=3001
FRONTEND_PORT=3000

# ML Services
ML_SERVICE_URL=http://ml-engine:8000
NEWS_SERVICE_URL=http://news-service:8001

# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=ff25_production
DB_USER=ff25_user
DB_PASSWORD=secure_password_here
```

### 2. Production Docker Compose

Update `docker-compose.yml` for production:
```yaml
version: '3.8'

services:
  # Frontend
  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    ports:
      - "3000:80"
    environment:
      - NODE_ENV=production
    depends_on:
      - backend
    restart: unless-stopped

  # Backend API
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    ports:
      - "3001:3001"
    environment:
      - NODE_ENV=production
      - PORT=3001
    env_file:
      - .env
    volumes:
      - ./backend/data:/app/data
    depends_on:
      - ml-engine
      - news-service
    restart: unless-stopped

  # ML Engine Service
  ml-engine:
    build:
      context: ./services/ml-engine
      dockerfile: Dockerfile
    ports:
      - "8000:8000"
    environment:
      - PYTHONUNBUFFERED=1
    volumes:
      - ./services/ml-engine/models:/app/models
      - ./services/ml-engine/cache:/app/cache
    restart: unless-stopped

  # News Service
  news-service:
    build:
      context: ./services/news
      dockerfile: Dockerfile
    ports:
      - "8001:8001"
    environment:
      - PYTHONUNBUFFERED=1
    volumes:
      - ./services/news/cache:/app/cache
    restart: unless-stopped

  # Nginx Gateway (Optional)
  gateway:
    build:
      context: ./gateway
      dockerfile: Dockerfile
    ports:
      - "80:80"
      - "443:443"
    depends_on:
      - frontend
      - backend
    volumes:
      - ./gateway/nginx.conf:/etc/nginx/nginx.conf
      - ./ssl:/etc/ssl/certs  # For HTTPS
    restart: unless-stopped

volumes:
  ml_models:
  news_cache:
  app_data:
```

### 3. Production Build & Deploy

```bash
# Build all services
docker-compose build

# Start in production mode
docker-compose up -d

# Check service status
docker-compose ps

# View logs
docker-compose logs -f
```

### 4. Initial Data Sync

```bash
# Run ESPN data sync
docker-compose exec backend node comprehensive-espn-sync.cjs

# Train ML models (optional)
curl -X POST http://localhost:8000/train
```

### 5. Health Checks

```bash
# Check all services
curl http://localhost:3001/api/health
curl http://localhost:8000/health
curl http://localhost:8001/health

# Check frontend
curl http://localhost:3000
```

## 🔧 Production Optimizations

### Performance
- Enable gzip compression in Nginx
- Set up Redis for caching (optional)
- Configure log rotation
- Set up monitoring (Prometheus/Grafana)

### Security
- Use HTTPS with SSL certificates
- Set up firewall rules
- Use environment secrets management
- Regular security updates

### Monitoring
- Set up health check endpoints
- Configure log aggregation
- Set up alerts for service failures
- Monitor resource usage

## 🚨 Troubleshooting

### Common Issues

1. **Teams showing 24 instead of 12**
   ```bash
   docker-compose exec backend sqlite3 data/ff25.db "DELETE FROM teams WHERE espn_team_id IS NULL;"
   ```

2. **ML Service not responding**
   ```bash
   docker-compose restart ml-engine
   docker-compose logs ml-engine
   ```

3. **ESPN sync failing**
   - Check ESPN cookies are valid
   - Verify league ID is correct
   - Check network connectivity

### Logs
```bash
# View all logs
docker-compose logs

# View specific service logs
docker-compose logs backend
docker-compose logs ml-engine
docker-compose logs news-service
```

## 📊 Production Monitoring

### Key Metrics to Monitor
- API response times
- ML model accuracy
- Database query performance
- Memory and CPU usage
- ESPN sync success rate

### Recommended Tools
- **Monitoring**: Prometheus + Grafana
- **Logging**: ELK Stack or Loki
- **Alerting**: AlertManager
- **Uptime**: UptimeRobot or Pingdom

## 🔄 Maintenance

### Regular Tasks
- Update ESPN data daily
- Retrain ML models weekly
- Update player news hourly
- Backup database daily
- Update dependencies monthly

### Backup Strategy
```bash
# Backup database
docker-compose exec backend sqlite3 data/ff25.db ".backup backup_$(date +%Y%m%d).db"

# Backup ML models
tar -czf models_backup_$(date +%Y%m%d).tar.gz services/ml-engine/models/
```

Your FF25 app is now ready for production! 🏈