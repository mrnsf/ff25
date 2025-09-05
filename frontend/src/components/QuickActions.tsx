import React from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import {
  PlusIcon,
  ArrowsRightLeftIcon,
  ChartBarIcon,
  ClipboardDocumentListIcon,
  CogIcon,
} from '@heroicons/react/24/outline'

const QuickActions: React.FC = () => {
  const navigate = useNavigate()

  const actions = [
    {
      name: 'Add Team',
      description: 'Connect your ESPN team',
      icon: PlusIcon,
      color: 'from-emerald-500 to-emerald-600',
      onClick: () => navigate('/teams'),
    },
    {
      name: 'Optimize Lineup',
      description: 'Get ML-powered suggestions',
      icon: ClipboardDocumentListIcon,
      color: 'from-blue-500 to-blue-600',
      onClick: () => navigate('/lineup'),
    },
    {
      name: 'Check Waivers',
      description: 'Find available players',
      icon: ArrowsRightLeftIcon,
      color: 'from-purple-500 to-purple-600',
      onClick: () => navigate('/waivers'),
    },
    {
      name: 'View Analytics',
      description: 'Performance insights',
      icon: ChartBarIcon,
      color: 'from-orange-500 to-orange-600',
      onClick: () => navigate('/analytics'),
    },
    {
      name: 'Settings',
      description: 'Configure preferences',
      icon: CogIcon,
      color: 'from-slate-500 to-slate-600',
      onClick: () => navigate('/settings'),
    },
  ]

  return (
    <div className="card">
      <h3 className="text-lg font-semibold text-white mb-4">Quick Actions</h3>
      <div className="space-y-3">
        {actions.map((action, index) => (
          <motion.button
            key={action.name}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: index * 0.1 }}
            whileHover={{ scale: 1.02, x: 4 }}
            whileTap={{ scale: 0.98 }}
            onClick={action.onClick}
            className="w-full flex items-center p-3 rounded-lg bg-slate-800 hover:bg-slate-700 transition-all duration-200 group"
          >
            <div className={`w-10 h-10 rounded-lg bg-gradient-to-r ${action.color} flex items-center justify-center mr-3 group-hover:shadow-lg transition-shadow duration-200`}>
              <action.icon className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-medium text-white">{action.name}</p>
              <p className="text-xs text-slate-400">{action.description}</p>
            </div>
          </motion.button>
        ))}
      </div>
    </div>
  )
}

export default QuickActions