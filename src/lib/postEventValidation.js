/** Values allowed by Postgres `events_type_check`. */
export const ALLOWED_EVENT_TYPES = ['meet', 'car show', 'track day', 'cruise']

/**
 * Coerce flyer/AI/select input to a DB-safe event type.
 * Postgres check is case-sensitive (`Meet` fails; `meet` succeeds).
 */
export function normalizeEventType(raw, fallback = 'meet') {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
  if (ALLOWED_EVENT_TYPES.includes(cleaned)) return cleaned
  if (cleaned.includes('track') || cleaned.includes('drag') || cleaned.includes('race')) {
    return 'track day'
  }
  if (cleaned.includes('cruise')) return 'cruise'
  if (cleaned.includes('show')) return 'car show'
  if (cleaned.includes('meet')) return 'meet'
  const fb = String(fallback ?? 'meet')
    .trim()
    .toLowerCase()
  return ALLOWED_EVENT_TYPES.includes(fb) ? fb : 'meet'
}

/** Flyer extract may return tags as a list; the post form edits them as comma-separated text. */
export function tagsToFormText(value) {
  if (Array.isArray(value)) {
    return value
      .map((tag) => String(tag || '').trim())
      .filter(Boolean)
      .join(', ')
  }
  return String(value || '')
}

/** Split form tags whether they are still a list or already comma-separated text. */
export function tagsToArray(value) {
  if (Array.isArray(value)) {
    return value.map((tag) => String(tag || '').trim()).filter(Boolean)
  }
  return String(value || '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

/** Required fields for posting a meet (client + user-facing labels). */
export const POST_EVENT_REQUIRED_FIELDS = [
  { key: 'title', label: 'Event Name', hint: 'Add an event name' },
  { key: 'date', label: 'Date', hint: 'Pick a date for this meet' },
  { key: 'city', label: 'City, State', hint: 'Add the city and state' },
]

export function getMissingPostEventFields(form) {
  return POST_EVENT_REQUIRED_FIELDS.filter((f) => !String(form?.[f.key] || '').trim())
}

/** User-facing banner copy when required fields are empty. */
export function messageForMissingPostEventFields(missing) {
  if (!missing?.length) return ''
  if (missing.length === 1) {
    return `Please fill in ${missing[0].label} before posting.`
  }
  return `Please fill in these required fields before posting:\n${missing.map((m) => `• ${m.label}`).join('\n')}`
}

/**
 * Map Postgres / PostgREST constraint errors to form fields so users see field guidance
 * instead of raw SQL.
 */
export function inferMissingFieldsFromDbError(err) {
  const blob = `${err?.message || ''} ${err?.details || ''} ${err?.hint || ''}`.toLowerCase()
  const code = String(err?.code || '')
  const looksLikeConstraint =
    code === '23502' ||
    code === '23514' ||
    /null value in column|violates not-null constraint|violates check constraint/i.test(blob)
  if (!looksLikeConstraint) return []

  const found = []
  const add = (key, label, hint) => {
    if (!found.some((f) => f.key === key)) found.push({ key, label, hint })
  }

  if (/column "title"|"title" of relation/i.test(blob))
    add('title', 'Event Name', 'Add an event name')
  if (/column "date"|"date" of relation/i.test(blob))
    add('date', 'Date', 'Pick a date for this meet')
  if (/column "city"|"city" of relation/i.test(blob))
    add('city', 'City, State', 'Add the city and state')
  if (/column "location"|"location" of relation/i.test(blob)) {
    add('location', 'Venue / Spot Name', 'Add a venue or spot name')
  }
  if (/column "type"|events_type/i.test(blob)) add('type', 'Event Type', 'Choose an event type')

  return found
}
