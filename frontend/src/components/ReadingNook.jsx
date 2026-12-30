import React from 'react'

export default function ReadingNook() {
  return <svg aria-hidden="true" viewBox="0 0 510 242" className="block h-auto w-full" fill="none">
    <defs>
      <linearGradient id="evening" x2="0" y2="1">
        <stop stopColor="#425398" /><stop offset=".6" stopColor="#b68093" /><stop offset="1" stopColor="#ffc17e" />
      </linearGradient>
      <linearGradient id="lamplight" x2="0" y2="1">
        <stop stopColor="#ffd990" stopOpacity=".44" /><stop offset="1" stopColor="#ffd990" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="paper">
        <stop stopColor="#e9b985" /><stop offset=".42" stopColor="#ffedc7" /><stop offset="1" stopColor="#fff6da" />
      </linearGradient>
      <clipPath id="window-arch"><path d="M108 196V113a91 91 0 0 1 182 0v83Z" /></clipPath>
    </defs>
    <path d="M98 197V113a101 101 0 0 1 202 0v84" stroke="#fdd293" strokeOpacity=".5" />
    <g clipPath="url(#window-arch)">
      <path fill="url(#evening)" d="M105 16H292V200H105z" />
      <circle cx="165" cy="82" r="36" fill="#ffda91" opacity=".12" />
      <circle cx="165" cy="82" r="24" fill="#fff1ba" />
      <path d="M108 113q40-25 75 4t65-7q33-23 51-9v98H108" fill="#86668c" />
      <path d="M105 116q61-2 89 21t79-9l27-7v88H105" fill="#495486" />
      <path d="M103 151q48-22 100 1t99-16v65H103" fill="#263860" />
      <path d="M202 22v178m-98-82h189" stroke="#202e52" strokeWidth="5" />
      <path d="M219 76q5-2 10 5 5-9 12-9m-17 19q4 0 7 4 3-6 7-6" stroke="#ffeaca" strokeWidth="1.7" strokeLinecap="round" />
    </g>
    <g fill="#ffdb92">
      {[[62,56,4],[322,39,5],[460,110,5],[84,98,2],[247,49,2],[177,42,2],[22,92,2],[414,37,2],[471,157,2]].map(([x,y,r]) =>
        <path key={x} transform={`translate(${x} ${y}) scale(${r / 5})`} d="M0-7 Q1-1 6 0Q1 1 0 7Q-1 1-6 0Q-1-1 0-7" />)}
    </g>
    <path d="M13 219H482l27 23H0Z" fill="#85504b" />
    <path d="M21 191H461l23 29H3Z" fill="#cc845a" />
    <path d="M4 220h480" stroke="#fcbc7c" strokeWidth="3" />
    <ellipse cx="227" cy="207" rx="186" ry="9" fill="#472e3e" opacity=".4" />
    <g strokeLinecap="round">
      <path d="M73 151Q61 108 31 97m39 60q11-41 51-54m-49 57Q45 125 23 130m47 25Q78 111 68 81" stroke="#75b9a2" strokeWidth="3" />
      <path d="M69 121Q39 99 67 72q17 30 2 49M60 116Q22 116 19 88q32 1 41 28M76 141q7-41 49-46-11 38-49 46" fill="#46988b" />
      <path d="M68 151q-37 1-53-27 37-6 53 27M76 128q19-19 8-47-21 17-8 47M77 144q32-20 50-7-15 18-50 7" fill="#80c6a1" />
      <path d="M46 149h54l-7 42a6 6 0 0 1-6 5H60a6 6 0 0 1-6-5Z" fill="#da714c" />
      <path d="M46 149h34l-4 47H60q-6 0-6-5" fill="#f3a268" />
      <rect x="41" y="146" width="64" height="10" rx="4" fill="#ffc48b" />
      <path d="M413 194 383 84 344 62" stroke="#f4b474" strokeWidth="6" strokeLinejoin="round" />
      <circle cx="383" cy="84" r="7" fill="#efd094" stroke="#a9644f" strokeWidth="3" />
      <path d="M388 196q0-12 22-12t26 12Z" fill="#336c75" />
      <path d="M295 91 350 108 385 206H172Z" fill="url(#lamplight)" />
      <g transform="rotate(22 327 84)">
        <circle cx="327" cy="96" r="12" fill="#fff5c3" />
        <path d="M290 96q3-40 37-40t37 40Z" fill="#56ab9c" />
        <path d="M290 96q3-40 37-40-18 7-16 40Z" fill="#83d1b3" />
        <rect x="287" y="93" width="80" height="6" rx="3" fill="#ffce80" />
      </g>
      {['#396b80','#e77e54','#4b4884'].map((color,i) =>
        <g key={color} transform={`translate(${107 + [0,9,3][i]} ${179 - 19*i})`}>
          <rect width="99" height="19" rx="5" fill={color} />
          <path d="M54 3h47q-5 7 0 13H54a6.5 6.5 0 1 1 0-13" fill="#ffe4b2" />
          <path d="M10 4v11m5-11v11m9-6h14" stroke="#ffd99b" strokeWidth="2" />
        </g>)}
      <path d="M362 162h12q17 15-13 22" stroke="#ffc98a" strokeWidth="6" />
      <path d="M323 156h43v23q0 17-21 17t-22-17Z" fill="#ffe1a6" />
      <ellipse cx="344.5" cy="156" rx="21.5" ry="4" fill="#9c5744" stroke="#ffe1a6" strokeWidth="3" />
      <path d="M339 144q-7-6 0-13t1-14m9 28q-6-5 1-12" stroke="#fff1d2" strokeWidth="2" opacity=".75" />
      <path d="m171 180 71 8 71-8 26 26-90 6-7 4-9-4-86-6Z" fill="#843d43" />
      <path d="m176 165 66 16 66-16 24 37-90 9-88-9Z" fill="#deac73" />
      <path d="M242 207q-27-19-85-9l19-38q40-6 66 13Z" fill="#fff3cd" />
      <path d="M242 207q21-19 86-9l-21-38q-42-6-65 13Z" fill="url(#paper)" />
      <path d="M182 168q28-3 49 8m-52-2q28-3 52 8m-56-2q28-3 44 5m37-9q16-10 45-8m-45 14q17-11 48-8m-44 13q17-10 47-7" stroke="#c28665" strokeOpacity=".65" strokeWidth="1.5" />
      <path d="m272 193 11-2 9 21-7-2-4 5Z" fill="#c94d45" />
    </g>
  </svg>
}
