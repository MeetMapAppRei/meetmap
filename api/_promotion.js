import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'

let promotionHelpersPromise

function loadPromotionHelpers() {
  if (!promotionHelpersPromise) {
    promotionHelpersPromise = import('../src/lib/eventPromotion.mjs')
  }
  return promotionHelpersPromise
}

const ALLOWED_ORIGINS = new Set([
  'https://www.findcarmeets.com',
  'https://findcarmeets.com',
  'https://meetmap-gilt.vercel.app',
])

export function getStripe() {
  const key = String(process.env.STRIPE_SECRET_KEY || '').trim()
  if (!key) return null
  return new Stripe(key, { apiVersion: '2026-12-16.endive' })
}

export function getServiceSupabase() {
  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(
    /\/$/,
    '',
  )
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export async function verifySupabaseJwt(jwt) {
  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(
    /\/$/,
    '',
  )
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !anon || !jwt) return null
  const res = await fetch(`${url}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${jwt}`,
      apikey: anon,
    },
  })
  if (!res.ok) return null
  return res.json()
}

export function resolveReturnOrigin(raw) {
  const origin = String(raw || '')
    .trim()
    .replace(/\/$/, '')
  if (ALLOWED_ORIGINS.has(origin)) return origin
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return origin
  return 'https://www.findcarmeets.com'
}

export function randomIntegrationSuffix() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz'
  let out = ''
  for (let i = 0; i < 8; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)]
  return out
}

export async function expireFinishedPromotions(supabase) {
  const { todayKeyPacific } = await loadPromotionHelpers()
  const today = todayKeyPacific()
  await supabase
    .from('events')
    .update({ featured: false, featured_from: null, featured_until: null })
    .eq('featured', true)
    .lt('featured_until', today)
  await supabase
    .from('event_promotions')
    .update({ status: 'expired' })
    .eq('status', 'paid')
    .lt('featured_until', today)
}

export async function fulfillPaidPromotion(supabase, session) {
  const { PROMOTION_PRICE_CENTS, canPurchasePromotion, isEventPromoted, todayKeyPacific } =
    await loadPromotionHelpers()
  const eventId = String(session?.metadata?.event_id || '').trim()
  const userId = String(session?.metadata?.user_id || '').trim()
  const promotionId = String(session?.metadata?.promotion_id || '').trim()
  if (!eventId || !userId) throw new Error('Checkout session is missing promotion metadata.')
  if (session.payment_status === 'unpaid') return { skipped: true }

  const { data: event, error: eventError } = await supabase
    .from('events')
    .select('id, user_id, date, featured, featured_from, featured_until, title')
    .eq('id', eventId)
    .maybeSingle()
  if (eventError) throw eventError
  if (!event) throw new Error('Meet not found for promotion.')
  if (String(event.user_id) !== userId) throw new Error('Promotion buyer does not own this meet.')

  const today = todayKeyPacific()
  if (isEventPromoted(event, today) && event.featured_until) {
    return { eventId, alreadyPromoted: true }
  }
  const eligibility = canPurchasePromotion(
    { ...event, featured: false, featured_from: null, featured_until: null },
    today,
  )
  const window = eligibility.ok
    ? eligibility.window
    : {
        featured_from: today,
        featured_until: String(event.date || '').slice(0, 10),
      }

  const { error: featureError } = await supabase
    .from('events')
    .update({
      featured: true,
      featured_from: window.featured_from,
      featured_until: window.featured_until,
    })
    .eq('id', eventId)
  if (featureError) throw featureError

  const paidPatch = {
    status: 'paid',
    paid_at: new Date().toISOString(),
    stripe_session_id: session.id,
    featured_from: window.featured_from,
    featured_until: window.featured_until,
    amount_cents: PROMOTION_PRICE_CENTS,
  }
  if (promotionId) {
    const { error } = await supabase
      .from('event_promotions')
      .update(paidPatch)
      .eq('id', promotionId)
    if (error) throw error
  } else {
    const { error } = await supabase.from('event_promotions').upsert(
      {
        event_id: eventId,
        user_id: userId,
        ...paidPatch,
      },
      { onConflict: 'stripe_session_id' },
    )
    if (error) throw error
  }
  return { eventId }
}
