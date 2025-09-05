#!/bin/bash

# FF25 Maintenance Script
# Quick fixes for common production issues

set -e

echo "🔧 FF25 Maintenance Script"
echo "========================="

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

print_success() { echo -e "${GREEN}[SUCCESS]${NC} $1"; }
print_warning() { echo -e "${YELLOW}[WARNING]${NC} $1"; }
print_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Function to fix duplicate teams
fix_duplicate_teams() {
    echo "Fixing duplicate teams..."
    
    # Check current team count
    TEAM_COUNT=$(sqlite3 backend/data/ff25.db "SELECT COUNT(*) FROM teams;")
    echo "Current team count: $TEAM_COUNT"
    
    if [ "$TEAM_COUNT" -gt 12 ]; then
        print_warning "Found $TEAM_COUNT teams, should be 12. Cleaning up..."
        
        # Remove duplicate teams
        sqlite3 backend/data/ff25.db "DELETE FROM teams WHERE espn_team_id IS NULL OR espn_team_id = '';"
        
        # Check again
        NEW_COUNT=$(sqlite3 backend/data/ff25.db "SELECT COUNT(*) FROM teams;")
        
        if [ "$NEW_COUNT" -eq 12 ]; then
            print_success "Teams fixed! Now showing $NEW_COUNT teams."
        else
            print_error "Still showing $NEW_COUNT teams. Manual intervention needed."
        fi
    else
        print_success "Team count is correct: $TEAM_COUNT teams"
    fi
}

# Function to sync ESPN data
sync_espn_data() {
    echo "Syncing ESPN data..."
    
    if [ -f "backend/comprehensive-espn-sync.cjs" ]; then
        cd backend
        if node comprehensive-espn-sync.cjs; then
            print_success "ESPN data sync completed"
        else
            print_error "ESPN data sync failed"
        fi
        cd ..
    else
        print_error "ESPN sync script not found"
    fi
}

# Function to check service health
check_health() {
    echo "Checking service health..."
    
    # Check backend
    if curl -f http://localhost:3001/api/health &> /dev/null; then
        print_success "Backend: Healthy"
    else
        print_error "Backend: Not responding"
    fi
    
    # Check frontend
    if curl -f http://localhost:3002 &> /dev/null; then
        print_success "Frontend: Healthy"
    else
        print_error "Frontend: Not responding"
    fi
    
    # Check ML service (optional)
    if curl -f http://localhost:8000/health &> /dev/null; then
        print_success "ML Engine: Healthy"
    else
        print_warning "ML Engine: Not responding (optional service)"
    fi
    
    # Check news service (optional)
    if curl -f http://localhost:8001/health &> /dev/null; then
        print_success "News Service: Healthy"
    else
        print_warning "News Service: Not responding (optional service)"
    fi
}

# Function to show database stats
show_stats() {
    echo "Database Statistics:"
    echo "==================="
    
    TEAMS=$(sqlite3 backend/data/ff25.db "SELECT COUNT(*) FROM teams;")
    PLAYERS=$(sqlite3 backend/data/ff25.db "SELECT COUNT(*) FROM players;")
    ROSTERS=$(sqlite3 backend/data/ff25.db "SELECT COUNT(*) FROM rosters;")
    FREE_AGENTS=$(sqlite3 backend/data/ff25.db "SELECT COUNT(*) FROM free_agents;")
    
    echo "Teams: $TEAMS"
    echo "Players: $PLAYERS"
    echo "Roster Entries: $ROSTERS"
    echo "Free Agents: $FREE_AGENTS"
    echo ""
}

# Function to restart services
restart_services() {
    echo "Restarting services..."
    
    if [ -f "docker-compose.prod.yml" ]; then
        docker-compose -f docker-compose.prod.yml restart
        print_success "Production services restarted"
    elif [ -f "docker-compose.yml" ]; then
        docker-compose restart
        print_success "Development services restarted"
    else
        print_warning "No docker-compose file found. Restart manually."
    fi
}

# Main menu
case "${1:-menu}" in
    "teams")
        fix_duplicate_teams
        ;;
    "sync")
        sync_espn_data
        ;;
    "health")
        check_health
        ;;
    "stats")
        show_stats
        ;;
    "restart")
        restart_services
        ;;
    "all")
        show_stats
        check_health
        fix_duplicate_teams
        sync_espn_data
        ;;
    "menu"|*)
        echo "FF25 Maintenance Options:"
        echo "========================"
        echo "./maintenance.sh teams    - Fix duplicate teams issue"
        echo "./maintenance.sh sync     - Sync ESPN data"
        echo "./maintenance.sh health   - Check service health"
        echo "./maintenance.sh stats    - Show database statistics"
        echo "./maintenance.sh restart  - Restart all services"
        echo "./maintenance.sh all      - Run all maintenance tasks"
        echo ""
        echo "Current Status:"
        show_stats
        check_health
        ;;
esac

echo "Maintenance complete! 🏈"