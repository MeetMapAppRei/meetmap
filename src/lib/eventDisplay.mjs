/** Labels, filters, and tag cleanup shared by the map and flyer import. */

export const TYPE_LABELS = {
  meet: 'Meet',
  'car show': 'Car Show',
  'track day': 'Track / Autocross',
  cruise: 'Cruise',
}

const CARS_AND_COFFEE_RE = /\bcars?\s*(?:&|and|\+)\s*coffee\b|\bcoffee\s*(?:&|and)\s*cars\b/i
const TRACK_RE =
  /\b(?:1\s*\/\s*8|1\s*\/\s*4|eighth|quarter)[-\s]?mile\b|\bdrag\s*rac|\bbracket\s*rac|\btest\s*(?:and|&|n)\s*tune\b|\bautocross\b|\btime\s*attack\b|\bopen\s*track\b/i
const CRUISE_RE = /\b(?:cruise[-\s]?in|cruise night|mountain cruise)\b/i
const CAR_SHOW_RE = /\bcar\s*shows?\b/i
const NOT_CAR_SHOW_RE = /\bnot\s+a\s+car\s+show\b/i

const TAG_PREFIXES = [
  ['carsandcoffee', 'Cars & Coffee'],
  ['carshow', 'Car Show'],
  ['trackday', 'Track Day'],
  ['track', 'Track Day'],
  ['cruise', 'Cruise'],
  ['meet', 'Meet'],
  ['jdm', 'JDM'],
]

const STATE_SUFFIXES = [
  ['district_of_columbia', 'DC'],
  ['districtofcolumbia', 'DC'],
  ['north_carolina', 'NC'],
  ['northcarolina', 'NC'],
  ['south_carolina', 'SC'],
  ['southcarolina', 'SC'],
  ['north_dakota', 'ND'],
  ['northdakota', 'ND'],
  ['south_dakota', 'SD'],
  ['southdakota', 'SD'],
  ['west_virginia', 'WV'],
  ['westvirginia', 'WV'],
  ['new_hampshire', 'NH'],
  ['newhampshire', 'NH'],
  ['rhode_island', 'RI'],
  ['rhodeisland', 'RI'],
  ['massachusetts', 'MA'],
  ['pennsylvania', 'PA'],
  ['connecticut', 'CT'],
  ['mississippi', 'MS'],
  ['washington', 'WA'],
  ['california', 'CA'],
  ['new_jersey', 'NJ'],
  ['newjersey', 'NJ'],
  ['new_mexico', 'NM'],
  ['newmexico', 'NM'],
  ['new_york', 'NY'],
  ['newyork', 'NY'],
  ['wisconsin', 'WI'],
  ['minnesota', 'MN'],
  ['tennessee', 'TN'],
  ['louisiana', 'LA'],
  ['kentucky', 'KY'],
  ['colorado', 'CO'],
  ['maryland', 'MD'],
  ['missouri', 'MO'],
  ['oklahoma', 'OK'],
  ['delaware', 'DE'],
  ['arkansas', 'AR'],
  ['illinois', 'IL'],
  ['michigan', 'MI'],
  ['nebraska', 'NE'],
  ['florida', 'FL'],
  ['georgia', 'GA'],
  ['indiana', 'IN'],
  ['montana', 'MT'],
  ['alabama', 'AL'],
  ['arizona', 'AZ'],
  ['kansas', 'KS'],
  ['nevada', 'NV'],
  ['oregon', 'OR'],
  ['texas', 'TX'],
  ['alaska', 'AK'],
  ['hawaii', 'HI'],
  ['idaho', 'ID'],
  ['maine', 'ME'],
  ['ohio', 'OH'],
  ['utah', 'UT'],
  ['iowa', 'IA'],
  ['vermont', 'VT'],
  ['wyoming', 'WY'],
  ['pa', 'PA'],
  ['ny', 'NY'],
  ['nj', 'NJ'],
  ['tx', 'TX'],
  ['fl', 'FL'],
  ['ca', 'CA'],
  ['ga', 'GA'],
  ['md', 'MD'],
  ['va', 'VA'],
  ['nc', 'NC'],
  ['sc', 'SC'],
  ['oh', 'OH'],
  ['mi', 'MI'],
  ['il', 'IL'],
  ['wa', 'WA'],
  ['or', 'OR'],
  ['az', 'AZ'],
  ['co', 'CO'],
  ['ma', 'MA'],
  ['ct', 'CT'],
  ['dc', 'DC'],
].sort((a, b) => b[0].length - a[0].length)

const TYPE_HINTS = {
  'Track Day': 'track day',
  Cruise: 'cruise',
  'Car Show': 'car show',
  'Cars & Coffee': 'meet',
}

export function eventBlob(event) {
  const tags = Array.isArray(event?.tags) ? event.tags : []
  return [event?.title, event?.description, event?.location, event?.host, event?.type, ...tags]
    .filter(Boolean)
    .join(' ')
}

