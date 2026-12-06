/** Localhost-only sample so the promoted pin and card can be seen before any event is paid. */

function todayKey() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function isLocalPreview() {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname
  return host === '127.0.0.1' || host === 'localhost'
}

export function withLocalPromotedSamples(events) {
  const list = events || []
  if (!isLocalPreview() || list.some((event) => event?.featured)) return list
  const today = todayKey()
  const upcoming = list.filter(
    (event) =>
      Number.isFinite(Number(event?.lat)) &&
      Number.isFinite(Number(event?.lng)) &&
      String(event?.date || '') >= today,
  )
  const zones = [
    (event) => Number(event.lng) < -110,
    (event) => Number(event.lng) >= -110 && Number(event.lng) < -90,
    (event) => Number(event.lng) >= -90,
  ]
  const ids = []
  for (const zone of zones) {
    const hit = upcoming.find((event) => zone(event) && !ids.includes(event.id))
    if (hit) ids.push(hit.id)
  }
  if (!ids.length) return list
  return list.map((event) => (ids.includes(event.id) ? { ...event, featured: true } : event))
}
