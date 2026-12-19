import { useState, useEffect, useRef } from 'react'
import {
  fetchComments,
  postComment,
  updateEvent,
  setEventFeatured,
  fetchIsModerationAdmin,
  uploadEventPhoto,
  supabase,
  createEventUpdate,
  fetchEventUpdates,
  fetchEventById,
  recordEventEngagement,
  fetchOwnerEventEngagement,
} from '../lib/supabase'
import { displayTags, effectiveType, eventTypeLabel } from '../lib/eventDisplay.mjs'
import { useAuth } from '../lib/useAuth'
import { useTheme } from '../lib/useTheme'
import { getEventQuality } from '../lib/eventQuality'
import { formatEventWhen } from '../lib/formatEventWhen'
import { downloadCalendarEvent, getGoogleCalendarLink } from '../lib/calendarEvent'
import { ACCENT, CANCELED_RED, ON_ACCENT, TYPE_COLORS, themePalette } from '../lib/themePalette'
import { getAppOrigin } from '../lib/apiOrigin'
import { areEventCoordsPlausible, geocodeAddress } from '../lib/geocode'
import {
  buildEventLocationQuery,
  formatEventAddressLine,
  getDirectionsUrl,
} from '../lib/eventLocation'
import { useDirectionsAppPreference } from '../lib/useDirectionsAppPreference'
import { makeClientUuid } from '../lib/clientUuid'
import { userMessageForPostSubmitError } from '../lib/postErrorMessages'
import { normalizeEventType } from '../lib/postEventValidation'
import { isNativeAppShell } from '../lib/pushNotifications'
import {
  canPurchasePromotion,
  isEventPromoted,
  PROMOTION_PRICE_CENTS,
} from '../lib/eventPromotion.mjs'
import { startMeetPromotion } from '../lib/promoteCheckout'
import ReportEventModal from './ReportEventModal'

const STATUS_META = {
  active: { label: 'Active', fg: '#7CFF6B', bg: '#7CFF6B22' },
  moved: { label: 'Moved', fg: '#00D4FF', bg: '#00D4FF22' },
  delayed: { label: 'Delayed', fg: '#FFD700', bg: '#FFD70022' },
  canceled: { label: 'Canceled', fg: CANCELED_RED, bg: '#EF444422' },
}
const formatRelativeTime = (value) => {
  const ms = value ? new Date(value).getTime() : NaN
  if (!Number.isFinite(ms)) return ''
  const diffSec = Math.round((ms - Date.now()) / 1000)
  const abs = Math.abs(diffSec)
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  if (abs < 60) return rtf.format(diffSec, 'second')
  const diffMin = Math.round(diffSec / 60)
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute')
  const diffHr = Math.round(diffMin / 60)
  if (Math.abs(diffHr) < 24) return rtf.format(diffHr, 'hour')
  const diffDay = Math.round(diffHr / 24)
  if (Math.abs(diffDay) < 7) return rtf.format(diffDay, 'day')
  const diffWeek = Math.round(diffDay / 7)
  if (Math.abs(diffWeek) < 5) return rtf.format(diffWeek, 'week')
  const diffMonth = Math.round(diffDay / 30)
  if (Math.abs(diffMonth) < 12) return rtf.format(diffMonth, 'month')
  const diffYear = Math.round(diffDay / 365)
  return rtf.format(diffYear, 'year')
}

