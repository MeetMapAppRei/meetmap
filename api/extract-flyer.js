export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
}

function buildFlyerPrompt(now = new Date()) {
  const today = now.toISOString().slice(0, 10)
  const year = now.getUTCFullYear()
  return `Extract car meet event info from this flyer. Return ONLY a JSON object with these fields (no markdown, no explanation):
{
  "title": "event name",
  "type": "meet|car show|track day|cruise",
  "date": "YYYY-MM-DD",
  "dates": ["YYYY-MM-DD"],
  "time": "HH:MM",
  "location": "venue/spot name",
  "address": "full street address if visible (one line)",
  "address_parts": { "street": "", "city": "", "state": "", "zip": "" },
  "city": "City, ST",
  "host": "organizer name",
  "description": "any details about the event",
  "tags": "comma separated tags like JDM, All Makes, etc"
}
If a field is not found, use empty string for strings or [] for dates. Today is ${today}. The current year is ${year}. Last year is ${year - 1}. For dates: list EVERY distinct event date shown on the flyer (multi-day meets, recurring dates, date ranges, or multiple listed days) in "dates" as ISO strings sorted earliest-first. If there is only one date, use a single-element array. Set "date" to the same value as the first/primary date (usually the earliest). For date, convert to YYYY-MM-DD. If no four-digit year is shown on the flyer, choose the next future occurrence of that month/day relative to today (usually ${year}). Never output ${year - 1} unless the digits ${year - 1} are printed on the flyer. If a weekday is visible, prefer the future year where the weekday matches. For time use 24hr format. Type rules: use "track day" for drag racing, eighth-mile, autocross, and open track. Use "cruise" for cruise nights and cruise-ins. Use "car show" for car shows. Use "meet" for cars and coffee and other meets. Tags are short separate phrases. Never glue the city, state, or event type into one tag.`
}

const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-4-6'

const norm = (value) =>
  String(value ?? '')
    .replace(/\u2013|\u2014/g, '-') // en/em dash
    .replace(/\s+/g, ' ')
    .trim()

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Flyers often omit the year. If the model stamps last year, roll to the next future occurrence. */
function preferUpcomingDate(iso, now = new Date()) {
  const raw = String(iso || '').trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (!match) return raw
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const extracted = new Date(Date.UTC(year, month - 1, day))
  const canonical = `${match[1]}-${match[2]}-${match[3]}`
  if (
    extracted.getUTCFullYear() !== year ||
    extracted.getUTCMonth() !== month - 1 ||
    extracted.getUTCDate() !== day
  ) {
    return raw
  }
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  if (extracted.getTime() >= todayUtc) return canonical
  const currentYear = now.getUTCFullYear()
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

function normalizeAnthropicModelId(model) {
  const m = norm(model)
  if (!m) return ''
  const lower = m.toLowerCase()

  // Sonnet 4 (and dated variants) were retired — map them to Sonnet 4.6.
  if (
    lower === 'claude-sonnet-4' ||
    lower.startsWith('claude-sonnet-4-') ||
    lower === 'sonnet-4' ||
    lower.startsWith('sonnet-4-')
  ) {
    return DEFAULT_ANTHROPIC_MODEL
  }

  return m
}

function pickAnthropicModel() {
  const fromEnv = norm(process.env.ANTHROPIC_FLYER_MODEL || process.env.ANTHROPIC_MODEL)
  return normalizeAnthropicModelId(fromEnv) || DEFAULT_ANTHROPIC_MODEL
}

function isModelIdError(message) {
  const m = String(message || '')
  return /model(_not_found)?|not a valid model|does not exist|invalid model identifier|\bmodel:\b/i.test(
    m,
  )
}

/** Normalize model output: dedupe, sort, keep date in sync with dates[0]. */
function normalizeExtractedDates(extracted) {
  if (!extracted || typeof extracted !== 'object') return extracted
  const raw = extracted.dates
  let list = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const s = preferUpcomingDate(String(item ?? '').trim())
      if (ISO_DATE_RE.test(s) && !list.includes(s)) list.push(s)
    }
  }
  const single = preferUpcomingDate(String(extracted.date ?? '').trim())
  if (list.length === 0 && ISO_DATE_RE.test(single)) list = [single]
  list.sort()
  const primary = list[0] || (ISO_DATE_RE.test(single) ? single : '')
  return {
    ...extracted,
    dates: list,
    date: primary || extracted.date || '',
  }
}

