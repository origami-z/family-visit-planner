import { IconEye } from '@tabler/icons-react'
import type { ChangeLine } from '@/lib/describeChanges'
import { useFamilyPlanner } from '@/context/FamilyPlannerContext'
import { describeChanges } from '@/lib/describeChanges'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

const KIND_LABEL = { added: 'Added', changed: 'Changed', removed: 'Removed' }

function ChangeList({
  title,
  lines,
}: {
  title: string
  lines: Array<ChangeLine>
}) {
  if (lines.length === 0) return null
  return (
    <section>
      <h3 className="font-medium">{title}</h3>
      <ul className="mt-1 space-y-1">
        {lines.map((line, index) => (
          <li key={index} className="flex gap-2">
            <span
              className={`w-16 shrink-0 ${
                line.kind === 'removed'
                  ? 'text-destructive'
                  : 'text-muted-foreground'
              }`}
            >
              {KIND_LABEL[line.kind]}
            </span>
            <span className="min-w-0 wrap-break-word">{line.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Asks what to do with the data from a share link. */
export function SharedCopyDialog() {
  const { sharedCopy, sync } = useFamilyPlanner()
  if (sharedCopy?.mode !== 'ask') return null

  const { members, trips, settings } = describeChanges(
    sharedCopy.ownState,
    sharedCopy.data,
  )
  const same = members.length + trips.length + settings.length === 0
  // Replacing needs the family's latest data, to back it up and update it
  const connecting = sync.status === 'loading' || sync.status === 'connecting'

  return (
    <AlertDialog open>
      <AlertDialogContent className="data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Someone shared a planner with you</AlertDialogTitle>
          <AlertDialogDescription>
            {same
              ? 'It is the same as the data you already have.'
              : 'You can look at it without changing your own data. If you replace your data instead, this is what changes:'}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {!same && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Differences"
            className="max-h-[40vh] space-y-3 overflow-y-auto rounded-md border p-3 text-sm"
          >
            <ChangeList title="Members" lines={members} />
            <ChangeList title="Trips" lines={trips} />
            <ChangeList title="Settings" lines={settings} />
          </div>
        )}

        {!same && (
          <p className="text-sm">
            {connecting
              ? 'Connecting to cloud sync. You can replace your data once that is done.'
              : sync.status === 'synced'
                ? 'Replacing changes the data for your whole family. A backup is saved first, and you can restore it in Settings.'
                : 'Replacing cannot be undone. To keep a copy of your data, choose Keep my data and export it in Settings first.'}
          </p>
        )}

        <AlertDialogFooter className="sm:flex-wrap">
          <Button variant="outline" onClick={sharedCopy.discard}>
            Keep my data
          </Button>
          {!same && (
            <Button
              variant="destructive"
              disabled={connecting}
              onClick={sharedCopy.replaceOwn}
            >
              Replace my data
            </Button>
          )}
          <Button onClick={sharedCopy.view}>View temporarily</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Shown on every page while looking at a shared copy. */
export function SharedCopyBanner() {
  const { sharedCopy } = useFamilyPlanner()
  if (sharedCopy?.mode !== 'view') return null

  return (
    <div
      role="status"
      className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b bg-accent px-6 py-3 text-sm text-accent-foreground"
    >
      <p className="flex items-center gap-2">
        <IconEye className="h-4 w-4 shrink-0" />
        You are viewing a shared copy. Changes here are not saved or synced.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={sharedCopy.ask}>
          Replace my data…
        </Button>
        <Button size="sm" onClick={sharedCopy.discard}>
          Back to my data
        </Button>
      </div>
    </div>
  )
}
