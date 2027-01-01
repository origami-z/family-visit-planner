import { useCallback, useEffect, useRef, useState } from 'react'
import { format } from 'date-fns'
import type { RefObject } from 'react'
import type { CloudBackup, CloudSnapshot, CloudStore } from '@/lib/cloudStore'
import type { PlannerChanges } from '@/lib/plannerSync'
import type { PlannerState } from '@/types/planner'
import {
  applyChanges,
  defaultState,
  diffPlanner,
  hasChanges,
  isEmptyPlanner,
  mergeIntoCloud,
} from '@/lib/plannerSync'

/** Set once this device's data has been reconciled with the family's. */
export const CLOUD_LINKED_KEY = 'family-planner-cloud-linked'

export type CloudSyncStatus =
  | 'unavailable'
  | 'loading'
  | 'signed-out'
  | 'connecting'
  /** Both this device and the cloud have data: the user must pick */
  | 'choose'
  | 'synced'
  | 'error'

export interface CloudSync {
  status: CloudSyncStatus
  email: string | null
  error: string | null
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  retry: () => void
  resolveChoice: (choice: 'use-family' | 'merge') => void
  listBackups: () => Promise<Array<CloudBackup>>
}

function describeError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? ''
  if (code.endsWith('permission-denied')) {
    return 'This Google account is not on the family list. Ask the owner to add it, or sign in with another account.'
  }
  if (code === 'auth/popup-blocked') {
    return 'The browser blocked the sign-in window. Allow pop-ups for this site and try again.'
  }
  if (code === 'auth/network-request-failed') {
    return 'Could not reach Google. Check your connection and try again.'
  }
  return `Something went wrong with cloud sync${code ? ` (${code})` : ''}. Your data is still on this device.`
}

export function useCloudSync(
  loadStore: (() => Promise<CloudStore>) | undefined,
  stateRef: RefObject<PlannerState>,
  replaceState: (state: PlannerState) => void,
) {
  const [status, setStatusState] = useState<CloudSyncStatus>(
    loadStore ? 'loading' : 'unavailable',
  )
  const [email, setEmail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const statusRef = useRef(status)
  const storeRef = useRef<CloudStore | null>(null)
  const cloudRef = useRef<CloudSnapshot>({ state: null })
  /** Edits made on a linked device before the cloud data has arrived */
  const pendingRef = useRef<Array<PlannerChanges>>([])

  const setStatus = useCallback((next: CloudSyncStatus) => {
    statusRef.current = next
    setStatusState(next)
  }, [])

  const save = useCallback(
    (prev: PlannerState, next: PlannerState, backupLabel?: string) => {
      const store = storeRef.current
      const changes = diffPlanner(prev, next)
      if (!store || (!hasChanges(changes) && !backupLabel)) return

      // Keep a copy from before the first change of each day
      const today = format(new Date(), 'yyyy-MM-dd')
      const label =
        backupLabel ??
        (cloudRef.current.lastBackupDate !== today && !isEmptyPlanner(prev)
          ? 'Daily backup'
          : undefined)
      if (label) cloudRef.current.lastBackupDate = today

      store
        .write(changes, label ? { label, date: today, state: prev } : undefined)
        .then(
          () => setError(null),
          (e: unknown) => setError(describeError(e)),
        )
    },
    [],
  )

  const startSync = useCallback(
    (next: PlannerState) => {
      localStorage.setItem(CLOUD_LINKED_KEY, 'true')
      setStatus('synced')
      replaceState(next)
    },
    [replaceState, setStatus],
  )

  useEffect(() => {
    if (!loadStore) return
    let active = true
    let stopUser: (() => void) | undefined
    let stopData: (() => void) | undefined

    const unlink = () => {
      localStorage.removeItem(CLOUD_LINKED_KEY)
      pendingRef.current = []
    }

    const handleData = (snapshot: CloudSnapshot) => {
      if (!active) return
      cloudRef.current = { ...snapshot }
      const cloud = snapshot.state

      if (statusRef.current === 'synced') {
        if (cloud) replaceState(cloud)
        return
      }
      if (statusRef.current === 'choose' && cloud) return

      const local = stateRef.current
      if (!cloud) {
        // First device to sync: its data becomes the family's
        startSync(local)
        pendingRef.current = []
        if (!isEmptyPlanner(local)) save(defaultState, local)
      } else if (localStorage.getItem(CLOUD_LINKED_KEY)) {
        const next = pendingRef.current.reduce(applyChanges, cloud)
        pendingRef.current = []
        startSync(next)
        save(cloud, next)
      } else if (
        isEmptyPlanner(local) ||
        !hasChanges(diffPlanner(local, cloud))
      ) {
        startSync(cloud)
      } else {
        setStatus('choose')
      }
    }

    const handleError = (e: unknown) => {
      if (!active) return
      // Edits now stay on this device, so reconcile again on the next connect
      unlink()
      setError(describeError(e))
      setStatus('error')
    }

    loadStore().then((store) => {
      if (!active) return
      storeRef.current = store
      stopUser = store.onUserChange((userEmail) => {
        stopData?.()
        stopData = undefined
        setEmail(userEmail)
        if (userEmail === null) {
          unlink()
          setStatus('signed-out')
          return
        }
        setError(null)
        setStatus('connecting')
        stopData = store.subscribe(handleData, handleError)
      })
    }, handleError)

    return () => {
      active = false
      stopData?.()
      stopUser?.()
    }
  }, [loadStore, attempt, replaceState, save, setStatus, startSync, stateRef])

  /** Call after every local edit. */
  const push = useCallback(
    (prev: PlannerState, next: PlannerState, backupLabel?: string) => {
      if (statusRef.current === 'synced') {
        save(prev, next, backupLabel)
      } else if (
        (statusRef.current === 'loading' ||
          statusRef.current === 'connecting') &&
        localStorage.getItem(CLOUD_LINKED_KEY)
      ) {
        pendingRef.current.push(diffPlanner(prev, next))
      }
    },
    [save],
  )

  const sync: CloudSync = {
    status,
    email,
    error,
    signIn: async () => {
      setError(null)
      try {
        await storeRef.current?.signIn()
      } catch (e) {
        const code = (e as { code?: string } | null)?.code
        if (
          code !== 'auth/popup-closed-by-user' &&
          code !== 'auth/cancelled-popup-request'
        ) {
          setError(describeError(e))
        }
      }
    },
    signOut: async () => {
      setError(null)
      await storeRef.current?.signOut()
    },
    retry: () => {
      setError(null)
      setStatus('loading')
      setAttempt((n) => n + 1)
    },
    resolveChoice: (choice) => {
      const cloud = cloudRef.current.state
      if (statusRef.current !== 'choose' || !cloud) return
      const local = stateRef.current
      if (choice === 'merge') {
        const merged = mergeIntoCloud(local, cloud)
        startSync(merged)
        save(cloud, merged, 'Before adding data from another device')
      } else {
        startSync(cloud)
        // Nothing is lost: this device's copy can be restored from the backups
        storeRef.current
          ?.write(
            { members: {}, trips: {} },
            {
              label: 'Data from a device that joined',
              // Not the family's own daily backup, so leave its date alone
              date: cloudRef.current.lastBackupDate ?? '',
              state: local,
            },
          )
          .catch((e: unknown) => setError(describeError(e)))
      }
    },
    listBackups: () => storeRef.current?.listBackups() ?? Promise.resolve([]),
  }

  return { sync, push }
}
