import { buildEventLocationQuery } from './eventLocation'

const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000

function parseLocalDateTime(dateKey, timeStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return null
  const [year, month, day] = dateKey.split('-').map(Number)
  const match = String(timeStr || '').match(/^(\d{2}):(\d{2})/)
  const hour = match ? Number(match[1]) : 12
  const minute = match ? Number(match[2]) : 0
  const date = new Date(year, month - 1, day, hour, minute, 0, 0)
  return Number.isFinite(date.getTime()) ? date : null
}

function eventRange(event) {
  const start = parseLocalDateTime(event?.date, event?.time)
  if (!start) return null
  let end = parseLocalDateTime(event?.date, event?.end_time)
  if (!end || end.getTime() <= start.getTime()) {
    end = new Date(start.getTime() + DEFAULT_DURATION_MS)
  }
  return { start, end }
}

function toCalendarUtc(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
}

function icsEscape(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\n|\r/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function eventLocation(event) {
  return buildEventLocationQuery(event)
}

export function getGoogleCalendarLink(event) {
  const range = eventRange(event)
  if (!range) return ''
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: String(event?.title || 'Car event'),
    dates: `${toCalendarUtc(range.start)}/${toCalendarUtc(range.end)}`,
  })
  const location = eventLocation(event)
  if (location) params.set('location', location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

export function downloadCalendarEvent(event) {
  const range = eventRange(event)
  if (!range || typeof document === 'undefined') return false
  const uid = `${event?.id || Date.now()}@meetmap`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Meet Map//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toCalendarUtc(new Date())}`,
    `DTSTART:${toCalendarUtc(range.start)}`,
    `DTEND:${toCalendarUtc(range.end)}`,
    `SUMMARY:${icsEscape(event?.title || 'Car event')}`,
    `LOCATION:${icsEscape(eventLocation(event))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const slug = String(event?.title || 'event')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  link.href = url
  link.download = `${slug || 'event'}.ics`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return true
}
