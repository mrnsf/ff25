// FF25 Dashboard JavaScript

class FF25Dashboard {
    constructor() {
        this.services = ['app', 'ml', 'stats', 'news'];
        this.init();
    }

    init() {
        this.checkSystemStatus();
        this.loadSystemInfo();
        this.loadSelectedTeam();
        this.loadMLPerformance();
        this.setupEventListeners();
        
        // Check status every 30 seconds
        setInterval(() => this.checkSystemStatus(), 30000);
        
        // Update ML performance every 5 minutes
        setInterval(() => this.loadMLPerformance(), 300000);
    }

    setupEventListeners() {
        // Service status clicks
        document.querySelectorAll('.service-status').forEach(status => {
            status.addEventListener('click', (e) => {
                const service = e.target.dataset.service;
                this.checkServiceHealth(service);
            });
        });
    }

    async checkSystemStatus() {
        const systemStatus = document.getElementById('system-status');
        const statusDot = systemStatus.querySelector('.status-dot');
        
        try {
            // Check main health endpoint
            const response = await fetch('/health');
            const isHealthy = response.ok;
            
            statusDot.style.background = isHealthy ? 'var(--accent-success)' : 'var(--accent-danger)';
            
            // Check individual services
            await this.checkAllServices();
            
        } catch (error) {
            console.error('System status check failed:', error);
            statusDot.style.background = 'var(--accent-danger)';
        }
    }

    async checkAllServices() {
        const serviceChecks = {
            app: '/api/health',
            ml: '/ml/health',
            stats: '/stats/health',
            news: '/news/health'
        };

        for (const [service, endpoint] of Object.entries(serviceChecks)) {
            await this.updateServiceStatus(service, endpoint);
        }
    }

    async updateServiceStatus(service, endpoint) {
        const statusElement = document.querySelector(`[data-service="${service}"]`);
        if (!statusElement) return;

        try {
            statusElement.className = 'service-status loading';
            
            const response = await fetch(endpoint, { 
                method: 'GET',
                timeout: 5000 
            });
            
            const isHealthy = response.ok;
            statusElement.className = `service-status ${isHealthy ? 'healthy' : 'error'}`;
            
        } catch (error) {
            console.warn(`Service ${service} health check failed:`, error);
            statusElement.className = 'service-status error';
        }
    }

    async loadSystemInfo() {
        try {
            // Get current week from API
            const response = await fetch('/api/health');
            if (response.ok) {
                const data = await response.json();
                // Update system info if available in response
                this.updateSystemInfo(data);
            }
        } catch (error) {
            console.warn('Failed to load system info:', error);
        }
    }

    updateSystemInfo(data) {
        // Update current week (calculate based on current date)
        const currentWeek = this.calculateCurrentWeek();
        document.getElementById('current-week').textContent = currentWeek;
    }

    async loadSelectedTeam() {
        try {
            const response = await fetch('/api/teams/selected/default_user?leagueId=1000540&season=2025');
            if (response.ok) {
                const data = await response.json();
                
                if (data.success && data.data) {
                    const team = data.data;
                    document.getElementById('selected-team-name').textContent = team.team_name;
                    document.getElementById('team-id').textContent = team.team_id;
                } else {
                    document.getElementById('selected-team-name').textContent = 'No team selected';
                    document.getElementById('team-id').textContent = '--';
                }
            }
        } catch (error) {
            console.warn('Failed to load selected team:', error);
        }
    }

