import { useTheme } from '../lib/useTheme'
import { themePalette } from '../lib/themePalette'
import { getDefaultDirectionsApp, setDirectionsAppPreference } from '../lib/directionsAppPreference'
import { useDirectionsAppPreference } from '../lib/useDirectionsAppPreference'
import { BUY_DEVELOPER_COFFEE_URL, shouldShowBuyDeveloperCoffee } from '../lib/buyDeveloperCoffee'

function ChoiceRow({ label, description, selected, onSelect, isLight, name = 'directions-app' }) {
  const t = themePalette(isLight)
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 12,
        padding: '14px 0',
        borderBottom: `1px solid ${t.divider}`,
        cursor: 'pointer',
      }}
    >
      <input
        type="radio"
        name={name}
        checked={selected}
        onChange={onSelect}
        style={{ marginTop: 3, accentColor: t.accent, flexShrink: 0 }}
      />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span
          style={{
            display: 'block',
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 14,
            fontWeight: 700,
            color: t.text,
          }}
        >
          {label}
        </span>
        {description ? (
          <span
            style={{
              display: 'block',
              marginTop: 4,
              fontFamily: "'DM Sans', sans-serif",
              fontSize: 12,
              lineHeight: 1.45,
              color: t.muted,
            }}
          >
            {description}
          </span>
        ) : null}
      </span>
    </label>
  )
}

export default function AppSettingsModal({
  onClose,
  alertsEnabled = false,
  alertsUnavailable = false,
  onAlertsClick,
}) {
  const { isLight, setTheme } = useTheme()
  const t = themePalette(isLight)
  const directionsApp = useDirectionsAppPreference()
  const sheetBg = t.panel
  const sheetBorder = t.panelBorder
  const muted = t.muted
  const defaultApp = getDefaultDirectionsApp()
  const showCoffee = shouldShowBuyDeveloperCoffee()

  return (
    <div
      role="presentation"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: isLight ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.9)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-settings-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 480,
          background: sheetBg,
          borderRadius: '20px 20px 0 0',
          border: `1px solid ${sheetBorder}`,
          borderBottom: 'none',
          padding: '24px 22px 40px',
          maxHeight: 'min(88vh, 720px)',
          overflowY: 'auto',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          }}
        >
          <h2
            id="app-settings-title"
            style={{
              margin: 0,
              fontFamily: "'Bebas Neue', sans-serif",
              fontSize: 28,
              letterSpacing: 1.5,
              color: t.text,
            }}
          >
            SETTINGS
          </h2>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: muted,
              fontSize: 22,
              lineHeight: 1,
              cursor: 'pointer',
              padding: 4,
            }}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div
          style={{
            marginBottom: 8,
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 11,
            letterSpacing: 1.2,
            textTransform: 'uppercase',
            color: t.secondary,
            fontWeight: 700,
          }}
        >
          Appearance
        </div>
        <ChoiceRow
          label="Light"
          description="Warm paper background."
          selected={isLight}
          onSelect={() => setTheme('light')}
          isLight={isLight}
          name="appearance"
        />
        <ChoiceRow
          label="Dark"
          description="Warm black background."
          selected={!isLight}
          onSelect={() => setTheme('dark')}
          isLight={isLight}
          name="appearance"
        />

        {onAlertsClick ? (
          <button
            type="button"
            onClick={onAlertsClick}
            disabled={alertsUnavailable}
            style={{
              width: '100%',
              marginTop: 16,
              background: t.inset,
              color: t.text,
              border: `1px solid ${t.border}`,
              borderRadius: 10,
              padding: 12,
              fontFamily: "'DM Sans', sans-serif",
              fontSize: 14,
              fontWeight: 700,
              cursor: alertsUnavailable ? 'default' : 'pointer',
              opacity: alertsUnavailable ? 0.65 : 1,
            }}
          >
            {alertsUnavailable
              ? 'Alerts unavailable'
              : alertsEnabled
                ? 'Alerts are on'
                : 'Turn on alerts'}
          </button>
        ) : null}

        <div
          style={{
            margin: '22px 0 8px',
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 11,
            letterSpacing: 1.2,
            textTransform: 'uppercase',
            color: t.secondary,
            fontWeight: 700,
          }}
        >
          Directions app
        </div>
        <p
          style={{
            margin: '0 0 8px',
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 13,
            lineHeight: 1.5,
            color: muted,
          }}
        >
          Choose which app opens when you tap Directions. Your choice is saved on this device.
        </p>

        <ChoiceRow
          label="Apple Maps"
          description="Opens the Apple Maps app on iPhone and iPad."
          selected={directionsApp === 'apple'}
          onSelect={() => setDirectionsAppPreference('apple')}
          isLight={isLight}
        />
        <ChoiceRow
          label="Google Maps"
          description="Opens Google Maps in the browser or app."
          selected={directionsApp === 'google'}
          onSelect={() => setDirectionsAppPreference('google')}
          isLight={isLight}
        />
        <ChoiceRow
          label="Waze"
          description="Opens Waze turn-by-turn navigation."
          selected={directionsApp === 'waze'}
          onSelect={() => setDirectionsAppPreference('waze')}
          isLight={isLight}
        />

        <p
          style={{
            margin: '12px 0 0',
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 12,
            color: muted,
          }}
        >
          Default on this device: {defaultApp === 'apple' ? 'Apple Maps' : 'Google Maps'}
        </p>

        {showCoffee ? (
          <>
            <div
              style={{
                height: 1,
                background: t.divider,
                margin: '20px 0 16px',
              }}
            />
            <div
              style={{
                marginBottom: 8,
                fontFamily: "'DM Sans', sans-serif",
                fontSize: 11,
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                color: t.secondary,
                fontWeight: 700,
              }}
            >
              Support
            </div>
            <a
              href={BUY_DEVELOPER_COFFEE_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'block',
                width: '100%',
                boxSizing: 'border-box',
                textAlign: 'center',
                textDecoration: 'none',
                background: t.accent,
                color: t.onAccent,
                borderRadius: 10,
                padding: 12,
                fontFamily: "'DM Sans', sans-serif",
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              Buy the developer a coffee
            </a>
            <p
              style={{
                margin: '10px 0 0',
                fontFamily: "'DM Sans', sans-serif",
                fontSize: 12,
                lineHeight: 1.45,
                color: muted,
              }}
            >
              Optional. Does not unlock features. Opens Stripe checkout in a new tab.
            </p>
          </>
        ) : null}

        <button
          type="button"
          onClick={onClose}
          style={{
            width: '100%',
            marginTop: 20,
            background: t.inset,
            color: t.text,
            border: `1px solid ${t.border}`,
            borderRadius: 10,
            padding: 12,
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 14,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Done
        </button>
      </div>
    </div>
  )
}
