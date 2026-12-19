import { ACCENT, TYPE_COLORS } from './themePalette'
import { effectiveType } from './eventDisplay.mjs'
import { isEventPromoted } from './eventPromotion.mjs'

const SOURCE_ID = 'meetmap-events'
const PROMO_SOURCE_ID = 'meetmap-promoted'

const pointColor = [
  'match',
  ['get', 'type'],
  'meet',
  TYPE_COLORS.meet,
  'car show',
  TYPE_COLORS['car show'],
  'track day',
  TYPE_COLORS['track day'],
  'cruise',
  TYPE_COLORS.cruise,
  TYPE_COLORS.meet,
]

export function eventsToFeatureCollection(events, { promoted = false } = {}) {
  const features = []
  for (const event of events || []) {
    if (Boolean(isEventPromoted(event)) !== promoted) continue
    const lat = Number(event?.lat)
    const lng = Number(event?.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      properties: { id: String(event.id), type: effectiveType(event) },
    })
  }
  return { type: 'FeatureCollection', features }
}

function expansionZoom(source, clusterId) {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (err, zoom) => {
      if (settled) return
      settled = true
      if (err) reject(err)
      else resolve(zoom)
    }
    try {
      const result = source.getClusterExpansionZoom(clusterId, finish)
      if (result && typeof result.then === 'function') {
        result.then(
          (zoom) => finish(null, zoom),
          (err) => finish(err),
        )
      }
    } catch (err) {
      finish(err)
    }
  })
}

export function installEventLayers(map, { getEvent, onSelect }) {
  if (map.getSource(SOURCE_ID)) return

  map.addSource(SOURCE_ID, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 52,
  })

  map.addLayer({
    id: 'meetmap-clusters',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': ACCENT,
      'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 30, 26],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#F4F0EA',
    },
  })

  map.addLayer({
    id: 'meetmap-cluster-count',
    type: 'symbol',
    source: SOURCE_ID,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
      'text-size': 12,
    },
    paint: { 'text-color': '#FFFFFF' },
  })

  map.addLayer({
    id: 'meetmap-points',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': pointColor,
      'circle-radius': 6,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#F4F0EA',
    },
  })

  map.addLayer({
    id: 'meetmap-point-hit',
    type: 'circle',
    source: SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': '#000000',
      'circle-radius': 16,
      'circle-opacity': 0.01,
    },
  })

  map.addSource(PROMO_SOURCE_ID, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  })

  map.addLayer({
    id: 'meetmap-promo-ring',
    type: 'circle',
    source: PROMO_SOURCE_ID,
    paint: {
      'circle-radius': 13,
      'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-width': 2,
      'circle-stroke-color': ACCENT,
    },
  })

  map.addLayer({
    id: 'meetmap-promo-points',
    type: 'circle',
    source: PROMO_SOURCE_ID,
    paint: {
      'circle-color': pointColor,
      'circle-radius': 8,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#F4F0EA',
    },
  })

  map.addLayer({
    id: 'meetmap-promo-hit',
    type: 'circle',
    source: PROMO_SOURCE_ID,
    paint: {
      'circle-color': '#000000',
      'circle-radius': 18,
      'circle-opacity': 0.01,
    },
  })

  const pointLayers = [
    'meetmap-points',
    'meetmap-point-hit',
    'meetmap-promo-ring',
    'meetmap-promo-points',
    'meetmap-promo-hit',
  ]

  map.on('click', 'meetmap-clusters', (event) => {
    const feature = event.features?.[0]
    const clusterId = feature?.properties?.cluster_id
    const coordinates = feature?.geometry?.coordinates
    if (clusterId == null || !coordinates) return
    expansionZoom(map.getSource(SOURCE_ID), clusterId)
      .then((zoom) => {
        map.easeTo({ center: coordinates, zoom })
      })
      .catch(() => {})
  })

  const openPoint = (event) => {
    const id = event.features?.[0]?.properties?.id
    const match = getEvent(id)
    if (match) onSelect(match)
  }
  for (const layer of pointLayers) map.on('click', layer, openPoint)

  const setCursor = (cursor) => {
    map.getCanvas().style.cursor = cursor
  }
  for (const layer of ['meetmap-clusters', ...pointLayers]) {
    map.on('mouseenter', layer, () => setCursor('pointer'))
    map.on('mouseleave', layer, () => setCursor(''))
  }
}

export function syncEventLayers(map, events) {
  const source = map.getSource(SOURCE_ID)
  const promoted = map.getSource(PROMO_SOURCE_ID)
  if (source) source.setData(eventsToFeatureCollection(events, { promoted: false }))
  if (promoted) promoted.setData(eventsToFeatureCollection(events, { promoted: true }))
}
