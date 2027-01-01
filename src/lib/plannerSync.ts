import type {
  FamilyMember,
  GlobalSettings,
  PlannerState,
  Trip,
} from '@/types/planner'

/** Changed entries by id; `null` means the entry was deleted. */
export interface PlannerChanges {
  members: Record<string, FamilyMember | null>
  trips: Record<string, Trip | null>
  globalSettings?: GlobalSettings
}

/** Shape of the shared cloud document: entries keyed by id, so that two people
 * editing different entries never overwrite each other. */
export interface CloudPlannerDoc {
  members?: Record<string, FamilyMember>
  trips?: Record<string, Trip>
  globalSettings?: GlobalSettings
}

export const defaultState: PlannerState = {
  members: [],
  trips: [],
  globalSettings: {
    warnings: {
      enabled: true,
      rules: [],
    },
    yearLimit: 180,
  },
}

/** JSON with sorted keys and no undefined values, for comparing by value. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : v,
  )
}

function diffEntries<T extends { id: string }>(
  prev: Array<T>,
  next: Array<T>,
): Record<string, T | null> {
  const before = new Map(prev.map((entry) => [entry.id, entry]))
  const after = new Map(next.map((entry) => [entry.id, entry]))
  const changes: Record<string, T | null> = {}

  for (const [id, entry] of after) {
    const old = before.get(id)
    if (!old || canonical(old) !== canonical(entry)) changes[id] = entry
  }
  for (const id of before.keys()) {
    if (!after.has(id)) changes[id] = null
  }
  return changes
}

export function diffPlanner(
  prev: PlannerState,
  next: PlannerState,
): PlannerChanges {
  const changes: PlannerChanges = {
    members: diffEntries(prev.members, next.members),
    trips: diffEntries(prev.trips, next.trips),
  }
  if (canonical(prev.globalSettings) !== canonical(next.globalSettings)) {
    changes.globalSettings = next.globalSettings
  }
  return changes
}

export function hasChanges(changes: PlannerChanges): boolean {
  return (
    Object.keys(changes.members).length > 0 ||
    Object.keys(changes.trips).length > 0 ||
    changes.globalSettings !== undefined
  )
}

function applyEntries<T extends { id: string }>(
  entries: Array<T>,
  changes: Record<string, T | null>,
): Array<T> {
  const result = new Map(entries.map((entry) => [entry.id, entry]))
  for (const [id, entry] of Object.entries(changes)) {
    if (entry) result.set(id, entry)
    else result.delete(id)
  }
  return [...result.values()]
}

export function applyChanges(
  state: PlannerState,
  changes: PlannerChanges,
): PlannerState {
  return {
    members: applyEntries(state.members, changes.members),
    trips: applyEntries(state.trips, changes.trips),
    globalSettings: changes.globalSettings ?? state.globalSettings,
  }
}

/** Adds this device's entries to the family's. The family's version wins when
 * both have the same entry. */
export function mergeIntoCloud(
  local: PlannerState,
  cloud: PlannerState,
): PlannerState {
  const add = <T extends { id: string }>(ours: Array<T>, theirs: Array<T>) => {
    const known = new Set(theirs.map((entry) => entry.id))
    return [...theirs, ...ours.filter((entry) => !known.has(entry.id))]
  }
  return {
    members: add(local.members, cloud.members),
    trips: add(local.trips, cloud.trips),
    globalSettings: cloud.globalSettings,
  }
}

export function isEmptyPlanner(state: PlannerState): boolean {
  return state.members.length === 0 && state.trips.length === 0
}

/** A document has no order of its own, so use a stable, readable one. */
export function fromCloudDoc(doc: CloudPlannerDoc): PlannerState {
  return {
    members: Object.values(doc.members ?? {}).sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    ),
    trips: Object.values(doc.trips ?? {}).sort(
      (a, b) =>
        a.entryDate.localeCompare(b.entryDate) || a.id.localeCompare(b.id),
    ),
    globalSettings: doc.globalSettings ?? defaultState.globalSettings,
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Checks a file before it replaces the whole family's data. */
export function isPlannerState(value: unknown): value is PlannerState {
  return (
    isRecord(value) &&
    Array.isArray(value.members) &&
    value.members.every(
      (m) => isRecord(m) && !!m.id && typeof m.name === 'string',
    ) &&
    Array.isArray(value.trips) &&
    value.trips.every(
      (t) =>
        isRecord(t) &&
        !!t.id &&
        Array.isArray(t.memberIds) &&
        typeof t.entryDate === 'string' &&
        typeof t.departureDate === 'string',
    ) &&
    isRecord(value.globalSettings) &&
    typeof value.globalSettings.yearLimit === 'number'
  )
}
