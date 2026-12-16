export const toDateKeyLocal = (d) => {
  if (!(d instanceof Date) || !Number.isFinite(d.getTime())) return ''
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export const dateKeyLocalToday = () => toDateKeyLocal(new Date())

export const eventStartMs = (event) => {
  if (!event?.date) return null
  const timePart = event.time && /^\d{2}:\d{2}/.test(event.time) ? event.time : '00:00'
  const dt = new Date(`${event.date}T${timePart}`)
  const ms = dt.getTime()
  return Number.isFinite(ms) ? ms : null
}

/** True when the event has not started yet (local device time). */
export const isEventUpcoming = (event) => {
  if (!event?.date) return false
  const startMs = eventStartMs(event)
  if (startMs != null) return startMs > Date.now()
  return String(event.date) >= dateKeyLocalToday()
}

/**
 * Flyers often omit the year, and the reader defaults to last year.
 * If that date is already past, use the next future occurrence of the same month and day.
 */
export const preferUpcomingDate = (iso, now = new Date()) => {
  const raw = String(iso || '').trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (!match) return raw
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const extracted = new Date(Date.UTC(year, month - 1, day))
  if (
    extracted.getUTCFullYear() !== year ||
    extracted.getUTCMonth() !== month - 1 ||
    extracted.getUTCDate() !== day
  ) {
    return raw
  }
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const canonical = `${match[1]}-${match[2]}-${match[3]}`
  if (extracted.getTime() >= todayUtc) return canonical
  const currentYear = now.getFullYear()
  if (year !== currentYear - 1) return canonical
  let nextYear = currentYear
  let nextUtc = Date.UTC(nextYear, month - 1, day)
  if (nextUtc < todayUtc) {
    nextYear += 1
    nextUtc = Date.UTC(nextYear, month - 1, day)
  }
  const daysAhead = (nextUtc - todayUtc) / 86400000
  if (daysAhead > 370) return canonical
  const mm = String(month).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return `${nextYear}-${mm}-${dd}`
}
