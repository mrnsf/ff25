import React from 'react'
import { motion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import {
  UserPlusIcon,
  ArrowsRightLeftIcon,
  ChartBarIcon,
  ClockIcon,
} from '@heroicons/react/24/outline'

interface Activity {
  id: string
  type: 'player_add' | 'trade' | 'lineup_change' | 'analysis'
  title: string
  description: string
  timestamp: string
  icon: React.ComponentType<{ className?: string }>
  color: string
}

const RecentActivity: React.FC = () => {
  const { data: activities = [], isLoading, error } = useQuery({
    queryKey: ['activity'],
    queryFn: async () => {
      const response = await fetch('/api/activity')
      if (!response.ok) throw new Error('Failed to fetch activity')
      const data = await response.json()
      
      // Transform ESPN activity data to our format
      return data.map((activity: any) => ({
        id: activity.id.toString(),
        type: getActivityType(activity.type),
        title: getActivityTitle(activity.type),
        description: getActivityDescription(activity),
        timestamp: formatTimestamp(activity.date),
        icon: getActivityIcon(activity.type),
        color: getActivityColor(activity.type),
      }))
    },
    refetchInterval: 30000, // Refresh every 30 seconds
  })

  // Helper functions to transform ESPN data
  const getActivityType = (espnType: string) => {
    switch (espnType) {
      case 'waiver': return 'player_add'
      case 'free_agent': return 'player_add'
      case 'trade': return 'trade'
      case 'drop': return 'player_add'
      default: return 'analysis'
    }
  }

  const getActivityTitle = (espnType: string) => {
    switch (espnType) {
      case 'waiver': return 'Waiver Claim'
      case 'free_agent': return 'Free Agent Pickup'
      case 'trade': return 'Trade Completed'
      case 'drop': return 'Player Dropped'
      default: return 'League Activity'
    }
  }

  const getActivityDescription = (activity: any) => {
    if (activity.players && activity.players.length > 0) {
      const player = activity.players[0]
      return `${player.player_name} ${player.type === 'added' ? 'added' : 'dropped'}`
    }
    return 'League transaction completed'
  }

  const formatTimestamp = (date: string) => {
    const now = new Date()
    const activityDate = new Date(date)
    const diffMs = now.getTime() - activityDate.getTime()
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
    const diffDays = Math.floor(diffHours / 24)
    
    if (diffDays > 0) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`
    if (diffHours > 0) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`
    return 'Just now'
  }

  const getActivityIcon = (espnType: string) => {
    switch (espnType) {
      case 'waiver':
      case 'free_agent':
      case 'drop':
        return UserPlusIcon
      case 'trade':
        return ArrowsRightLeftIcon
      default:
        return ChartBarIcon
    }
  }

  const getActivityColor = (espnType: string) => {
    switch (espnType) {
      case 'waiver': return 'text-emerald-500'
      case 'free_agent': return 'text-blue-500'
      case 'trade': return 'text-purple-500'
      case 'drop': return 'text-red-500'
      default: return 'text-orange-500'
    }
  }

  // Fallback activities if no real data
  const fallbackActivities: Activity[] = [
    {
      id: '1',
      type: 'analysis',
      title: 'No Recent Activity',
      description: 'Add a team to see league activity',
      timestamp: 'Now',
      icon: ChartBarIcon,
      color: 'text-slate-500',
    },
  ]

  const displayActivities = activities.length > 0 ? activities : fallbackActivities

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-white">Recent Activity</h3>
        <ClockIcon className="w-5 h-5 text-slate-400" />
      </div>
      
      {isLoading && (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
        </div>
      )}
      
      {error && (
        <div className="text-center py-4 text-red-400">
          Failed to load activity
        </div>
      )}
      
      <div className="space-y-4">
        {displayActivities.map((activity, index) => (
          <motion.div
            key={activity.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: index * 0.1 }}
            className="flex items-start space-x-3 p-3 rounded-lg bg-slate-800/50 hover:bg-slate-800 transition-colors duration-200"
          >
            <div className="flex-shrink-0">
              <div className="w-8 h-8 rounded-lg bg-slate-700 flex items-center justify-center">
                <activity.icon className={`w-4 h-4 ${activity.color}`} />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white">{activity.title}</p>
              <p className="text-sm text-slate-400 mt-1">{activity.description}</p>
              <p className="text-xs text-slate-500 mt-2">{activity.timestamp}</p>
            </div>
          </motion.div>
        ))}
      </div>
      
      <motion.button
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className="w-full mt-4 py-2 text-sm text-slate-400 hover:text-white transition-colors duration-200"
      >
        View all activity
      </motion.button>
    </div>
  )
}

export default RecentActivity