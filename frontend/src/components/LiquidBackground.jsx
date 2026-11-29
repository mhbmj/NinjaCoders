import React from 'react'

const LiquidBackground = () => {
  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10 bg-slate-950">
      {/* Deep Mesh Gradient Base */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.25),rgba(255,255,255,0))]" />

      {/* Floating Liquid Orb 1 (Vibrant Cyan / Blue) */}
      <div className="absolute top-[-10%] right-[10%] w-[550px] h-[550px] rounded-full bg-gradient-to-tr from-cyan-500/25 to-blue-600/30 blur-[120px] animate-orb-1" />

      {/* Floating Liquid Orb 2 (Rich Indigo / Violet) */}
      <div className="absolute top-[35%] left-[-10%] w-[600px] h-[600px] rounded-full bg-gradient-to-br from-indigo-600/30 via-purple-600/20 to-pink-500/15 blur-[140px] animate-orb-2" />

      {/* Floating Liquid Orb 3 (Teal / Emerald Shimmer) */}
      <div className="absolute bottom-[-15%] right-[25%] w-[650px] h-[650px] rounded-full bg-gradient-to-tl from-teal-500/20 via-blue-700/25 to-indigo-900/30 blur-[130px] animate-orb-3" />

      {/* Subtle Noise / Refraction Texture overlay */}
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]" />
    </div>
  )
}

export default LiquidBackground
