import React from 'react'

const LiquidBackground = () => {
  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10 bg-gradient-to-br from-slate-50 via-slate-100/70 to-blue-50/40 dark:from-slate-950 dark:via-[#0c1222] dark:to-slate-950 transition-colors duration-500">
      {/* Mesh radial shimmer */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-10%,rgba(59,130,246,0.12),rgba(255,255,255,0))] dark:bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(99,102,241,0.25),rgba(255,255,255,0))]" />

      {/* Floating Liquid Orb 1 (Cyan / Sky) */}
      <div className="absolute top-[-10%] right-[10%] w-[550px] h-[550px] rounded-full bg-gradient-to-tr from-cyan-400/20 to-blue-500/20 dark:from-cyan-500/25 dark:to-blue-600/30 blur-[100px] animate-orb-1" />

      {/* Floating Liquid Orb 2 (Indigo / Purple) */}
      <div className="absolute top-[35%] left-[-10%] w-[600px] h-[600px] rounded-full bg-gradient-to-br from-indigo-300/20 via-purple-300/15 to-pink-300/15 dark:from-indigo-600/30 dark:via-purple-600/20 dark:to-pink-500/15 blur-[120px] animate-orb-2" />

      {/* Floating Liquid Orb 3 (Teal / Emerald) */}
      <div className="absolute bottom-[-15%] right-[25%] w-[650px] h-[650px] rounded-full bg-gradient-to-tl from-teal-300/20 via-sky-300/20 to-blue-200/20 dark:from-teal-500/20 dark:via-blue-700/25 dark:to-indigo-900/30 blur-[110px] animate-orb-3" />

      {/* Subtle ambient frost layer */}
      <div className="absolute inset-0 bg-white/30 dark:bg-slate-950/50 backdrop-blur-[1px] transition-colors duration-500" />
    </div>
  )
}

export default LiquidBackground
