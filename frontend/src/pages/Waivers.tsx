import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  MagnifyingGlassIcon,
  FunnelIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  MinusIcon,
  PlusIcon,
} from '@heroicons/react/24/outline'
import LoadingSpinner from '../components/LoadingSpinner'

const Waivers: React.FC = () => {
  const [selectedPosition, setSelectedPosition] = useState<string>('all')
  const [searchTerm, setSearchTerm] = useState('')

  const positions = ['all', 'QB', 'RB', 'WR', 'TE', 'K', 'D/ST']

  // Fetch free agents
  const { data: freeAgents = [], isLoading, refetch } = useQuery({
    queryKey: ['free-agents', selectedPosition],
    queryFn: async () => {
      const params = new URLSearchParams()
      if (selectedPosition !== 'all') {
        params.append('position', selectedPosition)
      }
      params.append('limit', '100')
      
      const response = await fetch(`/api/free-agents?${params}`)
      if (!response.ok) {
        throw new Error('Failed to fetch free agents')
      }
      return response.json()
    },
  })

  // Filter players based on search term
  const filteredPlayers = freeAgents.filter((player: any) =>
    player.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    player.proTeam.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'up':
        return <ArrowTrendingUpIcon className="w-4 h-4 text-green-500" />
      case 'down':
        return <ArrowTrendingDownIcon className="w-4 h-4 text-red-500" />
      default:
        return <MinusIcon className="w-4 h-4 text-slate-500" />
    }
  }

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
          <h1 className="text-3xl font-bold text-white">Waiver Wire</h1>
          <p className="text-slate-400 mt-2">
            Available free agents and trending players
          </p>
        </div>
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => refetch()}
          className="btn-secondary flex items-center space-x-2"
        >
          <span>Refresh</span>
        </motion.button>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="flex flex-col sm:flex-row gap-4">
          {/* Search */}
          <div className="flex-1">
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
          </div>

          {/* Position Filter */}
          <div className="flex items-center space-x-2">
            <FunnelIcon className="w-5 h-5 text-slate-400" />
            <select
              value={selectedPosition}
              onChange={(e) => setSelectedPosition(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              aria-label="Filter by position"
            >
              {positions.map((position) => (
                <option key={position} value={position}>
                  {position === 'all' ? 'All Positions' : position}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Players List */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-semibold text-white">Available Players</h3>
          <p className="text-sm text-slate-400">
            {filteredPlayers.length} players
          </p>
        </div>

        {filteredPlayers.length > 0 ? (
          <div className="space-y-2">
            {filteredPlayers.map((player: any, index: number) => (
              <motion.div
                key={player.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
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
                      {player.trending && (
                        <div className="flex items-center space-x-1">
                          {getTrendIcon(player.trend)}
                          <span className="text-xs text-green-400">Trending</span>
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-slate-400">{player.proTeam}</p>
                  </div>
                </div>

                <div className="flex items-center space-x-6">
                  {/* Projected Points */}
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">
                      {player.projectedPoints?.toFixed(1)} pts
                    </p>
                    <p className="text-xs text-slate-400">Projected</p>
                  </div>

                  {/* Ownership */}
                  <div className="text-right">
                    <p className="text-sm font-medium text-white">
                      {player.ownership?.toFixed(1)}%
                    </p>
                    <p className="text-xs text-slate-400">Owned</p>
                  </div>

                  {/* Add Percentage */}
                  {player.add_percentage > 0 && (
                    <div className="text-right">
                      <p className="text-sm font-medium text-green-400">
                        +{player.add_percentage?.toFixed(1)}%
                      </p>
                      <p className="text-xs text-slate-400">Added</p>
                    </div>
                  )}

                  {/* Action Button */}
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    className="px-3 py-1.5 bg-emerald-900/50 hover:bg-emerald-900 text-emerald-400 text-sm rounded-lg transition-colors flex items-center space-x-1"
                  >
                    <PlusIcon className="w-4 h-4" />
                    <span>Add</span>
                  </motion.button>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <p className="text-slate-400 mb-4">
              {searchTerm || selectedPosition !== 'all'
                ? 'No players found matching your criteria'
                : 'No free agents available'}
            </p>
            {(searchTerm || selectedPosition !== 'all') && (
              <button
                onClick={() => {
                  setSearchTerm('')
                  setSelectedPosition('all')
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

export default Waivers