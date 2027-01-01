import { describe, expect, it } from 'vitest'
import { describeChanges } from './describeChanges'
import { defaultState } from './plannerSync'

const alice = { id: 'a', name: 'Alice', color: '#f00', warnings: [] }
const bob = { id: 'b', name: 'Bob', color: '#0f0', warnings: [] }
const trip = {
  id: 't1',
  memberIds: ['a'],
  entryDate: '2026-01-10',
  departureDate: '2026-01-20',
}

describe('describeChanges', () => {
  it('describes members, trips and settings in plain words', () => {
    const result = describeChanges(
      {
        ...defaultState,
        members: [alice],
        trips: [trip, { ...trip, id: 't2', entryDate: '2026-01-05' }],
      },
      {
        members: [bob, { ...alice, name: 'Alicia' }],
        trips: [
          { ...trip, departureDate: '2026-01-25', notes: 'longer' },
          { ...trip, id: 't3', memberIds: ['a', 'b'] },
        ],
        globalSettings: { ...defaultState.globalSettings, yearLimit: 90 },
      },
    )

    expect(result.members).toEqual([
      { kind: 'added', text: 'Bob' },
      { kind: 'changed', text: 'Alice → Alicia' },
    ])
    expect(result.trips).toEqual([
      { kind: 'added', text: 'Alicia, Bob, Jan 10, 2026 – Jan 20, 2026' },
      {
        kind: 'changed',
        text: 'Alice → Alicia, Jan 10, 2026 – Jan 20, 2026 → Jan 10, 2026 – Jan 25, 2026 (notes changed)',
      },
      { kind: 'removed', text: 'Alice, Jan 5, 2026 – Jan 20, 2026' },
    ])
    expect(result.settings).toEqual([
      { kind: 'changed', text: 'Maximum days per year: 180 → 90' },
    ])
  })

  it('does not fail on unreadable dates', () => {
    const result = describeChanges(defaultState, {
      ...defaultState,
      trips: [{ ...trip, entryDate: 'soon' }],
    })
    expect(result.trips[0].text).toBe('Unknown, soon – Jan 20, 2026')
  })
})
