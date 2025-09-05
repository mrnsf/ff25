#!/bin/bash

# FF25 Fantasy Football Assistant - Startup Script

set -e

echo "🏈 Starting FF25 Fantasy Football Assistant..."

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker and try again."
    exit 1
fi

# Check if .env file exists
if [ ! -f .env ]; then
    echo "⚠️  .env file not found. Creating from template..."
    cp .env.example .env
    echo "📝 Please edit .env file with your ESPN credentials and settings."
    echo "   You'll need SWID and espn_s2 cookies from fantasy.espn.com"
    exit 1
fi

# Check for required environment variables
source .env

if [ -z "$SWID" ] || [ -z "$ESPN_S2" ]; then
    echo "⚠️  ESPN credentials not configured in .env file."
    echo "   Please add your SWID and ESPN_S2 cookies for private league access."
    echo "   You can find these in your browser's developer tools on fantasy.espn.com"
fi

# Create necessary directories
mkdir -p logs
mkdir -p cache

echo "🐳 Starting Docker services..."

# Pull latest images
docker-compose pull

# Start services in order
echo "📊 Starting database..."
docker-compose up -d postgres

# Wait for database to be ready
echo "⏳ Waiting for database to be ready..."
timeout=60
while ! docker-compose exec -T postgres pg_isready -U ff25_user -d ff25_db > /dev/null 2>&1; do
    timeout=$((timeout - 1))
    if [ $timeout -eq 0 ]; then
        echo "❌ Database failed to start within 60 seconds"
        docker-compose logs postgres
        exit 1
    fi
    sleep 1
done

echo "✅ Database is ready"

# Start backend services
echo "🔧 Starting backend services..."
docker-compose up -d stats-service news-service ml-engine backend

# Wait for backend services to be ready
echo "⏳ Waiting for backend services..."
sleep 10

# Check service health
check_service() {
    local service=$1
    local port=$2
    local max_attempts=30
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        if curl -f -s "http://localhost:$port/health" > /dev/null 2>&1; then
            echo "✅ $service is ready"
            return 0
        fi
        
        echo "⏳ Waiting for $service (attempt $attempt/$max_attempts)..."
        sleep 2
        attempt=$((attempt + 1))
    done
    
    echo "❌ $service failed to start"
    docker-compose logs $service
    return 1
}

# Check backend API
check_service "Backend API" 3001

# Check stats service
check_service "Stats Service" 8001

# Check news service  
check_service "News Service" 8002

# Check ML engine
check_service "ML Engine" 8003

# Start frontend and gateway
echo "🎨 Starting frontend and gateway..."
docker-compose up -d frontend gateway

# Wait for gateway
check_service "Gateway" 80

echo ""
echo "🎉 FF25 Fantasy Football Assistant is now running!"
echo ""
echo "🎯 Access your unified FF25 interface:"
echo ""
echo "   🏠 Main Dashboard: http://localhost"
echo "   ⚡ Fantasy App:    http://localhost/app"
echo "   📊 API Endpoints:  http://localhost/api"
echo "   🤖 ML Engine:      http://localhost/ml"
echo "   📊 Stats Service:  http://localhost/stats"
echo "   📰 News Service:   http://localhost/news"
echo ""
echo "   Legacy direct access (if needed):"
echo "   Backend API:   http://localhost:3001"
echo "   Stats Service: http://localhost:8001"
echo "   News Service:  http://localhost:8002"
echo "   ML Engine:     http://localhost:8003"
echo ""
echo "📊 Service Status:"
docker-compose ps

echo ""
echo "📋 Next Steps:"
echo "1. 🏠 Open http://localhost in your browser"
echo "2. 🔄 Click 'Sync ESPN Data' to load your league"
echo "3. ⚡ Click 'Generate Lineup' for ML-powered recommendations"
echo "4. 🤖 Train ML models for better predictions"
echo "5. 📰 Update news for latest player information"
echo ""
echo "🔧 Useful Commands:"
echo "   View logs:     docker-compose logs [service-name]"
echo "   Stop services: docker-compose down"
echo "   Restart:       docker-compose restart [service-name]"
echo ""
echo "❓ Need help? Check the README.md or visit the troubleshooting section"