const S = {
  label: {
    fontFamily: "'Inter', sans-serif",
    fontSize: 11,
    color: '#9CA3AF',
    letterSpacing: 1,
    display: 'block',
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  input: {
    width: '100%',
    background: '#22262E',
    border: '1px solid #262A32',
    borderRadius: 8,
    padding: '11px 13px',
    color: '#F4F5F7',
    fontFamily: "'Inter', sans-serif",
    fontSize: 14,
    outline: 'none',
    marginBottom: 14,
    colorScheme: 'dark',
  },
  select: {
    width: '100%',
    background: '#22262E',
    border: '1px solid #262A32',
    borderRadius: 8,
    padding: '11px 13px',
    color: '#F4F5F7',
    fontFamily: "'Inter', sans-serif",
    fontSize: 14,
    outline: 'none',
    marginBottom: 14,
    colorScheme: 'dark',
    appearance: 'none',
  },
}

function EditForm({ event, onSaved, onCancel }) {
  const fileRef = useRef()
  const [form, setForm] = useState({
    title: event.title || '',
    type: event.type || 'meet',
    date: event.date || '',
    time: event.time || '',
    location: event.location || '',
    city: event.city || '',
    address: event.address || '',
    description: event.description || '',
    tags: (event.tags || []).join(', '),
    host: event.host || '',
    status: event.status || 'active',
    status_note: event.status_note || '',
  })
  const [photo, setPhoto] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(event.photo_url || null)
  const [coords, setCoords] = useState(
    event.lat && event.lng ? { lat: event.lat, lng: event.lng } : null,
  )
  const [geocoding, setGeocoding] = useState(false)
  const [addressStatus, setAddressStatus] = useState(event.lat ? 'found' : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (key, val) => setForm((prev) => ({ ...prev, [key]: val }))

  const handleAddressBlur = async () => {
    if (!form.address.trim()) return
    setGeocoding(true)
    setAddressStatus('')
    setCoords(null)
    try {
      const result = await geocodeAddress(
        buildEventLocationQuery({
          address: form.address,
          location: form.location,
          city: form.city,
        }),
      )
      if (result) {
        setCoords(result)
        setAddressStatus('found')
      } else setAddressStatus('notfound')
    } catch {
      setAddressStatus('error')
    } finally {
      setGeocoding(false)
    }
  }

  const handleSave = async () => {
    const required = [
      { key: 'title', label: 'Event Name' },
      { key: 'date', label: 'Date' },
      { key: 'city', label: 'City, State' },
    ]
    const missing = required.filter((f) => !String(form[f.key] || '').trim())
    if (missing.length > 0) {
      setError(`Please complete: ${missing.map((m) => m.label).join(', ')}.`)
      return
    }
    setError('')
    setSaving(true)
    const correlationId = makeClientUuid()
    try {
      let finalCoords = coords
      if (form.address.trim()) {
        const geocoded = await geocodeAddress(
          buildEventLocationQuery({
            address: form.address,
            location: form.location,
            city: form.city,
          }),
        ).catch(() => null)
        if (geocoded) finalCoords = geocoded
      }

      const tagsArray = form.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
      const safeLocation = String(form.location || '').trim() || String(form.city || '').trim()
      const updates = {
        title: form.title,
        type: normalizeEventType(form.type),
        date: form.date,
        time: form.time,
        location: safeLocation,
        city: form.city,
        address: form.address,
        description: form.description,
        tags: tagsArray,
        host: form.host,
        status: form.status,
        status_note: form.status_note,
        lat: finalCoords?.lat || null,
        lng: finalCoords?.lng || null,
      }

      if (photo) {
        try {
          const photoUrl = await uploadEventPhoto(photo, event.id, { correlationId })
          updates.photo_url = photoUrl
        } catch (e) {
          setError(userMessageForPostSubmitError('uploading_photo', e, correlationId))
          return
        }
      }

      const updated = await updateEvent(event.id, updates)
      onSaved(updated)
    } catch (e) {
      setError(userMessageForPostSubmitError('creating_event', e, correlationId))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ padding: '20px 20px 40px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
        }}
      >
        <div
          style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: 24,
            letterSpacing: 2,
            color: ACCENT,
          }}
        >
          EDIT EVENT
        </div>
        <button
          onClick={onCancel}
          style={{
            background: 'none',
            border: 'none',
            color: '#555',
            fontSize: 26,
            cursor: 'pointer',
          }}
        >
          ×
        </button>
      </div>

      {error && (
        <div
          style={{
            background: '#1A0A0A',
            border: '1px solid #FF353544',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 14,
            fontFamily: "'Inter', sans-serif",
            fontSize: 13,
            color: '#FF6060',
          }}
        >
          {error}
        </div>
      )}

      {/* Photo */}
      <label style={S.label}>Event Photo</label>
      <div
        onClick={() => fileRef.current.click()}
        style={{
          border: '2px dashed #222',
          borderRadius: 10,
          marginBottom: 14,
          height: photoPreview ? 160 : 80,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          background: '#111',
        }}
      >
        {photoPreview ? (
          <img
            src={photoPreview}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            alt="preview"
          />
        ) : (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 24 }}>📸</div>
            <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 12, color: '#555' }}>
              Tap to change photo
            </div>
          </div>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files[0]
          if (f) {
            setPhoto(f)
            setPhotoPreview(URL.createObjectURL(f))
          }
        }}
        style={{ display: 'none' }}
      />

      <label style={S.label}>Event Type</label>
      <select style={S.select} value={form.type} onChange={(e) => set('type', e.target.value)}>
        <option value="meet">Meet</option>
        <option value="car show">Car Show</option>
        <option value="track day">Track Day</option>
        <option value="cruise">Cruise</option>
      </select>

      <label style={S.label}>Event Name *</label>
      <input
        style={S.input}
        value={form.title}
        onChange={(e) => set('title', e.target.value)}
        placeholder="Sunday Funday Car Meet"
      />

      <label style={S.label}>Street Address</label>
      <input
        style={{
          ...S.input,
          marginBottom: 4,
          borderColor: addressStatus === 'found' ? `${ACCENT}80` : '#262A32',
        }}
        value={form.address}
        onChange={(e) => {
          set('address', e.target.value)
          setAddressStatus('')
          setCoords(null)
        }}
        onBlur={handleAddressBlur}
        placeholder="123 Main St, Riverside, CA"
      />
      <div
        style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, marginBottom: 12, height: 16 }}
      >
        {geocoding && <span style={{ color: '#555' }}>🔍 Looking up address...</span>}
        {!geocoding && addressStatus === 'found' && (
          <span style={{ color: ACCENT }}>✓ Address found</span>
        )}
        {!geocoding && addressStatus === 'notfound' && (
          <span style={{ color: '#FF9944' }}>⚠️ Address not found</span>
        )}
      </div>

      <label style={S.label}>Venue / Spot Name (optional)</label>
      <input
        style={S.input}
        value={form.location}
        onChange={(e) => set('location', e.target.value)}
        placeholder="Walmart East Lot"
      />

      <label style={S.label}>City, State *</label>
      <input
        style={S.input}
        value={form.city}
        onChange={(e) => set('city', e.target.value)}
        placeholder="Riverside, CA"
      />

      <label style={S.label}>Hosted By</label>
      <input
        style={S.input}
        value={form.host}
        onChange={(e) => set('host', e.target.value)}
        placeholder="Your crew / org name"
      />

      <label style={S.label}>Tags (comma separated)</label>
      <input
        style={S.input}
        value={form.tags}
        onChange={(e) => set('tags', e.target.value)}
        placeholder="JDM, Stance, All Welcome"
      />

      <label style={S.label}>Event Status</label>
      <select style={S.select} value={form.status} onChange={(e) => set('status', e.target.value)}>
        <option value="active">Active</option>
        <option value="moved">Moved</option>
        <option value="delayed">Delayed</option>
        <option value="canceled">Canceled</option>
      </select>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div>
          <label style={S.label}>Date *</label>
          <input
            style={S.input}
            type="date"
            value={form.date}
            onChange={(e) => set('date', e.target.value)}
          />
        </div>
        <div>
          <label style={S.label}>Time</label>
          <input
            style={S.input}
            type="time"
            value={form.time}
            onChange={(e) => set('time', e.target.value)}
          />
        </div>
      </div>

      <label style={S.label}>Details</label>
      <textarea
        value={form.description}
        onChange={(e) => set('description', e.target.value)}
        rows={3}
        placeholder="What's the vibe?"
        style={{ ...S.input, resize: 'none', marginBottom: 20 }}
      />

      <label style={S.label}>Status Note</label>
      <input
        style={S.input}
        value={form.status_note}
        onChange={(e) => set('status_note', e.target.value)}
        placeholder="Optional: New address or timing update"
      />

      <div style={{ display: 'flex', gap: 10 }}>
        <button
          onClick={onCancel}
          style={{
            flex: 1,
            background: 'transparent',
            color: '#666',
            border: '1px solid #222',
            borderRadius: 10,
            padding: 14,
            fontFamily: "'Inter', sans-serif",
            fontSize: 18,
            cursor: 'pointer',
          }}
        >
          CANCEL
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            flex: 2,
            background: saving ? '#333' : ACCENT,
            color: saving ? '#666' : ON_ACCENT,
            border: 'none',
            borderRadius: 10,
            padding: 14,
            fontFamily: "'Inter', sans-serif",
            fontSize: 18,
            letterSpacing: 1.5,
            cursor: saving ? 'default' : 'pointer',
          }}
        >
          {saving ? 'SAVING...' : 'SAVE CHANGES'}
        </button>
      </div>
    </div>
  )
}

