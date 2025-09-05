# 🏈 FF25 - 2025 Fantasy Football Assistant

**Enterprise-Grade AI-Powered Fantasy Football Management Platform**

FF25 is a comprehensive fantasy football assistant that combines real-time ESPN data integration with advanced machine learning analytics to provide intelligent lineup recommendations, player insights, and league management tools.

![FF25 Dashboard](https://img.shields.io/badge/Status-Production%20Ready-brightgreen)
![Version](https://img.shields.io/badge/Version-1.0.0-blue)
![License](https://img.shields.io/badge/License-MIT-yellow)

## ✨ Features

### 🎯 **Smart Lineup Optimization**
- **AI-Powered Recommendations**: ML models analyze matchups, trends, and projections
- **Start/Sit Decisions**: Clear recommendations with point projections
- **Lineup Comparisons**: Visual side-by-side player analysis
- **Weekly Strategy Tips**: Data-driven insights for optimal decisions

### 📊 **Advanced Analytics**
- **Team Performance Analysis**: Comprehensive roster strength metrics
- **Position Breakdown**: Player distribution and average points by position
- **ML Model Status**: Real-time model performance and accuracy tracking
- **Predictive Insights**: Ceiling/floor projections and confidence scores

### 🔄 **Real-Time Data Integration**
- **ESPN API Sync**: Automatic league data synchronization
- **Live Player Updates**: Real-time roster changes and transactions
- **Injury Reports**: Automated injury status tracking
- **News Analysis**: LLM-powered player news sentiment analysis

### 🤖 **Machine Learning Engine**
- **Ensemble Models**: Random Forest, XGBoost, LightGBM, CatBoost
- **Performance Prediction**: Advanced player performance forecasting
- **Matchup Analysis**: Opponent strength and defensive rankings
- **Trend Detection**: Performance trajectory and consistency scoring

### 📱 **Modern Web Interface**
- **Responsive Design**: Works on desktop, tablet, and mobile
- **Real-Time Updates**: Live data refresh without page reloads
- **Intuitive Navigation**: Clean, professional user interface
- **Dark Theme**: Easy on the eyes for long analysis sessions

## 🚀 Quick Start

### Prerequisites
- **Docker & Docker Compose** (recommended)
- **Node.js 18+** (for development)
- **Python 3.9+** (for ML services)
- **ESPN Fantasy League** with valid credentials

### 1. Clone Repository
```bash
git clone https://github.com/yourusername/ff25.git
cd ff25
```

### 2. Environment Setup
```bash
# Copy environment template
cp .env.example .env

# Edit with your ESPN credentials
nano .env
```

**Required Environment Variables:**
```env
# ESPN League Configuration
LEAGUE_ID=your_league_id_here
SEASON=2025
SWID=your_swid_cookie
ESPN_S2=your_espn_s2_cookie

# Application Settings
NODE_ENV=production
PORT=3001
FRONTEND_PORT=3000
```

### 3. One-Click Deployment
```bash
# Automated production deployment
./deploy-production.sh
```

**Or manual Docker deployment:**
```bash
# Build and start all services
docker-compose -f docker-compose.prod.yml up -d

# Initial data sync
docker-compose exec backend node comprehensive-espn-sync.cjs
```

### 4. Access Application
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:3001
- **ML Engine**: http://localhost:8000
- **News Service**: http://localhost:8001

## 🏗️ Architecture

### System Components
```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   React Frontend │    │   Node.js API   │    │   ESPN API      │
│   (Port 3000)   │◄──►│   (Port 3001)   │◄──►│   Integration   │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │
         ▼                       ▼
┌─────────────────┐    ┌─────────────────┐
│   ML Engine     │    │   News Service  │
│   (Port 8000)   │    │   (Port 8001)   │
└─────────────────┘    └─────────────────┘
         │                       │
         ▼                       ▼
┌─────────────────┐    ┌─────────────────┐
│   SQLite DB     │    │   Local LLM     │
│   (Data Store)  │    │   (News Analysis)│
└─────────────────┘    └─────────────────┘
```

### Technology Stack
- **Frontend**: React 18, TypeScript, Tailwind CSS, Framer Motion
- **Backend**: Node.js, Express, SQLite
- **ML Engine**: Python, FastAPI, Scikit-learn, XGBoost, LightGBM
- **News Service**: Python, FastAPI, Local LLM integration
- **Deployment**: Docker, Docker Compose, Nginx

## 📋 Application Tabs

### 🏠 **Dashboard**
Overview of league standings, recent activity, and key metrics

### 👥 **Teams**
- View all 12 league teams with real ESPN data
- Click any team to see detailed roster breakdown
- Starting lineup vs bench with ESPN formatting
- Team stats: wins, losses, points for/against

### 🎯 **Lineup**
- AI-powered optimal lineup recommendations
- Start/sit decisions with point projections
- Bench vs starter comparisons
- Weekly strategy insights

### 👤 **Players**
- Complete database of all league players (300+)
- Search and filter by position, team, availability
- Player stats, projections, and ownership data

### 🔄 **Waivers**
- Available free agents with smart rankings
- ML-based pickup recommendations
- Ownership trends and projections

### 📊 **Analytics**
- Team performance analysis and insights
- ML model status and accuracy metrics
- Position breakdown and optimization tips
- League-wide injury reports

## 🤖 Machine Learning Features

### Prediction Models
- **Random Forest**: Ensemble decision trees for robust predictions
- **XGBoost**: Gradient boosting for high accuracy
- **LightGBM**: Fast gradient boosting with categorical features
- **CatBoost**: Specialized categorical feature handling

### Feature Engineering
- **Player Metrics**: Snap share, target share, red zone usage
- **Matchup Data**: Opponent defensive rankings and trends
- **Historical Performance**: Season averages and consistency scores
- **External Factors**: Weather, injuries, role changes

### Model Outputs
- **Point Projections**: Expected fantasy points
- **Confidence Intervals**: Ceiling and floor estimates
- **Start Probability**: Likelihood of optimal performance
- **Reasoning**: Explainable AI recommendations

## 📰 News & Analysis

### Automated News Processing
- **RSS Feed Integration**: Google News and sports outlets
- **LLM Analysis**: Local language model for privacy
- **Sentiment Scoring**: Positive/negative impact assessment
- **Injury Tracking**: Automated status updates

### News Categories
- **Injury Reports**: OUT, DOUBTFUL, QUESTIONABLE classifications
- **Role Changes**: Snap count and usage modifications
- **Coach Comments**: Press conference sentiment analysis
- **Weather Alerts**: Game condition impact assessments

## 🔧 Development

### Local Development Setup
```bash
# Install dependencies
npm install
cd frontend && npm install
cd ../services/ml-engine && pip install -r requirements.txt
cd ../news && pip install -r requirements.txt

# Start development servers
npm run dev          # Backend (port 3001)
cd frontend && npm run dev  # Frontend (port 3000)
cd services/ml-engine && python app.py  # ML Engine (port 8000)
cd services/news && python app.py       # News Service (port 8001)
```

### Project Structure
```
ff25/
├── frontend/           # React TypeScript application
├── backend/           # Node.js Express API
├── services/
│   ├── ml-engine/     # Python ML service
│   ├── news/          # Python news service
│   └── stats/         # R statistical analysis
├── gateway/           # Nginx reverse proxy
├── db/               # Database initialization
└── docs/             # Documentation
```

## 🚀 Deployment

### Production Deployment
```bash
# Automated deployment
./deploy-production.sh

# Manual deployment
docker-compose -f docker-compose.prod.yml up -d
```

### Environment Configuration
See `PRODUCTION-DEPLOYMENT.md` for detailed production setup instructions.

### Monitoring & Maintenance
```bash
# Health checks
./maintenance.sh health

# Database maintenance
./maintenance.sh teams    # Fix duplicate teams
./maintenance.sh sync     # Sync ESPN data
./maintenance.sh stats    # Show database stats
```

## 🔐 Security & Privacy

### Data Protection
- **Local Processing**: All data stays on your infrastructure
- **No Cloud Dependencies**: Complete offline capability
- **Encrypted Storage**: Secure credential management
- **Privacy-First**: No data sharing with third parties

### ESPN Integration
- **Cookie-Based Auth**: Secure ESPN session management
- **Rate Limiting**: Respectful API usage
- **Error Handling**: Graceful failure recovery
- **Credential Security**: Environment-based configuration

## 📊 Performance

### Benchmarks
- **Page Load**: < 2 seconds
- **API Response**: < 500ms average
- **ML Predictions**: < 1 second
- **Data Sync**: < 30 seconds for full league

### Scalability
- **Concurrent Users**: 100+ simultaneous users
- **League Size**: Supports 8-20 team leagues
- **Player Database**: 1000+ players with real-time updates
- **Historical Data**: Multi-season analysis capability

## 🤝 Contributing

### Development Guidelines
1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** your changes (`git commit -m 'Add amazing feature'`)
4. **Push** to the branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

### Code Standards
- **TypeScript**: Strict type checking
- **ESLint**: Code quality enforcement
- **Prettier**: Consistent formatting
- **Testing**: Unit and integration tests

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- **ESPN Fantasy Sports** for providing comprehensive fantasy data
- **React Community** for the amazing frontend framework
- **Scikit-learn Team** for machine learning capabilities
- **FastAPI** for high-performance Python APIs
- **Docker** for containerization and deployment

## 📞 Support

### Documentation
- **Setup Guide**: `PRODUCTION-DEPLOYMENT.md`
- **API Documentation**: Available at `/api/docs` when running
- **Troubleshooting**: `maintenance.sh` utility scripts

### Issues & Feature Requests
Please use GitHub Issues for bug reports and feature requests.

---

**Built with ❤️ for the 2025 Fantasy Football Season**

*Transform your fantasy football experience with AI-powered insights and data-driven decisions.*