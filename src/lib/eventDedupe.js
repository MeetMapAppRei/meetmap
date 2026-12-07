const norm = (value) =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()

const dateKey = (d) => String(d ?? '').slice(0, 10)

const datesEqual = (a, b) => dateKey(a) === dateKey(b)

/** Street address or venue text. Short fragments like a state code are not a place. */
function normPlace(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\b(united states|u\.s\.a\.?|usa)\b/g, ' ')
    .replace(/[.,#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function samePlaceText(left, right) {
  const a = normPlace(left)
  const b = normPlace(right)
  return a.length >= 8 && a === b
}

function sameAddressOrVenue(a, b) {
  return (
    samePlaceText(a.address, b.address) ||
    samePlaceText(a.location, b.location) ||
    samePlaceText(a.address, b.location) ||
    samePlaceText(a.location, b.address)
  )
}

const COORDS_CLOSE_KM = 0.6

function looseTitle(value) {
  return norm(value)
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** OCR often shortens or punctuates the same flyer title. */
function titlesLikelySame(a, b) {
  const left = looseTitle(a)
  const right = looseTitle(b)
  if (!left || !right) return false
  if (left === right) return true
  const shorter = left.length <= right.length ? left : right
  const longer = left.length > right.length ? left : right
  return shorter.length >= 12 && longer.includes(shorter)
}

function streetFingerprint(value) {
  const text = normPlace(value)
  const number = text.match(/\b(\d{2,6})\b/)
  if (!number) return ''
  const words = text
    .split(' ')
    .filter(
      (word) =>
        word.length > 2 &&
        word !== number[1] &&
        !/^(road|street|avenue|drive|boulevard|lane|court|place|parkway|highway|rd|st|ave|dr|blvd|ln|ct|pkwy|hwy)$/.test(
          word,
        ),
    )
  return words.length ? `${number[1]} ${words.slice(0, 2).join(' ')}` : ''
}

function sameStreetFingerprint(a, b) {
  const left = [streetFingerprint(a.address), streetFingerprint(a.location)].filter(Boolean)
  const right = [streetFingerprint(b.address), streetFingerprint(b.location)].filter(Boolean)
  return left.some((key) => key.length >= 6 && right.includes(key))
}

function coordsLikelySamePlace(lat1, lng1, lat2, lng2) {
  if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return false
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const aa =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa))
  return R * c < COORDS_CLOSE_KM
}

/** Symmetric: same flyer / venue fingerprint (used for list + insert guard). */
export function eventsLikelyDuplicatePair(a, b) {
  if (!a || !b) return false
  if (!datesEqual(a.date, b.date)) return false
  // Same date and the same street or venue is the same event, even when titles differ.
  if (sameAddressOrVenue(a, b) || sameStreetFingerprint(a, b)) return true
  const coord = (value) => {
    if (value == null || value === '') return NaN
    const n = Number(value)
    return Number.isFinite(n) ? n : NaN
  }
  if (coordsLikelySamePlace(coord(a.lat), coord(a.lng), coord(b.lat), coord(b.lng))) return true
  const titlesMatch = norm(a.title) === norm(b.title) || titlesLikelySame(a.title, b.title)
  if (!titlesMatch) return false
  if (norm(a.city) && norm(a.city) === norm(b.city)) return true

  const cross = [
    [a.address, b.address],
    [a.location, b.location],
    [a.address, b.location],
    [a.location, b.address],
  ]
  for (const [x, y] of cross) {
    const nx = norm(x)
    const ny = norm(y)
    if (nx && ny && nx === ny) return true
  }

  const pa = String(a.photo_url || '').trim()
  const pb = String(b.photo_url || '').trim()
  if (pa && pb && pa === pb) return true

  return coordsLikelySamePlace(a.lat, a.lng, b.lat, b.lng)
}

/**
 * Collapses rows that look like the same real-world event (existing DB duplicates).
 * Preserves list order; keeps the newer row when replacing.
 */
export function dedupeEventsByLikelyDuplicate(events) {
  if (!Array.isArray(events) || events.length < 2) return events
  const kept = []
  for (const e of events) {
    const i = kept.findIndex((k) => eventsLikelyDuplicatePair(k, e))
    if (i === -1) {
      kept.push(e)
      continue
    }
    const cur = kept[i]
    if (String(e.created_at || '') >= String(cur.created_at || '')) {
      kept[i] = e
    }
  }
  return kept
}
