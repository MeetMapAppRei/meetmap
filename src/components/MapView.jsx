import { useEffect, useRef, useState } from 'react'
import { getCurrentCoords } from '../lib/geolocation'
import { ACCENT, TYPE_COLORS, themePalette } from '../lib/themePalette'
import { installEventLayers, syncEventLayers } from '../lib/eventMapLayers'

// 👇 STEP 2: Replace with your Mapbox public token
// Found at: mapbox.com → Account → Access Tokens
// Public token fallback keeps mobile builds working even when .env injection fails.
const MAPBOX_TOKEN = String(
  import.meta.env.VITE_MAPBOX_TOKEN ||
    'pk.eyJ1IjoiY2FybWVldGFwcCIsImEiOiJjbW1vemY0NWwwaWo2MnBvazEwcXN3eGl3In0.VzSvHEV_lIfm67HuFw1Cow',
).trim()

// First open stays wide enough to show a multi-state spread of events.
// Near Me and a selected event still fly in closer.
const OPENING_ZOOM = 4
// #region agent log
function dbgMap(hypothesisId, location, message, data = {}) {
  const payload = {
    sessionId: '4260ae',
    runId: 'pre-fix',
    hypothesisId,
    location,
    message,
    data: {
      ...data,
      visibility: typeof document !== 'undefined' ? document.visibilityState : null,
      hasMapboxgl: typeof window !== 'undefined' ? Boolean(window.mapboxgl) : false,
      hasToken: Boolean(MAPBOX_TOKEN) && MAPBOX_TOKEN !== 'YOUR_MAPBOX_PUBLIC_TOKEN',
    },
    timestamp: Date.now(),
  }
  try {
    const key = 'meetmap:dbg-map-4260ae'
    const prev = JSON.parse(localStorage.getItem(key) || '[]')
    prev.push(payload)
    localStorage.setItem(key, JSON.stringify(prev.slice(-40)))
  } catch {}
  // Visible in `adb logcat` on Android WebView when localhost ingest is unreachable.
  try {
    console.warn('[meetmap-dbg-4260ae]', hypothesisId, message, JSON.stringify(payload.data))
  } catch {}
  fetch('http://127.0.0.1:7480/ingest/c34cc622-a7a1-4906-8007-bc0085e247c4', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '4260ae' },
    body: JSON.stringify(payload),
  }).catch(() => {})
}
// #endregion

