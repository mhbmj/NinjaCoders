import React from 'react'

// Each spine is positioned relative to the shelf, from left to right.
const books = [
  [24, 21, 100, '#b7644a'], [46, 14, 89, '#e8b879'], [61, 26, 119, '#507877'],
  [88, 17, 107, '#efe2c7'], [106, 19, 84, '#b96547'], [126, 14, 97, '#739399'],
  [141, 24, 116, '#43617c'], [166, 16, 104, '#f0ce99'], [183, 21, 88, '#598580'],
  [205, 15, 98, '#b86047'], [221, 23, 111, '#e6b874'], [272, 21, 104, '#759799', -15],
]

export default function LibraryArtwork({ compact = false }) {
  return (
    <svg viewBox={compact ? '0 230 320 150' : '0 0 320 400'} aria-hidden="true"
      className={compact ? 'w-[42%] max-w-64' : 'w-full max-w-[20rem]'}>
      {!compact && <>
        <path d="M22 365V155a138 138 0 0 1 276 0v210" fill="none" stroke="#dcbb89" />
        <path d="M32 355V155a128 128 0 0 1 256 0v200" fill="#304866" />
        <circle cx="181" cy="127" r="52" fill="#f3d9a1" />
        <path d="M32 187Q76 123 143 163T288 142V298H32Z" fill="#879c99" />
        <path d="M32 221Q78 226 153 189T288 173V300H32Z" fill="#456d74" />
        <path d="M32 208Q86 179 180 220T288 206V355H32Z" fill="#233952" />
        <path d="M87 102q7-1 12 6 3-9 12-10m-9 24q6-1 10 5 2-7 10-9" fill="none" stroke="#f8e6bf" strokeWidth="2" />
      </>}
      {books.map(([x, width, height, color, angle = 0], i) => (
        <g key={x} transform={`translate(${x} 365) rotate(${angle})`}>
          <rect y={-height} width={width} height={height} rx="2" fill={color} />
          <path d={`M2 ${9-height}h${width-4}M2 -10h${width-4}M2 -14h${width-4}`}
            stroke={i % 2 ? '#604838' : '#ffe3ad'} />
          <rect x={width / 2 - 2} y={19-height} width="4" height={height / 3} fill="#172b42" opacity=".42" />
        </g>
      ))}
      <path d="M6 366H314M18 371H302" stroke="#dcbb89" strokeWidth="2" />
    </svg>
  )
}
