/** Shared with the desktop site. Accent is cherry blossom pink. Light is the phone default. */

export const ACCENT = '#E23B62'
export const ON_ACCENT = '#FFFFFF'
export const CANCELED_RED = '#B42318'

export const TYPE_COLORS = {
  meet: '#E23B62',
  'car show': '#E0A84A',
  'track day': '#3D8FD1',
  cruise: '#3CB87A',
}

export function themePalette(isLight) {
  if (isLight) {
    return {
      page: '#F6F7FB',
      text: '#12141A',
      secondary: '#5C6578',
      muted: '#5C6578',
      muted2: '#7A8496',
      card: '#FFFFFF',
      border: '#E4E7EF',
      headerBorder: '#E4E7EF',
      panel: '#FFFFFF',
      panelBorder: '#E4E7EF',
      chipBg: '#EEF1F6',
      chipBorder: '#E0E4EE',
      chipText: '#3E4658',
      accent: ACCENT,
      onAccent: ON_ACCENT,
      accentText: '#A81848',
      accentSoft: '#E85A7C',
      accentWash: '#FDEEF3',
      accentWashStrong: '#F8D0DC',
      hover: '#F3F5F9',
      menu: '#FFFFFF',
      menuText: '#12141A',
      input: '#FFFFFF',
      inputBorder: '#E0E4EE',
      inset: '#F3F5F9',
      sunken: '#F6F7FB',
      iconBorder: '#E0E4EE',
      iconText: '#3E4658',
      selectedMenu: '#FDEEF3',
      radiusPanel: '#FFFFFF',
      radiusBorder: '#F0B4C6',
      divider: '#E4E7EF',
      navIdle: '#5C6578',
      placeholder: '#7A8496',
    }
  }

  return {
    page: '#0B1220',
    text: '#F4F7FB',
    secondary: '#A8B3C7',
    muted: '#8B97AB',
    muted2: '#6E7A90',
    card: '#121A2B',
    border: '#243044',
    headerBorder: '#243044',
    panel: '#121A2B',
    panelBorder: '#243044',
    chipBg: '#182236',
    chipBorder: '#2C3A52',
    chipText: '#C5D0E0',
    accent: ACCENT,
    onAccent: ON_ACCENT,
    accentText: '#FF8AAB',
    accentSoft: '#F06088',
    accentWash: '#2C1520',
    accentWashStrong: '#3E1A2A',
    hover: '#1A2438',
    menu: '#121A2B',
    menuText: '#F4F7FB',
    input: '#0E1626',
    inputBorder: '#2C3A52',
    inset: '#0E1626',
    sunken: '#0E1626',
    iconBorder: '#2C3A52',
    iconText: '#C5D0E0',
    selectedMenu: '#3E1A2A',
    radiusPanel: '#182236',
    radiusBorder: '#6E3850',
    divider: '#243044',
    navIdle: '#A8B3C7',
    placeholder: '#6E7A90',
  }
}
