import { formatEventTime } from './formatEventTime'

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

export const dateKeyLocal = (date) => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return ''
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/** Hour in local 0–23, or null when the stored time cannot be read. */
export const eventTimeHour = (timeStr) => {
  const s = typeof timeStr === 'string' ? timeStr.trim() : ''
  if (!s) return null
  const h24 = s.match(/^(\d{1,2}):(\d{2})/)
  if (h24 && !/[a-z]/i.test(s)) {
    const hour = Number(h24[1])
    return Number.isFinite(hour) && hour >= 0 && hour <= 23 ? hour : null
  }
  const formatted = formatEventTime(s)
  const h12 = formatted.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!h12) return null
  let hour = Number(h12[1])
  const pm = h12[3].toUpperCase() === 'PM'
  if (pm && hour !== 12) hour += 12
  if (!pm && hour === 12) hour = 0
  return hour
}

const calendarLabel = (dateKey) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return ''
  const parsed = new Date(`${dateKey}T12:00:00`)
  if (!Number.isFinite(parsed.getTime())) return ''
  const month = MONTHS[parsed.getMonth()] || ''
  return month ? `${month} ${parsed.getDate()}` : ''
}

/**
 * Card/detail date line. `event.date` is a local YYYY-MM-DD key, not a UTC instant.
 * Today before noon: "TODAY • DEC 15 • 8:00 AM". Today from noon on, or today with
 * no parseable morning time: "TONIGHT • DEC 15 • 7:30 PM". Other days: "SAT • DEC 20 • 8:00 AM".
 */
export function formatEventWhen(event, now = new Date()) {
  const dateKey = String(event?.date || '')
  const timeLabel = formatEventTime(event?.time)
  const today = dateKeyLocal(now)
  const dateLabel = calendarLabel(dateKey)
  if (dateKey && dateKey === today) {
    const hour = eventTimeHour(event?.time)
    const head = timeLabel && hour != null && hour < 12 ? 'TODAY' : timeLabel ? 'TONIGHT' : 'TODAY'
    const parts = [head, dateLabel, timeLabel].filter(Boolean)
    return { text: parts.join(' • '), isToday: true }
  }
  if (!dateLabel) {
    return { text: timeLabel, isToday: false }
  }
  const parsed = new Date(`${dateKey}T12:00:00`)
  const day = WEEKDAYS[parsed.getDay()] || ''
  const parts = [day, dateLabel, timeLabel].filter(Boolean)
  return { text: parts.join(' • '), isToday: false }
}
