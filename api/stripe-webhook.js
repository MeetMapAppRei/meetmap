import { fulfillPaidPromotion, getServiceSupabase, getStripe } from './_promotion.js'

export const config = {
  api: {
    bodyParser: false,
  },
}

async function readRawBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks)
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const stripe = getStripe()
  const supabase = getServiceSupabase()
  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim()
  if (!stripe || !supabase || !secret) {
    return res.status(503).json({ error: 'Stripe webhook is not configured.' })
  }

  const signature = req.headers['stripe-signature']
  let event
  try {
    const rawBody = await readRawBody(req)
    event = stripe.webhooks.constructEvent(rawBody, signature, secret)
  } catch (error) {
    return res.status(400).json({ error: `Webhook signature failed: ${error.message}` })
  }

  try {
    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      await fulfillPaidPromotion(supabase, event.data.object)
    }
    if (event.type === 'checkout.session.async_payment_failed') {
      const promotionId = String(event.data.object?.metadata?.promotion_id || '').trim()
      if (promotionId) {
        await supabase.from('event_promotions').update({ status: 'canceled' }).eq('id', promotionId)
      }
    }
    return res.status(200).json({ received: true })
  } catch (error) {
    return res.status(500).json({ error: error.message || 'Webhook handler failed.' })
  }
}