export function isCarsAndCoffee(event) {
  return CARS_AND_COFFEE_RE.test(eventBlob(event))
}

export function effectiveType(event) {
  const stored = String(event?.type || 'meet')
    .trim()
    .toLowerCase()
  const known = ['meet', 'car show', 'track day', 'cruise'].includes(stored) ? stored : 'meet'
  const titleAndBody = [event?.title, event?.description, event?.location].filter(Boolean).join(' ')
  if (CARS_AND_COFFEE_RE.test(titleAndBody) && !TRACK_RE.test(titleAndBody)) return 'meet'
  if (known !== 'meet') return known
  const text = eventBlob(event)
  if (TRACK_RE.test(text)) return 'track day'
  if (CRUISE_RE.test(text)) return 'cruise'
  if (CAR_SHOW_RE.test(text) && !NOT_CAR_SHOW_RE.test(text) && !CARS_AND_COFFEE_RE.test(text)) {
    return 'car show'
  }
  const hint = typeHintFromTags(event?.tags)
  if (hint && hint !== 'meet') return hint
  return 'meet'
}

export function eventTypeLabel(event) {
  const type = effectiveType(event)
  if (type === 'meet' && isCarsAndCoffee(event)) return 'Cars & Coffee'
  return TYPE_LABELS[type] || 'Meet'
}

export function eventMatchesTypeFilter(event, filter) {
  if (!filter || filter === 'all') return true
  if (filter === 'cars and coffee') return isCarsAndCoffee(event)
  if (filter === 'meet') return effectiveType(event) === 'meet' && !isCarsAndCoffee(event)
  return effectiveType(event) === filter
}

function toTitleWords(value) {
  return String(value || '')
    .split(/_+/)
    .filter(Boolean)
    .map((word) => {
      if (word.toLowerCase() === 'jdm') return 'JDM'
      if (word.length <= 2) return word.toUpperCase()
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    })
    .join(' ')
}

function matchStateSuffix(rest) {
  for (const [key, abbr] of STATE_SUFFIXES) {
    if (!rest.endsWith(key) || rest.length <= key.length) continue
    const cityRaw = rest.slice(0, rest.length - key.length).replace(/_+$/g, '')
    const cityLen = cityRaw.replace(/_/g, '').length
    const minLen = key.length <= 2 ? 4 : 3
    if (cityLen < minLen) continue
    return { key, abbr, cityRaw }
  }
  return null
}

/** Turn scraper slugs into readable pills. Short real tags stay as written. */
export function humanizeTag(raw) {
  const tag = String(raw ?? '').trim()
  if (!tag) return []
  if (/\s/.test(tag)) return [tag.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()]

  const lower = tag.toLowerCase()
  let label = ''
  let rest = ''
  for (const [prefix, pretty] of TAG_PREFIXES) {
    if (lower.startsWith(prefix) && lower.length > prefix.length + 4) {
      label = pretty
      rest = lower.slice(prefix.length).replace(/^_+/, '')
      break
    }
  }
  const state = label ? matchStateSuffix(rest) : null
  if (!label || !state) {
    if (tag.includes('_')) return [toTitleWords(tag)]
    return [tag]
  }
  return [label, `${toTitleWords(state.cityRaw)}, ${state.abbr}`]
}

export function typeHintFromTags(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',')
  for (const tag of list) {
    const parts = humanizeTag(tag)
    const hint = TYPE_HINTS[parts[0]]
    if (hint && parts[1]) return hint
  }
  return ''
}

/** Save readable tags. Drop the type word out of a glued slug; the type field holds that. */
export function sanitizeTags(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',')
  const out = []
  for (const item of list) {
    const parts = humanizeTag(item)
    const gluedPlace = parts.length === 2 && /,\s[A-Z]{2}$/.test(parts[1] || '')
    const keep = gluedPlace ? [parts[1]] : parts
    for (const part of keep) {
      const clean = String(part || '').trim()
      if (!clean) continue
      if (out.some((existing) => existing.toLowerCase() === clean.toLowerCase())) continue
      out.push(clean)
    }
  }
  return out.slice(0, 8)
}

export function displayTags(tags, limit = 4) {
  const out = []
  for (const tag of Array.isArray(tags) ? tags : []) {
    for (const part of humanizeTag(tag)) {
      if (!part) continue
      if (out.some((existing) => existing.toLowerCase() === part.toLowerCase())) continue
      out.push(part)
      if (out.length >= limit) return out
    }
  }
  return out
}

export function refineExtractedEvent(extracted) {
  if (!extracted || typeof extracted !== 'object') return extracted
  const hint = typeHintFromTags(extracted.tags)
  const tags = sanitizeTags(extracted.tags)
  const next = { ...extracted, tags }
  let type = effectiveType(next)
  if (type === 'meet' && hint && hint !== 'meet') type = hint
  return { ...next, type }
}
