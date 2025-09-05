import React from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  ChartBarIcon,
  TrophyIcon,
  UsersIcon,
  FireIcon,
} from '@heroicons/react/24/outline'
import { useStore } from '../store/useStore'
import StatsCard from '../components/StatsCard'
import RecentActivity from '../components/RecentActivity'
import QuickActions from '../components/QuickActions'

const Dashboard: React.FC = () => {
  const { selectedTeam, teams, players } = useStore()

  // Fetch league teams for stats
  const { data: leagueTeams = [] } = useQuery({
    queryKey: ['league-teams'],
    queryFn: async () => {
      const response = await fetch('/api/league/teams')
      if (!response.ok) return []
      return response.json()
    },
  })

  // Fetch all players for stats
  const { data: allPlayers = [] } = useQuery({
    queryKey: ['players'],
    queryFn: async () => {
      const response = await fetch('/api/players')
      if (!response.ok) return []
      return response.json()
    },
  })

  // Fetch free agents for stats
  const { data: freeAgents = [] } = useQuery({
    queryKey: ['free-agents-stats'],
    queryFn: async () => {
      const response = await fetch('/api/free-agents?limit=20')
      if (!response.ok) return []
      return response.json()
    },
  })

  // Fetch recent activity
  const { data: recentActivity = [] } = useQuery({
    queryKey: ['recent-activity'],
    queryFn: async () => {
      const response = await fetch('/api/activity')
      if (!response.ok) return []
      return response.json()
    },
  })

  // Calculate dynamic stats
  const userTeam = leagueTeams.find((team: any) => 
    team.id === selectedTeam?.espnTeamId
  ) || leagueTeams[0] // Default to first team if no selection

  // Calculate league averages
  const avgPointsFor = leagueTeams.length > 0 
    ? leagueTeams.reduce((sum: number, team: any) => sum + (team.points_for || 0), 0) / leagueTeams.length
    : 0

  const topScorer = leagueTeams.reduce((top: any, team: any) => 
    (team.points_for || 0) > (top?.points_for || 0) ? team : top, null
  )

  const stats = [
    {
      name: 'League Teams',
      value: leagueTeams.length.toString(),
      icon: UsersIcon,
      change: leagueTeams.length > 0 ? 'Synced from ESPN' : 'No data',
      changeType: leagueTeams.length > 0 ? 'positive' as const : 'neutral' as const,
    },
    {
      name: 'Total Players',
      value: allPlayers.length.toString(),
      icon: FireIcon,
      change: `${freeAgents.length} free agents`,
      changeType: 'positive' as const,
    },
    {
      name: userTeam ? 'Your Points' : 'League Average',
      value: userTeam ? userTeam.points_for?.toFixed(1) || '0.0' : avgPointsFor.toFixed(1),
      icon: ChartBarIcon,
      change: userTeam ? `${userTeam.wins}-${userTeam.losses}` : 'No data',
      changeType: userTeam?.wins > userTeam?.losses ? 'positive' as const : 'negative' as const,
    },
    {
      name: topScorer ? 'Top Scorer' : 'Trending Player',
      value: topScorer ? topScorer.name.split(' ').slice(-1)[0] : freeAgents[0]?.name || 'N/A',
      icon: TrophyIcon,
      change: topScorer ? `${topScorer.points_for?.toFixed(1)} pts` : freeAgents[0] ? `${freeAgents[0].ownership?.toFixed(1)}% owned` : 'No data',
      changeType: 'positive' as const,
    },
  ]

  function getOrdinalSuffix(num: number) {
    const j = num % 10
    const k = num % 100
    if (j === 1 && k !== 11) return 'st'
    if (j === 2 && k !== 12) return 'nd'
    if (j === 3 && k !== 13) return 'rd'
    return 'th'
  }

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="card"
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold gradient-text">
              Welcome to FF25
            </h1>
            <p className="text-slate-400 mt-2">
              {selectedTeam 
                ? `Managing ${selectedTeam.name} - Let's optimize your lineup!`
                : 'Your advanced fantasy football assistant powered by ML'
              }
            </p>
          </div>
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
            className="w-16 h-16 bg-gradient-to-br from-emerald-500 to-blue-600 rounded-full flex items-center justify-center"
          >
            <TrophyIcon className="w-8 h-8 text-white" />
          </motion.div>
        </div>
      </motion.div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat, index) => (
          <motion.div
            key={stat.name}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: index * 0.1 }}
          >
            <StatsCard {...stat} />
          </motion.div>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quick Actions */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="lg:col-span-1"
        >
          <QuickActions />
        </motion.div>

        {/* Recent Activity */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="lg:col-span-2"
        >
          <RecentActivity />
        </motion.div>
      </div>

      {/* Team Status */}
      {!selectedTeam && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.4 }}
          className="card border-2 border-dashed border-slate-700 text-center py-12"
        >
          <UsersIcon className="w-16 h-16 text-slate-600 mx-auto mb-4" />
          <h3 className="text-xl font-semibold text-slate-300 mb-2">
            No Team Selected
          </h3>
          <p className="text-slate-500 mb-6">
            Connect your ESPN Fantasy team to get started with personalized insights
          </p>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="btn-primary"
          >
            Add Your First Team
          </motion.button>
        </motion.div>
      )}
    </div>
  )
}

export default Dashboard