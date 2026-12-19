import { useTheme } from '../lib/useTheme'
import { formatEventAddressLine, getDirectionsUrl } from '../lib/eventLocation'
import { useDirectionsAppPreference } from '../lib/useDirectionsAppPreference'
import { CANCELED_RED, TYPE_COLORS, themePalette } from '../lib/themePalette'
import { formatEventWhen } from '../lib/formatEventWhen'
import { displayTags, effectiveType, eventTypeLabel } from '../lib/eventDisplay.mjs'
import { recordEventEngagement } from '../lib/supabase'
import { isEventPromoted } from '../lib/eventPromotion.mjs'

const STATUS_META = {
  moved: { label: 'Moved', fg: '#00D4FF', bg: '#00D4FF22' },
  delayed: { label: 'Delayed', fg: '#FFD700', bg: '#FFD70022' },
  canceled: { label: 'Canceled', fg: CANCELED_RED, bg: '#EF444422' },
}

const formatMilesAway = (miles) => {
  if (!Number.isFinite(miles)) return ''
  if (miles < 10) return `${miles.toFixed(1)} mi`
  return `${Math.round(miles)} mi`
}

export default function EventCard({
  event,
  onClick,
  saved = false,
  onToggleSaved,
  milesAway = null,
}) {
  const { isLight } = useTheme()
  const t = themePalette(isLight)
  const color = TYPE_COLORS[effectiveType(event)] || TYPE_COLORS.meet
  const when = formatEventWhen(event)
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`
  const isPast = event.date < today
  const goingCount = Number(event.going_count)
  const milesLabel = formatMilesAway(milesAway)
  const promoted = isEventPromoted(event)
  const cardBackground = promoted
    ? isLight
      ? 'linear-gradient(135deg, #FFFFFF, #F6F6F6)'
      : `linear-gradient(135deg, ${t.hover}, ${t.card})`
    : t.card
  const posterUsername = event?.profiles?.username
  const posterAvatarUrl = event?.profiles?.avatar_url
  const showPoster = posterUsername && !/^flyer_agent/i.test(String(posterUsername).trim())
  const directionsApp = useDirectionsAppPreference()
  const directionsUrl = getDirectionsUrl(event, { app: directionsApp })
  const statusMeta = STATUS_META[String(event.status || 'active').toLowerCase()]

  return (
    <div
      onClick={onClick}
      style={{
        background: cardBackground,
        border: `1px solid ${promoted ? t.radiusBorder : t.border}`,
        borderLeft: `3px solid ${promoted ? t.accent : color}`,
        borderRadius: 12,
        marginBottom: 10,
        overflow: 'hidden',
        cursor: 'pointer',
        opacity: isPast ? 0.55 : 1,
        transition: 'transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-2px)'
        e.currentTarget.style.boxShadow = `0 8px 32px ${color}18`
        if (!isLight) e.currentTarget.style.background = t.hover
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'translateY(0)'
        e.currentTarget.style.boxShadow = 'none'
        e.currentTarget.style.background = cardBackground
      }}
    >
      {/* Photo strip */}
      {event.photo_url && (
        <div style={{ height: 120, overflow: 'hidden' }}>
          <img
            src={event.photo_url}
            alt={event.title}
            loading="lazy"
            decoding="async"
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
      )}

      <div style={{ padding: '13px 16px 14px' }}>
        {/* Badges row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <span
              style={{
                fontFamily: "'Inter', sans-serif",
                fontSize: 10,
                fontWeight: 700,
                background: color + '22',
                color,
                padding: '2px 9px',
                borderRadius: 20,
                textTransform: 'capitalize',
                letterSpacing: 0.5,
              }}
            >
              {eventTypeLabel(event)}
            </span>
            {promoted && (
              <span
                style={{
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 10,
                  fontWeight: 700,
                  background: t.accentWash,
                  color: t.accentText,
                  padding: '2px 9px',
                  borderRadius: 20,
                  letterSpacing: 0.5,
                }}
              >
                Promoted
              </span>
            )}
            {statusMeta && (
              <span
                style={{
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 10,
                  fontWeight: 700,
                  background: statusMeta.bg,
                  color: statusMeta.fg,
                  padding: '2px 9px',
                  borderRadius: 20,
                  letterSpacing: 0.5,
                  textTransform: 'uppercase',
                }}
              >
                {statusMeta.label}
              </span>
            )}
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onToggleSaved?.(event.id)
            }}
            style={{
              border: `1px solid ${saved ? t.accent : t.chipBorder}`,
              background: saved ? t.accentWashStrong : 'transparent',
              color: saved ? t.accentSoft : t.muted,
              borderRadius: 999,
              padding: '2px 8px',
              fontFamily: "'Inter', sans-serif",
              fontSize: 10,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {saved ? '★ Saved' : '☆ Save'}
          </button>
        </div>

        <div
          style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: 18,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            marginBottom: showPoster ? 2 : 4,
            lineHeight: 1.1,
            color: t.text,
          }}
        >
          {event.title}
        </div>

        {showPoster && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontFamily: "'Inter', sans-serif",
              fontSize: 12,
              color: t.muted,
              marginBottom: 4,
            }}
          >
            {posterAvatarUrl ? (
              <img
                src={posterAvatarUrl}
                alt={posterUsername}
                loading="lazy"
                decoding="async"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 999,
                  objectFit: 'cover',
                  flex: '0 0 auto',
                }}
              />
            ) : (
              <div
                aria-hidden="true"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 999,
                  background: isLight ? '#E5E5E5' : t.inset,
                  color: isLight ? '#555' : t.secondary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textTransform: 'uppercase',
                  flex: '0 0 auto',
                }}
              >
                {String(posterUsername).trim().slice(0, 1)}
              </div>
            )}
            <span>by {posterUsername}</span>
          </div>
        )}

        <div
          style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: 12,
            color: t.secondary,
            marginBottom: 4,
          }}
        >
          {formatEventAddressLine(event)}
        </div>

        <div
          style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: 12,
            color: t.muted,
            marginBottom: event.tags?.length ? 8 : 0,
          }}
        >
          {when.text && (
            <span
              style={{
                color: when.isToday ? t.accent : t.text,
                fontWeight: when.isToday ? 700 : 600,
              }}
            >
              {when.text}
            </span>
          )}
          {milesLabel && <span> · {milesLabel}</span>}
          {event.host && <span> · {event.host}</span>}
        </div>
        {event.latest_update_message && (
          <div
            style={{
              fontFamily: "'Inter', sans-serif",
              fontSize: 12,
              color: t.accentText,
              marginBottom: 8,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            📣 {event.latest_update_message}
          </div>
        )}

        {event.tags?.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            {displayTags(event.tags).map((tag) => (
              <span
                key={tag}
                style={{
                  display: 'inline-block',
                  padding: '2px 9px',
                  borderRadius: 20,
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 11,
                  fontWeight: 600,
                  border: `1px solid ${color}33`,
                  color: color + 'cc',
                  background: color + '0A',
                  margin: '2px',
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {goingCount > 0 && (
              <span
                style={{
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 11,
                  fontWeight: 700,
                  color: t.secondary,
                }}
              >
                {goingCount} Going
              </span>
            )}
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation()
                recordEventEngagement(event.id, 'directions')
              }}
              style={{
                fontFamily: "'Inter', sans-serif",
                fontSize: 11,
                color: t.accentText,
                border: `1px solid ${t.radiusBorder}`,
                borderRadius: 999,
                padding: '3px 8px',
                textDecoration: 'none',
              }}
            >
              Directions
            </a>
            <div
              style={{
                fontFamily: "'Inter', sans-serif",
                fontSize: 12,
                color: t.secondary,
              }}
            >
              Tap to view →
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
