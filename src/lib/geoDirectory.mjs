/** Shared state and metro directory metadata for SEO landing pages and sitemap.xml. */

export const US_STATES = [
  { slug: 'alabama', abbr: 'AL', name: 'Alabama' },
  { slug: 'alaska', abbr: 'AK', name: 'Alaska' },
  { slug: 'arizona', abbr: 'AZ', name: 'Arizona' },
  { slug: 'arkansas', abbr: 'AR', name: 'Arkansas' },
  { slug: 'california', abbr: 'CA', name: 'California' },
  { slug: 'colorado', abbr: 'CO', name: 'Colorado' },
  { slug: 'connecticut', abbr: 'CT', name: 'Connecticut' },
  { slug: 'delaware', abbr: 'DE', name: 'Delaware' },
  { slug: 'district-of-columbia', abbr: 'DC', name: 'Washington, DC' },
  { slug: 'florida', abbr: 'FL', name: 'Florida' },
  { slug: 'georgia', abbr: 'GA', name: 'Georgia' },
  { slug: 'hawaii', abbr: 'HI', name: 'Hawaii' },
  { slug: 'idaho', abbr: 'ID', name: 'Idaho' },
  { slug: 'illinois', abbr: 'IL', name: 'Illinois' },
  { slug: 'indiana', abbr: 'IN', name: 'Indiana' },
  { slug: 'iowa', abbr: 'IA', name: 'Iowa' },
  { slug: 'kansas', abbr: 'KS', name: 'Kansas' },
  { slug: 'kentucky', abbr: 'KY', name: 'Kentucky' },
  { slug: 'louisiana', abbr: 'LA', name: 'Louisiana' },
  { slug: 'maine', abbr: 'ME', name: 'Maine' },
  { slug: 'maryland', abbr: 'MD', name: 'Maryland' },
  { slug: 'massachusetts', abbr: 'MA', name: 'Massachusetts' },
  { slug: 'michigan', abbr: 'MI', name: 'Michigan' },
  { slug: 'minnesota', abbr: 'MN', name: 'Minnesota' },
  { slug: 'mississippi', abbr: 'MS', name: 'Mississippi' },
  { slug: 'missouri', abbr: 'MO', name: 'Missouri' },
  { slug: 'montana', abbr: 'MT', name: 'Montana' },
  { slug: 'nebraska', abbr: 'NE', name: 'Nebraska' },
  { slug: 'nevada', abbr: 'NV', name: 'Nevada' },
  { slug: 'new-hampshire', abbr: 'NH', name: 'New Hampshire' },
  { slug: 'new-jersey', abbr: 'NJ', name: 'New Jersey' },
  { slug: 'new-mexico', abbr: 'NM', name: 'New Mexico' },
  { slug: 'new-york', abbr: 'NY', name: 'New York' },
  { slug: 'north-carolina', abbr: 'NC', name: 'North Carolina' },
  { slug: 'north-dakota', abbr: 'ND', name: 'North Dakota' },
  { slug: 'ohio', abbr: 'OH', name: 'Ohio' },
  { slug: 'oklahoma', abbr: 'OK', name: 'Oklahoma' },
  { slug: 'oregon', abbr: 'OR', name: 'Oregon' },
  { slug: 'pennsylvania', abbr: 'PA', name: 'Pennsylvania' },
  { slug: 'rhode-island', abbr: 'RI', name: 'Rhode Island' },
  { slug: 'south-carolina', abbr: 'SC', name: 'South Carolina' },
  { slug: 'south-dakota', abbr: 'SD', name: 'South Dakota' },
  { slug: 'tennessee', abbr: 'TN', name: 'Tennessee' },
  { slug: 'texas', abbr: 'TX', name: 'Texas' },
  { slug: 'utah', abbr: 'UT', name: 'Utah' },
  { slug: 'vermont', abbr: 'VT', name: 'Vermont' },
  { slug: 'virginia', abbr: 'VA', name: 'Virginia' },
  { slug: 'washington', abbr: 'WA', name: 'Washington' },
  { slug: 'west-virginia', abbr: 'WV', name: 'West Virginia' },
  { slug: 'wisconsin', abbr: 'WI', name: 'Wisconsin' },
  { slug: 'wyoming', abbr: 'WY', name: 'Wyoming' },
]