const ALLOWED_EVENT_TYPES = ['meet', 'car show', 'track day', 'cruise']

function normalizeExtractedType(raw) {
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
  return 'meet'
}

async function normalizeExtracted(extracted) {
  const withDates = normalizeExtractedDates(extracted)
  if (!withDates || typeof withDates !== 'object') return withDates
  const { refineExtractedEvent } = await import('../src/lib/eventDisplay.mjs')
  const refined = refineExtractedEvent({
    ...withDates,
    type: normalizeExtractedType(withDates.type),
  })
  if (!refined || typeof refined !== 'object') return refined
  // Post forms edit tags as comma-separated text. Keep that contract even after sanitizing.
  const tags = Array.isArray(refined.tags)
    ? refined.tags
        .map((tag) => String(tag || '').trim())
        .filter(Boolean)
        .join(', ')
    : String(refined.tags || '')
  return { ...refined, tags }
}

const looksLikeUsZip = (s) => /\b\d{5}(?:-\d{4})?\b/.test(String(s || ''))

const US_STATE_ABBR =
  /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/i
const PH_MARKERS =
  /\b(philippines|pilipinas|quezon city|metro manila|makati|manila|cebu|davao|taguig|pasig|caloocan|pasay|katipunan)\b/i

function inferGeocodeCountry(query) {
  const ctx = String(query || '').trim()
  if (!ctx) return 'us'
  if (/\b(USA|United States|U\.S\.A\.)\b/i.test(ctx) || US_STATE_ABBR.test(ctx)) return 'us'
  if (/\b(philippines|pilipinas)\b/i.test(ctx) || PH_MARKERS.test(ctx)) return 'ph'
  return 'us'
}

const buildAddressQueryCandidates = (extracted) => {
  const parts = extracted?.address_parts || {}
  const street = norm(parts.street)
  const city = norm(parts.city)
  const state = norm(parts.state).toUpperCase()
  const zip = norm(parts.zip)
  const oneLine = norm(extracted?.address)
  const citySt = norm(extracted?.city)
  const venue = norm(extracted?.location)

  const candidates = []
  const push = (v) => {
    const x = norm(v)
    if (!x) return
    if (!candidates.includes(x)) candidates.push(x)
  }

  // Most specific: structured
  const structured = [street, city, state, zip].filter(Boolean).join(', ')
  push(structured)

  // If we have city/state context, prefer appending it to ambiguous street lines.
  if (oneLine && citySt) push(`${oneLine}, ${citySt}`)

  // If OCR gave a one-line address, try it as-is
  push(oneLine)

  // Try pairing venue + city (works when street line is missing / messy)
  if (venue && citySt) push(`${venue}, ${citySt}`)
  if (venue && city && state) push(`${venue}, ${city}, ${state}`)

  // Try street-only + city/state as a fallback when address_parts are missing.
  if (street && citySt) push(`${street}, ${citySt}`)

  return candidates
}

async function nominatimLookup(query) {
  const q = encodeURIComponent(norm(query))
  const country = inferGeocodeCountry(query)
  const url = `https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1&addressdetails=1&countrycodes=${encodeURIComponent(country)}`
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      // Nominatim usage policy: identify the app.
      'User-Agent': 'MeetMap/1.0 (+https://www.findcarmeets.com)',
    },
  })
  if (!res.ok) return null
  const data = await res.json()
  if (!Array.isArray(data) || data.length === 0) return null
  return data[0] || null
}

function formatUsAddressFromNominatim(hit) {
  const a = hit?.address || {}
  const house = norm(a.house_number)
  const road = norm(a.road) || norm(a.pedestrian) || norm(a.footway) || norm(a.path)
  const city =
    norm(a.city) ||
    norm(a.town) ||
    norm(a.village) ||
    norm(a.hamlet) ||
    norm(a.suburb) ||
    norm(a.neighbourhood)
  const state = norm(a.state) || norm(a.state_code)
  const postcode = norm(a.postcode)
  const country = norm(a.country)

  const line1 = [house, road].filter(Boolean).join(' ')
  const line2 = [city, state].filter(Boolean).join(', ')
  const tail = [postcode, country].filter(Boolean).join(', ')

  const parts = [line1, line2, tail].filter(Boolean)
  return norm(parts.join(', '))
}

