import { describe, expect, it } from 'vitest'
import {
  applyChanges,
  defaultState,
  diffPlanner,
  fromCloudDoc,
  hasChanges,
  isPlannerState,
  mergeIntoCloud,
} from './plannerSync'
import type { PlannerState } from '@/types/planner'

const alice = { id: 'm1', name: 'Alice', color: '#f00', warnings: [] }
const bob = { id: 'm2', name: 'Bob', color: '#0f0', warnings: [] }
const trip = {
  id: 't1',
  memberIds: ['m1'],
  entryDate: '2026-01-10',
  departureDate: '2026-01-20',
}
const state = (over: Partial<PlannerState>): PlannerState => ({
  ...defaultState,
  ...over,
})

describe('plannerSync', () => {
  it('reports only added, edited and deleted entries', () => {
    const prev = state({ members: [alice, bob], trips: [trip] })
    const next = state({
      members: [alice],
      trips: [
        { ...trip, notes: 'hi' },
        { ...trip, id: 't2' },
      ],
    })
    const changes = diffPlanner(prev, next)

    expect(changes).toEqual({
      members: { m2: null },
      trips: { t1: { ...trip, notes: 'hi' }, t2: { ...trip, id: 't2' } },
    })
    expect(applyChanges(prev, changes)).toEqual(next)
  })

  it('ignores key order, entry order and undefined values', () => {
    const shuffled = {
      warnings: [],
      color: '#f00',
      name: 'Alice',
      id: 'm1',
      extra: undefined,
    }
    expect(
      hasChanges(
        diffPlanner(
          state({ members: [alice, bob] }),
          state({ members: [bob, shuffled] }),
        ),
      ),
    ).toBe(false)
  })

  it('merges by id and lets the family version win', () => {
    const merged = mergeIntoCloud(
      state({ members: [{ ...alice, name: 'Old' }, bob], trips: [trip] }),
      state({ members: [alice] }),
    )
    expect(merged.members).toEqual([alice, bob])
    expect(merged.trips).toEqual([trip])
  })

  it('reads a cloud document in a stable order with defaults', () => {
    expect(fromCloudDoc({ members: { a: bob, b: alice } })).toEqual(
      state({ members: [alice, bob] }),
    )
  })

  it('rejects files that are not planner exports', () => {
    expect(isPlannerState(state({ members: [alice], trips: [trip] }))).toBe(
      true,
    )
    expect(isPlannerState({})).toBe(false)
    expect(isPlannerState(null)).toBe(false)
    expect(isPlannerState({ ...defaultState, trips: [{ id: 't' }] })).toBe(
      false,
    )
  })
})