export const STATE_BY_SLUG = new Map(US_STATES.map((s) => [s.slug, s]))
export const STATE_BY_ABBR = new Map(US_STATES.map((s) => [s.abbr, s]))

/** Priority corridor + top national states always linked and included in sitemap. */
export const CORE_STATE_SLUGS = [
  'new-jersey',
  'new-york',
  'pennsylvania',
  'connecticut',
  'maryland',
  'california',
  'florida',
  'texas',
]

/** Canonical city landing pages (/car-meets-in-<slug>/). */
export const CITY_PAGES = [
  {
    slug: 'new-york',
    name: 'New York',
    stateAbbr: 'NY',
    query: 'New York',
    matchTerms: ['new york', 'brooklyn', 'queens', 'bronx', 'staten island', 'manhattan'],
  },
  {
    slug: 'philadelphia',
    name: 'Philadelphia',
    stateAbbr: 'PA',
    query: 'Philadelphia',
    matchTerms: [
      'philadelphia',
      'philly',
      'bensalem',
      'langhorne',
      'west chester',
      'king of prussia',
    ],
  },
  {
    slug: 'los-angeles',
    name: 'Los Angeles',
    stateAbbr: 'CA',
    query: 'Los Angeles',
    matchTerms: [
      'los angeles',
      'alhambra',
      'monterey park',
      'burbank',
      'pasadena',
      'torrance',
      'long beach',
      'san pedro',
    ],
  },
  {
    slug: 'san-diego',
    name: 'San Diego',
    stateAbbr: 'CA',
    query: 'San Diego',
    matchTerms: ['san diego', 'bonsall', 'escondido', 'chula vista', 'carlsbad'],
  },
  {
    slug: 'san-jose',
    name: 'San Jose',
    stateAbbr: 'CA',
    query: 'San Jose',
    matchTerms: ['san jose', 'fremont', 'santa clara', 'sunnyvale', 'campbell'],
  },
  {
    slug: 'sacramento',
    name: 'Sacramento',
    stateAbbr: 'CA',
    query: 'Sacramento',
    matchTerms: ['sacramento', 'roseville', 'folsom', 'elk grove'],
  },
  {
    slug: 'dallas',
    name: 'Dallas',
    stateAbbr: 'TX',
    query: 'Dallas',
    matchTerms: [
      'dallas',
      'fort worth',
      'plano',
      'irving',
      'arlington',
      'frisco',
      'garland',
      'weatherford',
    ],
  },
  {
    slug: 'houston',
    name: 'Houston',
    stateAbbr: 'TX',
    query: 'Houston',
    matchTerms: ['houston', 'katy', 'sugar land', 'the woodlands', 'cypress', 'pearland', 'spring'],
  },
  {
    slug: 'austin',
    name: 'Austin',
    stateAbbr: 'TX',
    query: 'Austin',
    matchTerms: ['austin', 'round rock', 'leander', 'cedar park', 'georgetown'],
  },
  {
    slug: 'san-antonio',
    name: 'San Antonio',
    stateAbbr: 'TX',
    query: 'San Antonio',
    matchTerms: ['san antonio', 'new braunfels', 'boerne'],
  },
  {
    slug: 'miami',
    name: 'Miami',
    stateAbbr: 'FL',
    query: 'Miami',
    matchTerms: ['miami', 'homestead', 'doral', 'hialeah', 'fort lauderdale', 'coral gables'],
  },
  {
    slug: 'orlando',
    name: 'Orlando',
    stateAbbr: 'FL',
    query: 'Orlando',
    matchTerms: ['orlando', 'sanford', 'lake mary', 'kissimmee', 'ocoee', 'winter park'],
  },
  {
    slug: 'tampa',
    name: 'Tampa',
    stateAbbr: 'FL',
    query: 'Tampa',
    matchTerms: ['tampa', 'st. petersburg', 'clearwater', 'brandon', 'largo'],
  },
  {
    slug: 'jacksonville',
    name: 'Jacksonville',
    stateAbbr: 'FL',
    query: 'Jacksonville',
    matchTerms: ['jacksonville', 'st. augustine', 'orange park', 'middleburg'],
  },
  {
    slug: 'atlanta',
    name: 'Atlanta',
    stateAbbr: 'GA',
    query: 'Atlanta',
    matchTerms: [
      'atlanta',
      'buford',
      'marietta',
      'alpharetta',
      'duluth',
      'lawrenceville',
      'cumming',
    ],
  },
  {
    slug: 'phoenix',
    name: 'Phoenix',
    stateAbbr: 'AZ',
    query: 'Phoenix',
    matchTerms: ['phoenix', 'scottsdale', 'tempe', 'mesa', 'chandler', 'glendale'],
  },
  {
    slug: 'chicago',
    name: 'Chicago',
    stateAbbr: 'IL',
    query: 'Chicago',
    matchTerms: ['chicago', 'bensenville', 'schaumburg', 'naperville', 'aurora', 'joliet'],
  },
  {
    slug: 'charlotte',
    name: 'Charlotte',
    stateAbbr: 'NC',
    query: 'Charlotte',
    matchTerms: ['charlotte', 'concord', 'mooresville', 'huntersville', 'gastonia'],
  },
  {
    slug: 'nashville',
    name: 'Nashville',
    stateAbbr: 'TN',
    query: 'Nashville',
    matchTerms: ['nashville', 'franklin', 'murfreesboro', 'hendersonville', 'brentwood'],
  },
  {
    slug: 'seattle',
    name: 'Seattle',
    stateAbbr: 'WA',
    query: 'Seattle',
    matchTerms: ['seattle', 'tukwila', 'bellevue', 'tacoma', 'renton', 'everett', 'kent'],
  },
  {
    slug: 'denver',
    name: 'Denver',
    stateAbbr: 'CO',
    query: 'Denver',
    matchTerms: ['denver', 'thornton', 'aurora', 'lakewood', 'littleton', 'arvada', 'englewood'],
  },
  {
    slug: 'las-vegas',
    name: 'Las Vegas',
    stateAbbr: 'NV',
    query: 'Las Vegas',
    matchTerms: ['las vegas', 'henderson', 'north las vegas', 'summerlin'],
  },
  {
    slug: 'columbus',
    name: 'Columbus',
    stateAbbr: 'OH',
    query: 'Columbus',
    matchTerms: ['columbus', 'dublin', 'westerville', 'grove city'],
  },
  {
    slug: 'detroit',
    name: 'Detroit',
    stateAbbr: 'MI',
    query: 'Detroit',
    matchTerms: ['detroit', 'dearborn', 'royal oak', 'troy', 'novi', 'livonia'],
  },
  {
    slug: 'kansas-city',
    name: 'Kansas City',
    stateAbbr: 'MO',
    query: 'Kansas City',
    matchTerms: ['kansas city', 'overland park', 'olathe', 'independence', "lee's summit"],
  },
  {
    slug: 'portland',
    name: 'Portland',
    stateAbbr: 'OR',
    query: 'Portland',
    matchTerms: ['portland', 'beaverton', 'hillsboro', 'vancouver', 'gresham', 'tigard'],
  },
]

