const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://wyjbiqgczacqrxwulsts.supabase.co'
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_WQTdt-GLFcEBE681slkTGQ_y3W5ZQHt'

const CACHE_KEY = 'meetmap.upcomingEvents.v1'
const CACHE_MAX_AGE_MS = 36 * 60 * 60 * 1000
const LIST_SELECT =
  'id,user_id,title,type,date,time,location,city,address,lat,lng,tags,host,photo_url,featured,featured_from,featured_until,created_at,moderation_status,event_attendees(count)'

const todayKey = () => {
  const d = new Date()
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

let prefetchPromise = null

export function startUpcomingEventsPrefetch() {
  if (prefetchPromise || typeof window === 'undefined') return prefetchPromise
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null
  const url =
    `${SUPABASE_URL}/rest/v1/events` +
    `?select=${encodeURIComponent(LIST_SELECT)}` +
    `&date=gte.${todayKey()}` +
    '&order=date.asc,id.asc' +
    '&limit=1000'
  prefetchPromise = fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      Accept: 'application/json',
    },
  })
    .then(async (res) => {
      if (!res.ok) return null
      const body = await res.json()
      return Array.isArray(body) ? body : null
    })
    .catch(() => null)
  return prefetchPromise
}

export function consumeUpcomingEventsPrefetch() {
  const current = prefetchPromise
  prefetchPromise = null
  return current
}

const slimEvent = (event) => ({
  id: event.id,
  user_id: event.user_id,
  title: event.title,
  type: event.type,
  date: event.date,
  time: event.time,
  location: event.location,
  city: event.city,
  address: event.address,
  lat: event.lat,
  lng: event.lng,
  description: event.description || '',
  tags: event.tags || [],
  host: event.host || '',
  photo_url: event.photo_url || '',
  featured: Boolean(event.featured),
  featured_from: event.featured_from || null,
  featured_until: event.featured_until || null,
  created_at: event.created_at,
  moderation_status: event.moderation_status || 'active',
  status: event.status || 'active',
  status_note: event.status_note || '',
  latest_update_id: event.latest_update_id || '',
  latest_update_message: event.latest_update_message || '',
  latest_update_created_at: event.latest_update_created_at || '',
  interested_count: event.interested_count || 0,
  going_count: event.going_count || event.event_attendees?.[0]?.count || 0,
  profiles: event.profiles
    ? {
        id: event.profiles.id,
        username: event.profiles.username,
        avatar_url: event.profiles.avatar_url || '',
      }
    : null,
})

export function readCachedUpcomingEvents() {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!parsed || !Array.isArray(parsed.rows)) return []
    if (!parsed.savedAt || Date.now() - parsed.savedAt > CACHE_MAX_AGE_MS) return []
    const today = todayKey()
    return parsed.rows.filter((row) => String(row?.date || '') >= today)
  } catch {
    return []
  }
}

export function writeCachedUpcomingEvents(rows) {
  const payload = {
    savedAt: Date.now(),
    rows: (rows || []).map(slimEvent),
  }
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload))
  } catch {
    try {
      window.localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          savedAt: payload.savedAt,
          rows: payload.rows.map((row) => ({ ...row, description: '' })),
        }),
      )
    } catch {
      // Ignore quota failures. The live query still paints the map.
    }
  }
}

startUpcomingEventsPrefetch()
