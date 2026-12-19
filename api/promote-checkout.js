import {
  expireFinishedPromotions,
  getServiceSupabase,
  getStripe,
  randomIntegrationSuffix,
  resolveReturnOrigin,
  verifySupabaseJwt,
} from './_promotion.js'

export const config = {
  api: {
    bodyParser: true,
  },
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const stripe = getStripe()
  const supabase = getServiceSupabase()
  if (!stripe || !supabase) {
    return res.status(503).json({ error: 'Promotion checkout is not configured yet.' })
  }

  const auth = String(req.headers.authorization || '')
  const jwt = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : ''
  const user = await verifySupabaseJwt(jwt)
  if (!user?.id) return res.status(401).json({ error: 'Sign in to promote a meet.' })

  const eventId = String(req.body?.eventId || '').trim()
  if (!UUID_RE.test(eventId)) return res.status(400).json({ error: 'Missing meet.' })

  try {
    await expireFinishedPromotions(supabase)
    const { data: event, error } = await supabase
      .from('events')
      .select(
        'id, user_id, title, date, featured, featured_from, featured_until, moderation_status',
      )
      .eq('id', eventId)
      .maybeSingle()
    if (error) throw error
    if (!event) return res.status(404).json({ error: 'Meet not found.' })
    if (String(event.user_id) !== String(user.id)) {
      return res.status(403).json({ error: 'Only the host can promote this meet.' })
    }
    if (event.moderation_status && event.moderation_status !== 'active') {
      return res.status(400).json({ error: 'This meet cannot be promoted.' })
    }

    const { PROMOTION_PRICE_CENTS, canPurchasePromotion, todayKeyPacific } =
      await import('../src/lib/eventPromotion.mjs')
    const eligibility = canPurchasePromotion(event, todayKeyPacific())
    if (!eligibility.ok) return res.status(400).json({ error: eligibility.reason })

    const { data: promotion, error: promoError } = await supabase
      .from('event_promotions')
      .insert({
        event_id: event.id,
        user_id: user.id,
        amount_cents: PROMOTION_PRICE_CENTS,
        status: 'pending',
        featured_from: eligibility.window.featured_from,
        featured_until: eligibility.window.featured_until,
      })
      .select('id')
      .single()
    if (promoError) throw promoError

    const origin = resolveReturnOrigin(req.body?.returnOrigin || req.headers.origin)
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      success_url: `${origin}/?event=${encodeURIComponent(event.id)}&promoted=success`,
      cancel_url: `${origin}/?event=${encodeURIComponent(event.id)}&promoted=cancel`,
      client_reference_id: promotion.id,
      customer_email: user.email || undefined,
      metadata: {
        event_id: event.id,
        user_id: user.id,
        promotion_id: promotion.id,
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: PROMOTION_PRICE_CENTS,
            product_data: {
              name: `Promote ${event.title || 'meet'}`,
              description: 'Promoted pin and top placement through the meet date.',
            },
          },
        },
      ],
      integration_identifier: `meetmap_promote_${randomIntegrationSuffix()}`,
    })

    await supabase
      .from('event_promotions')
      .update({ stripe_session_id: session.id })
      .eq('id', promotion.id)

    return res.status(200).json({ url: session.url })
  } catch (error) {
    return res.status(500).json({ error: error.message || 'Could not start checkout.' })
  }
}
