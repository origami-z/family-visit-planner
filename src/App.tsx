import { useEffect, useState } from 'react'

import { FamilyPlannerProvider } from '@/context/FamilyPlannerContext'
import { ThemeProvider } from '@/context/ThemeContext'
import { readShareLink } from '@/lib/shareLink'
import { AppRouter } from '@/router'

import './styles.css'

// Loaded separately so the planner shows up without waiting for Firebase
const loadCloudStore = () =>
  import('@/lib/firebaseStore').then((m) => m.getFirebaseStore())

function openShareLink() {
  try {
    return { data: readShareLink(window.location.search), damaged: false }
  } catch {
    return { data: null, damaged: true }
  }
}

/** Takes the shared data out of the address, so a reload doesn't ask again. */
function clearShareLink() {
  if (!window.location.search) return
  const { pathname, hash } = window.location
  window.history.replaceState(window.history.state, '', pathname + hash)
}

export default function App() {
  const [link] = useState(openShareLink)

  useEffect(() => {
    if (!link.damaged) return
    clearShareLink()
    alert('This shared link is damaged or incomplete. Ask for a new one.')
  }, [link])

  return (
    <ThemeProvider>
      <FamilyPlannerProvider
        loadCloudStore={loadCloudStore}
        sharedData={link.data}
        onSharedDataDone={clearShareLink}
      >
        <AppRouter />
      </FamilyPlannerProvider>
    </ThemeProvider>
  )
}
