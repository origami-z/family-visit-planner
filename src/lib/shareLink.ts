import { isPlannerState } from './plannerSync'
import type { PlannerState } from '@/types/planner'

/** Link that opens the app with a copy of the data. `appUrl` must include the
 * path the app is served from, e.g. https://someone.github.io/planner/ */
export function buildShareLink(state: PlannerState, appUrl: string): string {
  const url = new URL(appUrl)
  url.searchParams.set('data', JSON.stringify(state))
  return url.toString()
}

/** Data carried by a share link, or `null` if the page wasn't opened by one.
 * Throws when the link is damaged. */
export function readShareLink(search: string): PlannerState | null {
  const param = new URLSearchParams(search).get('data')
  if (!param) return null
  const data: unknown = JSON.parse(param)
  if (!isPlannerState(data)) throw new Error('Not a planner share link')
  return data
}
