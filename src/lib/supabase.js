import { consumeUpcomingEventsPrefetch } from './upcomingEventsBootstrap'
import { createClient } from '@supabase/supabase-js'
import { compressImageForUpload, compressImageForUploadUnder } from './compressImageForUpload'
import { apiUrl, apiUrlCandidates } from './apiOrigin'
import { eventsLikelyDuplicatePair } from './eventDedupe'
import { geocodeAddress } from './geocode'
import { buildEventLocationQuery } from './eventLocation'
import { normalizeEventType } from './postEventValidation'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://wyjbiqgczacqrxwulsts.supabase.co'
// Important: fallback must be valid for your Supabase project.
// Using the project's anon public key prevents "Invalid API key" in builds where env vars aren't injected.
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_WQTdt-GLFcEBE681slkTGQ_y3W5ZQHt'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// Public reads skip the logged-in session lock. The first open of the day
// otherwise waits on an expired access-token refresh before the map query runs.
const supabaseRead = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: 'meetmap-public-read',
  },
})

/** Target max image size before R2 upload (relay JSON inflates ~4/3× over raw bytes). */
export const R2_RELAY_IMAGE_MAX_BYTES = 2_400_000

// ═══ AUTH ═══════════════════════════════════════════════════

export const signUp = (email, password, username) =>
  supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  })

export const signIn = (email, password) => supabase.auth.signInWithPassword({ email, password })

export const signOut = () => supabase.auth.signOut()

export const getUser = () => supabase.auth.getUser()

const normalizeStatus = (value) => {
  const v = String(value || '').toLowerCase()
  return ['active', 'moved', 'delayed', 'canceled'].includes(v) ? v : 'active'
}

const DUPLICATE_EVENT_MESSAGE = 'An event at the same place on this date already exists.'

/** PostgREST `.or()` splits on commas; quote values so searches like "New Britain, CT" work. */
const postgrestQuotedOrValue = (value) =>
  `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '""')}"`

/** Treat `%` / `_` in user input as literals inside ILIKE patterns. */
const escapeIlikeUserText = (s) =>
  String(s).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')

/** Single text[] element for `cs` (contains) filter, including spaces/special chars. */
const postgrestTextArrayElementForCs = (term) => {
  const t = String(term || '')
  if (/^[a-z0-9_-]+$/i.test(t)) return t
  return `"${t.replace(/\\/g, '\\\\').replace(/"/g, '""')}"`
}

/**
 * title/city/address/location/host ILIKE + optional tags.cs (same element).
 * Uses quoted ILIKE patterns so commas in the search string do not break `.or()`.
 */
const buildEventsSearchOrFilter = (search) => {
  const term = String(search || '').trim()
  if (!term) return null
  const pattern = postgrestQuotedOrValue(`%${escapeIlikeUserText(term)}%`)
  const cols = ['title', 'city', 'address', 'location', 'host']
  const parts = cols.map((col) => `${col}.ilike.${pattern}`)
  parts.push(`tags.cs.{${postgrestTextArrayElementForCs(term)}}`)
  return parts.join(',')
}

const EVENT_FETCH_PAGE_SIZE = 1000
const EVENT_FETCH_MAX_PAGES = 50

/** List/map payload — omit moderation audit columns to cut read IO. */
const EVENT_LIST_SELECT =
  'id, user_id, title, type, date, time, location, city, address, lat, lng, tags, host, photo_url, featured, featured_from, featured_until, created_at, moderation_status'

const EVENT_DEDUPE_SELECT =
  'id, user_id, title, type, date, time, location, city, address, lat, lng, description, tags, host, photo_url, featured, featured_from, featured_until, created_at'

const fetchProfilesByIds = async (userIds) => {
  const ids = Array.from(new Set((userIds || []).filter(Boolean)))
  if (!ids.length) return {}
  const { data, error } = await supabaseRead
    .from('profiles')
    .select('id, username, avatar_url')
    .in('id', ids)
  if (error) throw error
  return Object.fromEntries((data || []).map((profile) => [profile.id, profile]))
}

