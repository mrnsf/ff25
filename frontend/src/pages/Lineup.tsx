import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  UserIcon,
  LightBulbIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ChartBarIcon,
} from '@heroicons/react/24/outline'
import { useStore } from '../store/useStore'
import LoadingSpinner from '../components/LoadingSpinner'
import toast from 'react-hot-toast'

const Lineup: React.FC = () => {
  const { selectedTeam } = useStore()
  const [selectedWeek, setSelectedWeek] = useState(1)
  const [optimizeFor, setOptimizeFor] = useState<'points' | 'ceiling' | 'floor'>('points')

  // Fetch team roster
  const { data: roster = [], isLoading: rosterLoading } = useQuery({
    queryKey: ['team-roster', selectedTeam?.id],
    queryFn: async () => {
      if (!selectedTeam?.id) return []
      const response = await fetch(`/api/teams/${selectedTeam.id}/roster`)
      if (!response.ok) throw new Error('Failed to fetch roster')
      return response.json()
    },
    enabled: !!selectedTeam?.id,
  })

  // Fetch free agents for recommendations
  const { data: freeAgents = [] } = useQuery({
    queryKey: ['free-agents-recommendations'],
    queryFn: async () => {
      const response = await fetch('/api/free-agents?limit=50')
      if (!response.ok) return []
      return response.json()
    },
  })

  // Fetch ML-powered lineup recommendations
  const { data: mlRecommendations, isLoading: mlLoading, refetch: refetchML } = useQuery({
    queryKey: ['ml-lineup-recommendations', selectedTeam?.id, selectedWeek, optimizeFor],
    queryFn: async () => {
      if (!selectedTeam?.id || roster.length === 0) return null
      
      const playerFeatures = roster.map(player => ({
        player_id: player.id,
        position: player.position,
        team: player.proTeam || 'UNK',
        opponent: 'TBD', // Would need matchup data
        home_game: true, // Would need schedule data
        projected_points: player.projectedPoints || 0,
        season_avg_points: player.actualPoints || 0,
        games_played: 1,
        consistency_score: 0.8
      }))
      
      const requestBody = {
        team_id: selectedTeam.id,
        week: selectedWeek,
        players: playerFeatures,
        settings: { optimize_for: optimizeFor }
      }
      
      const response = await fetch('/api/ml/lineup/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      })
      
      if (!response.ok) {
        console.warn('ML service unavailable, using fallback recommendations')
        return null
      }
      
      return response.json()
    },
    enabled: !!selectedTeam?.id && roster.length > 0,
    retry: false
  })

  // Fetch player news for injury/status updates
  const { data: playerNews = {} } = useQuery({
    queryKey: ['player-news', roster.map(p => p.id)],
    queryFn: async () => {
      if (roster.length === 0) return {}
      
      const newsPromises = roster.slice(0, 10).map(async (player) => {
        try {
          const response = await fetch(`/api/news/player/${player.id}?days=3`)
          if (!response.ok) return { [player.id]: [] }
          const news = await response.json()
          return { [player.id]: news }
        } catch {
          return { [player.id]: [] }
        }
      })
      
      const newsResults = await Promise.all(newsPromises)
      return newsResults.reduce((acc, curr) => ({ ...acc, ...curr }), {})
    },
    enabled: roster.length > 0,
    retry: false
  })

  const getPositionColor = (position: string) => {
    switch (position) {
      case 'QB':
        return 'bg-red-900/50 text-red-300 border-red-500'
      case 'RB':
        return 'bg-green-900/50 text-green-300 border-green-500'
      case 'WR':
        return 'bg-blue-900/50 text-blue-300 border-blue-500'
      case 'TE':
        return 'bg-purple-900/50 text-purple-300 border-purple-500'
      case 'K':
        return 'bg-yellow-900/50 text-yellow-300 border-yellow-500'
      case 'D/ST':
        return 'bg-gray-900/50 text-gray-300 border-gray-500'
      default:
        return 'bg-slate-900/50 text-slate-300 border-slate-500'
    }
  }

  const getRecommendations = () => {
    if (!roster.length || !freeAgents.length) return []
    
    const recommendations: any[] = []
    
    // Find weak positions in roster
    const positionGroups = roster.reduce((acc: any, player: any) => {
      if (!acc[player.position]) acc[player.position] = []
      acc[player.position].push(player)
      return acc
    }, {})
    
    // Check each position for upgrade opportunities
    Object.entries(positionGroups).forEach(([position, players]: [string, any]) => {
      const weakestPlayer = players.sort((a: any, b: any) => 
        (a.projectedPoints || 0) - (b.projectedPoints || 0)
      )[0]
      
      const betterFreeAgents = freeAgents
        .filter((fa: any) => fa.position === position)
        .filter((fa: any) => (fa.projectedPoints || 0) > (weakestPlayer.projectedPoints || 0))
        .sort((a: any, b: any) => (b.projectedPoints || 0) - (a.projectedPoints || 0))
        .slice(0, 3)
      
      if (betterFreeAgents.length > 0) {
        recommendations.push({
          type: 'upgrade',
          position,
          currentPlayer: weakestPlayer,
          recommendations: betterFreeAgents,
          impact: betterFreeAgents[0].projectedPoints - weakestPlayer.projectedPoints
        })
      }
    })
    
    return recommendations.sort((a, b) => b.impact - a.impact).slice(0, 5)
  }

  const recommendations = getRecommendations()

  if (!selectedTeam) {
    return (
      <div className="card text-center py-12">
        <UserIcon className="w-16 h-16 text-slate-400 mx-auto mb-4" />
        <h3 className="text-xl font-semibold text-white mb-2">No Team Selected</h3>
        <p className="text-slate-400 mb-6">
          Please select a team from the Teams page to view lineup recommendations
        </p>
        <button
          onClick={() => window.location.href = '/teams'}
          className="btn-primary"
        >
          Go to Teams
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white">Lineup Optimizer</h1>
          <p className="text-slate-400 mt-2">
            AI-powered recommendations for {selectedTeam.name}
          </p>
        </div>
        <div className="flex items-center space-x-4">
          <select
            value={selectedWeek}
            onChange={(e) => setSelectedWeek(Number(e.target.value))}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            aria-label="Select week"
          >
            {Array.from({ length: 17 }, (_, i) => i + 1).map(week => (
              <option key={week} value={week}>Week {week}</option>
            ))}
          </select>
          <select
            value={optimizeFor}
            onChange={(e) => setOptimizeFor(e.target.value as 'points' | 'ceiling' | 'floor')}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            aria-label="Optimize for"
          >
            <option value="points">Max Points</option>
            <option value="ceiling">High Ceiling</option>
            <option value="floor">Safe Floor</option>
          </select>
        </div>
      </div>

      {/* Current Lineup */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-semibold text-white">Current Roster</h3>
          <div className="flex items-center space-x-2">
            <ChartBarIcon className="w-5 h-5 text-slate-400" />
            <span className="text-sm text-slate-400">
              {roster.reduce((sum: number, p: any) => sum + (p.projectedPoints || 0), 0).toFixed(1)} projected pts
            </span>
          </div>
        </div>

        {rosterLoading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner />
          </div>
        ) : roster.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {roster.map((player: any, index: number) => (
              <motion.div
                key={player.id || index}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
                className="flex items-center space-x-3 p-3 bg-slate-800 rounded-lg"
              >
                <div className={`px-2 py-1 rounded text-xs font-medium border ${getPositionColor(player.position)}`}>
                  {player.position}
                </div>
                <div className="flex-1">
                  <p className="font-medium text-white text-sm">{player.name}</p>
                  <p className="text-xs text-slate-400">{player.proTeam}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-white">
                    {player.projectedPoints?.toFixed(1) || '0.0'}
                  </p>
                  <p className="text-xs text-slate-400">pts</p>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          <p className="text-slate-400 text-center py-8">No roster data available</p>
        )}
      </div>

      {/* ML-Powered Lineup Optimization */}
      {mlRecommendations && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2">
              <ChartBarIcon className="w-6 h-6 text-emerald-500" />
              <h3 className="text-xl font-semibold text-white">ML Lineup Optimization</h3>
            </div>
            <div className="flex items-center space-x-2">
              <span className="text-sm text-emerald-400 bg-emerald-900/30 px-2 py-1 rounded">
                {mlRecommendations.total_projected_points?.toFixed(1)} pts projected
              </span>
              <button
                 onClick={() => refetchML()}
                 className="p-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 transition-colors"
                 aria-label="Refresh ML recommendations"
               >
                <ArrowPathIcon className="w-4 h-4 text-white" />
              </button>
            </div>
          </div>

          {/* Optimal Lineup */}
          <div className="mb-6">
            <h4 className="text-lg font-medium text-white mb-3">Recommended Starting Lineup</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {Object.entries(mlRecommendations.lineup || {}).map(([position, playerId]) => {
                const player = roster.find(p => p.id === playerId)
                if (!player) return null
                
                return (
                  <div key={position} className="p-3 bg-emerald-900/20 border border-emerald-800/50 rounded-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <div className={`px-2 py-1 rounded text-xs font-medium ${getPositionColor(position)}`}>
                          {position}
                        </div>
                        <div>
                          <p className="font-medium text-white text-sm">{player.name}</p>
                          <p className="text-xs text-slate-400">{player.proTeam}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium text-emerald-400">
                          {player.projectedPoints?.toFixed(1)} pts
                        </p>
                        {playerNews[player.id]?.length > 0 && (
                          <ExclamationTriangleIcon className="w-3 h-3 text-yellow-500 ml-auto" />
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* ML Insights */}
          {mlRecommendations.reasoning && (
            <div className="mb-4">
              <h4 className="text-lg font-medium text-white mb-3">AI Insights</h4>
              <div className="space-y-2">
                {Object.entries(mlRecommendations.reasoning).map(([position, reasons]) => (
                  <div key={position} className="p-3 bg-slate-800/50 rounded-lg">
                    <div className="flex items-center space-x-2 mb-2">
                      <div className={`px-2 py-1 rounded text-xs font-medium ${getPositionColor(position)}`}>
                        {position}
                      </div>
                      <span className="text-sm font-medium text-white">Recommendations</span>
                    </div>
                    <ul className="text-sm text-slate-300 space-y-1">
                      {(reasons as string[]).map((reason, idx) => (
                        <li key={idx} className="flex items-start space-x-2">
                          <span className="text-emerald-400 mt-1">•</span>
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Injury & News Alerts */}
      {Object.keys(playerNews).length > 0 && (
        <div className="card">
          <div className="flex items-center space-x-2 mb-4">
            <ExclamationTriangleIcon className="w-6 h-6 text-yellow-500" />
            <h3 className="text-xl font-semibold text-white">Player News & Alerts</h3>
          </div>
          <div className="space-y-3">
            {Object.entries(playerNews).map(([playerId, news]) => {
              const player = roster.find(p => p.id.toString() === playerId)
              if (!player || !news || (news as any[]).length === 0) return null
              
              return (
                <div key={playerId} className="p-3 bg-yellow-900/20 border border-yellow-800/50 rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className={`px-2 py-1 rounded text-xs font-medium ${getPositionColor(player.position)}`}>
                        {player.position}
                      </div>
                      <span className="font-medium text-white">{player.name}</span>
                    </div>
                    <span className="text-xs text-yellow-400">{(news as any[]).length} updates</span>
                  </div>
                  <div className="space-y-1">
                    {(news as any[]).slice(0, 2).map((article: any, idx: number) => (
                      <p key={idx} className="text-sm text-slate-300 truncate">
                        {article.title || 'Recent news update'}
                      </p>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Clear Lineup Recommendations */}
        <div className="card">
          <div className="flex items-center space-x-2 mb-4">
            <LightBulbIcon className="w-6 h-6 text-yellow-500" />
            <h3 className="text-xl font-semibold text-white">Start/Sit Recommendations</h3>
          </div>

          {roster.length > 0 ? (
            <div className="space-y-4">
              {/* Starting Lineup Analysis */}
              <div className="p-4 bg-emerald-900/20 border border-emerald-800/50 rounded-lg">
                <h4 className="text-lg font-medium text-white mb-3 flex items-center space-x-2">
                  <CheckCircleIcon className="w-5 h-5 text-emerald-500" />
                  <span>Recommended Starters (Top Projected Points)</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'].map(position => {
                    const positionPlayers = roster.filter(p => p.position === position)
                      .sort((a, b) => (b.projectedPoints || 0) - (a.projectedPoints || 0))
                    const topPlayer = positionPlayers[0]
                    
                    if (!topPlayer) return null
                    
                    return (
                      <div key={position} className="p-3 bg-slate-800/50 rounded-lg">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <div className={`px-2 py-1 rounded text-xs font-medium ${getPositionColor(position)}`}>
                              {position}
                            </div>
                            <div>
                              <p className="font-medium text-white text-sm">{topPlayer.name}</p>
                              <p className="text-xs text-slate-400">{topPlayer.proTeam}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-medium text-emerald-400">
                              {topPlayer.projectedPoints?.toFixed(1) || '0.0'} pts
                            </p>
                            <p className="text-xs text-slate-400">START</p>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Bench vs Starter Comparisons */}
              <div className="p-4 bg-yellow-900/20 border border-yellow-800/50 rounded-lg">
                <h4 className="text-lg font-medium text-white mb-3 flex items-center space-x-2">
                  <ArrowPathIcon className="w-5 h-5 text-yellow-500" />
                  <span>Consider These Swaps</span>
                </h4>
                <div className="space-y-3">
                  {['QB', 'RB', 'WR', 'TE'].map(position => {
                    const positionPlayers = roster.filter(p => p.position === position)
                      .sort((a, b) => (b.projectedPoints || 0) - (a.projectedPoints || 0))
                    
                    if (positionPlayers.length < 2) return null
                    
                    const starter = positionPlayers.find(p => p.lineupSlot < 20)
                    const bestBench = positionPlayers.find(p => p.lineupSlot >= 20)
                    
                    if (!starter || !bestBench) return null
                    
                    const pointsDiff = (bestBench.projectedPoints || 0) - (starter.projectedPoints || 0)
                    
                    if (pointsDiff <= 0) return null
                    
                    return (
                      <div key={position} className="p-3 bg-slate-800/50 rounded-lg">
                        <div className="flex items-center justify-between mb-2">
                          <div className={`px-2 py-1 rounded text-xs font-medium ${getPositionColor(position)}`}>
                            {position} SWAP OPPORTUNITY
                          </div>
                          <span className="text-sm font-medium text-yellow-400">+{pointsDiff.toFixed(1)} pts</span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-2 bg-red-900/20 border border-red-800 rounded">
                            <p className="text-xs text-red-400 mb-1">CURRENTLY STARTING</p>
                            <p className="font-medium text-white text-sm">{starter.name}</p>
                            <p className="text-xs text-slate-400">{starter.projectedPoints?.toFixed(1)} pts</p>
                          </div>
                          <div className="p-2 bg-emerald-900/20 border border-emerald-800 rounded">
                            <p className="text-xs text-emerald-400 mb-1">CONSIDER STARTING</p>
                            <p className="font-medium text-white text-sm">{bestBench.name}</p>
                            <p className="text-xs text-slate-400">{bestBench.projectedPoints?.toFixed(1)} pts</p>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Weekly Strategy Tips */}
              <div className="p-4 bg-blue-900/20 border border-blue-800/50 rounded-lg">
                <h4 className="text-lg font-medium text-white mb-3 flex items-center space-x-2">
                  <ChartBarIcon className="w-5 h-5 text-blue-500" />
                  <span>This Week's Strategy</span>
                </h4>
                <div className="space-y-2">
                  <div className="flex items-start space-x-2">
                    <span className="text-blue-400 mt-1">•</span>
                    <span className="text-sm text-slate-300">
                      Start your highest projected players in each position
                    </span>
                  </div>
                  <div className="flex items-start space-x-2">
                    <span className="text-blue-400 mt-1">•</span>
                    <span className="text-sm text-slate-300">
                      Check for favorable matchups (weak opposing defenses)
                    </span>
                  </div>
                  <div className="flex items-start space-x-2">
                    <span className="text-blue-400 mt-1">•</span>
                    <span className="text-sm text-slate-300">
                      Monitor injury reports before game time
                    </span>
                  </div>
                  <div className="flex items-start space-x-2">
                    <span className="text-blue-400 mt-1">•</span>
                    <span className="text-sm text-slate-300">
                      Consider weather conditions for outdoor games
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-slate-400 text-center py-8">Select a team to see lineup recommendations</p>
          )}
        </div>

        {/* Fallback Basic Recommendations */}
        <div className="card">
          <div className="flex items-center space-x-2 mb-4">
            <LightBulbIcon className="w-6 h-6 text-yellow-500" />
            <h3 className="text-xl font-semibold text-white">Quick Tips</h3>
          </div>

        {recommendations.length > 0 ? (
          <div className="space-y-4">
            {recommendations.map((rec: any, index: number) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: index * 0.1 }}
                className="border border-slate-700 rounded-lg p-4 bg-slate-800/50"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    <div className={`px-2 py-1 rounded text-xs font-medium ${getPositionColor(rec.position)}`}>
                      {rec.position}
                    </div>
                    <span className="text-sm font-medium text-white">Upgrade Opportunity</span>
                  </div>
                  <div className="flex items-center space-x-1 text-emerald-400">
                    <span className="text-sm font-medium">+{rec.impact.toFixed(1)} pts</span>
                    <ArrowPathIcon className="w-4 h-4" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Current Player */}
                  <div className="space-y-2">
                    <p className="text-xs text-slate-400 uppercase tracking-wide">Current</p>
                    <div className="flex items-center justify-between p-2 bg-red-900/20 border border-red-800 rounded">
                      <div>
                        <p className="font-medium text-white text-sm">{rec.currentPlayer.name}</p>
                        <p className="text-xs text-slate-400">{rec.currentPlayer.proTeam}</p>
                      </div>
                      <p className="text-sm text-white">
                        {rec.currentPlayer.projectedPoints?.toFixed(1) || '0.0'} pts
                      </p>
                    </div>
                  </div>

                  {/* Recommended Player */}
                  <div className="space-y-2">
                    <p className="text-xs text-slate-400 uppercase tracking-wide">Recommended</p>
                    <div className="space-y-1">
                      {rec.recommendations.slice(0, 2).map((player: any, i: number) => (
                        <div
                          key={i}
                          className="flex items-center justify-between p-2 bg-emerald-900/20 border border-emerald-800 rounded"
                        >
                          <div>
                            <p className="font-medium text-white text-sm">{player.name}</p>
                            <p className="text-xs text-slate-400">{player.team} • {player.ownership?.toFixed(1)}% owned</p>
                          </div>
                          <p className="text-sm text-emerald-400">
                            {player.projectedPoints?.toFixed(1) || '0.0'} pts
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex justify-end">
                  <button
                    onClick={() => toast.success(`Added ${rec.recommendations[0].name} to watchlist`)}
                    className="text-xs bg-emerald-900/50 hover:bg-emerald-900 text-emerald-400 px-3 py-1 rounded transition-colors"
                  >
                    Add to Watchlist
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <CheckCircleIcon className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
            <p className="text-white font-medium mb-1">Lineup Looks Good!</p>
            <p className="text-slate-400 text-sm">
              No immediate upgrade opportunities found in free agents
            </p>
          </div>
        )}
      </div>

      {/* Weekly Matchup Info */}
      <div className="card">
        <h3 className="text-xl font-semibold text-white mb-4">Week {selectedWeek} Insights</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="text-center p-4 bg-slate-800 rounded-lg">
            <ExclamationTriangleIcon className="w-8 h-8 text-yellow-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-white">Injury Watch</p>
            <p className="text-xs text-slate-400 mt-1">
              {roster.filter((p: any) => p.status === 'injured').length} players
            </p>
          </div>
          <div className="text-center p-4 bg-slate-800 rounded-lg">
            <ChartBarIcon className="w-8 h-8 text-blue-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-white">Projected Total</p>
            <p className="text-xs text-slate-400 mt-1">
              {roster.reduce((sum: number, p: any) => sum + (p.projectedPoints || 0), 0).toFixed(1)} pts
            </p>
          </div>
          <div className="text-center p-4 bg-slate-800 rounded-lg">
            <UserIcon className="w-8 h-8 text-green-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-white">Roster Health</p>
            <p className="text-xs text-slate-400 mt-1">
              {roster.filter((p: any) => p.status !== 'injured').length}/{roster.length} active
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Lineup