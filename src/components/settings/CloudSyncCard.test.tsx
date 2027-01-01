/* @vitest-environment jsdom */

import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CloudSyncCard } from './CloudSyncCard'
import type { CloudBackup, CloudSnapshot, CloudStore } from '@/lib/cloudStore'
import type { PlannerState } from '@/types/planner'
import {
  FamilyPlannerProvider,
  useFamilyPlanner,
} from '@/context/FamilyPlannerContext'
import { applyChanges, defaultState } from '@/lib/plannerSync'
import { CLOUD_LINKED_KEY } from '@/hooks/useCloudSync'

const STORAGE_KEY = 'family-planner-data'
const member = (id: string, name: string) => ({
  id,
  name,
  color: '#f00',
  warnings: [],
})
const withMembers = (
  ...members: Array<ReturnType<typeof member>>
): PlannerState => ({ ...defaultState, members })

/** In-memory stand-in for Firestore. Data arrives only once `deliver` runs. */
function fakeStore(initial: PlannerState | null, email: string | null) {
  let cloud: CloudSnapshot = { state: initial }
  let user = email
  let onUser: (email: string | null) => void = () => {}
  let onData: ((s: CloudSnapshot) => void) | undefined
  let onError: (e: unknown) => void = () => {}
  const backups: Array<CloudBackup> = []

  const store: CloudStore = {
    onUserChange: (cb) => {
      onUser = cb
      cb(user)
      return () => {}
    },
    signIn: () => {
      user = 'me@example.com'
      onUser(user)
      return Promise.resolve()
    },
    signOut: () => {
      user = null
      onUser(null)
      return Promise.resolve()
    },
    subscribe: (data, error) => {
      onData = data
      onError = error
      return () => {
        onData = undefined
      }
    },
    write: vi.fn<CloudStore['write']>((changes, backup) => {
      cloud = {
        state: applyChanges(cloud.state ?? defaultState, changes),
        lastBackupDate: backup?.date ?? cloud.lastBackupDate,
      }
      if (backup) {
        backups.unshift({
          id: new Date(2026, 0, backups.length + 1).toISOString(),
          label: backup.label,
          state: backup.state,
        })
      }
      return Promise.resolve()
    }),
    listBackups: () => Promise.resolve(backups),
  }

  return {
    load: () => Promise.resolve(store),
    store,
    backups,
    names: () => cloud.state?.members.map((m) => m.name),
    deliver: () => act(() => onData?.(cloud)),
    remoteEdit: (state: PlannerState) => {
      cloud = { ...cloud, state }
      act(() => onData?.(cloud))
    },
    fail: (code: string) => act(() => onError({ code })),
  }
}

function Members() {
  const { state, addMember } = useFamilyPlanner()
  return (
    <>
      <p data-testid="members">{state.members.map((m) => m.name).join(',')}</p>
      <button
        onClick={() => addMember({ name: 'New', color: '#000', warnings: [] })}
      >
        add
      </button>
    </>
  )
}

async function setup(fake: ReturnType<typeof fakeStore>, local?: PlannerState) {
  if (local) localStorage.setItem(STORAGE_KEY, JSON.stringify(local))
  await act(async () => {
    render(
      <FamilyPlannerProvider loadCloudStore={fake.load}>
        <CloudSyncCard />
        <Members />
      </FamilyPlannerProvider>,
    )
    await Promise.resolve()
  })
}
const shown = () => screen.getByTestId('members').textContent
const click = (name: string) =>
  userEvent.click(screen.getByRole('button', { name }))

describe('Family cloud sync', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('uploads this device’s data when the cloud is empty', async () => {
    const fake = fakeStore(null, null)
    await setup(fake, withMembers(member('a', 'Alice')))
    await click('Sign in with Google')
    fake.deliver()

    expect(fake.names()).toEqual(['Alice'])
    expect(screen.getByText(/Syncing as me@example.com/)).toBeTruthy()
  })

  it('loads the family’s data on an empty device and follows edits', async () => {
    const fake = fakeStore(withMembers(member('a', 'Alice')), 'me@example.com')
    await setup(fake)
    fake.deliver()
    expect(shown()).toBe('Alice')

    fake.remoteEdit(withMembers(member('b', 'Bob')))
    expect(shown()).toBe('Bob')
    expect(fake.store.write).not.toHaveBeenCalled()
  })

  it('asks before replacing different data, and backs it up', async () => {
    const fake = fakeStore(withMembers(member('a', 'Alice')), 'me@example.com')
    await setup(fake, withMembers(member('b', 'Bob')))
    fake.deliver()
    expect(shown()).toBe('Bob')
    expect(fake.store.write).not.toHaveBeenCalled()

    await click("Use the family's data")
    expect(shown()).toBe('Alice')
    expect(fake.names()).toEqual(['Alice'])
    expect(fake.backups[0].state.members[0].name).toBe('Bob')
  })

  it('can add this device’s data to the family’s', async () => {
    const fake = fakeStore(withMembers(member('a', 'Alice')), 'me@example.com')
    await setup(fake, withMembers(member('b', 'Bob')))
    fake.deliver()
    await click("Add this device's data to it")

    expect(shown()).toBe('Alice,Bob')
    expect(fake.names()).toEqual(['Alice', 'Bob'])
  })

  it('backs up once a day, before the first change', async () => {
    const fake = fakeStore(withMembers(member('a', 'Alice')), 'me@example.com')
    await setup(fake)
    fake.deliver()
    await click('add')
    await click('add')

    expect(fake.names()).toEqual(['Alice', 'New', 'New'])
    expect(fake.backups).toHaveLength(1)
    expect(fake.backups[0].state.members).toHaveLength(1)
  })

  it('keeps edits made before the cloud data arrives', async () => {
    localStorage.setItem(CLOUD_LINKED_KEY, 'true')
    const fake = fakeStore(
      withMembers(member('a', 'Alice'), member('b', 'Bob')),
      'me@example.com',
    )
    await setup(fake, withMembers(member('a', 'Alice')))
    await click('add')
    fake.deliver()

    expect(shown()).toBe('Alice,Bob,New')
    expect(fake.names()).toEqual(['Alice', 'Bob', 'New'])
  })

  it('restores a backup after confirming', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fake = fakeStore(withMembers(member('a', 'Alice')), 'me@example.com')
    await setup(fake)
    fake.deliver()
    await click('add')
    await click('Show backups')
    await click('Restore')

    expect(shown()).toBe('Alice')
    expect(fake.names()).toEqual(['Alice'])
    expect(fake.backups[0].state.members).toHaveLength(2)
  })

  it('explains a refused account and keeps local data', async () => {
    const fake = fakeStore(null, 'stranger@example.com')
    await setup(fake, withMembers(member('b', 'Bob')))
    fake.fail('permission-denied')

    expect(screen.getByText(/not on the family list/)).toBeTruthy()
    expect(shown()).toBe('Bob')
    await click('add')
    expect(fake.store.write).not.toHaveBeenCalled()
  })

  it('stops syncing but keeps the data after signing out', async () => {
    const fake = fakeStore(withMembers(member('a', 'Alice')), 'me@example.com')
    await setup(fake)
    fake.deliver()
    await click('Sign out')
    await click('add')

    expect(shown()).toBe('Alice,New')
    expect(fake.names()).toEqual(['Alice'])
  })
})