const dateKeyLocalToday = () => {
  const d = new Date()
  if (!Number.isFinite(d.getTime())) return new Date().toISOString().split('T')[0]
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const mapCreateEventError = (error) => {
  const code = String(error?.code || '')
  const message = String(error?.message || '')
  const details = String(error?.details || '')
  const blob = `${message} ${details}`
  if (
    code === '23505' ||
    /events_title_date_city_unique|events_title_date_place_unique|events_title_date_unique/i.test(
      blob,
    )
  ) {
    return new Error(DUPLICATE_EVENT_MESSAGE)
  }
  return error
}

/**
 * After a unique violation, the row may still exist if the first request committed but the client only saw a connection error.
 * If this user's event on that date matches the same dedupe key, treat the create as succeeded.
 */
const fetchOwnEventRowMatchingDedupe = async (eventData, userId) => {
  const date = eventData?.date
  if (!date || !userId) return null
  const dateKey = String(date).slice(0, 10)
  const { data: rows, error } = await supabase
    .from('events')
    .select(`${EVENT_DEDUPE_SELECT}, event_attendees(count)`)
    .eq('date', dateKey)
    .eq('user_id', userId)
    .limit(80)
  if (error || !rows?.length) return null
  const match = rows.find((r) => eventsLikelyDuplicatePair(r, eventData))
  return match || null
}

const finalizeCreatedEvent = async (data, eventData) => {
  const status = normalizeStatus(eventData?.status)
  const statusNote = eventData?.status_note || ''
  try {
    await upsertEventStatus(data.id, status, statusNote)
  } catch {}
  return {
    ...data,
    status,
    status_note: statusNote,
    latest_update_id: '',
    latest_update_message: '',
    latest_update_created_at: '',
    interested_count: 0,
    going_count: 0,
  }
}

/**
 * If the DB unique index is missing or bypassed, inserts could still duplicate. Scan same-day rows first.
 * Any match → show duplicate message (including your own listing, so a deliberate re-post is not silent).
 * After a connection timeout, insert may still return 23505: we then recover in createEvent without this message.
 */
const tryResolveDuplicateBeforeInsert = async (eventData, userId) => {
  const date = eventData?.date
  if (!date || !userId) return null
  const dateKey = String(date).slice(0, 10)
  const { data: rows, error } = await supabase
    .from('events')
    .select(`${EVENT_DEDUPE_SELECT}, event_attendees(count)`)
    .eq('date', dateKey)
    .limit(500)
  if (error || !rows?.length) return null
  const dup = rows.find((r) => eventsLikelyDuplicatePair(r, eventData))
  if (dup) throw new Error(DUPLICATE_EVENT_MESSAGE)
  return null
}

const fetchEventStatusMap = async (eventIds) => {
  if (!Array.isArray(eventIds) || eventIds.length === 0) return {}
  const { data, error } = await supabaseRead
    .from('event_statuses')
    .select('event_id, status, status_note')
    .in('event_id', eventIds)
  if (error) throw error
  const map = {}
  for (const row of data || []) {
    map[row.event_id] = {
      status: normalizeStatus(row.status),
      status_note: row.status_note || '',
    }
  }
  return map
}

const upsertEventStatus = async (eventId, status = 'active', statusNote = '') => {
  if (!eventId) return
  const { error } = await supabase.from('event_statuses').upsert(
    [
      {
        event_id: eventId,
        status: normalizeStatus(status),
        status_note: statusNote || null,
        updated_at: new Date().toISOString(),
      },
    ],
    { onConflict: 'event_id' },
  )
  if (error) throw error
}

const fetchLatestEventUpdateMap = async (eventIds) => {
  if (!Array.isArray(eventIds) || eventIds.length === 0) return {}
  const { data, error } = await supabaseRead
    .from('event_updates')
    .select('id, event_id, message, created_at')
    .in('event_id', eventIds)
    .order('created_at', { ascending: false })
  if (error) throw error
  const map = {}
  for (const row of data || []) {
    if (!map[row.event_id]) {
      map[row.event_id] = {
        latest_update_id: row.id,
        latest_update_message: row.message || '',
        latest_update_created_at: row.created_at || '',
      }
    }
  }
  return map
}

const fetchEventRsvpStatsMap = async (eventIds) => {
  if (!Array.isArray(eventIds) || eventIds.length === 0) return {}
  const { data, error } = await supabaseRead
    .from('event_rsvps')
    .select('event_id, status')
    .in('event_id', eventIds)
  if (error) throw error
  const map = {}
  for (const row of data || []) {
    if (!map[row.event_id]) map[row.event_id] = { interested_count: 0, going_count: 0 }
    if (row.status === 'going') map[row.event_id].going_count += 1
    if (row.status === 'interested') map[row.event_id].interested_count += 1
  }
  return map
}

export const fetchEventStatuses = async (eventIds) => {
  if (!Array.isArray(eventIds) || eventIds.length === 0) return {}
  const { data, error } = await supabase
    .from('event_statuses')
    .select('event_id, status, status_note, updated_at')
    .in('event_id', eventIds)
  if (error) throw error
  const map = {}
  for (const row of data || []) {
    map[row.event_id] = {
      status: normalizeStatus(row.status),
      status_note: row.status_note || '',
      updated_at: row.updated_at || '',
    }
  }
  return map
}

export const fetchLatestEventUpdates = async (eventIds) => {
  return fetchLatestEventUpdateMap(eventIds)
}

export const fetchEventUpdates = async (eventId) => {
  if (!eventId) return []
  const { data, error } = await supabase
    .from('event_updates')
    .select('id, event_id, user_id, message, created_at')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export const createEventUpdate = async (eventId, userId, message) => {
  if (!eventId || !userId || !String(message || '').trim())
    throw new Error('Missing event update data')
  const { data, error } = await supabase
    .from('event_updates')
    .insert([
      {
        event_id: eventId,
        user_id: userId,
        message: String(message).trim(),
      },
    ])
    .select('id, event_id, user_id, message, created_at')
    .single()
  if (error) throw error
  return data
}

// ═══ EVENTS ══════════════════════════════════════════════════

const mapListRows = (rows) =>
  rows.map((e) => ({
    ...e,
    profiles: e.profiles || null,
    status: e.status || 'active',
    status_note: e.status_note || '',
    latest_update_id: e.latest_update_id || '',
    latest_update_message: e.latest_update_message || '',
    latest_update_created_at: e.latest_update_created_at || '',
    interested_count: e.interested_count || 0,
    going_count: e.going_count || e.event_attendees?.[0]?.count || e.attendee_count || 0,
  }))

const isDefaultUpcomingQuery = (filters) =>
  !filters.showPast && (!filters.type || filters.type === 'all') && !filters.search

export const fetchEvents = async (filters = {}, onRows) => {
  const searchOr = filters.search ? buildEventsSearchOrFilter(filters.search) : null
  // Use LOCAL day boundary so events aren't hidden as "past" in the evening (UTC rollover).
  const todayKey = dateKeyLocalToday()
  const defaultUpcoming = isDefaultUpcomingQuery(filters)

  const rows = []
  let startPage = 0
  if (defaultUpcoming) {
    const pending = consumeUpcomingEventsPrefetch()
    if (pending) {
      const first = await pending
      if (Array.isArray(first)) {
        rows.push(...first)
        startPage = first.length < EVENT_FETCH_PAGE_SIZE ? EVENT_FETCH_MAX_PAGES : 1
      }
    }
  }

  for (let page = startPage; page < EVENT_FETCH_MAX_PAGES; page++) {
    let query = supabaseRead
      .from('events')
      .select(`${EVENT_LIST_SELECT}, event_attendees(count)`)
      .order('date', { ascending: true })
      .order('id', { ascending: true })

    if (filters.type && filters.type !== 'all') {
      query = query.eq('type', filters.type)
    }
    if (searchOr) {
      query = query.or(searchOr)
    }
    if (!filters.showPast) {
      query = query.gte('date', todayKey)
    }

    const from = page * EVENT_FETCH_PAGE_SIZE
    const to = from + EVENT_FETCH_PAGE_SIZE - 1
    const { data, error } = await query.range(from, to)
    if (error) throw error
    const chunk = data || []
    rows.push(...chunk)
    if (chunk.length < EVENT_FETCH_PAGE_SIZE) break
  }
  if (typeof onRows === 'function') onRows(mapListRows(rows))
  return enrichEventRows(rows)
}

const safeLookup = async (fn) => {
  try {
    return await fn()
  } catch {
    return {}
  }
}

const enrichEventRows = async (rows) => {
  if (!Array.isArray(rows) || rows.length === 0) return []
  const ids = rows.map((e) => e.id)
  const [profileMap, statusMap, updateMap, rsvpMap] = await Promise.all([
    safeLookup(() => fetchProfilesByIds(rows.map((e) => e.user_id))),
    safeLookup(() => fetchEventStatusMap(ids)),
    safeLookup(() => fetchLatestEventUpdateMap(ids)),
    safeLookup(() => fetchEventRsvpStatsMap(ids)),
  ])
  return rows.map((e) => ({
    ...e,
    profiles: profileMap[e.user_id] || e.profiles || null,
    status: statusMap[e.id]?.status || 'active',
    status_note: statusMap[e.id]?.status_note || '',
    latest_update_id: updateMap[e.id]?.latest_update_id || '',
    latest_update_message: updateMap[e.id]?.latest_update_message || '',
    latest_update_created_at: updateMap[e.id]?.latest_update_created_at || '',
    interested_count: rsvpMap[e.id]?.interested_count || 0,
    going_count:
      rsvpMap[e.id]?.going_count || e.event_attendees?.[0]?.count || e.attendee_count || 0,
  }))
}

/** Load one event by id (includes past events). */
export const fetchEventById = async (eventId) => {
  const id = String(eventId || '').trim()
  if (!id) return null
  const { data, error } = await supabaseRead
    .from('events')
    .select('*, event_attendees(count)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const [enriched] = await enrichEventRows([data])
  return enriched || null
}

/** Lightweight schedule lookup for notification guards. */
export const fetchEventScheduleByIds = async (eventIds) => {
  if (!Array.isArray(eventIds) || eventIds.length === 0) return {}
  const ids = eventIds.filter(Boolean)
  if (!ids.length) return {}
  const { data, error } = await supabase
    .from('events')
    .select('id, date, time, title')
    .in('id', ids)
  if (error) throw error
  const map = {}
  for (const row of data || []) map[row.id] = row
  return map
}

export const createEvent = async (eventData, userId) => {
  const resolved = await tryResolveDuplicateBeforeInsert(eventData, userId)
  if (resolved) return resolved

  // Prevent future gaps: if lat/lng missing, try to geocode best available text before insert.
  // Preference: address > location+city > city.
  let enriched = eventData
  try {
    const hasLatLng =
      Number.isFinite(Number(eventData?.lat)) && Number.isFinite(Number(eventData?.lng))
    if (!hasLatLng) {
      const query = buildEventLocationQuery(eventData)
      if (query) {
        const coords = await geocodeAddress(query, { retries: 2 }).catch(() => null)
        if (coords?.lat != null && coords?.lng != null) {
          enriched = { ...eventData, lat: coords.lat, lng: coords.lng }
        }
      }
    }
  } catch {
    // Geocoding failures should never block event creation.
  }

  const insertRow = { ...enriched, user_id: userId, type: normalizeEventType(enriched?.type) }
  if (insertRow.id == null || insertRow.id === '') delete insertRow.id
  delete insertRow.featured
  delete insertRow.featured_from
  delete insertRow.featured_until

  const { data, error } = await supabase
    .from('events')
    .insert([insertRow])
    .select(
      'id, user_id, title, type, date, time, location, city, address, lat, lng, description, tags, host, photo_url, featured, featured_from, featured_until, created_at, event_attendees(count)',
    )
    .single()
  if (error) {
    if (String(error.code) === '23505') {
      const existing = await fetchOwnEventRowMatchingDedupe(eventData, userId)
      if (existing) return finalizeCreatedEvent(existing, eventData)
    }
    throw mapCreateEventError(error)
  }
  return finalizeCreatedEvent(data, eventData)
}

export const updateEvent = async (eventId, updates) => {
  const { status, status_note, ...eventUpdates } = updates || {}
  delete eventUpdates.featured
  delete eventUpdates.featured_from
  delete eventUpdates.featured_until
  if (Object.prototype.hasOwnProperty.call(eventUpdates, 'type')) {
    eventUpdates.type = normalizeEventType(eventUpdates.type)
  }
  const { data, error } = await supabase
    .from('events')
    .update(eventUpdates)
    .eq('id', eventId)
    .select(
      'id, user_id, title, type, date, time, location, city, address, lat, lng, description, tags, host, photo_url, featured, featured_from, featured_until, created_at, event_attendees(count)',
    )
    .single()
  if (error) throw error
  let finalStatus = normalizeStatus(status)
  let finalStatusNote = status_note || ''
  if (status !== undefined || status_note !== undefined) {
    try {
      await upsertEventStatus(eventId, finalStatus, finalStatusNote)
    } catch {}
  } else {
    try {
      const statusMap = await fetchEventStatusMap([eventId])
      finalStatus = statusMap[eventId]?.status || 'active'
      finalStatusNote = statusMap[eventId]?.status_note || ''
    } catch {
      finalStatus = 'active'
      finalStatusNote = ''
    }
  }
  let latest = { latest_update_id: '', latest_update_message: '', latest_update_created_at: '' }
  try {
    const updateMap = await fetchLatestEventUpdateMap([eventId])
    latest = updateMap[eventId] || latest
  } catch {}
  let rsvpStats = { interested_count: 0, going_count: 0 }
  try {
    const rsvpMap = await fetchEventRsvpStatsMap([eventId])
    rsvpStats = rsvpMap[eventId] || rsvpStats
  } catch {
    rsvpStats = { interested_count: 0, going_count: data.event_attendees?.[0]?.count || 0 }
  }
  return { ...data, status: finalStatus, status_note: finalStatusNote, ...latest, ...rsvpStats }
}

const ENGAGEMENT_KINDS = new Set(['open', 'directions'])

/** One open or direction tap per browser session. Fails quietly if the table is not created yet. */
export async function recordEventEngagement(eventId, kind) {
  const id = String(eventId || '').trim()
  if (!id || !ENGAGEMENT_KINDS.has(kind)) return
  const key = `mm-eng:${kind}:${id}`
  try {
    if (sessionStorage.getItem(key)) return
  } catch {
    /* private mode */
  }
  const { error } = await supabase.from('event_engagement').insert([{ event_id: id, kind }])
  if (error) return
  try {
    sessionStorage.setItem(key, '1')
  } catch {
    /* ignore */
  }
}

/** Counts for the account that posted the event. Null when the table is missing or the viewer is not the owner. */
export async function fetchOwnerEventEngagement(eventId) {
  const id = String(eventId || '').trim()
  if (!id) return null
  const countKind = async (kind) => {
    const { count, error } = await supabase
      .from('event_engagement')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', id)
      .eq('kind', kind)
    if (error) throw error
    return count || 0
  }
  try {
    const [opens, directions] = await Promise.all([countKind('open'), countKind('directions')])
    return { opens, directions }
  } catch {
    return null
  }
}

// ═══ FLYER IMPORTS (approval queue) ═══════════════════════
export const fetchFlyerImports = async (userId, status = 'pending') => {
  const { data, error } = await supabase
    .from('flyer_imports')
    .select(
      'id, user_id, source_url, image_url, status, extracted, title, type, date, time, location, city, address, host, description, tags, created_at',
    )
    .eq('user_id', userId)
    .eq('status', status)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export const createFlyerImport = async ({ userId, sourceUrl, imageUrl, extracted }) => {
  // Prevent duplicates (extension can trigger multiple times due to browser/app retries).
  // IMPORTANT: Instagram can return slightly different image URLs (poster/thumbnails)
  // for the same reel. So dedupe must be based on sourceUrl only.
  const { data: existing, error: existingErr } = await supabase
    .from('flyer_imports')
    .select('*')
    .eq('user_id', userId)
    .eq('source_url', sourceUrl)
    .eq('status', 'pending')
    .maybeSingle()

  if (existingErr) throw existingErr
  if (existing) return existing

  const tagsArray =
    extracted?.tags && Array.isArray(extracted.tags) ? extracted.tags : extracted?.tags || []
  const payload = {
    user_id: userId,
    source_url: sourceUrl,
    image_url: imageUrl,
    extracted: extracted || {},
    title: extracted?.title || null,
    type: extracted?.type || null,
    date: extracted?.date || null,
    time: extracted?.time || null,
    location: extracted?.location || null,
    city: extracted?.city || null,
    address: extracted?.address || null,
    host: extracted?.host || null,
    description: extracted?.description || null,
    tags:
      typeof tagsArray === 'string'
        ? tagsArray
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        : tagsArray,
  }
  const { data, error } = await supabase
    .from('flyer_imports')
    .insert([payload])
    .select('*')
    .single()
  if (error) throw error
  return data
}

export const updateFlyerImportStatus = async (importId, status) => {
  const { data, error } = await supabase
    .from('flyer_imports')
    .update({ status })
    .eq('id', importId)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export const updateFlyerImport = async (importId, updates) => {
  const { data, error } = await supabase
    .from('flyer_imports')
    .update(updates)
    .eq('id', importId)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export const fetchDailyFlyerImportReview = async (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const start = `${yyyy}-${mm}-${dd}T00:00:00.000`
  const endDate = new Date(`${yyyy}-${mm}-${dd}T00:00:00`)
  endDate.setDate(endDate.getDate() + 1)
  const end = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(
    endDate.getDate(),
  ).padStart(2, '0')}T00:00:00.000`

  const { data: runs, error: runsError } = await supabase
    .from('flyer_import_runs')
    .select('*')
    .gte('started_at', start)
    .lt('started_at', end)
    .order('started_at', { ascending: false })

  if (runsError) throw runsError
  const runIds = (runs || []).map((r) => r.id).filter(Boolean)
  if (!runIds.length) return { runs: [], candidates: [] }

  const { data: candidates, error: candidatesError } = await supabase
    .from('flyer_import_candidates')
    .select('*, events(id, title, date, city, address, location, photo_url, created_at)')
    .in('run_id', runIds)
    .order('created_at', { ascending: false })

  if (candidatesError) throw candidatesError
  return { runs: runs || [], candidates: candidates || [] }
}

function isR2StorageEnabled() {
  const v = import.meta.env.VITE_USE_R2_STORAGE
  if (v === true) return true
  const s = String(v ?? '')
    .trim()
    .toLowerCase()
  return s === 'true' || s === '1' || s === 'yes'
}

async function fileToBase64Payload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const result = String(reader.result || '')
        const comma = result.indexOf(',')
        resolve(comma >= 0 ? result.slice(comma + 1) : '')
      } catch (e) {
        reject(e instanceof Error ? e : new Error('Failed to read image for upload'))
      }
    }
    // Android WebView may surface ProgressEvent here — wrap so retries can see a real Error message.
    reader.onerror = () => reject(new Error('Failed to read image for upload'))
    reader.onabort = () => reject(new Error('Image read was aborted'))
    reader.readAsDataURL(file)
  })
}

function errorWithStatus(message, status) {
  const e = new Error(message)
  if (status != null) e.status = status
  return e
}

function agentDebugLog(payload) {
  // #region agent log
  const body = {
    sessionId: 'a372f1',
    timestamp: Date.now(),
    runId: payload.runId || 'pre-fix',
    hypothesisId: payload.hypothesisId || '',
    location: payload.location || '',
    message: payload.message || '',
    data: payload.data || {},
  }
  fetch('http://127.0.0.1:7310/ingest/922490f1-8ac5-411c-9457-0cd61c4e0489', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'a372f1' },
    body: JSON.stringify(body),
  }).catch(() => {})
  try {
    const endpoints = apiUrlCandidates('/api/client-log')
    const logBody = JSON.stringify({
      event: 'upload_debug',
      stage: payload.location || 'upload',
      location: payload.location || '',
      hypothesisId: payload.hypothesisId || '',
      message: payload.message || '',
      details: JSON.stringify(payload.data || {}).slice(0, 700),
      correlationId: payload.data?.correlationId || '',
      hasPhoto: true,
    })
    for (const endpoint of endpoints.slice(0, 3)) {
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: logBody,
        keepalive: true,
        cache: 'no-store',
        credentials: 'omit',
      }).catch(() => {})
    }
  } catch {}
  // #endregion
}

/** Server relay (JSON + base64) — avoids mobile browser PUT/CORS issues to R2. */
async function relayUploadToR2(file, key, token, correlationId, contentTypeHint) {
  let base64Data = ''
  try {
    base64Data = await fileToBase64Payload(file)
  } catch (e) {
    // #region agent log
    agentDebugLog({
      hypothesisId: 'E',
      location: 'supabase.js:relayUploadToR2:base64',
      message: 'fileToBase64 failed',
      data: {
        correlationId,
        errName: e?.name || '',
        errMsg: String(e?.message || e).slice(0, 160),
        fileSize: file?.size ?? null,
        fileType: file?.type || '',
      },
    })
    // #endregion
    throw e
  }
  const ct =
    (typeof contentTypeHint === 'string' && contentTypeHint.startsWith('image/')
      ? contentTypeHint
      : null) ||
    (file.type && file.type.startsWith('image/') ? file.type : null) ||
    'image/jpeg'
  const relayPayload = JSON.stringify({
    key,
    contentType: ct,
    base64Data,
  })
  const relayUrls = apiUrlCandidates('/api/storage-upload')
  let lastRelayErr = new Error('Upload relay failed')

  const shouldRetryRelay = (status) =>
    status == null || status === 429 || status === 502 || status === 503 || status === 504

  // #region agent log
  agentDebugLog({
    hypothesisId: 'B',
    location: 'supabase.js:relayUploadToR2:start',
    message: 'relay upload start',
    data: {
      correlationId,
      fileSize: file?.size ?? null,
      payloadChars: relayPayload.length,
      hostCount: relayUrls.length,
      hosts: relayUrls.map((u) => {
        try {
          return new URL(u).host
        } catch {
          return String(u).slice(0, 40)
        }
      }),
    },
  })
  // #endregion

  for (const relayUrl of relayUrls) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        const jitter = Math.floor(Math.random() * 180)
        await new Promise((r) => setTimeout(r, 320 * attempt + jitter))
      }
      try {
        const relay = await fetch(relayUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...(correlationId ? { 'X-Correlation-Id': String(correlationId) } : {}),
          },
          body: relayPayload,
          cache: 'no-store',
        })
        const relayJson = await relay.json().catch(() => ({}))
        if (relay.ok) {
          // #region agent log
          agentDebugLog({
            hypothesisId: 'B',
            location: 'supabase.js:relayUploadToR2:ok',
            message: 'relay upload ok',
            data: {
              correlationId,
              host: (() => {
                try {
                  return new URL(relayUrl).host
                } catch {
                  return ''
                }
              })(),
              attempt,
            },
          })
          // #endregion
          return
        }
        lastRelayErr = errorWithStatus(
          relayJson.error || `Upload relay failed (${relay.status})`,
          relay.status,
        )
        // #region agent log
        agentDebugLog({
          hypothesisId: 'B',
          location: 'supabase.js:relayUploadToR2:http',
          message: 'relay upload http error',
          data: {
            correlationId,
            host: (() => {
              try {
                return new URL(relayUrl).host
              } catch {
                return ''
              }
            })(),
            attempt,
            status: relay.status,
            err: String(lastRelayErr.message || '').slice(0, 120),
          },
        })
        // #endregion
        if (!shouldRetryRelay(relay.status)) break
      } catch (e) {
        lastRelayErr = e instanceof Error ? e : new Error(String(e))
        // #region agent log
        agentDebugLog({
          hypothesisId: 'C',
          location: 'supabase.js:relayUploadToR2:fetch',
          message: 'relay upload fetch threw',
          data: {
            correlationId,
            host: (() => {
              try {
                return new URL(relayUrl).host
              } catch {
                return ''
              }
            })(),
            attempt,
            errName: lastRelayErr?.name || '',
            errMsg: String(lastRelayErr?.message || lastRelayErr).slice(0, 160),
          },
        })
        // #endregion
      }
    }
  }
  throw lastRelayErr
}

/** Browser PUT to R2 using Vercel-issued presigned URL (secrets stay on server). */
async function uploadImageViaR2Presign(file, body, options = {}) {
  const correlationId = options.correlationId || ''
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const token = session?.access_token
  const expiresAt = session?.expires_at || null
  // #region agent log
  agentDebugLog({
    hypothesisId: 'A',
    location: 'supabase.js:uploadImageViaR2Presign:session',
    message: 'upload session check',
    data: {
      correlationId,
      hasToken: Boolean(token),
      expiresAt,
      expiresInSec: expiresAt ? expiresAt - Math.floor(Date.now() / 1000) : null,
      folder: body?.folder || '',
      fileSize: file?.size ?? null,
      fileType: file?.type || '',
      online: typeof navigator !== 'undefined' ? navigator.onLine : null,
      capacitor: Boolean(typeof window !== 'undefined' && window?.Capacitor),
    },
  })
  // #endregion
  if (!token) throw errorWithStatus('Sign in to upload photos', 401)

  const presignUrls = apiUrlCandidates('/api/storage-presign')
  let json = {}
  let lastPresignErr = null
  for (const url of presignUrls) {
    try {
      const pres = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(correlationId ? { 'X-Correlation-Id': String(correlationId) } : {}),
        },
        body: JSON.stringify(body),
        cache: 'no-store',
      })
      const j = await pres.json().catch(() => ({}))
      if (pres.ok && j?.uploadUrl && j?.publicUrl && j?.key) {
        json = j
        // #region agent log
        agentDebugLog({
          hypothesisId: 'C',
          location: 'supabase.js:presign:ok',
          message: 'presign ok',
          data: {
            correlationId,
            host: (() => {
              try {
                return new URL(url).host
              } catch {
                return ''
              }
            })(),
            status: pres.status,
          },
        })
        // #endregion
        break
      }
      lastPresignErr = errorWithStatus(j.error || `Presign failed (${pres.status})`, pres.status)
      // #region agent log
      agentDebugLog({
        hypothesisId: 'A',
        location: 'supabase.js:presign:http',
        message: 'presign http error',
        data: {
          correlationId,
          host: (() => {
            try {
              return new URL(url).host
            } catch {
              return ''
            }
          })(),
          status: pres.status,
          err: String(lastPresignErr.message || '').slice(0, 120),
        },
      })
      // #endregion
    } catch (e) {
      lastPresignErr = e
      // #region agent log
      agentDebugLog({
        hypothesisId: 'C',
        location: 'supabase.js:presign:fetch',
        message: 'presign fetch threw',
        data: {
          correlationId,
          host: (() => {
            try {
              return new URL(url).host
            } catch {
              return ''
            }
          })(),
          errName: e?.name || '',
          errMsg: String(e?.message || e).slice(0, 160),
        },
      })
      // #endregion
    }
  }
  if (!json?.uploadUrl) {
    throw lastPresignErr || new Error('Could not reach upload service. Try again.')
  }
  const { uploadUrl, publicUrl, key } = json
  if (!uploadUrl || !publicUrl || !key) throw new Error('Invalid presign response')

  const relayContentType =
    typeof body.contentType === 'string' && body.contentType.startsWith('image/')
      ? body.contentType
      : file.type && file.type.startsWith('image/')
        ? file.type
        : 'image/jpeg'

  // Prefer relay on all platforms: avoids flaky cross-origin PUT to R2 (esp. mobile) and
  // ensures Content-Type matches what we presigned (some File objects omit .type after compression).
  try {
    await relayUploadToR2(file, key, token, correlationId, relayContentType)
    return publicUrl
  } catch (e) {
    console.warn('meetmap: relay upload failed, trying direct PUT', e)
    // #region agent log
    agentDebugLog({
      hypothesisId: 'B',
      location: 'supabase.js:relay:fallback',
      message: 'relay failed, trying direct PUT',
      data: {
        correlationId,
        errName: e?.name || '',
        errMsg: String(e?.message || e).slice(0, 160),
        status: e?.status ?? null,
      },
    })
    // #endregion
  }

  try {
    const put = await fetch(uploadUrl, {
      method: 'PUT',
      body: file,
      headers: {
        'Content-Type': relayContentType,
      },
      cache: 'no-store',
    })
    if (!put.ok) {
      const t = await put.text().catch(() => '')
      throw errorWithStatus(`Upload failed (${put.status}) ${t.slice(0, 120)}`, put.status)
    }
    // #region agent log
    agentDebugLog({
      hypothesisId: 'D',
      location: 'supabase.js:directPut:ok',
      message: 'direct R2 PUT ok',
      data: { correlationId, status: put.status },
    })
    // #endregion
  } catch (err) {
    // #region agent log
    agentDebugLog({
      hypothesisId: 'D',
      location: 'supabase.js:directPut:fail',
      message: 'direct R2 PUT failed',
      data: {
        correlationId,
        errName: err?.name || '',
        errMsg: String(err?.message || err).slice(0, 160),
        status: err?.status ?? null,
      },
    })
    // #endregion
    // Fallback: server-side upload via API (try multiple hosts).
    try {
      await relayUploadToR2(file, key, token, correlationId, relayContentType)
      return publicUrl
    } catch (relayErr) {
      const primary = err instanceof Error ? err : new Error(String(err))
      const secondary = relayErr instanceof Error ? relayErr : new Error(String(relayErr))
      const merged = new Error(`${primary.message} | ${secondary.message}`)
      merged.status = secondary.status ?? primary.status
      throw merged
    }
  }
  return publicUrl
}

export const uploadEventPhoto = async (file, eventId, uploadOptions = {}) => {
  // Event photos are shown frequently in list/detail views; reduce upload size for mobile reliability.
  // Cap binary size so base64 relay JSON stays under serverless body limits (~4/3 expansion).
  const ready = await compressImageForUploadUnder(file, R2_RELAY_IMAGE_MAX_BYTES, {
    maxWidth: 1000,
    quality: 0.72,
  })
  const ext = (ready.name.split('.').pop() || 'jpg').toLowerCase()
  const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg'
  const contentType = ready.type || `image/${safeExt === 'jpg' ? 'jpeg' : safeExt}`

  if (isR2StorageEnabled()) {
    return uploadImageViaR2Presign(
      ready,
      {
        folder: 'events',
        eventId,
        fileExt: safeExt,
        contentType,
      },
      { correlationId: uploadOptions.correlationId },
    )
  }

  const path = `events/${eventId}/${Date.now()}.${safeExt}`
  const { error } = await supabase.storage.from('event-photos').upload(path, ready, {
    contentType,
    upsert: false,
  })
  if (error) throw error
  const { data } = supabase.storage.from('event-photos').getPublicUrl(path)
  return data.publicUrl
}

export const uploadFlyerImportImage = async (file, userId, uploadOptions = {}) => {
  if (!file) throw new Error('Missing file')
  if (!userId) throw new Error('Missing userId')
  const ready = uploadOptions.skipCompress
    ? file
    : await compressImageForUploadUnder(file, R2_RELAY_IMAGE_MAX_BYTES, {
        maxWidth: 1280,
        quality: 0.78,
      })
  const ext = (ready.name.split('.').pop() || 'jpg').toLowerCase()
  const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg'
  const contentType = ready.type || `image/${safeExt === 'jpg' ? 'jpeg' : safeExt}`

  if (isR2StorageEnabled()) {
    return uploadImageViaR2Presign(
      ready,
      {
        folder: 'flyer-imports',
        userId,
        fileExt: safeExt,
        contentType,
      },
      { correlationId: uploadOptions.correlationId },
    )
  }

  const path = `flyer-imports/${userId}/${Date.now()}.${safeExt}`
  const { error } = await supabase.storage.from('event-photos').upload(path, ready, {
    upsert: false,
    contentType,
  })
  if (error) throw error
  const { data } = supabase.storage.from('event-photos').getPublicUrl(path)
  return data.publicUrl
}

// ═══ ATTENDEES ═══════════════════════════════════════════════

export const toggleAttendance = async (eventId, userId) => {
  const { data: existing } = await supabase
    .from('event_attendees')
    .select('id')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .single()

  if (existing) {
    await supabase.from('event_attendees').delete().eq('id', existing.id)
    return false
  } else {
    await supabase.from('event_attendees').insert([{ event_id: eventId, user_id: userId }])
    return true
  }
}

export const getAttendanceStatus = async (eventId, userId) => {
  const { data } = await supabase
    .from('event_attendees')
    .select('id')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .single()
  return !!data
}

export const fetchEventAttendeeCount = async (eventId) => {
  if (!eventId) return 0
  const { count, error } = await supabase
    .from('event_attendees')
    .select('id', { count: 'exact', head: true })
    .eq('event_id', eventId)
  if (error) throw error
  return count || 0
}

export const getEventRsvpStatus = async (eventId, userId) => {
  if (!eventId || !userId) return null
  try {
    const { data, error } = await supabase
      .from('event_rsvps')
      .select('status')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    return data?.status || null
  } catch {
    const attending = await getAttendanceStatus(eventId, userId).catch(() => false)
    return attending ? 'going' : null
  }
}

export const setEventRsvp = async (eventId, userId, status) => {
  if (!eventId || !userId) return null
  if (!status) {
    try {
      const { error } = await supabase
        .from('event_rsvps')
        .delete()
        .eq('event_id', eventId)
        .eq('user_id', userId)
      if (error) throw error
      return null
    } catch {
      await supabase.from('event_attendees').delete().eq('event_id', eventId).eq('user_id', userId)
      return null
    }
  }

  if (!['interested', 'going'].includes(status)) throw new Error('Invalid RSVP status')

  try {
    const { error } = await supabase
      .from('event_rsvps')
      .upsert([{ event_id: eventId, user_id: userId, status }], { onConflict: 'event_id,user_id' })
    if (error) throw error
    return status
  } catch {
    if (status === 'going') {
      const attending = await getAttendanceStatus(eventId, userId).catch(() => false)
      if (!attending)
        await supabase.from('event_attendees').insert([{ event_id: eventId, user_id: userId }])
      return 'going'
    }
    return 'interested'
  }
}

export const fetchEventRsvpStats = async (eventIds) => {
  try {
    return await fetchEventRsvpStatsMap(eventIds)
  } catch {
    return {}
  }
}

// ═══ COMMENTS ════════════════════════════════════════════════

export const fetchComments = async (eventId) => {
  const { data, error } = await supabase
    .from('comments')
    .select('*, profiles(username, avatar_url)')
    .eq('event_id', eventId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data
}

export const postComment = async (eventId, userId, text) => {
  const { data, error } = await supabase
    .from('comments')
    .insert([{ event_id: eventId, user_id: userId, text }])
    .select('*, profiles(username, avatar_url)')
    .single()
  if (error) throw error
  return data
}

export const fetchSavedEventIds = async (userId) => {
  if (!userId) return []
  const { data, error } = await supabase
    .from('saved_events')
    .select('event_id')
    .eq('user_id', userId)
  if (error) throw error
  return (data || []).map((row) => row.event_id).filter(Boolean)
}

export const setSavedEventStatus = async (userId, eventId, shouldSave) => {
  if (!userId || !eventId) return
  if (shouldSave) {
    const { error } = await supabase
      .from('saved_events')
      .upsert([{ user_id: userId, event_id: eventId }], {
        onConflict: 'user_id,event_id',
        ignoreDuplicates: true,
      })
    if (error) throw error
    return true
  }
  const { error } = await supabase
    .from('saved_events')
    .delete()
    .eq('user_id', userId)
    .eq('event_id', eventId)
  if (error) throw error
  return false
}

export const upsertSavedEvents = async (userId, eventIds) => {
  if (!userId || !Array.isArray(eventIds) || eventIds.length === 0) return
  const rows = eventIds.filter(Boolean).map((eventId) => ({ user_id: userId, event_id: eventId }))
  if (rows.length === 0) return
  const { error } = await supabase
    .from('saved_events')
    .upsert(rows, { onConflict: 'user_id,event_id', ignoreDuplicates: true })
  if (error) throw error
}

export const upsertDevicePushToken = async ({ userId, token, platform = 'android' }) => {
  const safeToken = String(token || '').trim()
  const safePlatform = String(platform || '')
    .trim()
    .toLowerCase()
  if (!userId || !safeToken || !safePlatform) return null

  const { data, error } = await supabase
    .from('device_push_tokens')
    .upsert(
      [
        {
          user_id: userId,
          token: safeToken,
          platform: safePlatform,
          active: true,
          last_seen_at: new Date().toISOString(),
        },
      ],
      { onConflict: 'token' },
    )
    .select('id, user_id, token, platform, active, invalidated_at, last_error, updated_at')
    .single()
  if (error) throw error
  return data
}

export const setDevicePushTokenActive = async (token, active) => {
  const safeToken = String(token || '').trim()
  if (!safeToken) return null
  const { data, error } = await supabase
    .from('device_push_tokens')
    .update({
      active: !!active,
      updated_at: new Date().toISOString(),
    })
    .eq('token', safeToken)
    .select('id, active, updated_at')
    .maybeSingle()
  if (error) throw error
  return data || null
}

export const fetchNotificationPreferences = async (userId) => {
  if (!userId) return null
  const { data, error } = await supabase
    .from('user_notification_preferences')
    .select(
      'user_id, reminders_enabled, event_updates_enabled, reminder_24h_enabled, reminder_2h_enabled, created_at, updated_at',
    )
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data || null
}

export const upsertNotificationPreferences = async (userId, prefs = {}) => {
  if (!userId) return null
  const existing = await fetchNotificationPreferences(userId)
  const current = {
    reminders_enabled: existing?.reminders_enabled !== false,
    event_updates_enabled: existing?.event_updates_enabled !== false,
    reminder_24h_enabled: existing?.reminder_24h_enabled !== false,
    reminder_2h_enabled: existing?.reminder_2h_enabled !== false,
  }
  const payload = {
    user_id: userId,
    reminders_enabled:
      typeof prefs.reminders_enabled === 'boolean'
        ? prefs.reminders_enabled
        : current.reminders_enabled,
    event_updates_enabled:
      typeof prefs.event_updates_enabled === 'boolean'
        ? prefs.event_updates_enabled
        : current.event_updates_enabled,
    reminder_24h_enabled:
      typeof prefs.reminder_24h_enabled === 'boolean'
        ? prefs.reminder_24h_enabled
        : current.reminder_24h_enabled,
    reminder_2h_enabled:
      typeof prefs.reminder_2h_enabled === 'boolean'
        ? prefs.reminder_2h_enabled
        : current.reminder_2h_enabled,
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await supabase
    .from('user_notification_preferences')
    .upsert([payload], { onConflict: 'user_id' })
    .select(
      'user_id, reminders_enabled, event_updates_enabled, reminder_24h_enabled, reminder_2h_enabled, created_at, updated_at',
    )
    .single()
  if (error) throw error
  return data
}

/** True when the signed-in account is a moderation admin. */
export async function fetchIsModerationAdmin(userId) {
  const id = String(userId || '').trim()
  if (!id) return false
  const { data, error } = await supabase
    .from('moderation_admins')
    .select('user_id')
    .eq('user_id', id)
    .maybeSingle()
  if (error) return false
  return Boolean(data?.user_id)
}

/** Admin-only featured pin toggle. Generic event edits cannot change this flag. */
export const setEventFeatured = async (eventId, featured) => {
  const { data, error } = await supabase
    .from('events')
    .update({
      featured: Boolean(featured),
      featured_from: null,
      featured_until: null,
    })
    .eq('id', eventId)
    .select(
      'id, user_id, title, type, date, time, location, city, address, lat, lng, description, tags, host, photo_url, featured, featured_from, featured_until, created_at, event_attendees(count)',
    )
    .single()
  if (error) throw error
  return data
}

// ═══ EVENT REPORTS (moderation queue) ═══════════════════════
export const createEventReport = async (eventId, reporterUserId, reason, details) => {
  const safeReason = String(reason || '').trim()
  const safeDetails = details == null ? '' : String(details || '').trim()
  if (!eventId || !reporterUserId) throw new Error('Missing report data')
  if (!safeReason) throw new Error('Missing report reason')

  const { data, error } = await supabase
    .from('event_reports')
    .insert([
      {
        event_id: eventId,
        reporter_user_id: reporterUserId,
        reason: safeReason,
        details: safeDetails || null,
      },
    ])
    .select('id, event_id, reason, details, status, created_at')
    .single()

  if (error) throw error
  return data
}

export const fetchEventReports = async (status = 'pending') => {
  try {
    const { data, error } = await supabase
      .from('event_reports')
      .select(
        'id, event_id, reason, details, status, created_at, review_note, reviewed_at, reporter_user_id, profiles(username, avatar_url), events(title, type, date, location, city, photo_url)',
      )
      .eq('status', status)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data || []
  } catch {
    return []
  }
}

export const resolveEventReport = async (reportId, reviewerUserId, status, reviewNote) => {
  if (!reportId || !reviewerUserId) throw new Error('Missing resolve data')
  const safeStatus = status === 'ignored' ? 'ignored' : 'resolved'
  const safeNote = reviewNote == null ? '' : String(reviewNote || '').trim()

  const { data, error } = await supabase
    .from('event_reports')
    .update({
      status: safeStatus,
      review_note: safeNote || null,
      reviewed_by: reviewerUserId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', reportId)
    .select('id, status, reviewed_at')
    .single()

  if (error) throw error
  return data
}
