import React from 'react'
import { motion } from 'framer-motion'
import {
  BellIcon,
  MoonIcon,
  SunIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline'
import { useTheme } from '../hooks/useTheme'
import { useStore } from '../store/useStore'

const Header: React.FC = () => {
  const { theme, toggleTheme } = useTheme()
  const { selectedTeam } = useStore()

  return (
    <header className="bg-slate-900/50 backdrop-blur-md border-b border-slate-800 px-6 py-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3 }}
          >
            <h2 className="text-xl font-semibold text-white">
              {selectedTeam ? selectedTeam.name : 'Fantasy Football Assistant'}
            </h2>
            {selectedTeam && (
              <p className="text-sm text-slate-400">
                Owner: {selectedTeam.owner}
              </p>
            )}
          </motion.div>
        </div>

        <div className="flex items-center space-x-4">
          {/* Theme Toggle */}
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={toggleTheme}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors"
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? (
              <SunIcon className="w-5 h-5 text-yellow-400" />
            ) : (
              <MoonIcon className="w-5 h-5 text-slate-400" />
            )}
          </motion.button>

          {/* Notifications */}
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors relative"
            title="Notifications"
          >
            <BellIcon className="w-5 h-5 text-slate-400" />
            <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 rounded-full animate-pulse" />
          </motion.button>

          {/* User Menu */}
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors"
            title="User menu"
          >
            <UserCircleIcon className="w-5 h-5 text-slate-400" />
          </motion.button>
        </div>
      </div>
    </header>
  )
}

export default Header