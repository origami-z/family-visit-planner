import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { CloudSync } from '@/hooks/useCloudSync'
import type { CloudStore } from '@/lib/cloudStore'
import type {
  FamilyMember,
  GlobalSettings,
  PlannerState,
  Trip,
} from '@/types/planner'
import { CLOUD_LINKED_KEY, useCloudSync } from '@/hooks/useCloudSync'
import {
  defaultState,
  diffPlanner,
  hasChanges,
  isEmptyPlanner,
} from '@/lib/plannerSync'

/** Data from a share link that the user hasn't accepted or dismissed yet */
export interface SharedCopy {
  /** `view`: `state` shows the shared data and edits only affect that copy */
  mode: 'ask' | 'view'
  data: PlannerState
  /** The user's own data, untouched by the shared copy */
  ownState: PlannerState
  view: () => void
  ask: () => void
  replaceOwn: () => void
  discard: () => void
}

interface FamilyPlannerContextType {
  state: PlannerState
  addMember: (member: Omit<FamilyMember, 'id'>) => void
  updateMember: (id: string, member: Partial<FamilyMember>) => void
  deleteMember: (id: string) => void
  addTrip: (trip: Omit<Trip, 'id'>) => void
  updateTrip: (id: string, trip: Partial<Trip>) => void
  deleteTrip: (id: string) => void
  updateGlobalSettings: (settings: Partial<GlobalSettings>) => void
  /** Replaces all data; the previous data is backed up first when synced */
  importData: (data: PlannerState, backupLabel?: string) => void
  exportData: () => PlannerState
  sync: CloudSync
  sharedCopy: SharedCopy | null
}

const FamilyPlannerContext = createContext<FamilyPlannerContextType | null>(
  null,
)

const STORAGE_KEY = 'family-planner-data'

function storeState(state: PlannerState) {
  if (typeof window === 'undefined') return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

// @ts-ignore - uncomment to enable data migration
function migrateData(oldData: any): PlannerState {
  let migratedData = false

  // Migrate Trip's memberId becomes memberIds
  if (oldData.trips) {
    oldData.trips = oldData.trips.map((trip: any) => {
      if (trip.memberId && !trip.memberIds) {
        migratedData = true
        delete trip.memberId
        return {
          ...trip,
          memberIds: [trip.memberId],
        }
      } else {
        return trip
      }
    })
  }

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (migratedData) {
    storeState(oldData as PlannerState)
  }

  return oldData as PlannerState
}

function readStoredState(): PlannerState {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored) {
    try {
      // wrap `migrateData()` if need to change data model
      return JSON.parse(stored)
    } catch {
      return defaultState
    }
  }
  return defaultState
}

export function FamilyPlannerProvider({
  children,
  loadCloudStore,
  sharedData,
  onSharedDataDone,
}: {
  children: ReactNode
  /** Omit to keep the data on this device only */
  loadCloudStore?: () => Promise<CloudStore>
  /** Data from the share link that opened the app */
  sharedData?: PlannerState | null
  /** Called once the shared data was accepted or dismissed */
  onSharedDataDone?: () => void
}) {
  const [ownState, setOwnState] = useState<PlannerState>(() => {
    if (typeof window === 'undefined') return defaultState

    const own = readStoredState()
    // Nothing of the user's to lose, so there is nothing to ask
    return sharedData &&
      isEmptyPlanner(own) &&
      !localStorage.getItem(CLOUD_LINKED_KEY)
      ? sharedData
      : own
  })
  const [shared, setShared] = useState<Pick<
    SharedCopy,
    'mode' | 'data'
  > | null>(() =>
    sharedData && hasChanges(diffPlanner(ownState, sharedData))
      ? { mode: 'ask', data: sharedData }
      : null,
  )
  const viewing = shared?.mode === 'view'
  const state = viewing ? shared.data : ownState

  useEffect(() => {
    storeState(ownState)
  }, [ownState])

  const sharedDone = !!sharedData && shared === null
  useEffect(() => {
    if (sharedDone) onSharedDataDone?.()
  }, [sharedDone, onSharedDataDone])

  const stateRef = useRef(ownState)
  const replaceState = useCallback((next: PlannerState) => {
    stateRef.current = next
    setOwnState(next)
  }, [])
  const { sync, push } = useCloudSync(loadCloudStore, stateRef, replaceState)

  const commitOwn = (
    update: (prev: PlannerState) => PlannerState,
    backupLabel?: string,
  ) => {
    const prev = stateRef.current
    const next = update(prev)
    replaceState(next)
    push(prev, next, backupLabel)
  }

  const commit = (update: (prev: PlannerState) => PlannerState) => {
    if (viewing) {
      setShared((prev) => prev && { ...prev, data: update(prev.data) })
    } else {
      commitOwn(update)
    }
  }

  const addMember = (member: Omit<FamilyMember, 'id'>) => {
    const newMember: FamilyMember = {
      ...member,
      id: crypto.randomUUID(),
    }
    commit((prev) => ({
      ...prev,
      members: [...prev.members, newMember],
    }))
  }

  const updateMember = (id: string, updates: Partial<FamilyMember>) => {
    commit((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === id ? { ...m, ...updates } : m,
      ),
    }))
  }

  const deleteMember = (id: string) => {
    commit((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== id),
      trips: prev.trips
        .map((t) => ({
          ...t,
          memberIds: t.memberIds.filter((mid) => mid !== id),
        }))
        .filter((t) => t.memberIds.length > 0),
    }))
  }

  const addTrip = (trip: Omit<Trip, 'id'>) => {
    const newTrip: Trip = {
      ...trip,
      id: crypto.randomUUID(),
    }
    commit((prev) => ({
      ...prev,
      trips: [...prev.trips, newTrip],
    }))
  }

  const updateTrip = (id: string, updates: Partial<Trip>) => {
    commit((prev) => ({
      ...prev,
      trips: prev.trips.map((t) => (t.id === id ? { ...t, ...updates } : t)),
    }))
  }

  const deleteTrip = (id: string) => {
    commit((prev) => ({
      ...prev,
      trips: prev.trips.filter((t) => t.id !== id),
    }))
  }

  const updateGlobalSettings = (settings: Partial<GlobalSettings>) => {
    commit((prev) => ({
      ...prev,
      globalSettings: {
        ...prev.globalSettings,
        ...settings,
      },
    }))
  }

  const importData = (data: PlannerState, backupLabel = 'Before import') => {
    // Always meant for the user's own data, so stop viewing a shared copy
    commitOwn(() => data, backupLabel)
    setShared(null)
  }

  const sharedCopy: SharedCopy | null = shared && {
    ...shared,
    ownState,
    view: () => setShared({ ...shared, mode: 'view' }),
    ask: () => setShared({ ...shared, mode: 'ask' }),
    replaceOwn: () => importData(shared.data, 'Before using a shared link'),
    discard: () => setShared(null),
  }

  const exportData = () => state

  useEffect(() => {
    console.log('Context state changed:', state)
  }, [state])

  console.log('Context state:', state)

  return (
    <FamilyPlannerContext.Provider
      value={{
        state,
        addMember,
        updateMember,
        deleteMember,
        addTrip,
        updateTrip,
        deleteTrip,
        updateGlobalSettings,
        importData,
        exportData,
        sync,
        sharedCopy,
      }}
    >
      {children}
    </FamilyPlannerContext.Provider>
  )
}

export function useFamilyPlanner() {
  const context = useContext(FamilyPlannerContext)
  if (!context) {
    throw new Error(
      'useFamilyPlanner must be used within FamilyPlannerProvider',
    )
  }
  return context
}
