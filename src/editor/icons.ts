const svg = (paths: string, size = 14): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  logo: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 2L17 6V14L10 18L3 14V6L10 2Z" stroke="#3b82f6" stroke-width="1.5" fill="#1e293b"/>
    <path d="M10 2V10M10 10L17 6M10 10L3 6" stroke="#60a5fa" stroke-width="1.2"/>
    <circle cx="10" cy="10" r="2" fill="#f59e0b"/>
  </svg>`,
  undo: svg('<path d="M4 6H10.5C12.7 6 14 7.5 14 9.5C14 11.5 12.7 13 10.5 13H6"/><path d="M6.5 3.5L4 6L6.5 8.5"/>'),
  redo: svg('<path d="M12 6H5.5C3.3 6 2 7.5 2 9.5C2 11.5 3.3 13 5.5 13H10"/><path d="M9.5 3.5L12 6L9.5 8.5"/>'),
  save: svg('<path d="M3 2.5H11L13.5 5V13.5H3V2.5Z"/><path d="M5.5 2.5V6H10V2.5"/><path d="M5.5 13.5V9.5H10.5V13.5"/>'),
  select: svg('<path d="M3.5 2.5L6.5 13L8.5 8.5L13 6.5L3.5 2.5Z"/>'),
  move: svg('<path d="M8 2V14M2 8H14"/><path d="M6 4L8 2L10 4M6 12L8 14L10 12M4 6L2 8L4 10M12 6L14 8L12 10"/>'),
  rotate: svg('<path d="M13 8A5 5 0 1 1 11.5 4.4"/><path d="M13 2.5V5.5H10"/>'),
  scale: svg('<rect x="2.5" y="2.5" width="11" height="11"/><path d="M10 6L13.5 2.5M10.5 2.5H13.5V5.5"/>'),
  tile: svg('<path d="M2.5 2.5H7.5V7.5H2.5ZM8.5 2.5H13.5V7.5H8.5ZM2.5 8.5H7.5V13.5H2.5ZM8.5 8.5H13.5V13.5H8.5Z"/>'),
  grid: svg('<path d="M2 5.5H14M2 10.5H14M5.5 2V14M10.5 2V14"/>'),
  snap: svg('<path d="M5 3V7.5A3 3 0 0 0 11 7.5V3"/><path d="M4 3H6M10 3H12"/>'),
  play: svg('<path d="M4.5 3L13 8L4.5 13V3Z" fill="currentColor" stroke="none"/>'),
  pause: svg('<rect x="4" y="3" width="3" height="10" fill="currentColor" stroke="none"/><rect x="9" y="3" width="3" height="10" fill="currentColor" stroke="none"/>'),
  stop: svg('<rect x="4" y="4" width="8" height="8" fill="currentColor" stroke="none"/>'),
  restart: svg('<path d="M3.5 8A4.5 4.5 0 1 0 5 4.6"/><path d="M3 2.5V5.5H6"/>'),
  eye: svg('<path d="M1.5 8C3 4.8 5.4 3.5 8 3.5C10.6 3.5 13 4.8 14.5 8C13 11.2 10.6 12.5 8 12.5C5.4 12.5 3 11.2 1.5 8Z"/><circle cx="8" cy="8" r="1.8"/>'),
  eyeOff: svg('<path d="M2 2L14 14"/><path d="M5.5 4.2C6.3 3.7 7.1 3.5 8 3.5C10.6 3.5 13 4.8 14.5 8C13.9 9.3 13 10.3 12 11.1"/><path d="M3.7 5.7C2.7 6.4 2 7.2 1.5 8C3 11.2 5.4 12.5 8 12.5C8.9 12.5 9.7 12.3 10.4 11.9"/>'),
  lock: svg('<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5A2.5 2.5 0 0 1 10.5 5V7"/>'),
  unlock: svg('<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5A2.5 2.5 0 0 1 10 3.8"/>'),
  plus: svg('<path d="M8 3V13M3 8H13"/>'),
  trash: svg('<path d="M3 4.5H13M6 2.5H10M5 4.5V13.5H11V4.5"/>'),
  duplicate: svg('<rect x="5" y="5" width="8" height="8" rx="1"/><path d="M3 10V3H10"/>'),
  folder: svg('<path d="M2 4.5H6.5L8 6H14V12.5H2V4.5Z"/>'),
  chevronDown: svg('<path d="M4 6L8 10L12 6"/>', 12),
  chevronRight: svg('<path d="M6 4L10 8L6 12"/>', 12),
  entity: svg('<path d="M8 2L13.5 5V11L8 14L2.5 11V5L8 2Z"/>', 12),
  light: svg('<circle cx="8" cy="7" r="3"/><path d="M6.5 12H9.5M8 2V2.5M3 7H2.5M13.5 7H13M4.5 3.5L5 4M11.5 3.5L11 4"/>', 12),
  upload: svg('<path d="M8 10V3M5 5.5L8 2.5L11 5.5"/><path d="M3 11V13.5H13V11"/>'),
  volume: svg('<path d="M3 6.5H5.5L9 3.5V12.5L5.5 9.5H3V6.5Z"/><path d="M11.5 5.5A3.5 3.5 0 0 1 11.5 10.5"/>'),
  chevronUp: svg('<path d="M4 10L8 6L12 10"/>', 12),
  slots: svg('<rect x="2" y="2.5" width="12" height="4" rx="1"/><rect x="2" y="9.5" width="12" height="4" rx="1"/><path d="M5 4.5H5.5M5 11.5H5.5"/>'),
};
