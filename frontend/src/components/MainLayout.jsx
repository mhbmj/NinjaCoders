import React from 'react'
import { useLocation, useMatch } from 'react-router-dom'
import GlassToaster from './GlassToaster'
import Navbar from './Navbar'

export default function MainLayout({ children }) {
  const { pathname } = useLocation()
  const dashboard = useMatch('/dashboard/*')
  const reader = useMatch('/resources/:id/read')
  return (
    <div className="min-h-screen relative flex flex-col bg-[#faf9f5] dark:bg-[#101722] font-sans selection:bg-indigo-700 selection:text-white dark:selection:bg-cyan-800">
      <GlassToaster />

      {!reader && <Navbar />}

      <main className={reader ? 'flex-1' : 'flex-1 pb-12'}>
        <div key={dashboard ? 'dashboard' : pathname} className={dashboard ? undefined : 'page-enter'}>
          {children}
        </div>
      </main>
    </div>
  )
}
