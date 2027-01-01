import type { PlannerChanges } from './plannerSync'
import type { PlannerState } from '@/types/planner'

export interface CloudSnapshot {
  /** `null` when the family has no saved data yet */
  state: PlannerState | null
  /** Local date (yyyy-MM-dd) of the last automatic backup */
  lastBackupDate?: string
}

export interface NewBackup {
  label: string
  date: string
  state: PlannerState
}

export interface CloudBackup {
  /** ISO timestamp of when the backup was taken */
  id: string
  label: string
  state: PlannerState
}

/** Everything the app needs from the cloud, so it can be faked in tests. */
export interface CloudStore {
  onUserChange: (callback: (email: string | null) => void) => () => void
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  subscribe: (
    onData: (snapshot: CloudSnapshot) => void,
    onError: (error: unknown) => void,
  ) => () => void
  /** Saves the changes and the optional backup together, or not at all. */
  write: (changes: PlannerChanges, backup?: NewBackup) => Promise<void>
  /** Newest first */
  listBackups: () => Promise<Array<CloudBackup>>
}
