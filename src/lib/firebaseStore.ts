import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  FieldPath,
  collection,
  connectFirestoreEmulator,
  deleteField,
  doc,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  writeBatch,
} from 'firebase/firestore'
import { fromCloudDoc } from './plannerSync'
import type { CloudBackup, CloudStore } from './cloudStore'
import type { CloudPlannerDoc } from './plannerSync'

// This config only identifies the project and is public by design. Access is
// controlled by the Firestore security rules (see README).
const firebaseConfig = {
  apiKey: 'AIzaSyC8o7WCjDgJqFxtM-khMo8SHxrsZE1NZ7k',
  authDomain: 'family-visit-planner-84628.firebaseapp.com',
  projectId: 'family-visit-planner-84628',
  storageBucket: 'family-visit-planner-84628.firebasestorage.app',
  messagingSenderId: '849301732372',
  appId: '1:849301732372:web:8aadb0e98c8d29111ffb01',
}

const MAX_BACKUPS_LISTED = 30

function createFirebaseStore(): CloudStore {
  const app = initializeApp(firebaseConfig)
  const auth = getAuth(app)
  const db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    // Keeps the data and unsent changes on the device while offline
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  })

  // Lets development run against local emulators instead of the family's data
  if (import.meta.env.VITE_FIREBASE_EMULATOR === 'true') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099')
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }

  const familyDoc = doc(db, 'families', 'main')
  const backups = collection(familyDoc, 'backups')

  return {
    onUserChange: (callback) =>
      onAuthStateChanged(auth, (user) =>
        callback(user ? (user.email ?? 'Google account') : null),
      ),

    signIn: async () => {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      await signInWithPopup(auth, provider)
    },

    signOut: () => signOut(auth),

    subscribe: (onData, onError) =>
      onSnapshot(
        familyDoc,
        // Needed to learn that the server agrees a document doesn't exist
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!snapshot.exists()) {
            // While offline, a missing document may just not be downloaded yet
            if (!snapshot.metadata.fromCache) onData({ state: null })
            return
          }
          const data = snapshot.data() as CloudPlannerDoc & {
            lastBackupDate?: string
          }
          onData({
            state: fromCloudDoc(data),
            lastBackupDate: data.lastBackupDate,
          })
        },
        onError,
      ),

    write: async (changes, backup) => {
      const data: Record<string, unknown> = {}
      const mergeFields: Array<FieldPath> = []

      for (const key of ['members', 'trips'] as const) {
        const entries = Object.entries(changes[key])
        if (entries.length === 0) continue
        data[key] = Object.fromEntries(
          entries.map(([id, entry]) => [id, entry ?? deleteField()]),
        )
        mergeFields.push(...entries.map(([id]) => new FieldPath(key, id)))
      }
      if (changes.globalSettings) {
        data.globalSettings = changes.globalSettings
        mergeFields.push(new FieldPath('globalSettings'))
      }

      const batch = writeBatch(db)
      if (backup) {
        data.lastBackupDate = backup.date
        mergeFields.push(new FieldPath('lastBackupDate'))
        batch.set(doc(backups, new Date().toISOString()), {
          createdAt: new Date().toISOString(),
          label: backup.label,
          state: backup.state,
        })
      }
      // Replaces only the listed fields, and creates the document if needed
      batch.set(familyDoc, data, { mergeFields })
      await batch.commit()
    },

    listBackups: async () => {
      const result = await getDocs(
        query(backups, orderBy('createdAt', 'desc'), limit(MAX_BACKUPS_LISTED)),
      )
      return result.docs.map(
        (d) => ({ ...d.data(), id: d.id }) as unknown as CloudBackup,
      )
    },
  }
}

let store: CloudStore | undefined

export function getFirebaseStore(): CloudStore {
  store ??= createFirebaseStore()
  return store
}
