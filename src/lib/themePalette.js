/** Shared Meet Map colors. Light is the default. Accent is copper, used sparingly. */

export const ACCENT = '#B5522A'
export const ON_ACCENT = '#FFFFFF'
export const CANCELED_RED = '#B42318'

export const TYPE_COLORS = {
  meet: '#C56A32',
  'car show': '#A68B4B',
  'track day': '#3D7A8C',
  cruise: '#5C7D52',
}

export function themePalette(isLight) {
  if (isLight) {
    return {
      page: '#F6F4F1',
      text: '#1A1916',
      secondary: '#5C574F',
      muted: '#6B655C',
      muted2: '#7A756E',
      card: '#FFFFFF',
      border: '#E6E1DA',
      headerBorder: '#E6E1DA',
      panel: '#FFFFFF',
      panelBorder: '#E6E1DA',
      chipBg: '#EFEBE6',
      chipBorder: '#E0DAD3',
      chipText: '#5C574F',
      accent: ACCENT,
      onAccent: ON_ACCENT,
      accentText: '#8E3E18',
      accentSoft: '#C56A32',
      accentWash: '#F6EBE4',
      accentWashStrong: '#F3E4DA',
      hover: '#F3F0EB',
      menu: '#FFFFFF',
      menuText: '#1A1916',
      input: '#FFFFFF',
      inputBorder: '#E6E1DA',
      inset: '#EFEBE6',
      sunken: '#F6F4F1',
      iconBorder: '#E0DAD3',
      iconText: '#5C574F',
      selectedMenu: '#F6EBE4',
      radiusPanel: '#FFFFFF',
      radiusBorder: '#E7D3C6',
      divider: '#E6E1DA',
      navIdle: '#6B655C',
      placeholder: '#6B655C',
    }
  }

  return {
    page: '#12110F',
    text: '#F3F0EA',
    secondary: '#A39E96',
    muted: '#A39E96',
    muted2: '#7A756E',
    card: '#1C1B19',
    border: '#2E2B27',
    headerBorder: '#2E2B27',
    panel: '#1C1B19',
    panelBorder: '#2E2B27',
    chipBg: '#23211E',
    chipBorder: '#3A3632',
    chipText: '#A39E96',
    accent: ACCENT,
    onAccent: ON_ACCENT,
    accentText: '#E7B08A',
    accentSoft: '#E7B08A',
    accentWash: '#2A211C',
    accentWashStrong: '#3A2A22',
    hover: '#262320',
    menu: '#1C1B19',
    menuText: '#F3F0EA',
    input: '#23211E',
    inputBorder: '#2E2B27',
    inset: '#23211E',
    sunken: '#23211E',
    iconBorder: '#3A3632',
    iconText: '#A39E96',
    selectedMenu: '#3A2A22',
    radiusPanel: '#262320',
    radiusBorder: '#4A382C',
    divider: '#2E2B27',
    navIdle: '#A39E96',
    placeholder: '#7A756E',
  }
}
