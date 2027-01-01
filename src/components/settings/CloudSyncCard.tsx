import { useState } from 'react'
import { format } from 'date-fns'
import {
  IconBrandGoogle,
  IconCloudCheck,
  IconHistory,
  IconLogout,
} from '@tabler/icons-react'
import type { CloudBackup } from '@/lib/cloudStore'
import { useFamilyPlanner } from '@/context/FamilyPlannerContext'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

export function CloudSyncCard() {
  const { state, sync, importData, sharedCopy } = useFamilyPlanner()
  const [backups, setBackups] = useState<Array<CloudBackup> | null>(null)
  const [backupError, setBackupError] = useState(false)

  // Everything here is about the user's own data, not a shared copy
  if (sync.status === 'unavailable' || sharedCopy?.mode === 'view') return null

  const handleShowBackups = async () => {
    setBackupError(false)
    try {
      setBackups(await sync.listBackups())
    } catch {
      setBackupError(true)
    }
  }

  const handleRestore = (backup: CloudBackup) => {
    const when = format(new Date(backup.id), 'PPp')
    if (
      window.confirm(
        `Replace the whole family's data with the backup from ${when}? The current data is backed up first.`,
      )
    ) {
      importData(backup.state, 'Before restoring a backup')
      setBackups(null)
    }
  }

  const signOutButton = (
    <Button variant="outline" onClick={() => void sync.signOut()}>
      <IconLogout className="h-4 w-4 mr-2" />
      Sign out
    </Button>
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Family Cloud Sync</CardTitle>
        <CardDescription>
          Keep the planner safe online and shared with your family
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {sync.error && (
          <Alert variant="destructive">
            <AlertDescription>{sync.error}</AlertDescription>
          </Alert>
        )}

        {(sync.status === 'loading' || sync.status === 'connecting') && (
          <p className="text-sm text-muted-foreground">Connecting…</p>
        )}

        {sync.status === 'signed-out' && (
          <>
            <p className="text-sm text-muted-foreground">
              Your data is saved only on this device. Sign in to sync it.
            </p>
            <Button onClick={() => void sync.signIn()}>
              <IconBrandGoogle className="h-4 w-4 mr-2" />
              Sign in with Google
            </Button>
          </>
        )}

        {sync.status === 'error' && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={sync.retry}>Try again</Button>
            {sync.email && signOutButton}
          </div>
        )}

        {sync.status === 'choose' && (
          <>
            <p className="text-sm">
              Your family already has data in the cloud, and this device has
              different data ({count(state.members.length, 'member')},{' '}
              {count(state.trips.length, 'trip')}). What should happen to it?
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => sync.resolveChoice('use-family')}>
                Use the family&apos;s data
              </Button>
              <Button
                variant="outline"
                onClick={() => sync.resolveChoice('merge')}
              >
                Add this device&apos;s data to it
              </Button>
              {signOutButton}
            </div>
            <p className="text-sm text-muted-foreground">
              Either way, a backup is kept. Adding can create duplicates if the
              same trips were typed in on both devices.
            </p>
          </>
        )}

        {sync.status === 'synced' && (
          <>
            <p className="flex items-center gap-2 text-sm">
              <IconCloudCheck className="h-4 w-4 shrink-0" />
              Syncing as {sync.email}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => void handleShowBackups()}
              >
                <IconHistory className="h-4 w-4 mr-2" />
                Show backups
              </Button>
              {signOutButton}
            </div>
            {backupError && (
              <p className="text-sm text-destructive">
                Could not load the backups. Please try again.
              </p>
            )}
            {backups?.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No backups yet. One is made before the first change of each day.
              </p>
            )}
            {backups && backups.length > 0 && (
              <ul className="divide-y rounded-md border">
                {backups.map((backup) => (
                  <li
                    key={backup.id}
                    className="flex items-center justify-between gap-4 p-3 text-sm"
                  >
                    <div>
                      <div>{format(new Date(backup.id), 'PPp')}</div>
                      <div className="text-muted-foreground">
                        {backup.label} ·{' '}
                        {count(backup.state.members.length, 'member')},{' '}
                        {count(backup.state.trips.length, 'trip')}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRestore(backup)}
                    >
                      Restore
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
