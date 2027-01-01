import { format, isValid, parseISO } from 'date-fns'
import { diffPlanner } from './plannerSync'
import type { PlannerState, Trip } from '@/types/planner'

export interface ChangeLine {
  kind: 'added' | 'removed' | 'changed'
  text: string
}

export interface ChangeDescription {
  members: Array<ChangeLine>
  trips: Array<ChangeLine>
  settings: Array<ChangeLine>
}

const KIND_ORDER = { added: 0, changed: 1, removed: 2 }

const showDate = (value: string) => {
  const date = parseISO(value)
  return isValid(date) ? format(date, 'MMM d, yyyy') : value
}

const showDates = (trip: Trip) =>
  `${showDate(trip.entryDate)} – ${showDate(trip.departureDate)}`

const showPeople = (trip: Trip, state: PlannerState) =>
  trip.memberIds
    .map((id) => state.members.find((m) => m.id === id)?.name ?? 'Unknown')
    .join(', ')

function describeTripChange(
  before: Trip,
  after: Trip,
  current: PlannerState,
  next: PlannerState,
): string {
  const arrow = (from: string, to: string) =>
    from === to ? from : `${from} → ${to}`
  const people = arrow(showPeople(before, current), showPeople(after, next))
  const dates = arrow(showDates(before), showDates(after))
  const notes =
    (before.notes ?? '') === (after.notes ?? '') ? '' : ' (notes changed)'
  return `${people}, ${dates}${notes}`
}

/** Says in plain words what replacing `current` with `next` would do. */
export function describeChanges(
  current: PlannerState,
  next: PlannerState,
): ChangeDescription {
  const changes = diffPlanner(current, next)
  const byKind = (a: ChangeLine, b: ChangeLine) =>
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind]

  const members = Object.entries(changes.members).map(
    ([id, after]): ChangeLine => {
      const before = current.members.find((m) => m.id === id)
      if (!after) return { kind: 'removed', text: before?.name ?? id }
      if (!before) return { kind: 'added', text: after.name }
      return {
        kind: 'changed',
        text:
          before.name !== after.name
            ? `${before.name} → ${after.name}`
            : `${after.name}: color or warnings`,
      }
    },
  )

  const trips = Object.entries(changes.trips).map(([id, after]): ChangeLine => {
    const before = current.trips.find((t) => t.id === id)
    if (before && after) {
      return {
        kind: 'changed',
        text: describeTripChange(before, after, current, next),
      }
    }
    return after
      ? {
          kind: 'added',
          text: `${showPeople(after, next)}, ${showDates(after)}`,
        }
      : {
          kind: 'removed',
          text: before
            ? `${showPeople(before, current)}, ${showDates(before)}`
            : id,
        }
  })

  const settings: Array<ChangeLine> = []
  if (changes.globalSettings) {
    const before = current.globalSettings.yearLimit
    const after = changes.globalSettings.yearLimit
    settings.push({
      kind: 'changed',
      text:
        before !== after
          ? `Maximum days per year: ${before} → ${after}`
          : 'Warning settings',
    })
  }

  return {
    members: members.sort(byKind),
    trips: trips.sort(byKind),
    settings,
  }
}
