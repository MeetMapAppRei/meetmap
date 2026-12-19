/** Paid and admin promotion windows for Meet Map pins. */

export const PROMOTION_PRICE_CENTS = 999
export const PROMOTION_WINDOW_DAYS = 14

export function todayKeyLocal(now = new Date()) {
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/** US calendar date for server checkout and expiry. Pacific keeps west-coast meet days open. */
export function todayKeyPacific(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDaysKey(dateKey, days) {
  const [year, month, day] = String(dateKey || '')
    .slice(0, 10)
    .split('-')
    .map(Number)
  if (!year || !month || !day) return ''
  const next = new Date(year, month - 1, day + Number(days || 0))
  return todayKeyLocal(next)
}

export function daysUntilDate(dateKey, today = todayKeyLocal()) {
  const start = Date.parse(`${today}T00:00:00`)
  const end = Date.parse(`${String(dateKey || '').slice(0, 10)}T00:00:00`)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  return Math.round((end - start) / 86400000)
}

/** True when the pin should show as promoted right now. Admin comps have no date window. */
export function isEventPromoted(event, today = todayKeyLocal()) {
  if (!event?.featured) return false
  const from = String(event.featured_from || '').slice(0, 10)
  const until = String(event.featured_until || '').slice(0, 10)
  if (from && from > today) return false
  if (until && until < today) return false
  return true
}

export function promotionWindowForEvent(eventDate, today = todayKeyLocal()) {
  const date = String(eventDate || '').slice(0, 10)
  const days = daysUntilDate(date, today)
  if (days == null || days < 0) return null
  if (days > PROMOTION_WINDOW_DAYS) return null
  return { featured_from: today, featured_until: date }
}

export function canPurchasePromotion(event, today = todayKeyLocal()) {
  if (!event?.id) return { ok: false, reason: 'Missing meet.' }
  if (isEventPromoted(event, today)) return { ok: false, reason: 'This meet is already promoted.' }
  const window = promotionWindowForEvent(event.date, today)
  if (!window) {
    const days = daysUntilDate(event.date, today)
    if (days != null && days > PROMOTION_WINDOW_DAYS) {
      return {
        ok: false,
        reason: `Promotion opens ${PROMOTION_WINDOW_DAYS} days before the meet.`,
      }
    }
    return { ok: false, reason: 'Only upcoming meets can be promoted.' }
  }
  return { ok: true, window }
}
