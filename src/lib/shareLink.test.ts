import { describe, expect, it } from 'vitest'
import { defaultState } from './plannerSync'
import { buildShareLink, readShareLink } from './shareLink'

const APP_URL = 'https://someone.github.io/family-visit-planner/'
const state = {
  ...defaultState,
  members: [{ id: 'm1', name: 'Zoë & 爸爸', color: '#f00', warnings: [] }],
  trips: [
    {
      id: 't1',
      memberIds: ['m1'],
      entryDate: '2026-01-10',
      departureDate: '2026-01-20',
      notes: '50% off + "free" bag? #1 %20',
    },
  ],
}

describe('share link', () => {
  it('keeps the path the app is served from', () => {
    expect(buildShareLink(state, APP_URL).startsWith(`${APP_URL}?data=`)).toBe(
      true,
    )
  })

  it('carries the data unchanged, including special characters', () => {
    const url = new URL(buildShareLink(state, APP_URL))
    expect(readShareLink(url.search)).toEqual(state)
  })

  it('reads links made before this change', () => {
    const old = `?data=${encodeURIComponent(JSON.stringify(state))}`
    expect(readShareLink(old)).toEqual(state)
  })

  it('ignores normal visits and rejects damaged links', () => {
    expect(readShareLink('')).toBeNull()
    expect(() => readShareLink('?data=%7B%22mem')).toThrow()
    expect(() => readShareLink('?data=%7B%7D')).toThrow()
  })
})