export const CITY_BY_SLUG = new Map(CITY_PAGES.map((c) => [c.slug, c]))

export function extractStateAbbrFromCity(cityRaw) {
  const s = String(cityRaw || '').trim()
  if (!s) return ''
  const m = s.match(/,\s*([A-Za-z]{2})\b/)
  if (m) {
    const up = m[1].toUpperCase()
    if (STATE_BY_ABBR.has(up)) return up
  }
  const lower = s.toLowerCase()
  for (const st of US_STATES) {
    if (lower.endsWith(st.name.toLowerCase()) || lower.includes(`, ${st.name.toLowerCase()}`)) {
      return st.abbr
    }
  }
  return ''
}

export function eventMatchesState(event, state) {
  if (!state) return false
  const city = String(event?.city || '').trim()
  const address = String(event?.address || '').trim()
  const cityAbbr = extractStateAbbrFromCity(city)
  if (cityAbbr) return cityAbbr === state.abbr
  const addrAbbr = extractStateAbbrFromCity(address)
  if (addrAbbr) return addrAbbr === state.abbr
  const hay = `${city} ${address}`.toLowerCase()
  return hay.includes(state.name.toLowerCase())
}

export function eventMatchesCity(event, cityMeta) {
  if (!cityMeta) return false
  const hay = `${event?.city || ''} ${event?.address || ''} ${event?.location || ''}`.toLowerCase()
  if (cityMeta.stateAbbr) {
    const st = extractStateAbbrFromCity(event?.city || event?.address || '')
    if (st && st !== cityMeta.stateAbbr && cityMeta.slug !== 'portland') return false
  }
  return cityMeta.matchTerms.some((term) => hay.includes(term))
}

