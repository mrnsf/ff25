import React from 'react'
import { motion } from 'framer-motion'
import { ArrowUpIcon, ArrowDownIcon } from '@heroicons/react/24/solid'

interface StatsCardProps {
  name: string
  value: string
  icon: React.ComponentType<{ className?: string }>
  change?: string
  changeType?: 'positive' | 'negative' | 'neutral'
}

const StatsCard: React.FC<StatsCardProps> = ({
  name,
  value,
  icon: Icon,
  change,
  changeType = 'neutral',
}) => {
  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2 }}
      className="card hover:shadow-2xl transition-shadow duration-300"
    >
      <div className="flex items-center justify-between">
        <div className="flex-1">
          <p className="text-sm font-medium text-slate-400">{name}</p>
          <p className="text-2xl font-bold text-white mt-1">{value}</p>
          {change && (
            <div className="flex items-center mt-2">
              {changeType === 'positive' ? (
                <ArrowUpIcon className="w-4 h-4 text-emerald-500 mr-1" />
              ) : changeType === 'negative' ? (
                <ArrowDownIcon className="w-4 h-4 text-red-500 mr-1" />
              ) : null}
              <span
                className={`text-sm font-medium ${
                  changeType === 'positive'
                    ? 'text-emerald-500'
                    : changeType === 'negative'
                    ? 'text-red-500'
                    : 'text-slate-400'
                }`}
              >
                {change}
              </span>
            </div>
          )}
        </div>
        <div className="ml-4">
          <div className="w-12 h-12 bg-slate-800 rounded-lg flex items-center justify-center">
            <Icon className="w-6 h-6 text-emerald-500" />
          </div>
        </div>
      </div>
    </motion.div>
  )
}

export default StatsCard