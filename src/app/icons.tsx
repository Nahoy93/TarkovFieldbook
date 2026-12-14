/** Line icons on a 24 px grid, drawn with the text colour. */
const P = {
  home: 'M3 10.5 12 3.5l9 7V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z',
  quests: 'M10 6.5h10M10 12h10M10 17.5h10M3.5 6.5l1.5 1.5 2.5-3M3.5 12l1.5 1.5 2.5-3M4 17.5h3',
  map: 'M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2-6-2zM9 4.5v13M15 6.5v13',
  hideout: 'M2.5 20.5h19M4.5 20.5V10l7.5-5.5 7.5 5.5v10.5M9.5 20.5v-5.5h5v5.5M9.5 11h5',
  items: 'M20.5 7.5 12 3 3.5 7.5v9L12 21l8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.2l8.5 4.6',
  story: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20.5 20.5l-5-5',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M4.5 12.5l5 5 10-11',
  right: 'M9 5.5l6.5 6.5L9 18.5',
  left: 'M15 5.5 8.5 12l6.5 6.5',
  down: 'M5.5 9l6.5 6.5L18.5 9',
  up: 'M5.5 15 12 8.5l6.5 6.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  lock: 'M6.5 10.5V8a5.5 5.5 0 0 1 11 0v2.5M5 10.5h14v10H5zM12 14.5v2.5',
  unlock: 'M6.5 10.5V8a5.5 5.5 0 0 1 10.5-2.3M5 10.5h14v10H5zM12 14.5v2.5',
  key: 'M14.5 9.5a5 5 0 1 0-4.8 6.5M12.7 12.3l8.3 8.2M17 16.5l2-2M19 18.5l1.5-1.5',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z',
  beacon: 'M12 2.5v2M9 21.5l1.5-12h3l1.5 12M8 21.5h8M9.5 9.5h5M6 5.5l2 1.5M18 5.5 16 7M10.5 14.5h3',
  me: 'M20.5 3.5 3.5 10.5l7.5 2.5 2.5 7.5z',
  target: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 2v4M12 18v4M2 12h4M18 12h4',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  pin: 'M12 21.5s-6.5-6-6.5-11.5a6.5 6.5 0 0 1 13 0c0 5.5-6.5 11.5-6.5 11.5zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  hand: 'M3 13.5h3.5l3.5-1.5h4a1.5 1.5 0 0 1 0 3h-3M14 15h4l3-2.5M3 20.5h5l5-1.5 8.5-5.5M8 3.5h8v6H8zM12 3.5v6',
  find: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20.5 20.5l-5-5M8 10.5h5M10.5 8v5',
  plant: 'M12 3v9M8.5 8.5 12 12l3.5-3.5M4 14.5h16l-1.5 6h-13z',
  flag: 'M5 21.5V3.5M5 4.5h12.5l-2.5 4 2.5 4H5',
  exit: 'M14 4.5h5v15h-5M3.5 12h11M10.5 8l4 4-4 4',
  wrench: 'M14.5 6.5a4 4 0 0 1 5.3-1.3l-2.8 2.8.5 2 2 .5 2.8-2.8a4 4 0 0 1-5.6 4.6L8 21a2 2 0 0 1-3-3l8.7-8.7a4 4 0 0 1 .8-2.8z',
  coin: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM14.5 9a2.5 2 0 0 0-2.5-1.5c-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2A2.5 2 0 0 1 9.5 15M12 6v1.5M12 16.5V18',
  dot: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  external: 'M14 4.5h5.5V10M19.5 4.5l-9 9M17 13.5v5.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1H11',
  undo: 'M9 14.5 4 9.5l5-5M4.5 9.5H15a5.5 5.5 0 0 1 0 11h-3',
  layers: 'M12 3.5 2.5 8.5l9.5 5 9.5-5zM2.5 12.5l9.5 5 9.5-5M2.5 16.5l9.5 5 9.5-5',
  expand: 'M4.5 9.5v-5h5M14.5 4.5h5v5M19.5 14.5v5h-5M9.5 19.5h-5v-5',
  shrink: 'M9.5 4.5v5h-5M19.5 9.5h-5v-5M14.5 19.5v-5h5M4.5 14.5h5v5',
  zap: 'M13 2.5 4.5 13.5H12l-1 8 8.5-11H12z',
  raid: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  folder: 'M3 6.5a1.5 1.5 0 0 1 1.5-1.5h5l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z',
  download: 'M12 3.5v12M7 10.5l5 5 5-5M4 20.5h16',
  copy: 'M8.5 8.5h11v11h-11zM15.5 8.5V4.5h-11v11h4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5v.2a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1h-.2a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1h.2a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5v.5',
  alert: 'M12 3.5 2 20.5h20zM12 10v4.5M12 17.5v.5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  bell: 'M18 16v-5a6 6 0 0 0-12 0v5l-1.5 2.5h15zM10 21.5h4',
  chat: 'M4.5 4.5h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 4v-4h-1a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zM8 9.5h8M8 12.5h5',
  send: 'M20.5 3.5 3.5 10.5l7 3 3 7zM10.5 13.5l10-10',
  sound: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.5 4.5 0 0 1 0 6M18.5 6a8.5 8.5 0 0 1 0 12',
  stop: 'M7 7h10v10H7z',
  trophy: 'M8 3.5h8v6a4 4 0 0 1-8 0zM8 5.5H4.5v1.5A3.5 3.5 0 0 0 8 10.5M16 5.5h3.5v1.5a3.5 3.5 0 0 1-3.5 3.5M12 13.5v4M8.5 20.5h7M9.5 17.5h5v3h-5z',
  sparkle: 'M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
  filter: 'M3.5 5h17l-6.5 7.5v6l-4 2v-8z',
  sort: 'M7 4.5v15M3.5 16 7 19.5l3.5-3.5M17 19.5v-15M13.5 8 17 4.5 20.5 8',
  keyboard: 'M2.5 6.5h19v11h-19zM6 10h.5M9.5 10h.5M13 10h.5M16.5 10h.5M7.5 14h9',
  image: 'M3.5 5h17v14h-17zM3.5 16l5-5 4 4 2.5-2.5 5.5 5.5M15.5 9.5a1 1 0 1 0 0-.1',
  refresh: 'M20 11.5A8 8 0 0 0 5.5 7M4 12.5A8 8 0 0 0 18.5 17M5.5 3v4h4M18.5 21v-4h-4',
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM3.5 21a8.5 8.5 0 0 1 17 0',
  users: 'M9 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 20.5a7 7 0 0 1 14 0M15.5 3.8a4 4 0 0 1 0 7.4M18.5 14.2a7 7 0 0 1 3.5 6.3',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h2.5M20 14v2.5',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.6l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.4l1.2-1.2',
  live: 'M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM8 16a5.5 5.5 0 0 1 0-8M16 8a5.5 5.5 0 0 1 0 8M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14',
  trash: 'M4 6.5h16M9.5 6.5V4h5v2.5M6 6.5l1 14h10l1-14',
  play: 'M7 4.5v15l12-7.5z',
  palette: 'M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-4 3.5h-2a2 2 0 0 0-1.5 3.3A1.5 1.5 0 0 1 12 21zM7.5 11.5h.1M10 7.5h.1M15 7.5h.1',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
  skull: 'M12 3a8 8 0 0 0-8 8c0 2.7 1.4 4.5 3 5.5V20h10v-3.5c1.6-1 3-2.8 3-5.5a8 8 0 0 0-8-8zM9 12.5a1.5 1.5 0 1 0 0-.1M15 12.5a1.5 1.5 0 1 0 0-.1M10.5 20v-2.5M13.5 20v-2.5',
  gun: 'M2.5 9.5h15l2-2h2v4h-6l-1 2.5h-3l-.5-1.5h-2l-1.5 5h-3.5l1.5-5h-3z',
  phone: 'M7.5 2.5h9v19h-9zM11 18.5h2',
  box: 'M3.5 7.5h17v13h-17zM2.5 3.5h19v4h-19zM10 11.5h4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
} as const;

export type IconName = keyof typeof P;

export function Ico({ n, className, title }: { n: IconName; className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`ico${className ? ` ${className}` : ''}`} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={P[n]} />
    </svg>
  );
}

/** An icon for each objective type of the data; the label is `objective.<type>` in the translations. */
const OBJECTIVE = {
  shoot: 'target',
  visit: 'eye',
  findItem: 'find',
  findQuestItem: 'find',
  giveItem: 'hand',
  giveQuestItem: 'hand',
  plantItem: 'plant',
  plantQuestItem: 'plant',
  mark: 'flag',
  extract: 'exit',
  buildWeapon: 'wrench',
  sellItem: 'coin',
  other: 'info',
} as const satisfies Record<string, IconName>;

export type ObjectiveKind = keyof typeof OBJECTIVE;

export const objectiveKind = (type: string): ObjectiveKind => (type in OBJECTIVE ? (type as ObjectiveKind) : 'other');
export const objectiveIcon = (type: string): IconName => OBJECTIVE[objectiveKind(type)];
