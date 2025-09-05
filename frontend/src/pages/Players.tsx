import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  MagnifyingGlassIcon,
  FunnelIcon,
  UserIcon,
  TrophyIcon,
  ChartBarIcon,
} from '@heroicons/react/24/outline'
import LoadingSpinner from '../components/LoadingSpinner'

const Players: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedPosition, setSelectedPosition] = useState<string>('all')
  const [selectedTeam, setSelectedTeam] = useState<string>('all')

  const positions = ['all', 'QB', 'RB', 'WR', 'TE', 'K', 'D/ST']

  // Fetch all players
  const { data: allPlayers = [], isLoading } = useQuery({
    queryKey: ['all-players'],
    queryFn: async () => {
      const response = await fetch('/api/players')
      if (!response.ok) {
        throw new Error('Failed to fetch players')
      }
      return response.json()
    },
  })

  // Fetch teams for filtering
  const { data: teams = [] } = useQuery({
    queryKey: ['league-teams'],
    queryFn: async () => {
      const response = await fetch('/api/league/teams')
      if (!response.ok) return []
      return response.json()
    },
  })

  // Filter players based on search and filters
  const filteredPlayers = allPlayers.filter((player: any) => {
    const matchesSearch = player.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         player.team?.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesPosition = selectedPosition === 'all' || player.position === selectedPosition
    const matchesTeam = selectedTeam === 'all' || player.team_id?.toString() === selectedTeam
    
    return matchesSearch && matchesPosition && matchesTeam
  })

  const getPositionColor = (position: string) => {
    switch (position) {
      case 'QB':
        return 'bg-red-900/50 text-red-300'
      case 'RB':
        return 'bg-green-900/50 text-green-300'
      case 'WR':
        return 'bg-blue-900/50 text-blue-300'
      case 'TE':
        return 'bg-purple-900/50 text-purple-300'
      case 'K':
        return 'bg-yellow-900/50 text-yellow-300'
      case 'D/ST':
        return 'bg-gray-900/50 text-gray-300'
      default:
        return 'bg-slate-900/50 text-slate-300'
    }
  }

  const getTeamName = (teamId: number) => {
    if (!teamId || teamId === 0) return 'Free Agent'
    const team = teams.find((t: any) => t.id === teamId)
    return team?.name || `Team ${teamId}`
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white">Players</h1>
          <p className="text-slate-400 mt-2">
            All players in your fantasy league
          </p>
        </div>
        <div className="flex items-center space-x-4">
          <div className="text-right">
            <p className="text-2xl font-bold text-white">{filteredPlayers.length}</p>
            <p className="text-sm text-slate-400">Players</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Search */}
          <div className="relative">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              placeholder="Search players..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
            />
          </div>

          {/* Position Filter */}
          <div className="flex items-center space-x-2">
            <FunnelIcon className="w-5 h-5 text-slate-400" />
            <select
              value={selectedPosition}
              onChange={(e) => setSelectedPosition(e.target.value)}
              className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              aria-label="Filter by position"
            >
              {positions.map((position) => (
                <option key={position} value={position}>
                  {position === 'all' ? 'All Positions' : position}
                </option>
              ))}
            </select>
          </div>

          {/* Team Filter */}
          <div className="flex items-center space-x-2">
            <UserIcon className="w-5 h-5 text-slate-400" />
            <select
              value={selectedTeam}
              onChange={(e) => setSelectedTeam(e.target.value)}
              className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              aria-label="Filter by team"
            >
              <option value="all">All Teams</option>
              <option value="0">Free Agents</option>
              {teams.map((team: any) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card text-center">
          <UserIcon className="w-8 h-8 text-blue-500 mx-auto mb-2" />
          <p className="text-2xl font-bold text-white">{allPlayers.filter((p: any) => p.team_id > 0).length}</p>
          <p className="text-sm text-slate-400">Rostered</p>
        </div>
        <div className="card text-center">
          <TrophyIcon className="w-8 h-8 text-green-500 mx-auto mb-2" />
          <p className="text-2xl font-bold text-white">{allPlayers.filter((p: any) => p.team_id === 0).length}</p>
          <p className="text-sm text-slate-400">Free Agents</p>
        </div>
        <div className="card text-center">
          <ChartBarIcon className="w-8 h-8 text-yellow-500 mx-auto mb-2" />
          <p className="text-2xl font-bold text-white">
            {allPlayers.length > 0 ? (allPlayers.reduce((sum: number, p: any) => sum + (p.projected_points || 0), 0) / allPlayers.length).toFixed(1) : '0.0'}
          </p>
          <p className="text-sm text-slate-400">Avg Projection</p>
        </div>
        <div className="card text-center">
          <ChartBarIcon className="w-8 h-8 text-purple-500 mx-auto mb-2" />
          <p className="text-2xl font-bold text-white">
            {allPlayers.length > 0 ? (allPlayers.reduce((sum: number, p: any) => sum + (p.ownership || 0), 0) / allPlayers.length).toFixed(1) : '0.0'}%
          </p>
          <p className="text-sm text-slate-400">Avg Ownership</p>
        </div>
      </div>

      {/* Players List */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-semibold text-white">All Players</h3>
          <p className="text-sm text-slate-400">
            Showing {filteredPlayers.length} of {allPlayers.length} players
          </p>
        </div>

        {filteredPlayers.length > 0 ? (
          <div className="space-y-2">
            {filteredPlayers.slice(0, 100).map((player: any, index: number) => (
              <motion.div
                key={player.espn_id || index}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.02 }}
                className="flex items-center justify-between p-4 bg-slate-800 rounded-lg hover:bg-slate-700 transition-colors"
              >
                <div className="flex items-center space-x-4">
                  {/* Position Badge */}
                  <div className={`px-2 py-1 rounded text-xs font-medium ${getPositionColor(player.position)}`}>
                    {player.position}
                  </div>

                  {/* Player Info */}
                  <div>
                    <div className="flex items-center space-x-2">
                      <p className="font-medium text-white">{player.name}</p>
                      {player.trend === 'up' && (
                        <span className="text-xs bg-green-900/50 text-green-400 px-2 py-1 rounded">↗ Trending</span>
                      )}
                      {player.status === 'injured' && (
                        <span className="text-xs bg-red-900/50 text-red-400 px-2 py-1 rounded">Injured</span>
                      )}
                    </div>
                    <div className="flex items-center space-x-2 text-sm text-slate-400">
                      <span>{player.team}</span>
                      <span>•</span>
                      <span>{getTeamName(player.team_id)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-6">
                  {/* Projected Points */}
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">
                      {player.projected_points?.toFixed(1) || '0.0'} pts
                    </p>
                    <p className="text-xs text-slate-400">Projected</p>
                  </div>

                  {/* Actual Points */}
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">
                      {player.actual_points?.toFixed(1) || '0.0'} pts
                    </p>
                    <p className="text-xs text-slate-400">Actual</p>
                  </div>

                  {/* Ownership */}
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">
                      {player.ownership?.toFixed(1) || '0.0'}%
                    </p>
                    <p className="text-xs text-slate-400">Owned</p>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <p className="text-slate-400 mb-4">
              {searchTerm || selectedPosition !== 'all' || selectedTeam !== 'all'
                ? 'No players found matching your criteria'
                : 'No players available'}
            </p>
            {(searchTerm || selectedPosition !== 'all' || selectedTeam !== 'all') && (
              <button
                onClick={() => {
                  setSearchTerm('')
                  setSelectedPosition('all')
                  setSelectedTeam('all')
                }}
                className="text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default Players