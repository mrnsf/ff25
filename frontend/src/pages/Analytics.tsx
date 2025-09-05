import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  ChartBarIcon,
  TrophyIcon,
  FireIcon,
  ArrowTrendingUpIcon,
  CpuChipIcon,
  NewspaperIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline'
import { useStore } from '../store/useStore'
import LoadingSpinner from '../components/LoadingSpinner'

const Analytics: React.FC = () => {
  const { selectedTeam } = useStore()
  const [selectedWeek, setSelectedWeek] = useState(1)

  // Fetch ML model status
  const { data: modelStatus, isLoading: statusLoading } = useQuery({
    queryKey: ['ml-models-status'],
    queryFn: async () => {
      try {
        const response = await fetch('/api/ml/models/status')
        if (!response.ok) return null
        return response.json()
      } catch {
        return null
      }
    },
    retry: false
  })

  // Fetch all league teams for selection
  const { data: allTeams = [] } = useQuery({
    queryKey: ['league-teams-analytics'],
    queryFn: async () => {
      const response = await fetch('/api/league/teams')
      if (!response.ok) return []
      return response.json()
    },
  })

  // Fetch team roster for analysis
  const { data: roster = [] } = useQuery({
    queryKey: ['team-roster-analytics', selectedTeam?.id],
    queryFn: async () => {
      if (!selectedTeam?.id) return []
      const response = await fetch(`/api/teams/${selectedTeam.id}/roster`)
      if (!response.ok) return []
      return response.json()
    },
    enabled: !!selectedTeam?.id,
  })

  // Fetch injury report
  const { data: injuryReport = [] } = useQuery({
    queryKey: ['injury-report'],
    queryFn: async () => {
      try {
        const response = await fetch('/api/news/injuries')
        if (!response.ok) return []
        return response.json()
      } catch {
        return []
      }
    },
    retry: false
  })

  if (!selectedTeam) {
    return (
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold text-white">Analytics</h1>
          <p className="text-slate-400 mt-2">
            Select a team to view ML-powered insights and performance analytics
          </p>
        </div>

        {/* Team Selector */}
        <div className="card text-center py-12">
          <h3 className="text-xl font-semibold text-white mb-4">Select a Team to Analyze</h3>
          
          {allTeams.length > 0 ? (
            <div className="max-w-md mx-auto">
              <select
                 className="w-full p-3 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                 aria-label="Select team for analytics"
                 onChange={(e) => {
                   const teamId = parseInt(e.target.value)
                   const team = allTeams.find(t => t.id === teamId)
                   if (team) {
                     // Update the selected team in the store
                     const { setSelectedTeam } = useStore.getState()
                     setSelectedTeam(team)
                   }
                 }}
                 defaultValue=""
               >
                <option value="" disabled>Choose a team...</option>
                {allTeams.map((team: any) => (
                  <option key={team.id} value={team.id}>
                    {team.name} ({team.owner}) - {team.record}
                  </option>
                ))}
              </select>
              <p className="text-sm text-slate-400 mt-3">
                Select any team from your league to view detailed analytics
              </p>
            </div>
          ) : (
            <div>
              <p className="text-slate-400 mb-4">
                Loading teams...
              </p>
              <LoadingSpinner />
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-3xl font-bold text-white">Analytics</h1>
          
          {/* Team Selector */}
          {allTeams.length > 0 && (
            <div className="flex items-center space-x-3">
              <span className="text-sm text-slate-400">Team:</span>
              <select
                className="p-2 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                aria-label="Switch team for analytics"
                value={selectedTeam.id}
                onChange={(e) => {
                  const teamId = parseInt(e.target.value)
                  const team = allTeams.find(t => t.id === teamId)
                  if (team) {
                    const { setSelectedTeam } = useStore.getState()
                    setSelectedTeam(team)
                  }
                }}
              >
                {allTeams.map((team: any) => (
                  <option key={team.id} value={team.id}>
                    {team.name} ({team.owner})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <p className="text-slate-400">
          ML-powered insights and performance analytics for {selectedTeam.name}
        </p>
      </div>

      {/* ML Model Status */}
      <div className="card">
        <div className="flex items-center space-x-2 mb-4">
          <CpuChipIcon className="w-6 h-6 text-blue-500" />
          <h3 className="text-xl font-semibold text-white">ML Engine Status</h3>
        </div>
        
        {statusLoading ? (
          <div className="flex justify-center py-4">
            <LoadingSpinner />
          </div>
        ) : modelStatus ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-emerald-900/20 border border-emerald-800/50 rounded-lg">
              <div className="flex items-center space-x-2 mb-2">
                <CheckCircleIcon className="w-5 h-5 text-emerald-500" />
                <span className="font-medium text-white">Models Active</span>
              </div>
              <p className="text-2xl font-bold text-emerald-400">{modelStatus.active_models || 0}</p>
              <p className="text-sm text-slate-400">Ensemble models running</p>
            </div>
            
            <div className="p-4 bg-blue-900/20 border border-blue-800/50 rounded-lg">
              <div className="flex items-center space-x-2 mb-2">
                <ChartBarIcon className="w-5 h-5 text-blue-500" />
                <span className="font-medium text-white">Accuracy</span>
              </div>
              <p className="text-2xl font-bold text-blue-400">{modelStatus.accuracy ? `${(modelStatus.accuracy * 100).toFixed(1)}%` : 'N/A'}</p>
              <p className="text-sm text-slate-400">Prediction accuracy</p>
            </div>
            
            <div className="p-4 bg-purple-900/20 border border-purple-800/50 rounded-lg">
              <div className="flex items-center space-x-2 mb-2">
                <FireIcon className="w-5 h-5 text-purple-500" />
                <span className="font-medium text-white">Last Updated</span>
              </div>
              <p className="text-sm font-medium text-purple-400">
                {modelStatus.last_trained ? new Date(modelStatus.last_trained).toLocaleDateString() : 'Never'}
              </p>
              <p className="text-sm text-slate-400">Model training date</p>
            </div>
          </div>
        ) : (
          <div className="text-center py-8">
            <ExclamationTriangleIcon className="w-12 h-12 text-yellow-500 mx-auto mb-4" />
            <p className="text-white font-medium mb-2">ML Engine Offline</p>
            <p className="text-slate-400 text-sm">Using basic analytics - start ML services for advanced features</p>
          </div>
        )}
      </div>

       {/* Team Performance Analytics */}
        {roster.length > 0 && (
          <div className="card">
            <div className="flex items-center space-x-2 mb-4">
              <ChartBarIcon className="w-6 h-6 text-emerald-500" />
              <h3 className="text-xl font-semibold text-white">Team Performance Analysis</h3>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div className="p-4 bg-slate-800/50 rounded-lg">
                <div className="flex items-center space-x-2 mb-2">
                  <TrophyIcon className="w-5 h-5 text-emerald-500" />
                  <span className="font-medium text-white">Roster Strength</span>
                </div>
                <p className="text-2xl font-bold text-emerald-400">
                  {roster.reduce((sum, p) => sum + (p.projectedPoints || 0), 0).toFixed(1)}
                </p>
                <p className="text-sm text-slate-400">Total projected points</p>
              </div>
              
              <div className="p-4 bg-slate-800/50 rounded-lg">
                <div className="flex items-center space-x-2 mb-2">
                  <FireIcon className="w-5 h-5 text-orange-500" />
                  <span className="font-medium text-white">Active Players</span>
                </div>
                <p className="text-2xl font-bold text-orange-400">{roster.length}</p>
                <p className="text-sm text-slate-400">Players on roster</p>
              </div>
              
              <div className="p-4 bg-slate-800/50 rounded-lg">
                <div className="flex items-center space-x-2 mb-2">
                  <ArrowTrendingUpIcon className="w-5 h-5 text-blue-500" />
                  <span className="font-medium text-white">Avg Points</span>
                </div>
                <p className="text-2xl font-bold text-blue-400">
                  {(roster.reduce((sum, p) => sum + (p.projectedPoints || 0), 0) / roster.length).toFixed(1)}
                </p>
                <p className="text-sm text-slate-400">Per player average</p>
              </div>
            </div>

            {/* Position Analysis */}
            <div className="mb-6">
              <h4 className="text-lg font-medium text-white mb-3">Position Breakdown</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'].map(position => {
                  const positionPlayers = roster.filter(p => p.position === position)
                  const totalPoints = positionPlayers.reduce((sum, p) => sum + (p.projectedPoints || 0), 0)
                  const avgPoints = positionPlayers.length > 0 ? totalPoints / positionPlayers.length : 0
                  
                  return (
                    <div key={position} className="p-3 bg-slate-800/50 rounded-lg text-center">
                      <div className="w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-2">
                        <span className="text-xs font-medium text-white">{position}</span>
                      </div>
                      <p className="text-sm font-medium text-white">{positionPlayers.length}</p>
                      <p className="text-xs text-slate-400">players</p>
                      <p className="text-xs text-emerald-400 mt-1">{avgPoints.toFixed(1)} avg</p>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Lineup Optimization Insights */}
            <div className="mb-6">
              <h4 className="text-lg font-medium text-white mb-3">Lineup Optimization Insights</h4>
              <div className="space-y-3">
                {['QB', 'RB', 'WR', 'TE'].map(position => {
                  const positionPlayers = roster.filter(p => p.position === position)
                    .sort((a, b) => (b.projectedPoints || 0) - (a.projectedPoints || 0))
                  
                  if (positionPlayers.length < 2) return null
                  
                  const starter = positionPlayers.find(p => p.lineupSlot < 20)
                  const bestBench = positionPlayers.find(p => p.lineupSlot >= 20)
                  const topPlayer = positionPlayers[0]
                  
                  let insight = ''
                  let color = 'text-slate-400'
                  
                  if (!starter) {
                    insight = `No ${position} in starting lineup - add ${topPlayer?.name || 'a player'}`
                    color = 'text-red-400'
                  } else if (bestBench && (bestBench.projectedPoints || 0) > (starter.projectedPoints || 0)) {
                    const diff = ((bestBench.projectedPoints || 0) - (starter.projectedPoints || 0)).toFixed(1)
                    insight = `Consider starting ${bestBench.name} over ${starter.name} (+${diff} pts)`
                    color = 'text-yellow-400'
                  } else if (starter.id === topPlayer?.id) {
                    insight = `${starter.name} is your best ${position} - good choice!`
                    color = 'text-emerald-400'
                  } else {
                    insight = `${starter.name} is starting - consider ${topPlayer?.name || 'alternatives'}`
                    color = 'text-blue-400'
                  }
                  
                  return (
                    <div key={position} className="p-3 bg-slate-800/50 rounded-lg">
                      <div className="flex items-center space-x-2">
                        <div className="w-6 h-6 bg-slate-700 rounded-full flex items-center justify-center">
                          <span className="text-xs font-medium text-white">{position}</span>
                        </div>
                        <span className={`text-sm ${color}`}>{insight}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

       {/* Injury Report */}
       {injuryReport.length > 0 && (
         <div className="card">
           <div className="flex items-center space-x-2 mb-4">
             <NewspaperIcon className="w-6 h-6 text-yellow-500" />
             <h3 className="text-xl font-semibold text-white">League Injury Report</h3>
           </div>
           
           <div className="space-y-3">
             {injuryReport.slice(0, 10).map((injury: any, index: number) => (
               <div key={index} className="p-3 bg-yellow-900/20 border border-yellow-800/50 rounded-lg">
                 <div className="flex items-center justify-between">
                   <div className="flex items-center space-x-3">
                     <div className="w-8 h-8 bg-yellow-700 rounded-full flex items-center justify-center">
                       <span className="text-xs font-medium text-white">
                         {injury.position || 'UNK'}
                       </span>
                     </div>
                     <div>
                       <p className="font-medium text-white">{injury.player_name || 'Unknown Player'}</p>
                       <p className="text-sm text-slate-400">{injury.team || 'Unknown Team'}</p>
                     </div>
                   </div>
                   <div className="text-right">
                     <p className="text-sm font-medium text-yellow-400">
                       {injury.status || 'Questionable'}
                     </p>
                     <p className="text-xs text-slate-400">{injury.injury || 'Injury'}</p>
                   </div>
                 </div>
               </div>
             ))}
           </div>
         </div>
       )}
    </div>
  )
}

export default Analytics