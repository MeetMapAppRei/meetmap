import { supabase } from './supabase'
import { apiUrl } from './apiOrigin'

export async function startMeetPromotion(eventId) {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  if (!token) throw new Error('Sign in to promote a meet.')

  const res = await fetch(apiUrl('/api/promote-checkout'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      eventId,
      returnOrigin: typeof window !== 'undefined' ? window.location.origin : '',
    }),
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok || !payload?.url) {
    throw new Error(payload?.error || 'Could not start checkout.')
  }
  window.location.assign(payload.url)
}
