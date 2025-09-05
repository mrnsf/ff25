import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

interface Team {
  id: string
  name: string
  owner: string
  espnTeamId?: number
  leagueId?: string
  syncedAt?: string
}

interface Player {
  id: string
  name: string
  position: string
  team: string
  projectedPoints?: number
  actualPoints?: number
  status: 'active' | 'injured' | 'bye' | 'questionable'
  ownership?: number
  trend?: 'up' | 'down' | 'stable'
}

interface LineupSlot {
  position: string
  player?: Player
  locked: boolean
}

interface AppState {
  // Teams
  teams: Team[]
  selectedTeam: Team | null
  setTeams: (teams: Team[]) => void
  setSelectedTeam: (team: Team | null) => void
  addTeam: (team: Team) => void
  updateTeam: (id: string, updates: Partial<Team>) => void
  removeTeam: (id: string) => void

  // Players
  players: Player[]
  setPlayers: (players: Player[]) => void
  addPlayer: (player: Player) => void
  updatePlayer: (id: string, updates: Partial<Player>) => void

  // Lineup
  lineup: LineupSlot[]
  setLineup: (lineup: LineupSlot[]) => void
  updateLineupSlot: (index: number, player: Player | undefined) => void

  // UI State
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  loading: boolean
  setLoading: (loading: boolean) => void
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Teams
      teams: [],
      selectedTeam: null,
      setTeams: (teams) => set({ teams }),
      setSelectedTeam: (team) => set({ selectedTeam: team }),
      addTeam: (team) => set((state) => ({ teams: [...state.teams, team] })),
      updateTeam: (id, updates) =>
        set((state) => ({
          teams: state.teams.map((team) =>
            team.id === id ? { ...team, ...updates } : team
          ),
        })),
      removeTeam: (id) =>
        set((state) => ({
          teams: state.teams.filter((team) => team.id !== id),
        })),

      // Players
      players: [],
      setPlayers: (players) => set({ players }),
      addPlayer: (player) =>
        set((state) => ({ players: [...state.players, player] })),
      updatePlayer: (id, updates) =>
        set((state) => ({
          players: state.players.map((player) =>
            player.id === id ? { ...player, ...updates } : player
          ),
        })),

      // Lineup
      lineup: [
        { position: 'QB', locked: false },
        { position: 'RB', locked: false },
        { position: 'RB', locked: false },
        { position: 'WR', locked: false },
        { position: 'WR', locked: false },
        { position: 'TE', locked: false },
        { position: 'FLEX', locked: false },
        { position: 'D/ST', locked: false },
        { position: 'K', locked: false },
      ],
      setLineup: (lineup) => set({ lineup }),
      updateLineupSlot: (index, player) =>
        set((state) => ({
          lineup: state.lineup.map((slot, i) =>
            i === index ? { ...slot, player } : slot
          ),
        })),

      // UI State
      sidebarOpen: true,
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      loading: false,
      setLoading: (loading) => set({ loading }),
    }),
    {
      name: 'ff25-store',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        teams: state.teams,
        selectedTeam: state.selectedTeam,
        lineup: state.lineup,
        sidebarOpen: state.sidebarOpen,
      }),
    }
  )
)