    async loadMLPerformance() {
        try {
            const response = await fetch('/api/teams/accuracy/2025');
            if (response.ok) {
                const data = await response.json();
                
                if (data.success && data.data.overall.length > 0) {
                    const latest = data.data.overall[0];
                    
                    document.getElementById('decision-accuracy').textContent = 
                        latest.decision_accuracy_pct ? `${latest.decision_accuracy_pct}%` : '--';
                    
                    document.getElementById('points-accuracy').textContent = 
                        latest.mean_absolute_error ? `${latest.mean_absolute_error} pts` : '--';
                    
                    document.getElementById('model-confidence').textContent = 
                        latest.avg_confidence ? `${(latest.avg_confidence * 100).toFixed(0)}%` : '--';
                    
                    document.getElementById('total-predictions').textContent = 
                        latest.total_predictions || '--';
                } else {
                    // No data yet
                    document.getElementById('decision-accuracy').textContent = '--';
                    document.getElementById('points-accuracy').textContent = '--';
                    document.getElementById('model-confidence').textContent = '--';
                    document.getElementById('total-predictions').textContent = '0';
                }
            }
        } catch (error) {
            console.warn('Failed to load ML performance:', error);
        }
    }

    calculateCurrentWeek() {
        // NFL season typically starts first week of September
        const seasonStart = new Date('2025-09-04'); // Approximate
        const now = new Date();
        const diffTime = now - seasonStart;
        const diffWeeks = Math.ceil(diffTime / (1000 * 60 * 60 * 24 * 7));
        
        if (diffWeeks < 1) return 'Preseason';
        if (diffWeeks > 18) return 'Postseason';
        return diffWeeks;
    }

    showLoading(message = 'Processing...') {
        const overlay = document.getElementById('loading-overlay');
        const messageEl = document.getElementById('loading-message');
        
        messageEl.textContent = message;
        overlay.classList.remove('hidden');
    }

    hideLoading() {
        const overlay = document.getElementById('loading-overlay');
        overlay.classList.add('hidden');
    }

