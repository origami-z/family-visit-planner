/* @vitest-environment jsdom */

import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SharedCopyBanner, SharedCopyDialog } from './SharedCopy'
import type { CloudStore } from '@/lib/cloudStore'
import type { PlannerState } from '@/types/planner'
import {
  FamilyPlannerProvider,
  useFamilyPlanner,
} from '@/context/FamilyPlannerContext'
import { CLOUD_LINKED_KEY } from '@/hooks/useCloudSync'
import { defaultState } from '@/lib/plannerSync'

const STORAGE_KEY = 'family-planner-data'
const withMember = (name: string): PlannerState => ({
  ...defaultState,
  members: [{ id: name, name, color: '#f00', warnings: [] }],
})
const mine = withMember('Mine')
const theirs = withMember('Theirs')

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

const onDone = vi.fn()

async function setup(
  own: PlannerState | null,
  loadCloudStore?: () => Promise<CloudStore>,
) {
  if (own) localStorage.setItem(STORAGE_KEY, JSON.stringify(own))
  await act(async () => {
    render(
      <FamilyPlannerProvider
        sharedData={theirs}
        onSharedDataDone={onDone}
        loadCloudStore={loadCloudStore}
      >
        <SharedCopyBanner />
        <Members />
        <SharedCopyDialog />
      </FamilyPlannerProvider>,
    )
    await Promise.resolve()
  })
}

const shown = () => screen.getByTestId('members').textContent
const stored = () =>
  (
    JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as PlannerState
  ).members.map((m) => m.name)
const click = (name: string) =>
  userEvent.click(screen.getByRole('button', { name }))

describe('opening a shared link', () => {
  beforeEach(() => {
    localStorage.clear()
    onDone.mockClear()
  })
  afterEach(cleanup)

  it('loads straight away when there is nothing to replace', async () => {
    await setup(null)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(stored()).toEqual(['Theirs'])
    expect(onDone).toHaveBeenCalled()
  })

  it('does not ask when the data is the same', async () => {
    await setup(theirs)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onDone).toHaveBeenCalled()
  })

  it('shows the differences and changes nothing until answered', async () => {
    await setup(mine)
    const differences = screen.getByRole('region', { name: 'Differences' })
    expect(differences.textContent).toContain('AddedTheirs')
    expect(differences.textContent).toContain('RemovedMine')
    expect(stored()).toEqual(['Mine'])
    expect(onDone).not.toHaveBeenCalled()

    await click('Keep my data')
    expect(shown()).toBe('Mine')
    expect(onDone).toHaveBeenCalled()
  })

  it('replaces the data when asked to', async () => {
    await setup(mine)
    await click('Replace my data')
    expect(shown()).toBe('Theirs')
    expect(stored()).toEqual(['Theirs'])
  })

  it('views temporarily without saving, even after edits', async () => {
    await setup(mine)
    await click('View temporarily')
    await click('add')
    expect(shown()).toBe('Theirs,New')
    expect(stored()).toEqual(['Mine'])

    await click('Back to my data')
    expect(shown()).toBe('Mine')
  })

  it('confirms again before replacing from the temporary view', async () => {
    await setup(mine)
    await click('View temporarily')
    await click('Replace my data…')
    expect(stored()).toEqual(['Mine'])
    await click('Replace my data')
    expect(stored()).toEqual(['Theirs'])
  })

  describe('while synced with the family', () => {
    function syncedStore() {
      let deliver = () => {}
      const write = vi.fn<CloudStore['write']>(() => Promise.resolve())
      const store: CloudStore = {
        onUserChange: (cb) => {
          cb('me@example.com')
          return () => {}
        },
        signIn: () => Promise.resolve(),
        signOut: () => Promise.resolve(),
        subscribe: (onData) => {
          deliver = () => onData({ state: mine })
          return () => {}
        },
        write,
        listBackups: () => Promise.resolve([]),
      }
      return {
        load: () => Promise.resolve(store),
        write,
        deliver: () => act(() => deliver()),
      }
    }

    it('never sends the temporary view to the cloud', async () => {
      localStorage.setItem(CLOUD_LINKED_KEY, 'true')
      const cloud = syncedStore()
      await setup(mine, cloud.load)
      await click('View temporarily')
      cloud.deliver()
      await click('add')

      expect(shown()).toBe('Theirs,New')
      expect(stored()).toEqual(['Mine'])
      expect(cloud.write).not.toHaveBeenCalled()
    })

    it('waits for the family data, then backs it up and replaces it', async () => {
      localStorage.setItem(CLOUD_LINKED_KEY, 'true')
      const cloud = syncedStore()
      await setup(mine, cloud.load)
      const replace = screen.getByRole<HTMLButtonElement>('button', {
        name: 'Replace my data',
      })
      expect(replace.disabled).toBe(true)

      cloud.deliver()
      expect(screen.getByText(/whole family/)).toBeTruthy()
      await click('Replace my data')

      expect(cloud.write).toHaveBeenCalledTimes(1)
      const [changes, backup] = cloud.write.mock.calls[0]
      expect(changes.members).toEqual({
        Mine: null,
        Theirs: theirs.members[0],
      })
      expect(backup?.state.members[0].name).toBe('Mine')
    })
  })
})
