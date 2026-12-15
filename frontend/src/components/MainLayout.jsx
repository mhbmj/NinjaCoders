import React from 'react'
import { useLocation, useMatch } from 'react-router-dom'
import GlassToaster from './GlassToaster'
import LiquidBackground from './LiquidBackground'
import Navbar from './Navbar'

export default function MainLayout({ children }) {
  const { pathname } = useLocation()
  const dashboard = useMatch('/dashboard/*')
  return (
    <div className="min-h-screen relative flex flex-col font-sans selection:bg-blue-500 selection:text-white dark:selection:bg-cyan-500 transition-colors duration-300">
      {/* Animated Liquid Glass Background Orbs */}
      <LiquidBackground />

      <GlassToaster />

      <Navbar />

      <main className="flex-1 pb-12">
        <div key={dashboard ? 'dashboard' : pathname} className={dashboard ? undefined : 'page-enter'}>
          {children}
        </div>
      </main>
    </div>
  )
}