    showNotification(message, type = 'info', duration = 5000) {
        const container = document.getElementById('notifications');
        const notification = document.createElement('div');
        
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <span>${message}</span>
                <button onclick="this.parentElement.parentElement.remove()" 
                        style="background: none; border: none; color: var(--text-secondary); cursor: pointer; font-size: 1.2rem;">×</button>
            </div>
        `;
        
        container.appendChild(notification);
        
        // Auto remove after duration
        setTimeout(() => {
            if (notification.parentElement) {
                notification.remove();
            }
        }, duration);
    }

    async makeRequest(url, options = {}) {
        try {
            const response = await fetch(url, {
                headers: {
                    'Content-Type': 'application/json',
                    ...options.headers
                },
                ...options
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Request failed:', error);
            throw error;
        }
    }
}

// Global functions for button actions
async function syncESPNData() {
    const dashboard = window.ff25Dashboard;
    
    try {
        dashboard.showLoading('Syncing ESPN data...');
        
        const result = await dashboard.makeRequest('/api/espn/sync', {
            method: 'POST',
            body: JSON.stringify({
                leagueId: 1000540,
                season: 2025,
                forceRefresh: true
            })
        });
        
        dashboard.hideLoading();
        
        if (result.success) {
            dashboard.showNotification('ESPN data synced successfully!', 'success');
        } else {
            dashboard.showNotification('ESPN sync failed: ' + result.error, 'error');
        }
        
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('ESPN sync failed: ' + error.message, 'error');
    }
}

async function generateLineup() {
    const dashboard = window.ff25Dashboard;
    
    try {
        dashboard.showLoading('Generating optimal lineup...');
        
        const currentWeek = dashboard.calculateCurrentWeek();
        
        const result = await dashboard.makeRequest('/api/lineup/recommend', {
            method: 'POST',
            body: JSON.stringify({
                teamId: 1,
                season: 2025,
                week: currentWeek,
                newsWeight: 0.2,
                riskTolerance: 'medium'
            })
        });
        
        dashboard.hideLoading();
        
        if (result.success) {
            dashboard.showNotification('Lineup generated successfully!', 'success');
            // Could open lineup view here
            window.open('/app', '_blank');
        } else {
            dashboard.showNotification('Lineup generation failed: ' + result.error, 'error');
        }
        
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('Lineup generation failed: ' + error.message, 'error');
    }
}

async function trainModels() {
    const dashboard = window.ff25Dashboard;
    
    try {
        dashboard.showLoading('Training ML models... This may take a few minutes.');
        
        const result = await dashboard.makeRequest('/ml/train', {
            method: 'POST',
            body: JSON.stringify({
                seasons: [2023, 2024]
            })
        });
        
        dashboard.hideLoading();
        
        if (result.success) {
            dashboard.showNotification('Model training started in background!', 'success');
        } else {
            dashboard.showNotification('Model training failed: ' + result.error, 'error');
        }
        
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('Model training failed: ' + error.message, 'error');
    }
}

async function fetchNews() {
    const dashboard = window.ff25Dashboard;
    
    try {
        dashboard.showLoading('Fetching latest news...');
        
        // Get roster players first
        const roster = await dashboard.makeRequest('/api/espn/league/1000540/2025/roster/1');
        
        if (roster.success && roster.data.length > 0) {
            const playerIds = roster.data.map(p => p.playerPoolEntry.player.id);
            
            const result = await dashboard.makeRequest('/news/players/news/fetch', {
                method: 'POST',
                body: JSON.stringify({
                    player_ids: playerIds.slice(0, 10), // Limit to first 10 players
                    days: 7,
                    force_refresh: true
                })
            });
            
            dashboard.hideLoading();
            
            if (result.success) {
                dashboard.showNotification('News fetch started for your players!', 'success');
            } else {
                dashboard.showNotification('News fetch failed: ' + result.error, 'error');
            }
        } else {
            dashboard.hideLoading();
            dashboard.showNotification('Could not load roster for news fetch', 'warning');
        }
        
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('News fetch failed: ' + error.message, 'error');
    }
}

async function checkWaivers() {
    const dashboard = window.ff25Dashboard;
    
    try {
        dashboard.showLoading('Analyzing waiver wire...');
        
        const currentWeek = dashboard.calculateCurrentWeek();
        
        const result = await dashboard.makeRequest('/api/waivers/recommendations', {
            method: 'POST',
            body: JSON.stringify({
                teamId: 1,
                season: 2025,
                week: currentWeek,
                position: 'ALL',
                limit: 10
            })
        });
        
        dashboard.hideLoading();
        
        if (result.success) {
            dashboard.showNotification(`Found ${result.data.recommendations.length} waiver recommendations!`, 'success');
            // Could open waivers view here
            window.open('/app', '_blank');
        } else {
            dashboard.showNotification('Waiver analysis failed: ' + result.error, 'error');
        }
        
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('Waiver analysis failed: ' + error.message, 'error');
    }
}

async function showTeamSelector() {
    const dashboard = window.ff25Dashboard;
    const modal = document.getElementById('team-selector-modal');
    const teamsGrid = document.getElementById('teams-grid');
    const loading = document.getElementById('teams-loading');
    
    // Show modal
    modal.classList.remove('hidden');
    loading.classList.remove('hidden');
    teamsGrid.classList.add('hidden');
    
    try {
        const response = await dashboard.makeRequest('/api/teams/league/1000540/2025');
        
        if (response.success) {
            const teams = response.data;
            
            // Clear and populate teams grid
            teamsGrid.innerHTML = '';
            
            teams.forEach(team => {
                const teamCard = document.createElement('div');
                teamCard.className = `team-card ${team.user_selected ? 'selected' : ''}`;
                teamCard.onclick = () => selectTeam(team.id, team.name);
                
                teamCard.innerHTML = `
                    <h4>${team.name}</h4>
                    <p>Owner: ${team.primary_owner || 'Unknown'}</p>
                    ${team.user_selected ? '<p style="color: var(--accent-primary); font-weight: 600;">Currently Selected</p>' : ''}
                `;
                
                teamsGrid.appendChild(teamCard);
            });
            
            loading.classList.add('hidden');
            teamsGrid.classList.remove('hidden');
        } else {
            throw new Error(response.error || 'Failed to load teams');
        }
    } catch (error) {
        loading.textContent = 'Failed to load teams: ' + error.message;
        dashboard.showNotification('Failed to load teams: ' + error.message, 'error');
    }
}

function hideTeamSelector() {
    document.getElementById('team-selector-modal').classList.add('hidden');
}

async function selectTeam(teamId, teamName) {
    const dashboard = window.ff25Dashboard;
    
    try {
        dashboard.showLoading('Selecting team...');
        
        const result = await dashboard.makeRequest('/api/teams/select', {
            method: 'POST',
            body: JSON.stringify({
                userId: 'default_user',
                leagueId: 1000540,
                season: 2025,
                teamId: teamId
            })
        });
        
        dashboard.hideLoading();
        
        if (result.success) {
            dashboard.showNotification(`Team "${teamName}" selected successfully!`, 'success');
            
            // Update UI
            document.getElementById('selected-team-name').textContent = teamName;
            document.getElementById('team-id').textContent = teamId;
            
            // Hide modal
            hideTeamSelector();
        } else {
            dashboard.showNotification('Team selection failed: ' + result.error, 'error');
        }
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('Team selection failed: ' + error.message, 'error');
    }
}

async function recordResults() {
    const dashboard = window.ff25Dashboard;
    const modal = document.getElementById('results-modal');
    const weekSelect = document.getElementById('results-week');
    
    // Populate week options
    weekSelect.innerHTML = '';
    const currentWeek = dashboard.calculateCurrentWeek();
    
    for (let week = 1; week <= Math.min(currentWeek, 18); week++) {
        const option = document.createElement('option');
        option.value = week;
        option.textContent = `Week ${week}`;
        if (week === currentWeek - 1) option.selected = true; // Default to last week
        weekSelect.appendChild(option);
    }
    
    modal.classList.remove('hidden');
    
    // Load players for selected week
    await loadPlayersForResults();
}

async function loadPlayersForResults() {
    const dashboard = window.ff25Dashboard;
    const weekSelect = document.getElementById('results-week');
    const playersContainer = document.getElementById('results-players');
    const selectedWeek = weekSelect.value;
    
    try {
        // Get lineup decisions for the week
        const selectedTeam = document.getElementById('team-id').textContent;
        if (selectedTeam === '--') {
            dashboard.showNotification('Please select a team first', 'warning');
            return;
        }
        
        const response = await dashboard.makeRequest(`/api/lineup/${selectedTeam}/2025/${selectedWeek}`);
        
        if (response.success && response.data.length > 0) {
            playersContainer.innerHTML = '';
            
            response.data.forEach(decision => {
                const playerDiv = document.createElement('div');
                playerDiv.className = 'player-result';
                
                playerDiv.innerHTML = `
                    <div class="player-name">${decision.full_name} (${decision.position})</div>
                    <input type="number" 
                           placeholder="Actual Points" 
                           step="0.1" 
                           min="0"
                           data-player-id="${decision.player_id}"
                           class="actual-points">
                    <label>
                        <input type="checkbox" 
                               data-player-id="${decision.player_id}"
                               class="was-started"
                               ${decision.recommended_action === 'START' ? 'checked' : ''}>
                        Started
                    </label>
                `;
                
                playersContainer.appendChild(playerDiv);
            });
        } else {
            playersContainer.innerHTML = '<div class="loading-message">No lineup decisions found for this week</div>';
        }
    } catch (error) {
        playersContainer.innerHTML = '<div class="loading-message">Failed to load players</div>';
        console.error('Failed to load players for results:', error);
    }
}

function hideResultsModal() {
    document.getElementById('results-modal').classList.add('hidden');
}

async function submitResults() {
    const dashboard = window.ff25Dashboard;
    const weekSelect = document.getElementById('results-week');
    const selectedWeek = parseInt(weekSelect.value);
    
    // Collect results
    const results = [];
    const actualPointsInputs = document.querySelectorAll('.actual-points');
    const wasStartedInputs = document.querySelectorAll('.was-started');
    
    actualPointsInputs.forEach((input, index) => {
        const playerId = parseInt(input.dataset.playerId);
        const actualPoints = parseFloat(input.value) || 0;
        const wasStarted = wasStartedInputs[index].checked;
        
        if (actualPoints > 0 || wasStarted) {
            results.push({
                playerId,
                actualPoints,
                wasStarted
            });
        }
    });
    
    if (results.length === 0) {
        dashboard.showNotification('Please enter at least one result', 'warning');
        return;
    }
    
    try {
        dashboard.showLoading('Recording results...');
        
        const response = await dashboard.makeRequest('/api/teams/results/record', {
            method: 'POST',
            body: JSON.stringify({
                season: 2025,
                week: selectedWeek,
                results: results
            })
        });
        
        dashboard.hideLoading();
        
        if (response.success) {
            dashboard.showNotification(`Recorded ${results.length} results for Week ${selectedWeek}!`, 'success');
            hideResultsModal();
            
            // Refresh ML performance
            await dashboard.loadMLPerformance();
        } else {
            dashboard.showNotification('Failed to record results: ' + response.error, 'error');
        }
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('Failed to record results: ' + error.message, 'error');
    }
}

async function viewAccuracy() {
    const dashboard = window.ff25Dashboard;
    
    try {
        dashboard.showLoading('Loading accuracy data...');
        
        const response = await dashboard.makeRequest('/api/teams/accuracy/2025');
        
        dashboard.hideLoading();
        
        if (response.success) {
            const data = response.data;
            
            let accuracyText = 'ML Model Accuracy Report:\n\n';
            
            if (data.overall.length > 0) {
                data.overall.forEach(week => {
                    accuracyText += `Week ${week.week}:\n`;
                    accuracyText += `  Decision Accuracy: ${week.decision_accuracy_pct}%\n`;
                    accuracyText += `  Mean Absolute Error: ${week.mean_absolute_error} points\n`;
                    accuracyText += `  Total Predictions: ${week.total_predictions}\n\n`;
                });
                
                if (data.calibration.length > 0) {
                    accuracyText += 'Confidence Calibration:\n';
                    data.calibration.forEach(bucket => {
                        accuracyText += `  ${bucket.confidence_bucket}: ${bucket.accuracy_pct}% (${bucket.predictions} predictions)\n`;
                    });
                }
            } else {
                accuracyText += 'No accuracy data available yet.\nRecord some actual results to see model performance.';
            }
            
            alert(accuracyText);
        } else {
            dashboard.showNotification('Failed to load accuracy data: ' + response.error, 'error');
        }
    } catch (error) {
        dashboard.hideLoading();
        dashboard.showNotification('Failed to load accuracy data: ' + error.message, 'error');
    }
}

function showHelp() {
    const helpText = `
FF25 Fantasy Football Assistant Help:

🏈 Main App: Complete fantasy football management interface
🤖 ML Engine: Advanced machine learning for player predictions  
📊 Stats Engine: NFL statistics and matchup analysis
📰 News Engine: Real-time news analysis with local LLM

Team Management:
• Select your team from the league
• Track ML model accuracy over time
• Record actual results to improve predictions

Quick Actions:
• Sync ESPN Data: Updates your league information
• Generate Lineup: Creates optimal starting lineup using ML
• Update News: Fetches latest player news and analysis
• Check Waivers: Finds best available free agents
• Record Results: Input actual fantasy points for accuracy tracking
• View Accuracy: See detailed ML model performance metrics

For detailed help, visit the GitHub repository or check the API documentation.
    `;
    
    alert(helpText);
}

// Event listeners for results form
document.addEventListener('DOMContentLoaded', () => {
    window.ff25Dashboard = new FF25Dashboard();
    
    // Add event listener for week selection change
    const weekSelect = document.getElementById('results-week');
    if (weekSelect) {
        weekSelect.addEventListener('change', loadPlayersForResults);
    }
});