async function verifyAndNormalizeAddress(extracted) {
  const candidates = buildAddressQueryCandidates(extracted)
  for (const q of candidates) {
    try {
      const hit = await nominatimLookup(q)
      if (!hit) continue
      const display = norm(hit.display_name)
      const formatted = formatUsAddressFromNominatim(hit)
      const precision = (() => {
        const a = hit?.address || {}
        const hasHouse = !!norm(a.house_number)
        const hasRoad = !!(norm(a.road) || norm(a.pedestrian) || norm(a.footway) || norm(a.path))
        if (hasHouse && hasRoad) return 'address'
        if (hasRoad) return 'street'
        return 'place'
      })()
      if (!display && !formatted) continue
      return {
        // Only auto-fill the address field when we have house-number precision.
        verified_address: precision === 'address' ? formatted || display : '',
        verified_display_name: display || formatted || '',
        verified_precision: precision,
        verified_lat: hit.lat ? parseFloat(hit.lat) : null,
        verified_lng: hit.lon ? parseFloat(hit.lon) : null,
      }
    } catch {
      // Try next candidate
    }
  }
  return {
    verified_address: '',
    verified_display_name: '',
    verified_precision: '',
    verified_lat: null,
    verified_lng: null,
  }
}

function guessMediaTypeFromUrl(url) {
  const u = String(url || '').toLowerCase()
  if (u.includes('.png')) return 'image/png'
  if (u.includes('.webp')) return 'image/webp'
  if (u.includes('.gif')) return 'image/gif'
  // Default to jpeg since most IG CDN flyers are jpg.
  return 'image/jpeg'
}

