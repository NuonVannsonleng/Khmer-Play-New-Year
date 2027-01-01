const PATHS = {
  sun: 'M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9ZM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400',
  moon: 'M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500H4ZM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11',
  mute: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500H4ZM16 9.500l5 5M21 9.500l-5 5',
  book: 'M12 6.500C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500ZM12 6.500v13',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400ZM9 14.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400Z',
  badge: 'M12 3.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11ZM8.500 13.500 7 20.500l5-2.500 5 2.500-1.500-7',
  close: 'M6 6l12 12M18 6 6 18',
  exit: 'M14 5H5v14h9M10 12h11M17.500 8.500 21 12l-3.500 3.500',
  restart: 'M5 12a7 7 0 1 0 2.300-5.200M5 4.500v4h4',
  pause: 'M8.500 5.500v13M15.500 5.500v13',
  play: 'M8 5.500v13l10.500-6.500L8 5.500Z',
  left: 'M14.500 5.500 8 12l6.500 6.500',
  right: 'M9.500 5.500 16 12l-6.500 6.500',
  up: 'M5.500 14.500 12 8l6.500 6.500',
  down: 'M5.500 9.500 12 16l6.500-6.500',
  heart: 'M12 19.500S4.500 15 4.500 9.800A4 4 0 0 1 12 7.800a4 4 0 0 1 7.500 2C19.500 15 12 19.500 12 19.500Z',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  plus: 'M12 5v14M5 12h14',
  lock: 'M7 11V8.500a5 5 0 0 1 10 0V11M5.500 11h13v9h-13v-9Z',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12ZM12 9.200a2.800 2.800 0 1 0 0 5.600 2.800 2.800 0 0 0 0-5.600Z',
  wind: 'M3 9h11a2.700 2.700 0 1 0-2.600-3.500M3 13h15a2.700 2.700 0 1 1-2.600 3.500M3 17h7',
  foot: 'M9 3.500c2.500 0 4 2.300 4 5.500 0 2-.8 3.400-.8 5.200H6.500C6.500 12 5 11 5 8.300 5 5.500 6.700 3.500 9 3.500ZM6.600 16.500h5.700c.2 2.500-.8 4-2.800 4s-3.100-1.500-2.900-4Z',
  shield: 'M12 3.500 5 6v6c0 4 3 7 7 8.500 4-1.500 7-4.500 7-8.500V6l-7-2.500Z',
  hand: 'M7 12V6.500a1.500 1.500 0 0 1 3 0V11M10 10.500V4.500a1.500 1.500 0 0 1 3 0v6M13 10.500V5.500a1.500 1.500 0 0 1 3 0V12M16 10a1.500 1.500 0 0 1 3 0v4.500c0 3.500-2.500 6-6 6-3 0-4.500-1.300-6-4L4.500 13a1.500 1.500 0 0 1 2.600-1.500L8.500 13.500',
  spark: 'M13 3 5.500 13.500H12L11 21l7.500-10.500H12L13 3Z',
  grid: 'M4.500 4.500h6v6h-6v-6ZM13.500 4.500h6v6h-6v-6ZM4.500 13.500h6v6h-6v-6ZM13.500 13.500h6v6h-6v-6Z',
  two: 'M8.500 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM3 19c0-3.300 2.300-5.500 5.500-5.500S14 15.700 14 19M15.500 6a2.600 2.600 0 1 1 0 5.200M16.500 13.700c2.700.3 4.500 2.300 4.500 5.300',
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ n, size = 22 }: { n: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[n]} />
    </svg>
  );
}
/** The mark: a krama rolled and knotted into a chhoung. */
export function Knot({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <defs>
        <pattern id="kp-weave" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <rect width="5" height="5" fill="#eef0f6" />
          <rect width="2.5" height="5" fill="#2a4580" opacity=".62" />
          <rect width="5" height="2.5" fill="#2a4580" opacity=".62" />
        </pattern>
      </defs>
      <path
        d="M22 13c2-5 5.500-8 10.500-8.500-.3 4-3 7.300-7.800 9.800M23 15.500c4.300.1 7.600 2 9.500 5.800-3.800 1-7.400-.3-10-3.300"
        fill="url(#kp-weave)"
        stroke="#1f3a5f"
        strokeWidth="1.300"
        strokeLinejoin="round"
      />
      <circle cx="14" cy="20" r="10.300" fill="url(#kp-weave)" stroke="#1f3a5f" strokeWidth="1.500" />
      <path
        d="M5.500 14.500c5.500 1.500 11 6.500 12.800 14.500M4 21.500c6.500-.5 12.500-3.500 16.500-8.500"
        fill="none"
        stroke="#1f3a5f"
        strokeWidth="1.200"
        opacity=".7"
      />
      <circle cx="22.500" cy="14.500" r="2.800" fill="#c83e37" stroke="#1f3a5f" strokeWidth="1.300" />
    </svg>
  );
}