export default function MapView({
  events,
  onSelectEvent,
  centerOn,
  bottomNavHeight = 110,
  headerHeight = 175,
}) {
  const mapContainer = useRef(null)
  const map = useRef(null)
  const eventsRef = useRef(events)
  const onSelectRef = useRef(onSelectEvent)
  const layersReadyRef = useRef(false)
  const mapLoadedRef = useRef(false)
  const mapboxErrorRef = useRef(false)
  const [mapLoaded, setMapLoaded] = useState(false)
  const [mapboxError, setMapboxError] = useState(false)
  const [mapErrorDetail, setMapErrorDetail] = useState('')

  const failMap = (reason, hypothesisId, extra = {}) => {
    // #region agent log
    dbgMap(hypothesisId, 'MapView.jsx:failMap', reason, extra)
    // #endregion
    mapboxErrorRef.current = true
    setMapErrorDetail(reason)
    setMapboxError(true)
  }

  useEffect(() => {
    // #region agent log
    dbgMap('H5', 'MapView.jsx:mount-effect', 'init_effect_enter', {
      hasContainer: Boolean(mapContainer.current),
      hasMapRef: Boolean(map.current),
      scriptCount: document.querySelectorAll('script[src*="mapbox-gl"]').length,
    })
    // #endregion
    if (map.current || !mapContainer.current) return
    if (!MAPBOX_TOKEN || MAPBOX_TOKEN === 'YOUR_MAPBOX_PUBLIC_TOKEN') {
      failMap('missing_token', 'H4')
      return
    }

    // Dynamically load Mapbox GL JS
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = 'https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.css'
    document.head.appendChild(link)

    const script = document.createElement('script')
    script.src = 'https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.js'
    script.onload = () => {
      // #region agent log
      dbgMap('H3', 'MapView.jsx:script.onload', 'mapbox_script_loaded', {
        hasContainer: Boolean(mapContainer.current),
      })
      // #endregion
      if (!window.mapboxgl) {
        failMap('no_window_mapboxgl', 'H3')
        return
      }
      window.mapboxgl.accessToken = MAPBOX_TOKEN

      try {
        map.current = new window.mapboxgl.Map({
          container: mapContainer.current,
          style: 'mapbox://styles/mapbox/dark-v11',
          center: [-117.5, 34.0],
          zoom: OPENING_ZOOM,
        })
      } catch (e) {
        failMap(`map_ctor:${String(e?.message || e).slice(0, 120)}`, 'H5')
        return
      }

      map.current.on('load', () => {
        // #region agent log
        dbgMap('H1', 'MapView.jsx:map.load', 'map_loaded_ok', {})
        // #endregion
        mapLoadedRef.current = true
        setMapLoaded(true)
      })
      map.current.on('error', (e) => {
        const err = e?.error
        const detail = [
          'map_error',
          err?.message || e?.message || '',
          err?.status || '',
          err?.url ? 'hasUrl' : '',
          typeof err?.type === 'string' ? err.type : '',
        ]
          .filter(Boolean)
          .join('|')
          .slice(0, 180)
        // #region agent log
        dbgMap('H1', 'MapView.jsx:map.error', detail, {
          errorName: err?.name || null,
          errorStatus: err?.status ?? null,
        })
        // #endregion
        failMap(detail || 'map_error', 'H1')
      })

      // Add navigation controls
      map.current.addControl(new window.mapboxgl.NavigationControl(), 'bottom-right')

      getCurrentCoords()
        .then((coords) => {
          map.current?.flyTo({ center: [coords.lng, coords.lat], zoom: OPENING_ZOOM, speed: 1.2 })
        })
        .catch(() => {
          // Keep the default center when location is unavailable or denied.
        })
    }
    script.onerror = () => failMap('script_onerror', 'H2')
    document.head.appendChild(script)

    const onVisibility = () => {
      // #region agent log
      dbgMap('H6', 'MapView.jsx:visibilitychange', 'visibility_changed', {
        mapboxError: mapboxErrorRef.current,
        mapLoaded: mapLoadedRef.current,
        hasMapRef: Boolean(map.current),
      })
      // #endregion
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      // #region agent log
      dbgMap('H5', 'MapView.jsx:cleanup', 'init_effect_cleanup', {
        hasMapRef: Boolean(map.current),
      })
      // #endregion
    }
  }, [])

  // Fly to a provided center (ex: "Near Me").
  // We only run this after the map is loaded.
  useEffect(() => {
    if (!map.current || !mapLoaded || !window.mapboxgl) return
    if (!centerOn?.lat || !centerOn?.lng) return
    map.current.flyTo({ center: [centerOn.lng, centerOn.lat], zoom: 11, speed: 1.2 })
  }, [mapLoaded, centerOn])

  useEffect(() => {
    if (!map.current || !mapLoaded) return
    map.current.resize()
  }, [bottomNavHeight, headerHeight, mapLoaded])

  eventsRef.current = events
  onSelectRef.current = onSelectEvent

  useEffect(() => {
    if (!mapLoaded || !map.current) return
    if (!layersReadyRef.current) {
      installEventLayers(map.current, {
        getEvent: (id) => eventsRef.current.find((event) => String(event.id) === String(id)),
        onSelect: (event) => onSelectRef.current?.(event),
      })
      layersReadyRef.current = true
    }
    syncEventLayers(map.current, events)
  }, [events, mapLoaded])

  if (mapboxError || !MAPBOX_TOKEN || MAPBOX_TOKEN === 'YOUR_MAPBOX_PUBLIC_TOKEN') {
    return (
      <FallbackMap
        events={events}
        onSelectEvent={onSelectEvent}
        bottomNavHeight={bottomNavHeight}
        headerHeight={headerHeight}
        debugDetail={mapErrorDetail}
      />
    )
  }

  const mapHeight = `max(320px, calc(100dvh - ${headerHeight}px - env(safe-area-inset-bottom)))`

  return (
    <div
      className="meetmap-map-shell"
      style={{
        position: 'relative',
        height: mapHeight,
        overflow: 'hidden',
      }}
    >
      <style>{`
        .meetmap-map-shell .mapboxgl-ctrl-bottom-right {
          bottom: ${bottomNavHeight + 12}px;
        }
      `}</style>
      <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />
      {!mapLoaded && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: themePalette(false).page,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div
            style={{
              fontFamily: "'Inter', sans-serif",
              color: themePalette(false).secondary,
              fontSize: 13,
            }}
          >
            Loading map...
          </div>
        </div>
      )}
    </div>
  )
}