function sniffImageMediaType(buf) {
  if (!buf || buf.length < 4) return null
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif'
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

function resolveImageMediaType(declared, buf) {
  const sniffed = sniffImageMediaType(buf)
  const declaredClean =
    typeof declared === 'string' && declared.startsWith('image/') ? declared : null
  const resolved = sniffed || declaredClean || 'image/jpeg'
  return { resolved, sniffed, declared: declaredClean }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  let correlationId = ''
  try {
    const reqBody = req.body && typeof req.body === 'object' ? req.body : {}
    const { imageUrl, sourceUrl, imageBase64, mediaType: mediaTypeInput } = reqBody
    const contextText = norm(reqBody.contextText).slice(0, 2000)
    const flyerPrompt = buildFlyerPrompt()
    const promptWithContext = contextText
      ? `${flyerPrompt}

Additional source text from the Instagram caption/OCR/alt text. Use it only when it supports the flyer image and still return the same JSON shape:
${contextText}`
      : flyerPrompt
    correlationId = String(reqBody.correlationId || '').slice(0, 80)
    const withCid = (obj) => (correlationId ? { ...obj, correlationId } : obj)

    if (!imageUrl && !imageBase64)
      return res.status(400).json(withCid({ error: 'Missing imageUrl or imageBase64' }))

    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) return res.status(500).json(withCid({ error: 'API key not configured' }))

    const model = pickAnthropicModel()

    // If the client already uploaded the image bytes, use that directly.
    if (imageBase64) {
      const declared =
        typeof mediaTypeInput === 'string' && mediaTypeInput.startsWith('image/')
          ? mediaTypeInput
          : guessMediaTypeFromUrl(imageUrl)
      const imgBuf = Buffer.from(String(imageBase64), 'base64')
      const { resolved: mt } = resolveImageMediaType(declared, imgBuf)

      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: AbortSignal.timeout(55000),
        body: JSON.stringify({
          model,
          max_tokens: 1000,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: mt || 'image/jpeg',
                    data: String(imageBase64),
                  },
                },
                { type: 'text', text: promptWithContext },
              ],
            },
          ],
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        console.error('Anthropic error:', data)
        const err =
          data?.error?.message ||
          data?.message ||
          (typeof data?.error === 'string' ? data.error : null) ||
          JSON.stringify(data)
        const status = Number(response.status) || 500
        const overloaded =
          status === 529 || /overloaded|rate limit|too many requests/i.test(String(err || ''))
        if (overloaded) {
          res.setHeader('Retry-After', '3')
          return res
            .status(503)
            .json(withCid({ error: 'Overloaded. Please try again in a moment.', status: 503 }))
        }
        if (isModelIdError(err)) {
          console.error('[meetmap] extract-flyer invalid model', { model, correlationId })
          return res.status(503).json(
            withCid({
              error:
                'Flyer import is temporarily unavailable (AI model misconfigured). Please try again later or fill in the form manually.',
              status: 503,
            }),
          )
        }
        return res.status(status).json(withCid({ error: err, status }))
      }

      const text = data.content?.[0]?.text || ''
      const clean = text.replace(/```json|```/g, '').trim()
      const extracted = await normalizeExtracted(JSON.parse(clean))
      const verified = await verifyAndNormalizeAddress(extracted)
      if (correlationId)
        console.log('[meetmap]', 'extract-flyer', 'ok', { correlationId, mode: 'base64' })
      return res.status(200).json(withCid({ extracted: { ...extracted, ...verified } }))
    }

    // Fetch the flyer image server-side to avoid CORS issues in the browser.
    // Instagram CDN frequently requires a reasonable UA + Referer/Origin.
    const referer =
      typeof sourceUrl === 'string' && sourceUrl ? sourceUrl : 'https://www.instagram.com/'
    const origin =
      typeof sourceUrl === 'string' && sourceUrl
        ? (() => {
            try {
              return new URL(sourceUrl).origin
            } catch {}
            return 'https://www.instagram.com'
          })()
        : 'https://www.instagram.com'

    const commonHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121 Safari/537.36',
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: referer,
      Origin: origin,
    }

    const candidates = []
    const pushCandidate = (v) => {
      if (!v || typeof v !== 'string') return
      candidates.push(v)
    }
    try {
      const u = new URL(imageUrl)
      pushCandidate(u.toString())

      // Try removing query string entirely (some CDN assets are accessible without the signed params).
      const noQuery = new URL(u.toString())
      noQuery.search = ''
      pushCandidate(noQuery.toString())

      // Try keeping only signature-ish params that look stable.
      const keepSig = new URL(u.toString())
      for (const [k] of keepSig.searchParams.entries()) {
        if (k !== 'oh' && k !== 'oe') keepSig.searchParams.delete(k)
      }
      pushCandidate(keepSig.toString())

      // Try removing stp if present (square crop forcing param).
      const rmStp = new URL(u.toString())
      rmStp.searchParams.delete('stp')
      pushCandidate(rmStp.toString())

      // Try upscaling s640x640 paths if present.
      const upscale = u.pathname.replace(/\/s\d+x\d+\//i, '/s1080x1080/')
      if (upscale !== u.pathname) {
        const up = new URL(u.toString())
        up.pathname = upscale
        pushCandidate(up.toString())
      }
    } catch {
      pushCandidate(imageUrl)
    }

    // Deduplicate while preserving order.
    const uniqueCandidates = []
    for (const c of candidates) {
      if (!uniqueCandidates.includes(c)) uniqueCandidates.push(c)
    }

    let imgRes = null
    let lastRes = null
    for (const candidateUrl of uniqueCandidates) {
      try {
        let resTry = await fetch(candidateUrl, {
          headers: commonHeaders,
          redirect: 'follow',
          cache: 'no-store',
        })

        // Retry with a simpler Referer if the first attempt was rejected.
        if (!resTry.ok && (resTry.status === 403 || resTry.status === 429)) {
          resTry = await fetch(candidateUrl, {
            headers: { ...commonHeaders, Referer: 'https://www.instagram.com/' },
            redirect: 'follow',
            cache: 'no-store',
          })
        }

        lastRes = resTry
        if (resTry.ok) {
          imgRes = resTry
          break
        }
      } catch (e) {
        lastRes = null
      }
    }

    // Claude expects base64 image data. If Instagram blocks our fetch (403),
    // route through an image proxy to retrieve the bytes.
    let base64 = null
    let mediaType = null

    if (imgRes && imgRes.ok) {
      const arrayBuffer = await imgRes.arrayBuffer()
      base64 = Buffer.from(arrayBuffer).toString('base64')

      const contentTypeRaw = imgRes.headers.get('content-type') || 'image/jpeg'
      const contentType = contentTypeRaw.split(';')[0].trim()
      mediaType = contentType.startsWith('image/') ? contentType : 'image/jpeg'
    } else {
      let proxyRes = null
      for (const candidateUrl of uniqueCandidates.slice(0, 6)) {
        const proxyUrl = `https://images.weserv.nl/?url=${encodeURIComponent(candidateUrl)}`
        try {
          proxyRes = await fetch(proxyUrl, {
            headers: {
              'User-Agent': commonHeaders['User-Agent'],
              Accept: commonHeaders.Accept,
            },
            redirect: 'follow',
            cache: 'no-store',
          })

          if (!proxyRes.ok) continue

          const contentTypeRaw = proxyRes.headers.get('content-type') || ''
          const contentType = contentTypeRaw.split(';')[0].trim()
          if (!contentType.startsWith('image/')) continue

          const arrayBuffer = await proxyRes.arrayBuffer()
          base64 = Buffer.from(arrayBuffer).toString('base64')
          mediaType = contentType
          break
        } catch {
          proxyRes = null
        }
      }

      // We'll still attempt Claude with a URL fallback if base64 retrieval
      // fails (Instagram CDN signatures can be browser-only).
      if (!base64 || !mediaType) {
        base64 = null
        mediaType = null
      }
    }

    // Claude expects base64 image data, but we can fall back to providing
    // the URL directly when our image download fails.
    const urlImgBuf = base64 ? Buffer.from(base64, 'base64') : null
    const resolvedMediaType = urlImgBuf
      ? resolveImageMediaType(mediaType, urlImgBuf).resolved
      : mediaType

    const imageBlock =
      base64 && resolvedMediaType
        ? {
            type: 'image',
            source: { type: 'base64', media_type: resolvedMediaType || 'image/jpeg', data: base64 },
          }
        : {
            type: 'image',
            source: { type: 'url', url: imageUrl },
          }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(55000),
      body: JSON.stringify({
        model,
        max_tokens: 1000,
        messages: [
          {
            role: 'user',
            content: [imageBlock, { type: 'text', text: promptWithContext }],
          },
        ],
      }),
    })

    const data = await response.json()
    if (!response.ok) {
      console.error('Anthropic error:', data)
      const err =
        data?.error?.message ||
        data?.message ||
        (typeof data?.error === 'string' ? data.error : null) ||
        JSON.stringify(data)
      if (isModelIdError(err)) {
        console.error('[meetmap] extract-flyer invalid model', { model, correlationId })
        return res.status(503).json(
          withCid({
            error:
              'Flyer import is temporarily unavailable (AI model misconfigured). Please try again later or fill in the form manually.',
            status: 503,
          }),
        )
      }
      return res.status(response.status).json(withCid({ error: err, status: response.status }))
    }

    const text = data.content?.[0]?.text || ''
    const clean = text.replace(/```json|```/g, '').trim()
    const extracted = await normalizeExtracted(JSON.parse(clean))
    const verified = await verifyAndNormalizeAddress(extracted)

    if (correlationId)
      console.log('[meetmap]', 'extract-flyer', 'ok', { correlationId, mode: 'url' })
    res.status(200).json(withCid({ extracted: { ...extracted, ...verified } }))
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      console.error('extract-flyer timeout:', e, correlationId ? { correlationId } : '')
      return res
        .status(503)
        .json(
          correlationId
            ? { error: 'Flyer reading timed out. Try again.', correlationId }
            : { error: 'Flyer reading timed out. Try again.' },
        )
    }
    console.error('extract-flyer error:', e, correlationId ? { correlationId } : '')
    res
      .status(500)
      .json(
        correlationId
          ? { error: e.message || 'Failed to extract flyer', correlationId }
          : { error: e.message || 'Failed to extract flyer' },
      )
  }
}
