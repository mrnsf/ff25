#!/bin/bash

# FF25 Production Deployment Script
# This script sets up and deploys the FF25 Fantasy Football application in production

set -e  # Exit on any error

echo "🏈 FF25 Production Deployment Starting..."
echo "=========================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    print_error "Docker is not installed. Please install Docker first."
    exit 1
fi

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    print_error "Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

print_success "Docker and Docker Compose are installed"

# Check if .env file exists
if [ ! -f ".env" ]; then
    print_warning ".env file not found. Creating from template..."
    if [ -f ".env.example" ]; then
        cp .env.example .env
        print_warning "Please edit .env file with your ESPN credentials before continuing."
        print_warning "Required: LEAGUE_ID, SWID, ESPN_S2"
        read -p "Press Enter after updating .env file..."
    else
        print_error ".env.example not found. Please create .env file manually."
        exit 1
    fi
fi

print_success ".env file found"

# Validate required environment variables
print_status "Validating environment variables..."
source .env

if [ -z "$LEAGUE_ID" ] || [ -z "$SWID" ] || [ -z "$ESPN_S2" ]; then
    print_error "Missing required environment variables: LEAGUE_ID, SWID, ESPN_S2"
    exit 1
fi

print_success "Environment variables validated"

# Stop any existing containers
print_status "Stopping existing containers..."
docker-compose -f docker-compose.prod.yml down --remove-orphans

# Build all services
print_status "Building Docker images..."
docker-compose -f docker-compose.prod.yml build --no-cache

print_success "Docker images built successfully"

# Start services
print_status "Starting production services..."
docker-compose -f docker-compose.prod.yml up -d

# Wait for services to be ready
print_status "Waiting for services to start..."
sleep 30

# Check service health
print_status "Checking service health..."

# Check backend health
if curl -f http://localhost:3001/api/health &> /dev/null; then
    print_success "Backend service is healthy"
else
    print_error "Backend service is not responding"
    docker-compose -f docker-compose.prod.yml logs backend
    exit 1
fi

# Check ML engine health
if curl -f http://localhost:8000/health &> /dev/null; then
    print_success "ML Engine service is healthy"
else
    print_warning "ML Engine service is not responding (this is optional)"
fi

# Check news service health
if curl -f http://localhost:8001/health &> /dev/null; then
    print_success "News service is healthy"
else
    print_warning "News service is not responding (this is optional)"
fi

# Check frontend
if curl -f http://localhost:3000 &> /dev/null; then
    print_success "Frontend is accessible"
else
    print_error "Frontend is not accessible"
    docker-compose -f docker-compose.prod.yml logs frontend
    exit 1
fi

# Run initial ESPN data sync
print_status "Running initial ESPN data sync..."
if docker-compose -f docker-compose.prod.yml exec -T backend node comprehensive-espn-sync.cjs; then
    print_success "ESPN data sync completed"
else
    print_warning "ESPN data sync failed - you may need to run it manually"
fi

# Clean up duplicate teams if any
print_status "Cleaning up duplicate teams..."
docker-compose -f docker-compose.prod.yml exec -T backend sqlite3 data/ff25.db "DELETE FROM teams WHERE espn_team_id IS NULL OR espn_team_id = '';"

# Show final status
echo ""
echo "🎉 FF25 Production Deployment Complete!"
echo "======================================="
echo ""
print_success "Frontend: http://localhost:3000"
print_success "Backend API: http://localhost:3001"
print_success "ML Engine: http://localhost:8000 (if available)"
print_success "News Service: http://localhost:8001 (if available)"
echo ""
print_status "To view logs: docker-compose -f docker-compose.prod.yml logs -f"
print_status "To stop: docker-compose -f docker-compose.prod.yml down"
print_status "To restart: docker-compose -f docker-compose.prod.yml restart"
echo ""

# Show running containers
print_status "Running containers:"
docker-compose -f docker-compose.prod.yml ps

echo ""
print_success "Your FF25 Fantasy Football app is now running in production! 🏈"
echo ""
print_status "Next steps:"
echo "1. Set up SSL certificates for HTTPS (optional)"
echo "2. Configure domain name and DNS (optional)"
echo "3. Set up monitoring and alerts (optional)"
echo "4. Schedule regular ESPN data syncs (recommended)"
echo ""
print_status "For troubleshooting, see PRODUCTION-DEPLOYMENT.md"