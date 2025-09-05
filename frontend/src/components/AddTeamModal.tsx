import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useForm } from 'react-hook-form'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { useStore } from '../store/useStore'
import LoadingSpinner from './LoadingSpinner'
import toast from 'react-hot-toast'

interface AddTeamModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

interface TeamFormData {
  name: string
  owner: string
  leagueId: string
  espnTeamId: number
  swid?: string
  espnS2?: string
}

const AddTeamModal: React.FC<AddTeamModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { addTeam } = useStore()
  const [isLoading, setIsLoading] = useState(false)
  
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<TeamFormData>()

  const onSubmit = async (data: TeamFormData) => {
    setIsLoading(true)
    try {
      // First, validate the ESPN credentials
      const validateResponse = await fetch('/api/espn/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          leagueId: data.leagueId,
          teamId: data.espnTeamId,
          swid: data.swid,
          espnS2: data.espnS2,
        }),
      })

      if (!validateResponse.ok) {
        throw new Error('Invalid ESPN credentials or team not found')
      }

      // Create the team
      const createResponse = await fetch('/api/teams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      })

      if (!createResponse.ok) {
        throw new Error('Failed to create team')
      }

      const newTeam = await createResponse.json()
      addTeam(newTeam)
      
      toast.success('Team added successfully!')
      reset()
      onSuccess()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to add team')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm"
            onClick={onClose}
          />

          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md bg-slate-900 rounded-xl border border-slate-800 shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between p-6 border-b border-slate-800">
                <h2 className="text-xl font-semibold text-white">Add Team</h2>
                <button
                  onClick={onClose}
                  className="p-2 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    Team Name
                  </label>
                  <input
                    {...register('name', { required: 'Team name is required' })}
                    className="input w-full"
                    placeholder="My Fantasy Team"
                  />
                  {errors.name && (
                    <p className="text-red-400 text-sm mt-1">{errors.name.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    Owner Name
                  </label>
                  <input
                    {...register('owner', { required: 'Owner name is required' })}
                    className="input w-full"
                    placeholder="Your Name"
                  />
                  {errors.owner && (
                    <p className="text-red-400 text-sm mt-1">{errors.owner.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    ESPN League ID
                  </label>
                  <input
                    {...register('leagueId', { required: 'League ID is required' })}
                    className="input w-full"
                    placeholder="123456789"
                  />
                  {errors.leagueId && (
                    <p className="text-red-400 text-sm mt-1">{errors.leagueId.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    ESPN Team ID
                  </label>
                  <input
                    {...register('espnTeamId', { 
                      required: 'Team ID is required',
                      valueAsNumber: true,
                    })}
                    type="number"
                    className="input w-full"
                    placeholder="1"
                  />
                  {errors.espnTeamId && (
                    <p className="text-red-400 text-sm mt-1">{errors.espnTeamId.message}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    SWID (Optional)
                  </label>
                  <input
                    {...register('swid')}
                    className="input w-full"
                    placeholder="For private leagues"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    ESPN_S2 (Optional)
                  </label>
                  <input
                    {...register('espnS2')}
                    className="input w-full"
                    placeholder="For private leagues"
                  />
                </div>

                <div className="text-xs text-slate-500 bg-slate-800 p-3 rounded-lg">
                  <p className="font-medium mb-1">How to find your ESPN credentials:</p>
                  <ul className="space-y-1">
                    <li>• League ID: Found in your ESPN league URL</li>
                    <li>• Team ID: Your team number (1-12 typically)</li>
                    <li>• SWID & ESPN_S2: Required for private leagues (found in browser cookies)</li>
                  </ul>
                </div>

                {/* Actions */}
                <div className="flex space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 btn-secondary"
                    disabled={isLoading}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn-primary flex items-center justify-center"
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <>
                        <LoadingSpinner size="sm" className="mr-2" />
                        Adding...
                      </>
                    ) : (
                      'Add Team'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

export default AddTeamModal