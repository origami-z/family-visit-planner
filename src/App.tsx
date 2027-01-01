import { useEffect } from 'react'

import { FamilyPlannerProvider } from '@/context/FamilyPlannerContext'
import { ThemeProvider } from '@/context/ThemeContext'
import { readShareLink } from '@/lib/shareLink'
import { AppRouter } from '@/router'

import './styles.css'

// Loaded separately so the planner shows up without waiting for Firebase
const loadCloudStore = () =>
  import('@/lib/firebaseStore').then((m) => m.getFirebaseStore())

export default function App() {
  useEffect(() => {
    try {
      const shared = readShareLink(window.location.search)
      if (!shared) return
      localStorage.setItem('family-planner-data', JSON.stringify(shared))
      window.location.href = import.meta.env.BASE_URL
    } catch (error) {
      console.error('Error loading shared data:', error)
    }
  }, [])

  return (
    <ThemeProvider>
      <FamilyPlannerProvider loadCloudStore={loadCloudStore}>
        <AppRouter />
      </FamilyPlannerProvider>
    </ThemeProvider>
  )
}
