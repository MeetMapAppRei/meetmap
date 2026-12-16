function Svg({ size = 20, children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const LOCKUP_SRC = '/brand/findcarmeets-lockup.png'
const LOCKUP_DARK_SRC = '/brand/findcarmeets-lockup-dark.png'

export function BrandLockup({ width = 140, tone = 'onLight' }) {
  return (
    <img
      src={tone === 'onDark' ? LOCKUP_DARK_SRC : LOCKUP_SRC}
      alt="FindCarMeets.com Meet Map"
      width={width}
      style={{ width, height: 'auto', display: 'block', background: 'transparent' }}
    />
  )
}

export function LogoMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#B5522A" />
      <path
        d="M16 44V20L24 30L32 20V44M32 44V20L40 30L48 20V44"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function IconSearch({ size = 16 }) {
  return (
    <Svg size={size}>
      <circle cx="11" cy="11" r="6.25" />
      <path d="M16 16.5L20 20.5" />
    </Svg>
  )
}

export function IconList({ size = 20 }) {
  return (
    <Svg size={size}>
      <path d="M9 7h11M9 12h11M9 17h11" />
      <path d="M4.5 7h.01M4.5 12h.01M4.5 17h.01" />
    </Svg>
  )
}

export function IconMap({ size = 20 }) {
  return (
    <Svg size={size}>
      <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z" />
      <circle cx="12" cy="11" r="2" />
    </Svg>
  )
}

export function IconUser({ size = 20 }) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="8" r="3.25" />
      <path d="M5 19.5c1.3-3.2 3.6-4.75 7-4.75s5.7 1.55 7 4.75" />
    </Svg>
  )
}

export function IconSettings({ size = 18 }) {
  return (
    <Svg size={size}>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="8" cy="7" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="10" cy="17" r="1.6" fill="currentColor" stroke="none" />
    </Svg>
  )
}