const CITY_QUERY_ALIASES = {
  philly: 'philadelphia',
  nyc: 'new-york',
  'new york city': 'new-york',
  'washington dc': 'district-of-columbia',
  'washington d c': 'district-of-columbia',
  dc: 'district-of-columbia',
}

function normalizePlaceQuery(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
}

function splitPlaceAndState(query) {
  const abbrMatch = query.match(/^(.*)\s+([a-z]{2})$/)
  if (abbrMatch && STATE_BY_ABBR.has(abbrMatch[2].toUpperCase())) {
    return {
      place: abbrMatch[1].trim(),
      stateAbbr: abbrMatch[2].toUpperCase(),
    }
  }
  for (const state of US_STATES) {
    const name = state.name.toLowerCase()
    if (query.endsWith(` ${name}`)) {
      return {
        place: query.slice(0, -(name.length + 1)).trim(),
        stateAbbr: state.abbr,
      }
    }
  }
  return { place: query, stateAbbr: '' }
}

function cityIdentityNames(city) {
  return [
    city.slug.replace(/-/g, ' '),
    String(city.name || '').toLowerCase(),
    String(city.query || '').toLowerCase(),
  ]
}

export function resolveCityPage(raw) {
  const query = normalizePlaceQuery(raw)
  if (!query) return null
  const aliasSlug = CITY_QUERY_ALIASES[query]
  if (aliasSlug) return CITY_BY_SLUG.get(aliasSlug) || null
  const { place, stateAbbr } = splitPlaceAndState(query)
  const aliasFromPlace = CITY_QUERY_ALIASES[place]
  if (aliasFromPlace) {
    const aliased = CITY_BY_SLUG.get(aliasFromPlace)
    if (aliased && (!stateAbbr || aliased.stateAbbr === stateAbbr)) return aliased
  }
  return (
    CITY_PAGES.find((city) => {
      if (stateAbbr && city.stateAbbr !== stateAbbr) return false
      return cityIdentityNames(city).includes(place) || cityIdentityNames(city).includes(query)
    }) || null
  )
}

export function resolveStatePage(raw) {
  const query = normalizePlaceQuery(raw)
  if (!query) return null
  if (query === 'washington dc' || query === 'washington d c' || query === 'dc') {
    return STATE_BY_SLUG.get('district-of-columbia') || null
  }
  if (query.length === 2) return STATE_BY_ABBR.get(query.toUpperCase()) || null
  return (
    US_STATES.find(
      (state) => state.name.toLowerCase() === query || state.slug.replace(/-/g, ' ') === query,
    ) || null
  )
}

export function placeLandingPath(raw) {
  const city = resolveCityPage(raw)
  if (city) return `/car-meets-in-${city.slug}/`
  const state = resolveStatePage(raw)
  if (state) return `/car-meets/${state.slug}/`
  return ''
}

function eventTextMatches(event, query) {
  const needle = String(query || '').toLowerCase()
  if (!needle) return true
  const fields = [
    event?.title,
    event?.city,
    event?.location,
    event?.address,
    event?.host,
    ...(Array.isArray(event?.tags) ? event.tags : []),
  ]
  return fields.some((value) =>
    String(value || '')
      .toLowerCase()
      .includes(needle),
  )
}

export function eventMatchesSearch(event, raw) {
  const query = String(raw || '').trim()
  if (!query) return true
  const city = resolveCityPage(query)
  if (city) return eventMatchesCity(event, city) || eventTextMatches(event, query)
  const state = resolveStatePage(query)
  if (state) {
    return eventMatchesState(event, state) || eventTextMatches(event, state.name)
  }
  return eventTextMatches(event, query)
}