export default function EventDetail({
  event: initialEvent,
  saved = false,
  onToggleSaved,
  onClose,
  onAuthNeeded,
  onDeleted,
  onUpdated,
  onPrevious,
  onNext,
  eventPosition,
  canFeaturePinHint = false,
}) {
  const { user } = useAuth()
  const { isLight } = useTheme()
  const [event, setEvent] = useState(initialEvent)
  const [comments, setComments] = useState([])
  const [commentText, setCommentText] = useState('')
  const [showAllComments, setShowAllComments] = useState(false)
  const [posting, setPosting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [updates, setUpdates] = useState([])
  const [updatesLoaded, setUpdatesLoaded] = useState(false)
  const [showUpdateComposer, setShowUpdateComposer] = useState(false)
  const [updateMessage, setUpdateMessage] = useState('')
  const [updateError, setUpdateError] = useState('')
  const [postingUpdate, setPostingUpdate] = useState(false)
  const [toast, setToast] = useState('')
  const [showReport, setShowReport] = useState(false)
  const [expandedPhoto, setExpandedPhoto] = useState(false)
  const [calendarMenuOpen, setCalendarMenuOpen] = useState(false)
  const [engagement, setEngagement] = useState(null)
  const [featuring, setFeaturing] = useState(false)
  const [promoting, setPromoting] = useState(false)
  const [promoteError, setPromoteError] = useState('')
  const [isModerationAdmin, setIsModerationAdmin] = useState(false)
  const canFeaturePin = Boolean(canFeaturePinHint || isModerationAdmin)
  const bottomRef = useRef()
  const coordRepairRef = useRef(null)
  const touchStartRef = useRef(null)

  useEffect(() => {
    if (!initialEvent?.id || typeof initialEvent.description === 'string') return undefined
    let cancelled = false
    fetchEventById(initialEvent.id)
      .then((full) => {
        if (cancelled || !full) return
        setEvent((current) =>
          current?.id === full.id ? { ...current, description: full.description || '' } : current,
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [initialEvent])

  useEffect(() => {
    if (!initialEvent?.id) return
    if (initialEvent.id === event?.id) return
    setEvent(initialEvent)
    setEditing(false)
    setExpandedPhoto(false)
    setConfirmDelete(false)
    setShowReport(false)
    setCalendarMenuOpen(false)
  }, [event?.id, initialEvent])

  const color = TYPE_COLORS[effectiveType(event)] || TYPE_COLORS.meet
  const statusKey = ['active', 'moved', 'delayed', 'canceled'].includes(
    String(event.status || '').toLowerCase(),
  )
    ? String(event.status).toLowerCase()
    : 'active'
  const statusMeta = STATUS_META[statusKey]
  const quality = getEventQuality(event)
  const directionsApp = useDirectionsAppPreference()
  const directionsUrl = getDirectionsUrl(event, { app: directionsApp })
  const isOwner = user && event.user_id === user.id

  useEffect(() => {
    if (!event?.id) return undefined
    let cancelled = false
    recordEventEngagement(event.id, 'open').finally(() => {
      if (cancelled || !isOwner) return
      fetchOwnerEventEngagement(event.id).then((counts) => {
        if (!cancelled) setEngagement(counts)
      })
    })
    return () => {
      cancelled = true
    }
  }, [event?.id, isOwner])

  useEffect(() => {
    let cancelled = false
    if (!user?.id) {
      setIsModerationAdmin(false)
      return undefined
    }
    fetchIsModerationAdmin(user.id).then((ok) => {
      if (!cancelled) setIsModerationAdmin(ok)
    })
    return () => {
      cancelled = true
    }
  }, [user?.id])

  const toggleFeatured = async () => {
    if (!event?.id || featuring || !canFeaturePin) return
    setFeaturing(true)
    try {
      const updated = await setEventFeatured(event.id, !event.featured)
      const next = { ...event, ...updated }
      setEvent(next)
      onUpdated?.(next)
    } catch (error) {
      console.error(error)
    } finally {
      setFeaturing(false)
    }
  }

  const promoteMeet = async () => {
    if (!event?.id || promoting) return
    if (!user) return onAuthNeeded?.()
    setPromoteError('')
    setPromoting(true)
    try {
      await startMeetPromotion(event.id)
    } catch (error) {
      setPromoteError(error.message || 'Could not start checkout.')
      setPromoting(false)
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined' || !event?.id) return undefined
    const params = new URLSearchParams(window.location.search)
    const status = params.get('promoted')
    if (status !== 'success' && status !== 'cancel') return undefined
    params.delete('promoted')
    const nextSearch = params.toString()
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`,
    )
    if (status === 'cancel') {
      setToast('Promotion checkout canceled')
      return undefined
    }
    setToast('Payment received. Promotion turns on after Stripe confirms it.')
    const eventId = event.id
    let cancelled = false
    fetchEventById(eventId)
      .then((fresh) => {
        if (cancelled || !fresh) return
        setEvent((current) => (current?.id === fresh.id ? { ...current, ...fresh } : current))
        onUpdated?.(fresh)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // Refresh once when the checkout return lands on this meet.
  }, [event?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Fix pins geocoded under country=us when the address is abroad (e.g. White Plains, MD vs Quezon City).
  useEffect(() => {
    if (editing || areEventCoordsPlausible(event)) return
    if (coordRepairRef.current === event.id) return
    const query = buildEventLocationQuery(event)
    if (!query) return
    coordRepairRef.current = event.id
    let cancelled = false
    geocodeAddress(query)
      .then(async (fixed) => {
        if (cancelled || !fixed) return
        const next = { ...event, lat: fixed.lat, lng: fixed.lng }
        setEvent(next)
        if (isOwner) {
          try {
            const updated = await updateEvent(event.id, { lat: fixed.lat, lng: fixed.lng })
            onUpdated?.(updated || next)
          } catch {
            onUpdated?.(next)
          }
        } else {
          onUpdated?.(next)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [editing, event, isOwner, onUpdated])

  useEffect(() => {
    fetchComments(event.id).then(setComments).catch(console.error)
  }, [event.id])

  useEffect(() => {
    let cancelled = false
    setUpdatesLoaded(false)
    fetchEventUpdates(event.id)
      .then((rows) => {
        if (cancelled) return
        setUpdates(Array.isArray(rows) ? rows : [])
        setUpdatesLoaded(true)
      })
      .catch((e) => {
        if (cancelled) return
        console.warn('Failed to load event updates:', e)
        setUpdates([])
        setUpdatesLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [event.id])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2200)
    return () => clearTimeout(t)
  }, [toast])

  const handleComment = async () => {
    if (!user) return onAuthNeeded()
    const text = commentText.trim()
    if (!text) return
    setPosting(true)
    const optimisticId = `optimistic-${makeClientUuid()}`
    const optimistic = {
      id: optimisticId,
      event_id: event.id,
      user_id: user.id,
      text,
      created_at: new Date().toISOString(),
      profiles: {
        username: user?.user_metadata?.username || user?.email || 'You',
        avatar_url: null,
      },
    }
    setComments((prev) => [...prev, optimistic])
    setCommentText('')
    try {
      const comment = await postComment(event.id, user.id, text)
      setComments((prev) => prev.map((c) => (c.id === optimisticId ? comment : c)))
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100)
    } catch (e) {
      console.error(e)
      setComments((prev) => prev.filter((c) => c.id !== optimisticId))
    } finally {
      setPosting(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await supabase.from('events').delete().eq('id', event.id)
      onDeleted(event.id)
      onClose()
    } catch (e) {
      console.error(e)
      setDeleting(false)
      setConfirmDelete(false)
    }
  }

  const handleShare = async () => {
    let shareBase = getAppOrigin()
    if (!shareBase) {
      try {
        shareBase = window.location.origin
      } catch {
        shareBase = 'https://www.findcarmeets.com'
      }
    }
    const normalized = String(shareBase).replace(/\/$/, '')
    const url = `${normalized}/?event=${event.id}`
    try {
      if (navigator.share) {
        await navigator.share({
          title: event.title || 'Meet Map event',
          text: event.title || 'Check out this event on Meet Map',
          url,
        })
      } else {
        await navigator.clipboard.writeText(url)
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      const el = document.createElement('textarea')
      el.value = url
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    }
  }

  const handlePostUpdate = async () => {
    const message = updateMessage.trim()
    if (!message) return
    if (!user) return onAuthNeeded()
    setPostingUpdate(true)
    setUpdateError('')
    try {
      const row = await createEventUpdate(event.id, user.id, message)
      setUpdates((prev) => [row, ...(Array.isArray(prev) ? prev : [])])
      const updatedEvent = {
        ...event,
        latest_update_id: row.id,
        latest_update_message: row.message,
        latest_update_created_at: row.created_at,
      }
      setEvent(updatedEvent)
      onUpdated?.(updatedEvent)
      setUpdateMessage('')
      setShowUpdateComposer(false)
      setToast('Update posted')
    } catch (e) {
      setUpdateError(e.message || 'Failed to post update')
    } finally {
      setPostingUpdate(false)
    }
  }

  const handleTouchStart = (e) => {
    const touch = e.touches?.[0]
    if (!touch) return
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current
    const touch = e.changedTouches?.[0]
    touchStartRef.current = null
    if (!start || !touch) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.25) return
    if (dx < 0) onNext?.()
    else onPrevious?.()
  }

  const t = themePalette(isLight)
  const when = formatEventWhen(event)
  const googleCalUrl = getGoogleCalendarLink(event)
  const overlayBg = isLight ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.72)'
  const panelBg = t.panel
  const panelBorder = t.panelBorder
  const dividerBg = t.border
  const closeBg = isLight ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.6)'
  const closeColor = isLight ? '#333' : t.text
  const muted = t.muted
  const muted2 = t.muted2
  const inputBg = t.input
  const inputBorder = t.inputBorder
  const commentsText = t.muted
  const shareBg = isLight ? t.chipBg : t.inset
  const shareBorder = t.border
  const shareText = t.muted

  if (editing) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: overlayBg,
          zIndex: 700,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 480,
            background: panelBg,
            borderRadius: '20px 20px 0 0',
            border: `1px solid ${panelBorder}`,
            maxHeight: '92vh',
            overflowY: 'auto',
          }}
        >
          <EditForm
            event={event}
            onSaved={(updated) => {
              setEvent(updated)
              setEditing(false)
              onUpdated?.(updated)
            }}
            onCancel={() => setEditing(false)}
          />
        </div>
      </div>
    )
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: overlayBg,
        zIndex: 700,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <style>{`@keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }`}</style>
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          width: '100%',
          maxWidth: 480,
          background: panelBg,
          borderRadius: '20px 20px 0 0',
          border: `1px solid ${panelBorder}`,
          maxHeight: '92vh',
          overflowY: 'auto',
          animation: 'slideUp 0.3s ease',
        }}
      >
        {/* Hero image or color band */}
        {event.photo_url ? (
          <div
            onClick={() => setExpandedPhoto(true)}
            style={{
              position: 'relative',
              height: 320,
              background: isLight ? '#F2F2F2' : '#0B0B0B',
              cursor: 'zoom-in',
            }}
            title="Tap to expand flyer"
          >
            <img
              src={event.photo_url}
              loading="lazy"
              decoding="async"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                background: isLight ? '#F2F2F2' : '#0B0B0B',
              }}
              alt={event.title}
            />
            <div
              style={{
                position: 'absolute',
                left: 14,
                bottom: 14,
                background: closeBg,
                color: closeColor,
                borderRadius: 999,
                padding: '6px 10px',
                fontFamily: "'Inter', sans-serif",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              Tap to expand
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation()
                onClose()
              }}
              style={{
                position: 'absolute',
                top: 14,
                right: 14,
                background: closeBg,
                border: 'none',
                color: closeColor,
                fontSize: 22,
                width: 36,
                height: 36,
                borderRadius: '50%',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ×
            </button>
          </div>
        ) : (
          <div style={{ height: 8, background: color, borderRadius: '20px 20px 0 0' }} />
        )}

        <div style={{ padding: '20px 20px 0' }}>
          {!event.photo_url && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
              <button
                onClick={onClose}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#555',
                  fontSize: 26,
                  cursor: 'pointer',
                }}
              >
                ×
              </button>
            </div>
          )}

          <span
            style={{
              fontFamily: "'Inter', sans-serif",
              fontSize: 11,
              fontWeight: 700,
              background: color + '22',
              color,
              padding: '3px 10px',
              borderRadius: 20,
              textTransform: 'capitalize',
              letterSpacing: 0.5,
            }}
          >
            {eventTypeLabel(event)}
          </span>
          {statusKey !== 'active' && (
            <span
              style={{
                marginLeft: 8,
                fontFamily: "'Inter', sans-serif",
                fontSize: 11,
                fontWeight: 700,
                color: statusMeta.fg,
                background: statusMeta.bg,
                padding: '3px 10px',
                borderRadius: 20,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              {statusMeta.label}
            </span>
          )}
          {quality && (
            <span
              style={{
                marginLeft: 8,
                fontFamily: "'Inter', sans-serif",
                fontSize: 11,
                fontWeight: 700,
                color: quality.fg,
                background: quality.bg,
                padding: '3px 10px',
                borderRadius: 20,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
              title={`${quality.label} (${quality.score}/100)`}
            >
              {quality.short}
            </span>
          )}

          <h2
            style={{
              fontFamily: "'Inter', sans-serif",
              fontSize: 30,
              letterSpacing: 1.5,
              marginTop: 10,
              marginBottom: 4,
              lineHeight: 1.1,
            }}
          >
            {event.title}
          </h2>
          {(onPrevious || onNext) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 12,
              }}
            >
              <button
                type="button"
                onClick={onPrevious}
                disabled={!onPrevious}
                style={{
                  flex: 1,
                  background: shareBg,
                  color: onPrevious ? shareText : muted2,
                  border: `1px solid ${shareBorder}`,
                  borderRadius: 999,
                  padding: '8px 10px',
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: onPrevious ? 'pointer' : 'default',
                  opacity: onPrevious ? 1 : 0.5,
                }}
              >
                ← Previous
              </button>
              {eventPosition && (
                <div
                  style={{
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 11,
                    color: muted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {eventPosition.current} of {eventPosition.total}
                </div>
              )}
              <button
                type="button"
                onClick={onNext}
                disabled={!onNext}
                style={{
                  flex: 1,
                  background: shareBg,
                  color: onNext ? shareText : muted2,
                  border: `1px solid ${shareBorder}`,
                  borderRadius: 999,
                  padding: '8px 10px',
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: onNext ? 'pointer' : 'default',
                  opacity: onNext ? 1 : 0.5,
                }}
              >
                Next →
              </button>
            </div>
          )}
          {statusKey !== 'active' && (
            <div
              style={{
                marginBottom: 10,
                border: `1px solid ${statusMeta.fg}66`,
                background: statusMeta.bg,
                color: statusMeta.fg,
                borderRadius: 8,
                padding: '8px 10px',
                fontFamily: "'Inter', sans-serif",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {statusMeta.label}
              {event.status_note ? `: ${event.status_note}` : ''}
            </div>
          )}

          <div
            style={{
              fontFamily: "'Inter', sans-serif",
              fontSize: 13,
              color: muted,
              marginBottom: 6,
            }}
          >
            📍 {formatEventAddressLine(event)}
          </div>
          <div
            style={{
              fontFamily: "'Inter', sans-serif",
              fontSize: 13,
              color: muted,
              marginBottom: 6,
            }}
          >
            {when.text && (
              <span
                style={{
                  color: when.isToday ? t.accent : t.text,
                  fontWeight: when.isToday ? 700 : 600,
                }}
              >
                {when.text}
              </span>
            )}
          </div>
          {event.host && (
            <div
              style={{
                fontFamily: "'Inter', sans-serif",
                fontSize: 13,
                color: muted2,
                marginBottom: 10,
              }}
            >
              🎤 Hosted by <span style={{ color: isLight ? '#888' : '#aaa' }}>{event.host}</span>
            </div>
          )}

          {event.tags?.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              {displayTags(event.tags, 8).map((tag) => (
                <span
                  key={tag}
                  style={{
                    display: 'inline-block',
                    padding: '3px 10px',
                    borderRadius: 20,
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 11,
                    fontWeight: 600,
                    border: `1px solid ${color}44`,
                    color,
                    background: color + '0D',
                    margin: '2px',
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {event.description && (
            <p
              style={{
                fontFamily: "'Inter', sans-serif",
                fontSize: 14,
                color: commentsText,
                lineHeight: 1.6,
                marginBottom: 16,
              }}
            >
              {event.description}
            </p>
          )}

          {/* Lightweight comment prompt */}
          <div style={{ marginBottom: 14 }}>
            {user ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  placeholder="Leave a note for other attendees…"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleComment()}
                  style={{
                    flex: 1,
                    background: inputBg,
                    border: `1px solid ${inputBorder}`,
                    borderRadius: 10,
                    padding: '12px 13px',
                    color: t.text,
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 13,
                    outline: 'none',
                  }}
                />
                <button
                  onClick={handleComment}
                  disabled={posting || !commentText.trim()}
                  style={{
                    background: posting || !commentText.trim() ? shareBg : color,
                    color: posting || !commentText.trim() ? shareText : ON_ACCENT,
                    border: `1px solid ${posting || !commentText.trim() ? shareBorder : color}`,
                    borderRadius: 10,
                    padding: '0 16px',
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 16,
                    cursor: posting || !commentText.trim() ? 'default' : 'pointer',
                    letterSpacing: 1.2,
                  }}
                >
                  {posting ? '...' : 'SEND'}
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button
                  onClick={onAuthNeeded}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 13,
                    color: t.accentText,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    textUnderlineOffset: 3,
                  }}
                >
                  Sign in to comment
                </button>
              </div>
            )}
          </div>

          {updatesLoaded && updates.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div
                style={{
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 18,
                  letterSpacing: 2,
                  color: '#555',
                  marginBottom: 10,
                }}
              >
                UPDATES
              </div>
              {updates.map((u) => (
                <div
                  key={u.id}
                  style={{
                    border: `1px solid ${isLight ? '#E5E5E5' : '#1A1A1A'}`,
                    background: isLight ? '#FFFFFF' : '#101010',
                    borderRadius: 10,
                    padding: '10px 12px',
                    marginBottom: 8,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Inter', sans-serif",
                      fontSize: 13,
                      color: isLight ? '#444' : '#D8D8D8',
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {u.message}
                  </div>
                  <div
                    style={{
                      fontFamily: "'Inter', sans-serif",
                      fontSize: 11,
                      color: muted,
                      marginTop: 6,
                    }}
                  >
                    {formatRelativeTime(u.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Report button */}
          {!isOwner && (
            <div style={{ marginBottom: 10 }}>
              <button
                onClick={() => {
                  if (!user) return onAuthNeeded()
                  setShowReport(true)
                }}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: `1px solid ${shareBorder}`,
                  borderRadius: 10,
                  padding: '12px 12px',
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 16,
                  letterSpacing: 1.2,
                  cursor: 'pointer',
                  color: isLight ? '#444' : '#aaa',
                }}
              >
                🚩 REPORT EVENT
              </button>
            </div>
          )}

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            <button
              onClick={onToggleSaved}
              style={{
                flex: 1,
                background: saved ? t.accentWashStrong : shareBg,
                color: saved ? t.accentSoft : shareText,
                border: `1px solid ${saved ? t.accent : shareBorder}`,
                borderRadius: 10,
                padding: '12px',
                fontFamily: "'Inter', sans-serif",
                fontSize: 16,
                letterSpacing: 1,
                cursor: 'pointer',
              }}
            >
              {saved ? '★ SAVED' : '☆ SAVE'}
            </button>
            <button
              onClick={handleShare}
              style={{
                flex: 1,
                background: shareBg,
                color: copied ? '#7CFF6B' : shareText,
                border: `1px solid ${shareBorder}`,
                borderRadius: 10,
                padding: '12px',
                fontFamily: "'Inter', sans-serif",
                fontSize: 16,
                letterSpacing: 1,
                cursor: 'pointer',
              }}
            >
              {copied ? '✓ COPIED!' : '🔗 SHARE'}
            </button>
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => recordEventEngagement(event.id, 'directions')}
              style={{
                flex: 1,
                background: shareBg,
                color: t.accentText,
                border: `1px solid ${shareBorder}`,
                borderRadius: 10,
                padding: '12px',
                fontFamily: "'Inter', sans-serif",
                fontSize: 16,
                letterSpacing: 1,
                textDecoration: 'none',
                textAlign: 'center',
              }}
            >
              📍 DIRECTIONS
            </a>
          </div>

          <div style={{ position: 'relative', marginBottom: 10 }}>
            <button
              type="button"
              onClick={() => setCalendarMenuOpen((open) => !open)}
              disabled={!googleCalUrl}
              style={{
                width: '100%',
                background: shareBg,
                color: googleCalUrl ? shareText : muted2,
                border: `1px solid ${shareBorder}`,
                borderRadius: 10,
                padding: '12px',
                fontFamily: "'Inter', sans-serif",
                fontSize: 16,
                letterSpacing: 1,
                cursor: googleCalUrl ? 'pointer' : 'not-allowed',
              }}
            >
              ADD TO CALENDAR
            </button>
            {calendarMenuOpen && googleCalUrl && (
              <div
                style={{
                  marginTop: 8,
                  background: t.panel,
                  border: `1px solid ${t.border}`,
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    downloadCalendarEvent(event)
                    setCalendarMenuOpen(false)
                  }}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: `1px solid ${t.border}`,
                    padding: '12px 14px',
                    color: t.text,
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Download .ics
                </button>
                <a
                  href={googleCalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setCalendarMenuOpen(false)}
                  style={{
                    display: 'block',
                    padding: '12px 14px',
                    color: t.text,
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 14,
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  Google Calendar
                </a>
              </div>
            )}
          </div>

          {canFeaturePin && (
            <div style={{ marginBottom: 16 }}>
              <button
                type="button"
                onClick={toggleFeatured}
                disabled={featuring}
                style={{
                  width: '100%',
                  background: event.featured ? t.accentWash : 'transparent',
                  color: t.accentText,
                  border: `1px solid ${t.accent}`,
                  borderRadius: 10,
                  padding: '10px',
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: featuring ? 'default' : 'pointer',
                }}
              >
                {event.featured ? 'Remove featured pin' : 'Feature this pin'}
              </button>
            </div>
          )}

          {isOwner && !isNativeAppShell() && (
            <div style={{ marginBottom: 16 }}>
              {isEventPromoted(event) ? (
                <div
                  style={{
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 13,
                    color: t.accentText,
                    fontWeight: 700,
                  }}
                >
                  This meet is promoted
                  {event.featured_until ? ` through ${event.featured_until}` : ''}.
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={promoteMeet}
                    disabled={promoting || !canPurchasePromotion(event).ok}
                    style={{
                      width: '100%',
                      background: t.accent,
                      color: '#fff',
                      border: 'none',
                      borderRadius: 10,
                      padding: '10px',
                      fontFamily: "'Inter', sans-serif",
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: promoting || !canPurchasePromotion(event).ok ? 'default' : 'pointer',
                      opacity: canPurchasePromotion(event).ok ? 1 : 0.7,
                    }}
                  >
                    {promoting
                      ? 'Opening checkout…'
                      : `Promote this meet · $${(PROMOTION_PRICE_CENTS / 100).toFixed(2)}`}
                  </button>
                  <div
                    style={{
                      marginTop: 6,
                      fontFamily: "'Inter', sans-serif",
                      fontSize: 12,
                      color: t.secondary,
                    }}
                  >
                    {canPurchasePromotion(event).ok
                      ? 'Larger pin, Promoted badge, and top placement through the meet date. Available within 14 days of the meet.'
                      : canPurchasePromotion(event).reason}
                  </div>
                  {promoteError ? (
                    <div
                      style={{
                        marginTop: 6,
                        fontFamily: "'Inter', sans-serif",
                        fontSize: 12,
                        color: CANCELED_RED,
                      }}
                    >
                      {promoteError}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}

          {/* Owner controls: Edit + Delete */}
          {isOwner && (
            <div style={{ marginBottom: 24 }}>
              {engagement && (
                <div
                  style={{
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 13,
                    color: t.secondary,
                    marginBottom: 8,
                  }}
                >
                  {engagement.opens} opens · {engagement.directions} direction taps
                </div>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => {
                    setUpdateError('')
                    setShowUpdateComposer(true)
                  }}
                  style={{
                    flex: 1,
                    background: isLight ? '#FFF3ED' : '#1A110D',
                    color: t.accentText,
                    border: `1px solid ${isLight ? '#F0C3B3' : '#3A241C'}`,
                    borderRadius: 10,
                    padding: '10px',
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 15,
                    letterSpacing: 1,
                    cursor: 'pointer',
                  }}
                >
                  📣 POST UPDATE
                </button>
                <button
                  onClick={() => setEditing(true)}
                  style={{
                    flex: 1,
                    background: t.inset,
                    color: t.muted,
                    border: '1px solid #222',
                    borderRadius: 10,
                    padding: '10px',
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 15,
                    letterSpacing: 1,
                    cursor: 'pointer',
                  }}
                >
                  ✏️ EDIT
                </button>
                {!confirmDelete ? (
                  <button
                    onClick={() => setConfirmDelete(true)}
                    style={{
                      flex: 1,
                      background: 'transparent',
                      color: '#555',
                      border: '1px solid #1A1A1A',
                      borderRadius: 10,
                      padding: '10px',
                      fontFamily: "'Inter', sans-serif",
                      fontSize: 15,
                      letterSpacing: 1,
                      cursor: 'pointer',
                    }}
                  >
                    🗑 DELETE
                  </button>
                ) : (
                  <div
                    style={{
                      flex: 1,
                      background: '#1A0A0A',
                      border: '1px solid #FF353544',
                      borderRadius: 10,
                      padding: '10px',
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Inter', sans-serif",
                        fontSize: 12,
                        color: '#FF6060',
                      }}
                    >
                      Sure?
                    </span>
                    <button
                      onClick={() => setConfirmDelete(false)}
                      style={{
                        background: '#222',
                        color: '#888',
                        border: 'none',
                        borderRadius: 6,
                        padding: '4px 10px',
                        fontFamily: "'Inter', sans-serif",
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      NO
                    </button>
                    <button
                      onClick={handleDelete}
                      disabled={deleting}
                      style={{
                        background: '#FF3535',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        padding: '4px 10px',
                        fontFamily: "'Inter', sans-serif",
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      {deleting ? '...' : 'YES'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Divider */}
        <div style={{ height: 1, background: dividerBg }} />

        {/* Comments */}
        <div style={{ padding: '16px 20px 24px' }}>
          <div
            style={{
              fontFamily: "'Inter', sans-serif",
              fontSize: 18,
              letterSpacing: 2,
              color: '#555',
              marginBottom: 16,
            }}
          >
            COMMENTS {comments.length > 0 && <span style={{ color }}>{comments.length}</span>}
          </div>

          {(showAllComments ? comments : comments.slice(Math.max(0, comments.length - 3))).map(
            (c) => (
              <div key={c.id} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: color + '33',
                      border: `1px solid ${color}44`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: "'Inter', sans-serif",
                      fontSize: 14,
                      color,
                    }}
                  >
                    {(c.profiles?.username || 'U')[0].toUpperCase()}
                  </div>
                  <span
                    style={{
                      fontFamily: "'Inter', sans-serif",
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#aaa',
                    }}
                  >
                    {c.profiles?.username || 'Anonymous'}
                  </span>
                  <span style={{ fontFamily: "'Inter', sans-serif", fontSize: 11, color: muted }}>
                    {formatRelativeTime(c.created_at)}
                  </span>
                </div>
                <div
                  style={{
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 13,
                    color: commentsText,
                    paddingLeft: 36,
                    lineHeight: 1.5,
                  }}
                >
                  {c.text}
                </div>
              </div>
            ),
          )}
          <div ref={bottomRef} />

          {!showAllComments && comments.length >= 3 && (
            <button
              onClick={() => setShowAllComments(true)}
              style={{
                width: '100%',
                marginTop: 12,
                background: 'transparent',
                border: `1px solid ${shareBorder}`,
                borderRadius: 10,
                padding: '10px 12px',
                fontFamily: "'Inter', sans-serif",
                fontSize: 15,
                letterSpacing: 1.1,
                cursor: 'pointer',
                color: isLight ? '#444' : '#aaa',
              }}
            >
              Show all {comments.length} comments
            </button>
          )}
        </div>
      </div>
      {showReport && (
        <ReportEventModal
          event={event}
          user={user}
          onAuthNeeded={onAuthNeeded}
          onClose={() => setShowReport(false)}
        />
      )}

      {expandedPhoto && event.photo_url && (
        <div
          onClick={() => setExpandedPhoto(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1300,
            background: 'rgba(0,0,0,0.96)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            cursor: 'zoom-out',
          }}
        >
          <img
            src={event.photo_url}
            alt={event.title}
            style={{
              width: '100%',
              height: '100%',
              maxWidth: 960,
              maxHeight: '92vh',
              objectFit: 'contain',
            }}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setExpandedPhoto(false)
            }}
            style={{
              position: 'fixed',
              top: 16,
              right: 16,
              width: 40,
              height: 40,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.16)',
              color: '#fff',
              fontSize: 26,
              cursor: 'pointer',
            }}
            aria-label="Close expanded flyer"
          >
            ×
          </button>
        </div>
      )}

      {showUpdateComposer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: overlayBg,
            zIndex: 900,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 480,
              background: panelBg,
              borderRadius: '20px 20px 0 0',
              border: `1px solid ${panelBorder}`,
              maxHeight: '86vh',
              overflowY: 'auto',
              padding: 18,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <div
                style={{
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 22,
                  letterSpacing: 2,
                  color: ACCENT,
                }}
              >
                POST UPDATE
              </div>
              <button
                onClick={() => {
                  setShowUpdateComposer(false)
                  setUpdateError('')
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: muted,
                  fontSize: 26,
                  cursor: 'pointer',
                }}
              >
                ×
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 12, color: muted }}>
                Max 280 characters
              </div>
              <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 12, color: muted }}>
                {280 - String(updateMessage || '').length}
              </div>
            </div>

            <textarea
              value={updateMessage}
              onChange={(e) => setUpdateMessage(e.target.value.slice(0, 280))}
              rows={4}
              placeholder="Type an update for attendees..."
              style={{
                ...S.input,
                background: inputBg,
                border: `1px solid ${inputBorder}`,
                color: t.text,
                resize: 'none',
              }}
            />

            {updateError && (
              <div
                style={{
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 12,
                  color: '#FF7A7A',
                  marginBottom: 12,
                }}
              >
                {updateError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => {
                  setShowUpdateComposer(false)
                  setUpdateError('')
                }}
                style={{
                  flex: 1,
                  background: 'transparent',
                  color: muted,
                  border: `1px solid ${inputBorder}`,
                  borderRadius: 10,
                  padding: 12,
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 16,
                  letterSpacing: 1.2,
                  cursor: 'pointer',
                }}
              >
                CANCEL
              </button>
              <button
                onClick={handlePostUpdate}
                disabled={postingUpdate || !updateMessage.trim()}
                style={{
                  flex: 2,
                  background: postingUpdate || !updateMessage.trim() ? '#333' : ACCENT,
                  color: postingUpdate || !updateMessage.trim() ? '#666' : ON_ACCENT,
                  border: 'none',
                  borderRadius: 10,
                  padding: 12,
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 16,
                  letterSpacing: 1.4,
                  cursor: postingUpdate || !updateMessage.trim() ? 'default' : 'pointer',
                }}
              >
                {postingUpdate ? 'POSTING...' : 'POST'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 'calc(env(safe-area-inset-bottom) + 22px)',
            transform: 'translateX(-50%)',
            zIndex: 1200,
            background: isLight ? '#111' : '#F2F2F2',
            color: isLight ? '#fff' : '#111',
            borderRadius: 999,
            padding: '10px 14px',
            fontFamily: "'Inter', sans-serif",
            fontSize: 12,
            border: `1px solid ${isLight ? '#222' : '#E5E5E5'}`,
          }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}
