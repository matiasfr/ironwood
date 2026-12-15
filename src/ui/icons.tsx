const shapes = {
  view: 'M8.8 11V5a1.7 1.7 0 0 1 3.4 0v5-7a1.7 1.7 0 0 1 3.4 0v7-4.8a1.7 1.7 0 0 1 3.4 0v6.4-3a1.6 1.6 0 0 1 3.2 0v5.2C22 19 19 22 14 22c-3 0-5-1-7-4l-4-6a2 2 0 0 1 3-2l3 3z',
  build: 'M8 2 4 22M16 2l4 20M6 5h12M5 9h14M4 14h16M2 20h20',
  junction: 'M5 3v18M10 3v18M10 20C10 9 19 12 19 3M5 19C5 8 14 10 14 3M3 5h9M3 18h9M13 4l8 2M11 9l6 4',
  adjust: 'M4 16C4 7 9 4 17 4M2 17h5v5H2zM17 2h5v5h-5zM10 18l8-8 3 3-8 8-4 1zM16 12l3 3',
  remove: 'm3 13 10-10a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8l-5-5a2 2 0 0 1 0-3zM7 9l8 8M10 21h12',
  undo: 'M3 10h11a6 6 0 0 1 0 12h-3M3 10l6-6M3 10l6 6',
  redo: 'M21 10H10a6 6 0 0 0 0 12h3M21 10l-6-6M21 10l-6 6',
  reset: 'M4 10a8.3 8.3 0 1 1 1.4 7M4 4v6h6',
  left: 'M5 6 2 10l5 3M2 10c2-3 6-4 10-4 6 0 10 3 10 6s-4 6-10 6c-3 0-6-1-8-2',
  right: 'm19 6 3 4-5 3m5-3c-2-3-6-4-10-4C6 6 2 9 2 12s4 6 10 6c3 0 6-1 8-2',
  fit: 'M3 9V4h5M16 4h5v5m0 6v5h-5M8 20H3v-5m3-3 6-4 6 4-6 4z',
  plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
  follow: 'M12 2v4m0 12v4M2 12h4m12 0h4M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0m5 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  settings: 'm10 2-.7 2.5-2 .95L5 4.4 2.9 8l2 1.7-.2 2.3-2.1 1.8L4.5 18l2.8-1 1.9 1.3.7 3h4.2l.7-3 2-1.3 2.7 1 2-4.2-2.2-1.8-.2-2.3 2-1.7L19 4.4l-2.3 1-2-.9L14 2z M8.5 11.6a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8a5.5 5.5 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 10l6 6m0-6-6 6',
  network: 'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15',
  help: 'M2.75 12a9.25 9.25 0 1 0 18.5 0 9.25 9.25 0 1 0-18.5 0M9 9a3 3 0 1 1 4.5 2.6c-1.5.9-1.5 1.4-1.5 2.6M12 17v.1',
  close: 'M6 6l12 12M6 18 18 6', check: 'M4 12l5 5L20 6',
  play: 'M7 4v16l13-8z', pause: 'M7 4v16h3V4zM14 4v16h3V4z',
  end: 'M5 5h14v14H5z',
  station: 'M2 10l10-7 10 7M5 9v11h14V9M3 20h18M10 20v-6h4v6M12 8v2',
  chevron: 'm9 6 6 6-6 6', previous: 'm15 6-6 6 6 6', bend: 'M2 17Q12-5 22 17M3 17h18M12 3v11',
  stop: 'M5 21V3h13l-3 4 3 4H5M2 21h6',
  train: 'M2 6h9M3 6v10h17v-6h-3V7h1V5h-4v2h1v3h-5V6M6 9v2M3 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M12 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M19 16l3 4h-3',
  pointer: 'M11 2 3 21l8-4 8 4z',
}
export type SymbolName = keyof typeof shapes
export function Icon({ name, size = 22 }: { name: SymbolName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d={shapes[name]}/></svg>
}

export function Crest() {
  return <svg class="crest" aria-hidden="true" viewBox="0 0 64 52" fill="currentColor">
    <path d="M3 40h58v2H3zm5 5h48v1H8zm7 3h34v1H15zM7 17h18l2 3H6zm1 5h17v5h15v-6h-2v-3h9v3h-2v6h4l4 4v3H8zm3 1v6h4v-6zm6 0v6h5v-6z" fill-rule="evenodd"/>
    <path d="M27 26a4 4 0 0 1 8 0zM5 34h50l5 5h-7l-3-4H5zm13 1a5 5 0 1 1-10 0 5 5 0 1 1 10 0m13 0a5 5 0 1 1-10 0 5 5 0 1 1 10 0m13 0a5 5 0 1 1-10 0 5 5 0 1 1 10 0"/>
    <path d="M42 16C33 7 23 17 15 8c8 4 14-6 23 0 4 2 6 4 4 8M43 12c0-8 6-5 7-10 1 8-4 6-7 10"/>
    <path stroke="#284139" stroke-width="2.2" fill="none" d="M13 35h26"/>
  </svg>
}
