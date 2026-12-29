const paths = {
  cart: (
    <>
      <path d="M3 4h2.2l1.6 10.4a2 2 0 0 0 2 1.7h7.9a2 2 0 0 0 2-1.6L20 8H6" />
      <circle cx="9.5" cy="20" r="1.4" />
      <circle cx="17" cy="20" r="1.4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.6-3.6" />
    </>
  ),
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z" />,
  bolt: <path d="M13.2 2 4.8 13.2h5.4L9.8 22l8.4-11.2h-5.4L13.2 2Z" />,
  shield: (
    <>
      <path d="M12 3 5 6v5.4c0 4.4 2.9 8.3 7 9.6 4.1-1.3 7-5.2 7-9.6V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  headset: (
    <>
      <path d="M4 13v-2a8 8 0 0 1 16 0v2" />
      <path d="M4 13h2.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5Z" />
      <path d="M20 13h-2.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1H19a1 1 0 0 0 1-1v-5Z" />
      <path d="M17.5 19v.5a2.5 2.5 0 0 1-2.5 2.5h-2" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 10h18" />
      <path d="M7 15h4" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  arrowRight: (
    <>
      <path d="M4 12h16" />
      <path d="m14 6 6 6-6 6" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  minus: <path d="M5 12h14" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.9 4.9 1.4 1.4" />
      <path d="m17.7 17.7 1.4 1.4" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m4.9 19.1 1.4-1.4" />
      <path d="m17.7 6.3 1.4-1.4" />
    </>
  ),
  moon: <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />,
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M6.5 7 7.4 20a1 1 0 0 0 1 1h7.2a1 1 0 0 0 1-1l.9-13" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  gift: (
    <>
      <rect x="3.5" y="8" width="17" height="4" rx="1" />
      <path d="M5 12v8h14v-8" />
      <path d="M12 8v12" />
      <path d="M12 8c-1.3-3-4.5-3.6-4.5-1.5S10 8 12 8Zm0 0c1.3-3 4.5-3.6 4.5-1.5S14 8 12 8Z" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.6-3.6 3.3-5.5 7-5.5s6.4 1.9 7 5.5" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  telegram: <path d="M21 4 3.3 10.7c-.8.3-.8 1.4 0 1.7l4.5 1.4 1.7 5.1c.3.8 1.3.9 1.8.2l2.5-3.1 4.5 3.3c.7.5 1.6.1 1.8-.7L22.8 5c.2-.8-.6-1.4-1.8-1Zm-4.4 4.2-5.8 5.2c-.2.2-.3.4-.3.7l-.3 2.2-1.1-3.4 7.5-4.7Z" />,
  discord: (
    <>
      <path d="M8.5 6.5C6.5 7 5 8 4.2 9.6c-1.4 2.8-1.7 6.6-.4 9.4.2.4.6.7 1 .8l2 .4.8-1.7c-.6-.2-1.2-.5-1.7-.9l.3-.2c2.5 1.3 5.4 1.3 8 0l.3.2c-.5.4-1.1.7-1.7.9l.8 1.7 2-.4c.4-.1.8-.4 1-.8 1.3-2.8 1-6.6-.4-9.4C18.5 8 17 7 15 6.5l-.5 1.2a11 11 0 0 0-5 0L8.5 6.5Z" />
      <circle cx="9.5" cy="13" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="13" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2.5" />
      <path d="M8.5 10V8a3.5 3.5 0 0 1 7 0v2" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="12" r="4" />
      <path d="M12 12h9" />
      <path d="M18 12v3" />
      <path d="M21 12v2" />
    </>
  ),
  puzzle: (
    <>
      <path d="M9.5 4.5a2 2 0 0 1 4 0V6h3a1 1 0 0 1 1 1v3h1.5a2 2 0 0 1 0 4H17.5v3a1 1 0 0 1-1 1h-3v-1.5a2 2 0 0 0-4 0V18h-3a1 1 0 0 1-1-1v-3H7a2 2 0 0 0 0-4H5.5V7a1 1 0 0 1 1-1h3V4.5Z" />
    </>
  ),
  sparkles: (
    <>
      <path d="m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1L6.5 8.5l4.1-1.4L12 3Z" />
      <path d="m18.5 14 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
    </>
  ),
  heart: (
    <path d="M12 20.5S3.5 15.5 3.5 9.7C3.5 6.9 5.7 4.5 8.6 4.5c1.5 0 2.7.8 3.4 2 .7-1.2 1.9-2 3.4-2 2.9 0 5.1 2.4 5.1 5.2 0 5.8-8.5 10.8-8.5 10.8Z" />
  ),
  filter: (
    <>
      <path d="M4 6h16" />
      <path d="M7 12h10" />
      <path d="M10 18h4" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14-4.5L4 9" />
      <path d="M4 4v5h5" />
      <path d="M4 13a8 8 0 0 0 14 4.5L20 15" />
      <path d="M20 20v-5h-5" />
    </>
  ),
  logout: (
    <>
      <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4" />
      <path d="m15 8 4 4-4 4" />
      <path d="M19 12H9" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="m3 3 18 18" />
      <path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17.4 17.4 0 0 1-3 3.6" />
      <path d="M6.6 6.7A17 17 0 0 0 2.5 12S6 18 12 18c1.2 0 2.4-.2 3.4-.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  fire: <path d="M12 22c4 0 6.5-2.7 6.5-6.2 0-3.8-2.6-5.8-4-8.8-.4-.9-1.6-1-2.1-.1-1 1.8-1.2 3.5-.8 5.1-1.2-.5-2.2-1.5-2.8-2.8-.3-.8-1.4-.9-1.8-.1-1.3 2.4-1.5 4.5-1.5 6.3C5.5 19 8 22 12 22Z" />,
  chat: (
    <>
      <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.5-.8L3 21l1.9-4.6A8.4 8.4 0 1 1 21 11.5Z" />
      <circle cx="8.5" cy="11.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12" cy="11.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="11.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  send: (
    <>
      <path d="M21 3 10.5 13.5" />
      <path d="M21 3 14.5 21l-3.5-7.5L3 10l18-7Z" />
    </>
  ),
  camera: (
    <>
      <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.7l1.1-1.7a1.5 1.5 0 0 1 1.3-.8h4.8a1.5 1.5 0 0 1 1.3.8L16.8 6h1.7A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-9Z" />
      <circle cx="12" cy="13" r="3.2" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  btc: (
    <>
      <path d="M10 5v14" />
      <path d="M10 5h3.5a2.75 2.75 0 0 1 0 5.5H10" />
      <path d="M10 10.5h4a2.75 2.75 0 0 1 0 5.5h-4" />
      <path d="M11.5 2.6V5" />
      <path d="M14 2.6V5" />
      <path d="M11.5 19v2.4" />
      <path d="M14 19v2.4" />
    </>
  ),
  wallet: (
    <>
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </>
  ),
  qr: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.3" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.3" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.3" />
      <rect x="13.5" y="13.5" width="3" height="3" rx="0.6" />
      <rect x="18.2" y="18.2" width="2.3" height="2.3" rx="0.5" />
      <path d="M20.5 13.5v3" />
      <path d="M13.5 20.5h3" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  gamepad: (
    <>
      <path d="M7 8.5h10a4.75 4.75 0 0 1 4.75 4.75c0 3-1 5.25-2.9 5.25-1.15 0-1.7-.7-2.45-1.5-.55-.6-1.2-.9-2-.9H9.6c-.8 0-1.45.3-2 .9-.75.8-1.3 1.5-2.45 1.5-1.9 0-2.9-2.25-2.9-5.25A4.75 4.75 0 0 1 7 8.5Z" />
      <path d="M7.5 10.8v3.4" />
      <path d="M5.8 12.5h3.4" />
      <circle cx="16" cy="11.6" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="18.4" cy="13.6" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  heart: (
    <path d="M12 20.5C7 16.6 3.5 13.4 3.5 9.7 3.5 7 5.6 5 8.2 5c1.5 0 3 .8 3.8 2.1C12.8 5.8 14.3 5 15.8 5c2.6 0 4.7 2 4.7 4.7 0 3.7-3.5 6.9-8.5 10.8Z" />
  ),
}

export default function Icon({ name, size = 20, className = '', strokeWidth = 1.7, ...rest }) {
  return (
    <svg
      className={`icon ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {paths[name] ?? paths.sparkles}
    </svg>
  )
}
