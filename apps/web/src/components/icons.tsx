import React from 'react';

export type IconName =
  | 'inbox' | 'search' | 'users' | 'settings' | 'chart' | 'help' | 'sun' | 'moon'
  | 'logout' | 'send' | 'paperclip' | 'check' | 'clock' | 'flag' | 'tag' | 'more'
  | 'plus' | 'chevronDown' | 'chevronRight' | 'chevronLeft' | 'close' | 'menu' | 'globe'
  | 'mail' | 'whatsapp' | 'telegram' | 'instagram' | 'messenger' | 'phone' | 'code'
  | 'bolt' | 'eye' | 'eyeOff' | 'refresh' | 'filter' | 'user' | 'building' | 'calendar'
  | 'book' | 'external' | 'trash' | 'play' | 'smile' | 'bot' | 'activity' | 'sparkles'
  | 'shield' | 'link' | 'copy' | 'bell' | 'pencil' | 'archive' | 'circleCheck'
  | 'info' | 'alert' | 'home' | 'wedge' | 'pause' | 'download';

interface IconProps {
  name: IconName;
  className?: string;
  size?: number;
  strokeWidth?: number;
}

export function Icon({ name, className = '', size = 20, strokeWidth = 1.8 }: IconProps) {
  const paths = PATHS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths}
    </svg>
  );
}

const PATHS: Record<IconName, React.ReactNode> = {
  inbox: <><path d="M3 12h4l2 3h6l2-3h4" /><path d="M4.5 5.5h15l1.5 6.5v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  users: <><path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20" /><circle cx="10" cy="8" r="3.5" /><path d="M20 20v-1.5a3.5 3.5 0 0 0-2.6-3.4M15.5 5a3.5 3.5 0 0 1 0 6.8" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1-2 2-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21h-3v-.2A1.6 1.6 0 0 0 10.9 19a1.6 1.6 0 0 0-1.8.3l-.1.1-2-2 .1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H6v-3h.2A1.6 1.6 0 0 0 8 10.9a1.6 1.6 0 0 0-.3-1.8l-.1-.1 2-2 .1.1a1.6 1.6 0 0 0 1.8.3H12a1.6 1.6 0 0 0 1-1.5V6h3v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1 2 2-.1.1a1.6 1.6 0 0 0-.3 1.8V12a1.6 1.6 0 0 0 1.5 1H21v3h-.2a1.6 1.6 0 0 0-1.4 1z" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2-2.5 3.6" /><circle cx="12" cy="17" r=".6" fill="currentColor" stroke="none" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5z" />,
  logout: <><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" /><path d="M15 16l4-4-4-4M9 12h10" /></>,
  send: <><path d="m21 3-9 18-2.5-7.5L2 11z" /><path d="m9.5 13.5 11.5-10.5" /></>,
  paperclip: <path d="M20 11.5 12.3 19a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7.3-7.3" />,
  check: <path d="m4 12 5 5L20 6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  flag: <><path d="M5 21V4" /><path d="M5 5h11l-2 3.5L16 12H5" /></>,
  tag: <><path d="M20 13 13 20a2 2 0 0 1-2.8 0L4 13.8V4h9.8L20 10.2a2 2 0 0 1 0 2.8z" /><circle cx="9" cy="9" r="1.2" /></>,
  more: <><circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  chevronLeft: <path d="m15 6-6 6 6 6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.4 3.8 5.4 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3z" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></>,
  whatsapp: <><path d="M20 12a8 8 0 0 1-11.7 7.1L4 20l1-4a8 8 0 1 1 15-4z" /><path d="M9 9.2c.3 2.6 2.2 4.5 4.8 4.8l1-1.2-1.8-.9-.8.8a6.4 6.4 0 0 1-2.1-2.1l.8-.8-.9-1.8z" /></>,
  telegram: <><path d="M21 4 3 11l5.5 2L10 20l3.3-5.5L19 17z" /><path d="m8.5 13 9.6-7.5-7.2 8.5" /></>,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" /></>,
  messenger: <><path d="M12 3C7 3 3.5 6.4 3.5 11c0 2.5 1.2 4.7 3.1 6.1V21l3.2-1.8c.7.2 1.4.3 2.2.3 5 0 8.5-3.4 8.5-8S17 3 12 3z" /><path d="m7.5 14 3.2-3.4 2.2 2.2 3.6-2.8-3.2 3.4-2.2-2.2z" /></>,
  phone: <path d="M6.5 3h3l1.5 4-2 1.5a12 12 0 0 0 5 5L15.5 11l4 1.5v3c0 1.4-1.2 2.5-2.6 2.4C10.1 17.4 6.6 13.9 4.1 8.6 4 7.2 5.1 6 6.5 6z" />,
  code: <><path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 4l-4 16" /></>,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  eye: <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z" /><circle cx="12" cy="12" r="2.6" /></>,
  eyeOff: <><path d="M3 3l18 18M10.6 6.2A10.6 10.6 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-2.4 3.1M6.3 7.6A17 17 0 0 0 2 12s3.6 6 10 6a10.5 10.5 0 0 0 3.4-.5" /><path d="M9.8 9.8a3 3 0 0 0 4.3 4.3" /></>,
  refresh: <><path d="M20 11a8 8 0 0 0-14.3-4.6L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.3 4.6L20 16" /><path d="M20 20v-4h-4" /></>,
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8z" />,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  book: <><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21z" /><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20" /></>,
  external: <><path d="M14 4h6v6M20 4l-8 8" /><path d="M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" /></>,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" /></>,
  play: <path d="M8 5v14l11-7z" />,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8.5 14a4.5 4.5 0 0 0 7 0" /><circle cx="9" cy="9.5" r=".8" fill="currentColor" stroke="none" /><circle cx="15" cy="9.5" r=".8" fill="currentColor" stroke="none" /></>,
  bot: <><rect x="4" y="8" width="16" height="12" rx="3" /><path d="M12 4v4M9 14h.01M15 14h.01M9 17h6" /><circle cx="12" cy="4" r="1.4" /></>,
  activity: <path d="M2 12h4l3-7 4 14 3-7h6" />,
  sparkles: <><path d="m12 3 1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7z" /><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" /></>,
  shield: <><path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z" /><path d="m9 12 2 2 4-4" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7 .5l2-2a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7-.5l-2 2a5 5 0 0 0 7 7l1-1" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  bell: <><path d="M18 9a6 6 0 0 0-12 0c0 5-2 6-2 7h16c0-1-2-2-2-7z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  pencil: <><path d="m4 20 4-1 11-11-3-3L5 16z" /><path d="m14.5 5.5 3 3" /></>,
  archive: <><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" /></>,
  circleCheck: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  alert: <><path d="M12 3 2 20h20z" /><path d="M12 9v5M12 17h.01" /></>,
  home: <><path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10M10 20v-6h4v6" /></>,
  wedge: <path d="m8 10 4 4 4-4" />,
  pause: <path d="M9 5v14M15 5v14" />,
  download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4" /><path d="M4 18v2h16v-2" /></>,
};