// Shown if Mapbox token not yet configured
function FallbackMap({
  events,
  onSelectEvent,
  bottomNavHeight = 110,
  headerHeight = 175,
  debugDetail = '',
}) {
  const eventsWithCoords = events.filter((e) => e.lat && e.lng)
  const mapHeight = `max(320px, calc(100dvh - ${headerHeight}px - env(safe-area-inset-bottom)))`

  return (
    <div
      style={{
        height: mapHeight,
        background: '#0D0D0D',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(181,82,42,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(181,82,42,0.06) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Setup banner */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          right: 16,
          background: themePalette(false).card,
          border: `1px solid ${ACCENT}55`,
          borderRadius: 10,
          padding: '12px 14px',
          zIndex: 10,
        }}
      >
        <div
          style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: 16,
            color: ACCENT,
            letterSpacing: 1,
            marginBottom: 4,
          }}
        >
          MAP SETUP NEEDED
        </div>
        <div
          style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: 12,
            color: themePalette(false).secondary,
            lineHeight: 1.5,
          }}
        >
          Add your free Mapbox token in{' '}
          <code style={{ color: ACCENT }}>src/components/MapView.jsx</code> to enable the live map.
          See SETUP-GUIDE.md.
        </div>
        {/* #region agent log */}
        {debugDetail ? (
          <div
            style={{
              fontFamily: 'monospace',
              fontSize: 11,
              color: '#FF9944',
              marginTop: 8,
              wordBreak: 'break-word',
            }}
          >
            dbg: {debugDetail}
          </div>
        ) : null}
        {/* #endregion */}
      </div>

      {/* Fake stylized map pins */}
      {eventsWithCoords.map((e, i) => {
        const x = 10 + ((i * 73) % 75)
        const y = 25 + ((i * 47 + 15) % 55)
        const color = TYPE_COLORS[e.type] || TYPE_COLORS.meet
        return (
          <div
            key={e.id}
            onClick={() => onSelectEvent(e)}
            style={{
              position: 'absolute',
              left: `${x}%`,
              top: `${y}%`,
              transform: 'translate(-50%, -100%)',
              cursor: 'pointer',
              zIndex: 5,
            }}
          >
            <div
              style={{
                width: 10,
                height: 10,
                background: color,
                borderRadius: '50%',
                border: '2px solid #F4F0EA',
                boxShadow: '0 1px 2px rgba(0,0,0,0.45)',
              }}
            />
          </div>
        )
      })}

      {eventsWithCoords.length === 0 && (
        <div
          style={{
            position: 'absolute',
            bottom: 60,
            left: '50%',
            transform: 'translateX(-50%)',
            marginBottom: bottomNavHeight,
            fontFamily: "'Inter', sans-serif",
            fontSize: 13,
            color: '#333',
            textAlign: 'center',
          }}
        >
          Post events with coordinates to see them here
        </div>
      )}
    </div>
  )
}
