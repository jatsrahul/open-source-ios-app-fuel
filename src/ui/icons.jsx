// Small stroke icon set (24 px grid). Decorative unless a `label` is given.
const P = {
  today: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0 M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0',
  trends: 'M4 19h16 M6 16v-4 M10 16V8 M14 16v-6 M18 16V5',
  trackers: 'M4 6h3 M4 12h3 M4 18h3 M10 6h10 M10 12h10 M10 18h10',
  library: 'M5 4h4v16H5z M10 4h4v16h-4z M15.5 5l3.6-.9 3 15.5-3.6.9z',
  settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6 M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4z M12 10.5a3.2 3.2 0 1 0 0 6.4a3.2 3.2 0 1 0 0-6.4',
  send: 'M5 12h13 M13 6l6 6-6 6',
  close: 'M6 6l12 12 M18 6L6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  undo: 'M9 14L4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  plate: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  scale: 'M5 4h14l1 16H4z M9 9a3 3 0 0 1 6 0 M12 9l1.5-2',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  dumbbell: 'M3 10v4 M6 7v10 M18 7v10 M21 10v4 M6 12h12',
  pill: 'M4.6 13.4l8.8-8.8a4.2 4.2 0 0 1 6 6l-8.8 8.8a4.2 4.2 0 0 1-6-6z M9 9l6 6',
  smoke: 'M3 15h14v3H3z M19 15v3 M21 15v3 M18 12c0-2 2-2 2-4s-2-2-2-4',
  cup: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M17 10h1.5a2.5 2.5 0 0 1 0 5H17 M8 3v2 M12 3v2',
  dot: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 11v5 M12 8h.01',
  good: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M8 12.5l2.7 2.7L16 10',
  warn: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
  edit: 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13 M15.5 15.5L20 20',
  share: 'M12 3v12 M7 8l5-5 5 5 M5 13v7h14v-7',
  download: 'M12 3v12 M7 10l5 5 5-5 M5 19h14',
  chart: 'M4 19h16 M6 15l4-5 4 3 5-7',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  star: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z',
  tag: 'M3 12V4h8l9 9-8 8z M7.5 7.5h.01'
}

export function Icon({ name, size = 22, label, stroke = 2, style }) {
  const d = P[name] || P.dot
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={stroke}
      stroke-linecap="round" stroke-linejoin="round" style={style}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      <path d={d} />
    </svg>
  )
}

export const TRACKER_ICON = { plate: 'plate', drop: 'drop', scale: 'scale', moon: 'moon', dumbbell: 'dumbbell', pill: 'pill', smoke: 'smoke', cup: 'cup', dot: 'dot' }
