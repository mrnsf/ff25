import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  PlusIcon,
  CheckCircleIcon,
  TrashIcon,
  ArrowPathIcon,
  UsersIcon,
  TrophyIcon,
  ChartBarIcon,
  ExclamationTriangleIcon,
  PencilIcon,
} from '@heroicons/react/24/outline'
import { useStore } from '../store/useStore'
import LoadingSpinner from '../components/LoadingSpinner'
import AddTeamModal from '../components/AddTeamModal'
import toast from 'react-hot-toast'

const Teams: React.FC = () => {
  const { teams, selectedTeam, setSelectedTeam, removeTeam } = useStore()
  const [showAddModal, setShowAddModal] = useState(false)
  const [selectedTeamView, setSelectedTeamView] = useState<any>(null)

  // Fetch league teams from synced data
  const { data: leagueTeams = [], isLoading, refetch } = useQuery({
    queryKey: ['league-teams'],
    queryFn: async () => {
      const response = await fetch('/api/league/teams')
      if (!response.ok) {
        throw new Error('Failed to fetch league teams')
      }
      return response.json()
    },
  })

  // Fetch team roster when a team is selected
  const { data: teamRoster = [], isLoading: rosterLoading } = useQuery({
    queryKey: ['team-roster', selectedTeamView?.id],
    queryFn: async () => {
      if (!selectedTeamView?.id) return []
      const response = await fetch(`/api/teams/${selectedTeamView.id}/roster`)
      if (!response.ok) {
        throw new Error('Failed to fetch team roster')
      }
      return response.json()
    },
    enabled: !!selectedTeamView?.id,
  })

  const handleSelectTeam = (team: any) => {
    setSelectedTeam(team)
    toast.success(`Selected ${team.name}`)
  }

  const handleViewTeam = (team: any) => {
    setSelectedTeamView(team)
  }

  const handleDeleteTeam = async (teamId: string) => {
    if (window.confirm('Are you sure you want to delete this team?')) {
      try {
        const response = await fetch(`/api/teams/${teamId}`, {
          method: 'DELETE',
        })
        if (!response.ok) throw new Error('Failed to delete team')
        
        removeTeam(teamId)
        if (selectedTeam?.id === teamId) {
          setSelectedTeam(null)
        }
        toast.success('Team deleted successfully')
        refetch()
      } catch (error) {
        toast.error('Failed to delete team')
      }
    }
  }

  const handleSync = async () => {
    try {
      const response = await fetch('/api/sync', {
        method: 'POST',
      })

      if (!response.ok) {
        throw new Error('Sync failed')
      }

      toast.success('Teams synced successfully')
      refetch()
    } catch (error) {
      toast.error('Failed to sync teams')
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner />
      </div>
    )
  }

  // If viewing a specific team's roster
  if (selectedTeamView) {
    return (
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => setSelectedTeamView(null)}
              className="text-slate-400 hover:text-white transition-colors"
            >
              ← Back to Teams
            </button>
            <div>
              <h1 className="text-3xl font-bold text-white">{selectedTeamView.name}</h1>
              <p className="text-slate-400 mt-1">
                {selectedTeamView.record} • {selectedTeamView.points_for?.toFixed(1)} PF
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <div className="text-right">
              <p className="text-sm text-slate-400">Owner</p>
              <p className="text-white font-medium">{selectedTeamView.owner}</p>
            </div>
          </div>
        </div>

        {/* Team Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="card text-center">
            <TrophyIcon className="w-8 h-8 text-yellow-500 mx-auto mb-2" />
            <p className="text-2xl font-bold text-white">{selectedTeamView.wins}</p>
            <p className="text-sm text-slate-400">Wins</p>
          </div>
          <div className="card text-center">
            <ChartBarIcon className="w-8 h-8 text-blue-500 mx-auto mb-2" />
            <p className="text-2xl font-bold text-white">{selectedTeamView.points_for?.toFixed(1)}</p>
            <p className="text-sm text-slate-400">Points For</p>
          </div>
          <div className="card text-center">
            <ChartBarIcon className="w-8 h-8 text-red-500 mx-auto mb-2" />
            <p className="text-2xl font-bold text-white">{selectedTeamView.points_against?.toFixed(1)}</p>
            <p className="text-sm text-slate-400">Points Against</p>
          </div>
          <div className="card text-center">
            <UsersIcon className="w-8 h-8 text-green-500 mx-auto mb-2" />
            <p className="text-2xl font-bold text-white">{teamRoster.length}</p>
            <p className="text-sm text-slate-400">Players</p>
          </div>
        </div>

        {/* Roster */}
        <div className="space-y-6">
          {rosterLoading ? (
            <div className="flex justify-center py-8">
              <LoadingSpinner />
            </div>
          ) : teamRoster.length > 0 ? (
            <>
              {/* Starting Lineup */}
              <div className="card">
                <h3 className="text-xl font-semibold text-white mb-4 flex items-center space-x-2">
                  <span>Starting Lineup</span>
                  <span className="text-sm text-emerald-400 bg-emerald-900/30 px-2 py-1 rounded">
                    {teamRoster.filter((p: any) => p.lineupSlot < 20).length} players
                  </span>
                </h3>
                <div className="space-y-2">
                  {teamRoster
                    .filter((player: any) => player.lineupSlot < 20)
                    .map((player: any) => (
                      <div
                        key={player.id}
                        className="flex items-center justify-between p-3 bg-emerald-900/20 border border-emerald-800/50 rounded-lg"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 bg-emerald-700 rounded-full flex items-center justify-center">
                            <span className="text-xs font-medium text-white">
                              {player.position}
                            </span>
                          </div>
                          <div>
                            <p className="font-medium text-white">{player.name}</p>
                            <p className="text-sm text-slate-400">{player.proTeam}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-medium text-white">
                            {player.projectedPoints?.toFixed(1)} pts
                          </p>
                          <p className="text-xs text-slate-400">
                            {player.ownership?.toFixed(1)}% owned
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Bench */}
              <div className="card">
                <h3 className="text-xl font-semibold text-white mb-4 flex items-center space-x-2">
                  <span>Bench</span>
                  <span className="text-sm text-slate-400 bg-slate-700/50 px-2 py-1 rounded">
                    {teamRoster.filter((p: any) => p.lineupSlot >= 20).length} players
                  </span>
                </h3>
                <div className="space-y-2">
                  {teamRoster
                    .filter((player: any) => player.lineupSlot >= 20)
                    .map((player: any) => (
                      <div
                        key={player.id}
                        className="flex items-center justify-between p-3 bg-slate-800 rounded-lg"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center">
                            <span className="text-xs font-medium text-white">
                              {player.position}
                            </span>
                          </div>
                          <div>
                            <p className="font-medium text-white">{player.name}</p>
                            <p className="text-sm text-slate-400">{player.proTeam}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-medium text-white">
                            {player.projectedPoints?.toFixed(1)} pts
                          </p>
                          <p className="text-xs text-slate-400">
                            {player.ownership?.toFixed(1)}% owned
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </>
          ) : (
            <div className="card">
              <p className="text-slate-400 text-center py-8">No roster data available</p>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white">Teams</h1>
          <p className="text-slate-400 mt-2">
            Manage your fantasy football teams and sync with ESPN
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={handleSync}
            className="btn-secondary flex items-center space-x-2"
          >
            <ArrowPathIcon className="w-5 h-5" />
            <span>Sync</span>
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setShowAddModal(true)}
            className="btn-primary flex items-center space-x-2"
          >
            <PlusIcon className="w-5 h-5" />
            <span>Add Team</span>
          </motion.button>
        </div>
      </div>

      {/* Teams Grid */}
      {leagueTeams.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="card text-center py-12"
        >
          <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-4">
            <PlusIcon className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="text-xl font-semibold text-white mb-2">No Teams Yet</h3>
          <p className="text-slate-400 mb-6">
            Add your first ESPN Fantasy Football team to get started
          </p>
          <button
            onClick={() => setShowAddModal(true)}
            className="btn-primary"
          >
            Add Your First Team
          </button>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {leagueTeams.map((team, index) => (
            <motion.div
              key={team.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.1 }}
              className={`card cursor-pointer transition-all duration-200 hover:shadow-xl ${
                selectedTeam?.id === team.id
                  ? 'ring-2 ring-emerald-500 bg-emerald-900/20'
                  : 'hover:bg-slate-800/50'
              }`}
              onClick={() => handleViewTeam(team)}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex-1">
                  <h3 className="text-lg font-semibold text-white mb-1">
                    {team.name}
                  </h3>
                  <p className="text-sm text-slate-400">Owner: {team.owner}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {team.record} • {team.points_for?.toFixed(1)} PF
                  </p>
                </div>
                {selectedTeam?.id === team.id && (
                  <CheckCircleIcon className="w-6 h-6 text-emerald-500 flex-shrink-0" />
                )}
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className="flex items-center space-x-1 text-emerald-500">
                    <CheckCircleIcon className="w-4 h-4" />
                    <span className="text-xs">Synced</span>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <motion.button
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={(e) => {
                      e.stopPropagation()
                      handleSelectTeam(team)
                    }}
                    className="p-1.5 rounded-lg bg-emerald-900/50 hover:bg-emerald-900 transition-colors"
                  >
                    <CheckCircleIcon className="w-4 h-4 text-emerald-400" />
                  </motion.button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Add Team Modal */}
      <AddTeamModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSuccess={() => {
          setShowAddModal(false)
          refetch()
        }}
      />
    </div>
  )
}

export default Teams