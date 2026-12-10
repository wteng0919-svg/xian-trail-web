<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as maplibregl from 'maplibre-gl'
import length from '@turf/length'
import area from '@turf/area'
import circle from '@turf/circle'
import { featureCollection, lineString, point, polygon } from '@turf/helpers'
import { BASEMAPS, BASEMAP_BY_ID, createMapStyle } from '../lib/basemaps'
import { CATEGORIES, CATEGORY_BY_ID } from '../lib/categories'
import { boundsOf, emptyFeatureCollection, escapeHtml } from '../lib/geo'
import { itineraryToMapData } from '../lib/itinerary'

const props = defineProps({
  geojson: { type: Object, required: true },
  metroGeojson: { type: Object, default: null },
  districtGeojson: { type: Object, default: null },
  selectedId: { type: String, default: '' },
  showLabels: { type: Boolean, default: true },
  showHeatmap: { type: Boolean, default: false },
  showMetro: { type: Boolean, default: false },
  showDistricts: { type: Boolean, default: false },
  basemap: { type: String, default: 'carto-voyager' },
  isMobile: { type: Boolean, default: false },
  measureMode: { type: String, default: 'none' },
  importedGeojson: { type: Object, default: null },
  itinerary: { type: Array, default: null },
  anchors: { type: Object, default: null },
  drawerOpen: { type: Boolean, default: false }
})

const emit = defineEmits(['select', 'map-click', 'measure-change', 'tile-error'])

const container = ref(null)

const INITIAL_VIEW = {
  center: [108.947, 34.261],
  zoom: 11.6,
  pitch: 0,
  bearing: 0
}

let map = null
let popup = null
let districtPopup = null
let districtTooltipId = ''
let pulseMarker = null
let itineraryMarkers = []
let anchorMarkers = []
let itineraryPopup = null
let currentPopupId = ''
let labelMarkers = []
let clusterMarkers = []
let userMarker = null
let measurePoints = []
let activeMeasureMode = 'none'
let labelFrame = 0
let clusterSyncTimer = 0
let clusterSyncRetry = 0
let tileErrorEmitted = false
let tileErrorCount = 0
let tileErrorTimer = 0
let layersAdded = false
let activeBasemapId = 'osm'

const basemapSourceIds = new Set(
  BASEMAPS.map((basemap) => basemap.sourceId).filter(Boolean)
)

const initialBasemap =
  BASEMAP_BY_ID[props.basemap] ?? BASEMAP_BY_ID.osm

activeBasemapId = initialBasemap?.styleUrl ? initialBasemap.id : 'inline'

/* ------------------------------------------------------------------ */
/* 初始化                                                              */
/* ------------------------------------------------------------------ */

onMounted(() => {
  maplibregl.setWorkerUrl(`${import.meta.env.BASE_URL}maplibre-gl-worker.js`)

  map = new maplibregl.Map({
    container: container.value,
    style: initialBasemap?.styleUrl ?? createMapStyle(),
    center: INITIAL_VIEW.center,
    zoom: INITIAL_VIEW.zoom,
    minZoom: 3,
    maxZoom: 18,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    // 导出图片要在绘制后读 canvas，必须保留缓冲区，否则截出来是空白
    preserveDrawingBuffer: true
  })

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 110 }), 'bottom-left')
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')

  if (import.meta.env.DEV) {
    window.__map = map
  }

  map.on('error', handleMapError)
  map.on('click', handleMapClick)
  map.on('mousemove', handleMouseMove)
  map.on('mouseout', handleMouseOut)
  map.on('zoom', scheduleLabelUpdate)
  map.on('move', scheduleLabelUpdate)
  map.on('resize', () => {
    scheduleLabelUpdate()
    scheduleClusterSync()
  })
  map.on('moveend', scheduleClusterSync)
  map.on('zoomend', scheduleClusterSync)
  map.on('idle', scheduleClusterSync)
  map.on('sourcedata', (event) => {
    if (event.sourceId === 'pois' && event.isSourceLoaded) {
      scheduleClusterSync()
    }
  })

  map.on('style.load', initMapContent)
  map.on('load', initMapContent)

  if (map.isStyleLoaded()) initMapContent()
})

function initMapContent() {
  if (!map || layersAdded) return
  layersAdded = true

  addSourcesAndLayers()
  updateBasemap(props.basemap)
  activeMeasureMode =
    props.measureMode === 'line' || props.measureMode === 'area'
      ? props.measureMode
      : 'none'
  updateMeasureMode(activeMeasureMode)
  syncSelectedFilter()
  rebuildLabels()
  resetMeasureSources()
  syncItinerary(props.itinerary)
  syncPulseMarker()
  clusterSyncRetry = 0
  scheduleClusterSync(250)

  if (props.importedGeojson?.features?.length) {
    fitImported()
  }

  map.getCanvas().style.cursor = ''
}

onBeforeUnmount(() => {
  cancelAnimationFrame(labelFrame)
  clearTimeout(tileErrorTimer)
  clearTimeout(clusterSyncTimer)
  labelMarkers.forEach(({ marker }) => marker.remove())
  clusterMarkers.forEach((marker) => marker.remove())
  labelMarkers = []
  clusterMarkers = []
  pulseMarker?.remove()
  userMarker?.remove()
  clearItineraryMarkers()
  districtPopup?.remove()
  popup?.remove()
  map?.remove()
  map = null

  if (import.meta.env.DEV) {
    delete window.__map
  }
})

/* ------------------------------------------------------------------ */
/* 图层：source 是数据，layer 是画法                                    */
/* ------------------------------------------------------------------ */

function clusterRadiusExpression(isMobile) {
  return isMobile
    ? ['step', ['get', 'point_count'], 14, 10, 17, 30, 20, 100, 24]
    : ['step', ['get', 'point_count'], 16, 10, 20, 30, 24, 100, 30]
}

function addSourcesAndLayers() {
  map.addSource('pois', {
    type: 'geojson',
    data: props.geojson,
    cluster: true,
    clusterMaxZoom: 12,
    clusterRadius: 48
  })

  map.addSource('poi-heat-source', {
    type: 'geojson',
    data: props.geojson
  })

  map.addSource('districts', {
    type: 'geojson',
    data: props.districtGeojson ?? emptyFeatureCollection()
  })

  map.addSource('metro', {
    type: 'geojson',
    data: props.metroGeojson ?? emptyFeatureCollection()
  })

  map.addSource('measure-line', {
    type: 'geojson',
    data: emptyFeatureCollection()
  })

  map.addSource('measure-points', {
    type: 'geojson',
    data: emptyFeatureCollection()
  })

  map.addSource('imported', {
    type: 'geojson',
    data: props.importedGeojson ?? emptyFeatureCollection()
  })

  map.addLayer({
    id: 'district-fill',
    type: 'fill',
    source: 'districts',
    layout: {
      visibility: props.showDistricts ? 'visible' : 'none'
    },
    paint: {
      'fill-color': [
        'interpolate',
        ['linear'],
        ['get', 'poi_count'],
        0,
        '#edf2e9',
        10,
        '#c9dab9',
        25,
        '#e5c17a',
        40,
        '#c8754c',
        55,
        '#8f2d28'
      ],
      'fill-opacity': [
        'interpolate',
        ['linear'],
        ['get', 'poi_count'],
        0,
        0.12,
        55,
        0.38
      ]
    }
  })

  map.addLayer({
    id: 'district-line',
    type: 'line',
    source: 'districts',
    layout: {
      visibility: props.showDistricts ? 'visible' : 'none'
    },
    paint: {
      'line-color': '#8a785f',
      'line-width': 1,
      'line-opacity': 0.62
    }
  })

  map.addLayer({
    id: 'poi-heat',
    type: 'heatmap',
    source: 'poi-heat-source',
    layout: {
      visibility: props.showHeatmap ? 'visible' : 'none'
    },
    paint: {
      'heatmap-weight': [
        'interpolate',
        ['linear'],
        ['get', 'heat'],
        40,
        0.18,
        100,
        1
      ],
      'heatmap-intensity': [
        'interpolate',
        ['linear'],
        ['zoom'],
        9,
        0.6,
        13,
        1.35
      ],
      'heatmap-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        9,
        12,
        13,
        30
      ],
      'heatmap-opacity': 0.66,
      'heatmap-color': [
        'interpolate',
        ['linear'],
        ['heatmap-density'],
        0,
        'rgba(37, 99, 235, 0)',
        0.2,
        'rgba(37, 99, 235, 0.36)',
        0.4,
        'rgba(6, 182, 212, 0.55)',
        0.6,
        'rgba(250, 204, 21, 0.72)',
        0.8,
        'rgba(249, 115, 22, 0.86)',
        1,
        'rgba(220, 38, 38, 0.96)'
      ]
    }
  })

  map.addLayer({
    id: 'imported-fill',
    type: 'fill',
    source: 'imported',
    filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
    paint: {
      'fill-color': '#3f6b5c',
      'fill-opacity': 0.18,
      'fill-outline-color': '#365c50'
    }
  })

  map.addLayer({
    id: 'imported-line',
    type: 'line',
    source: 'imported',
    filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
    paint: {
      'line-color': '#3f6b5c',
      'line-width': 2.2,
      'line-opacity': 0.9
    }
  })

  map.addLayer({
    id: 'metro-lines',
    type: 'line',
    source: 'metro',
    filter: ['==', ['get', 'layer'], 'line'],
    layout: {
      visibility: props.showMetro ? 'visible' : 'none'
    },
    paint: {
      'line-color': ['get', 'line_color'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 13, 3, 16, 5],
      'line-opacity': 0.52
    }
  })

  map.addLayer({
    id: 'metro-stations',
    type: 'circle',
    source: 'metro',
    filter: ['==', ['get', 'layer'], 'station'],
    layout: {
      visibility: props.showMetro ? 'visible' : 'none'
    },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 1.5, 13, 2.6, 16, 4],
      'circle-color': '#f6efe2',
      'circle-stroke-color': '#5d5447',
      'circle-stroke-width': 1,
      'circle-opacity': 0.92
    }
  })

  map.addLayer({
    id: 'poi-clusters',
    type: 'circle',
    source: 'pois',
    filter: ['has', 'point_count'],
    layout: {
      visibility: props.showHeatmap ? 'none' : 'visible'
    },
    paint: {
      'circle-radius': clusterRadiusExpression(props.isMobile),
      'circle-color': [
        'step',
        ['get', 'point_count'],
        '#b08a4a',
        10,
        '#a63a2e',
        30,
        '#7e241f'
      ],
      'circle-opacity': 0.94,
      'circle-stroke-color': '#f8f2e6',
      'circle-stroke-width': 2
    }
  })

  map.addLayer({
    id: 'poi-halo',
    type: 'circle',
    source: 'pois',
    filter: [
      'all',
      ['!', ['has', 'point_count']],
      ['==', ['get', 'featured'], true]
    ],
    layout: {
      visibility: props.showHeatmap ? 'none' : 'visible'
    },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 7, 13, 14, 16, 18],
      'circle-color': '#b08a4a',
      'circle-opacity': 0.16,
      'circle-blur': 0.7
    }
  })

  map.addLayer({
    id: 'poi-circles',
    type: 'circle',
    source: 'pois',
    filter: ['!', ['has', 'point_count']],
    layout: {
      visibility: props.showHeatmap ? 'none' : 'visible'
    },
    paint: {
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        8,
        3.2,
        11,
        4.8,
        14,
        7,
        17,
        10
      ],
      'circle-color': [
        'match',
        ['get', 'category'],
        ...CATEGORIES.flatMap((category) => [category.id, category.color]),
        '#7a7164'
      ],
      'circle-stroke-color': '#f8f2e6',
      'circle-stroke-width': 1.6,
      'circle-opacity': 0.94
    }
  })

  map.addLayer({
    id: 'poi-selected',
    type: 'circle',
    source: 'pois',
    filter: ['==', ['get', 'id'], '__none__'],
    layout: {
      visibility: props.showHeatmap ? 'none' : 'visible'
    },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 7, 11, 10, 14, 15, 17, 19],
      'circle-color': 'rgba(0, 0, 0, 0)',
      'circle-stroke-color': '#9d2f28',
      'circle-stroke-width': 2.4
    }
  })

  map.addLayer({
    id: 'imported-point',
    type: 'circle',
    source: 'imported',
    filter: ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]],
    paint: {
      'circle-radius': 6,
      'circle-color': '#3f6b5c',
      'circle-stroke-color': '#f8f2e6',
      'circle-stroke-width': 2
    }
  })

  map.addLayer({
    id: 'measure-line',
    type: 'line',
    source: 'measure-line',
    paint: {
      'line-color': '#9d2f28',
      'line-width': 2.5,
      'line-opacity': 0.95
    }
  })

  map.addLayer(
    {
      id: 'measure-polygon-fill',
      type: 'fill',
      source: 'measure-line',
      layout: { visibility: 'none' },
      paint: {
        'fill-color': '#b08a4a',
        'fill-opacity': 0.24
      }
    },
    'measure-line'
  )

  map.addLayer({
    id: 'measure-points',
    type: 'circle',
    source: 'measure-points',
    paint: {
      'circle-radius': 5,
      'circle-color': '#fffaf0',
      'circle-stroke-color': '#9d2f28',
      'circle-stroke-width': 2.2
    }
  })

  // ---------- AI 行程连线 ----------
  // 一条 source 装所有天的折线，用 properties.color 区分颜色，不用为每天建一个图层
  map.addSource('itinerary-lines', {
    type: 'geojson',
    data: emptyFeatureCollection()
  })

  // 进出城连线：酒店/机场 ↔ 当天首末站，虚线，压在游玩路线下面
  map.addSource('itinerary-transfer', {
    type: 'geojson',
    data: emptyFeatureCollection()
  })

  map.addLayer({
    id: 'itinerary-transfer-line',
    type: 'line',
    source: 'itinerary-transfer',
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: {
      'line-color': '#8a7a5f',
      'line-width': 2,
      'line-opacity': 0.85,
      'line-dasharray': [2, 2]
    }
  })

  // 白色描边层：压在线下面，让彩色线在任何底图上都看得清
  map.addLayer({
    id: 'itinerary-line-casing',
    type: 'line',
    source: 'itinerary-lines',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#fffaf0',
      'line-width': 8,
      'line-opacity': 0.55
    }
  })

  map.addLayer({
    id: 'itinerary-line',
    type: 'line',
    source: 'itinerary-lines',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': 3.5,
      'line-opacity': 0.95,
      'line-dasharray': [1.6, 1.1]
    }
  })
}

/* ------------------------------------------------------------------ */
/* 底图与选中态                                                        */
/* ------------------------------------------------------------------ */

function applyBasemapTheme(config) {
  if (!map) return

  const satellite = Boolean(config.satellite)

  if (map.getLayer('poi-selected')) {
    map.setPaintProperty(
      'poi-selected',
      'circle-stroke-color',
      config.dark ? '#f0d9a8' : '#9d2f28'
    )
  }

  if (map.getLayer('poi-circles')) {
    map.setPaintProperty(
      'poi-circles',
      'circle-stroke-color',
      config.dark ? '#ffffff' : '#f8f2e6'
    )
    map.setPaintProperty('poi-circles', 'circle-stroke-width', satellite ? 2.2 : 1.6)
    map.setPaintProperty('poi-circles', 'circle-opacity', satellite ? 1 : 0.94)
  }

  if (map.getLayer('poi-clusters')) {
    map.setPaintProperty(
      'poi-clusters',
      'circle-stroke-color',
      config.dark ? '#ffffff' : '#f8f2e6'
    )
    map.setPaintProperty('poi-clusters', 'circle-stroke-width', satellite ? 3 : 2)
    map.setPaintProperty('poi-clusters', 'circle-opacity', satellite ? 1 : 0.94)
  }

  if (map.getLayer('metro-stations')) {
    map.setPaintProperty(
      'metro-stations',
      'circle-stroke-color',
      config.dark ? '#e8dfd0' : '#5d5447'
    )
  }

  if (map.getLayer('district-line')) {
    map.setPaintProperty(
      'district-line',
      'line-color',
      config.dark ? '#e8dfd0' : '#8a785f'
    )
  }

  labelMarkers.forEach(({ element }) => {
    element.classList.toggle('is-dark', Boolean(config.dark))
  })
}

function updateBasemap(id) {
  if (!map) return

  const config = BASEMAP_BY_ID[id] ?? BASEMAP_BY_ID.osm

  // 矢量样式：直接切换 MapLibre style，style.load 后重新挂业务图层。
  if (config.styleUrl) {
    if (activeBasemapId !== id) {
      activeBasemapId = id
      layersAdded = false
      clusterSyncRetry = 0
      map.setStyle(config.styleUrl)
    }
    applyBasemapTheme(config)
    return
  }

  // 从矢量样式切回内置栅格 style。
  if (activeBasemapId !== 'inline') {
    activeBasemapId = 'inline'
    layersAdded = false
    clusterSyncRetry = 0
    map.setStyle(createMapStyle())
    return
  }

  BASEMAPS.forEach((basemap) => {
    if (!basemap.layerId || !map.getLayer(basemap.layerId)) return
    map.setLayoutProperty(
      basemap.layerId,
      'visibility',
      basemap.id === id ? 'visible' : 'none'
    )
  })

  const background = config.dark
    ? '#12100d'
    : id === 'blank'
      ? '#e6ddcd'
      : '#f2ede4'

  if (map.getLayer('background')) {
    map.setPaintProperty('background', 'background-color', background)
  }

  applyBasemapTheme(config)
}

function syncSelectedFilter() {
  if (!map?.getLayer('poi-selected')) return
  map.setFilter('poi-selected', ['==', ['get', 'id'], props.selectedId || '__none__'])
}

/* ------------------------------------------------------------------ */
/* 地图交互                                                            */
/* ------------------------------------------------------------------ */

function zoomToCluster(cluster) {
  if (!map) return

  const source = map.getSource('pois')
  if (!source?.getClusterExpansionZoom) return

  const expansion = source.getClusterExpansionZoom(cluster.properties.cluster_id)

  Promise.resolve(expansion)
    .then((zoom) => {
      if (!map) return
      map.easeTo({
        center: cluster.geometry.coordinates,
        zoom: Math.min(zoom + 1.1, 16),
        duration: 700
      })
    })
    .catch(() => {})
}

function handleMapClick(event) {
  if (!map?.getLayer('poi-circles')) return

  if (activeMeasureMode === 'line' || activeMeasureMode === 'area') {
    addMeasurePoint(event.lngLat)
    return
  }

  if (!props.showHeatmap && map.getLayer('poi-clusters')) {
    const cluster = map.queryRenderedFeatures(event.point, {
      layers: ['poi-clusters']
    })[0]

    if (cluster) {
      zoomToCluster(cluster)
      hideDistrictTooltip()
      return
    }
  }

  if (!props.showHeatmap) {
    const poi = map.queryRenderedFeatures(event.point, {
      layers: ['poi-circles']
    })[0]

    if (poi) {
      const feature = props.geojson.features.find(
        (item) => item.properties.id === poi.properties.id
      )

      if (feature) {
        hideDistrictTooltip()
        openPopup(feature)
        emit('select', feature.properties)
        return
      }
    }
  }

  if (props.showMetro && map.getLayer('metro-stations')) {
    const station = map.queryRenderedFeatures(event.point, {
      layers: ['metro-stations']
    })[0]

    if (station) {
      openStationPopup(station)
      return
    }
  }

  hideDistrictTooltip()
  closePopup()
  emit('map-click')
}

function handleMouseMove(event) {
  if (!map?.getLayer('poi-circles')) return

  if (activeMeasureMode !== 'none') {
    map.getCanvas().style.cursor = 'crosshair'
    hideDistrictTooltip()
    return
  }

  if (!props.showHeatmap) {
    const cluster = map.queryRenderedFeatures(event.point, {
      layers: ['poi-clusters']
    })

    if (cluster.length) {
      map.getCanvas().style.cursor = 'pointer'
      hideDistrictTooltip()
      return
    }

    const poi = map.queryRenderedFeatures(event.point, {
      layers: ['poi-circles']
    })

    if (poi.length) {
      map.getCanvas().style.cursor = 'pointer'
      hideDistrictTooltip()
      return
    }
  }

  if (props.showMetro && map.getLayer('metro-stations')) {
    const station = map.queryRenderedFeatures(event.point, {
      layers: ['metro-stations']
    })

    if (station.length) {
      map.getCanvas().style.cursor = 'pointer'
      hideDistrictTooltip()
      return
    }
  }

  if (props.showDistricts && map.getLayer('district-fill')) {
    const district = map.queryRenderedFeatures(event.point, {
      layers: ['district-fill']
    })[0]

    if (district) {
      map.getCanvas().style.cursor = 'help'
      showDistrictTooltip(district, event.lngLat)
      return
    }
  }

  map.getCanvas().style.cursor = ''
  hideDistrictTooltip()
}

function handleMouseOut() {
  if (activeMeasureMode === 'none' && map) {
    map.getCanvas().style.cursor = ''
  }
  hideDistrictTooltip()
}

function openPopup(feature) {
  const properties = feature.properties
  const category = CATEGORY_BY_ID[properties.category] ?? {
    name: '未分类',
    color: '#7a7164'
  }

  const infoRows = []

  if (properties.address) {
    infoRows.push(
      `<div class="popup-info-row"><span>地址</span><strong>${escapeHtml(properties.address)}</strong></div>`
    )
  }
  if (properties.open_time) {
    infoRows.push(
      `<div class="popup-info-row"><span>开放</span><strong>${escapeHtml(properties.open_time)}</strong></div>`
    )
  }
  if (properties.tel) {
    infoRows.push(
      `<div class="popup-info-row"><span>电话</span><strong>${escapeHtml(properties.tel)}</strong></div>`
    )
  }

  const kicker = [properties.type_label, properties.district]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' · ')

  closePopup()

  popup = new maplibregl.Popup({
    offset: 16,
    closeButton: true,
    closeOnClick: false,
    maxWidth: '330px',
    className: 'poi-popup'
  })
    .setLngLat(feature.geometry.coordinates)
    .setHTML(
      `
        <div class="popup-category" style="--cat:${category.color}">
          <span class="popup-dot"></span>${escapeHtml(category.name)}
        </div>
        <h3>${escapeHtml(properties.name)}</h3>
        ${kicker ? `<div class="popup-kicker">${kicker}</div>` : ''}
        <p class="popup-desc">${escapeHtml(properties.description)}</p>
        ${infoRows.length ? `<div class="popup-info">${infoRows.join('')}</div>` : ''}
        <div class="popup-meta">
          <span>★ ${escapeHtml(properties.rating)}</span>
          <span>热度 ${escapeHtml(properties.heat)}</span>
        </div>
      `
    )
    .addTo(map)

  currentPopupId = properties.id

  popup.on('close', () => {
    const closedId = currentPopupId
    popup = null
    currentPopupId = ''

    if (closedId && props.selectedId === closedId) {
      emit('map-click')
    }
  })
}

/* ------------------------------------------------------------------ */
/* AI 行程：彩色连线 + 带序号的可点标记                                  */
/* ------------------------------------------------------------------ */

function clearItineraryMarkers() {
  itineraryMarkers.forEach((entry) => entry.marker.remove())
  itineraryMarkers = []
  anchorMarkers.forEach((marker) => marker.remove())
  anchorMarkers = []
  itineraryPopup?.remove()
  itineraryPopup = null
}

/** 进出城连线：第 1 天从起点出发，最后一天回起点，中间从酒店往返。 */
function buildTransferFeatures(days) {
  const anchors = props.anchors
  if (!anchors?.hotel || !Array.isArray(days) || !days.length) return []

  const hotel = anchors.hotel
  const origin = anchors.origin
  const features = []

  days.forEach((day, index) => {
    const items = (day.items ?? []).filter((item) => item?.poi)
    if (!items.length) return

    const first = items[0].poi
    const last = items[items.length - 1].poi
    const isFirst = index === 0
    const isLast = index === days.length - 1

    const hubIn = isFirst && origin ? origin : hotel
    const hubOut =
      isLast && anchors.returnToOrigin !== false && origin ? origin : hotel

    features.push({
      type: 'Feature',
      properties: { kind: 'in', day: day.day },
      geometry: {
        type: 'LineString',
        coordinates: [
          [hubIn.lng, hubIn.lat],
          [first.lng, first.lat]
        ]
      }
    })

    features.push({
      type: 'Feature',
      properties: { kind: 'out', day: day.day },
      geometry: {
        type: 'LineString',
        coordinates: [
          [last.lng, last.lat],
          [hubOut.lng, hubOut.lat]
        ]
      }
    })
  })

  return features
}

function addAnchorMarkers() {
  const anchors = props.anchors
  if (!anchors) return

  ;[
    ['origin', anchors.origin, '✈'],
    ['hotel', anchors.hotel, '⌂']
  ].forEach(([kind, anchor, glyph]) => {
    if (!anchor || !Number.isFinite(anchor.lng)) return

    const element = document.createElement('button')
    element.type = 'button'
    element.className = `anchor-marker anchor-marker--${kind}`
    element.textContent = glyph
    element.title = anchor.name

    const marker = new maplibregl.Marker({ element, anchor: 'center' })
      .setLngLat([anchor.lng, anchor.lat])
      .addTo(map)

    anchorMarkers.push(marker)
  })
}

function syncItinerary(itinerary) {
  if (!map) return

  // 每次重新生成都先清空上一份，避免标记越叠越多
  clearItineraryMarkers()

  const { lines, stops } = itineraryToMapData(itinerary)

  const source = map.getSource('itinerary-lines')
  if (source) source.setData(lines)

  const transfer = map.getSource('itinerary-transfer')
  if (transfer) {
    transfer.setData({
      type: 'FeatureCollection',
      features: buildTransferFeatures(itinerary)
    })
  }

  addAnchorMarkers()

  if (!stops.length) return

  stops.forEach(({ day, color, item }) => {
    const element = document.createElement('button')
    element.type = 'button'
    element.className = 'itinerary-marker'
    element.style.setProperty('--day', color)
    element.textContent = String(item.order ?? '')
    element.title = `${item.poi.name}（第 ${day} 天）`

    // 标记是 DOM 元素，点击不会冒泡到 canvas，但显式挡住更稳
    element.addEventListener('click', (event) => {
      event.stopPropagation()
      openItineraryPopup(day, color, item)
    })

    const marker = new maplibregl.Marker({ element, anchor: 'center' })
      .setLngLat([item.poi.lng, item.poi.lat])
      .addTo(map)

    // 存一份元数据：截图时要在 canvas 上按投影坐标重绘这些数字
    itineraryMarkers.push({ marker, item, day, color })
  })

  fitItinerary(stops)
}

function openItineraryPopup(day, color, item) {
  closePopup()
  itineraryPopup?.remove()

  const rows = []

  if (item.start_time) {
    rows.push(
      `<div class="popup-info-row"><span>到达</span><strong>${escapeHtml(item.start_time)}</strong></div>`
    )
  }

  if (item.duration_min) {
    rows.push(
      `<div class="popup-info-row"><span>游玩</span><strong>${escapeHtml(item.duration_min)} 分钟</strong></div>`
    )
  }

  itineraryPopup = new maplibregl.Popup({
    offset: 18,
    closeButton: true,
    closeOnClick: true,
    maxWidth: '300px',
    className: 'poi-popup itinerary-popup'
  })
    .setLngLat([item.poi.lng, item.poi.lat])
    .setHTML(
      `
        <div class="popup-category" style="--cat:${color}">
          <span class="popup-dot"></span>第 ${day} 天 · 第 ${item.order} 站
        </div>
        <h3>${escapeHtml(item.poi.name)}</h3>
        ${rows.length ? `<div class="popup-info">${rows.join('')}</div>` : ''}
        ${item.reason ? `<p class="popup-desc">${escapeHtml(item.reason)}</p>` : ''}
      `
    )
    .addTo(map)
}

function fitItinerary(stops) {
  if (!map || !stops.length) return

  const bounds = new maplibregl.LngLatBounds()
  stops.forEach(({ item }) => bounds.extend([item.poi.lng, item.poi.lat]))

  // 左侧留出侧栏，右侧留出抽屉，否则行程会被 UI 压住
  const rightPadding = props.drawerOpen && !props.isMobile ? 400 : 90

  map.fitBounds(bounds, {
    padding: props.isMobile
      ? { top: 70, bottom: 70, left: 30, right: 30 }
      : { top: 90, bottom: 90, left: 380, right: rightPadding },
    maxZoom: 14,
    duration: 800
  })
}

/** 抽屉里点某站时调用：把地图飞过去 */
function flyToPoi(lng, lat, zoom = 15) {
  if (!map || !Number.isFinite(lng) || !Number.isFinite(lat)) return
  map.flyTo({ center: [lng, lat], zoom, duration: 900, essential: true })
}

/**
 * 等地图「真正静下来」：相机停稳 + 瓦片加载完。
 * 不等这一步就抓帧，底图就是一片白 —— 这是导出白底最常见的原因。
 */
function waitForMapIdle(timeout = 5000) {
  return new Promise((resolve) => {
    if (!map) return resolve()

    let settled = false
    let timer = null

    const finish = () => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      map.off('idle', finish)
      resolve()
    }

    // 注意：这里必须在 timer 声明「之后」才调用 finish，
    // 否则 const timer 还在暂时性死区，会抛 Cannot access 'timer' before initialization
    if (map.loaded() && !map.isMoving()) {
      finish()
      return
    }

    timer = setTimeout(finish, timeout)
    map.once('idle', finish)
  })
}

/** 强制重绘一帧，并等这一帧真的画完 */
function nextRenderFrame() {
  return new Promise((resolve) => {
    if (!map) return resolve()
    map.once('render', () => resolve())
    map.triggerRepaint()
  })
}

/**
 * 把地图画布导出成 PNG。
 *
 * 不用 html2canvas：它读的是 DOM，而 MapLibre 画在 WebGL canvas 上，
 * 抓出来是空的；直接读 WebGL canvas 才对。
 * DOM 的数字标记不在画布里，所以按投影坐标在 2D 上下文重绘一遍。
 */
async function captureItineraryImage(caption = '') {
  if (!map) return null

  // 1) 等瓦片加载完，否则底图还没画上去
  await waitForMapIdle()
  // 2) 再强制走一帧，保证缓冲区里有当前画面
  await nextRenderFrame()

  const canvas = map.getCanvas()
  const dpr = window.devicePixelRatio || 1
  const out = document.createElement('canvas')
  out.width = canvas.width
  out.height = canvas.height

  const ctx = out.getContext('2d')
  // 先铺一层米色底：万一某块瓦片没加载，也是纸色而不是刺眼的白
  ctx.fillStyle = '#f4ecdf'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(canvas, 0, 0)

  itineraryMarkers.forEach(({ marker, item, color }) => {
    const { lng, lat } = marker.getLngLat()
    const point = map.project([lng, lat])
    const x = point.x * dpr
    const y = point.y * dpr
    const radius = 13 * dpr

    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 2 * dpr
    ctx.strokeStyle = '#fffaf0'
    ctx.stroke()

    ctx.fillStyle = '#ffffff'
    ctx.font = `700 ${12 * dpr}px "PingFang SC", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(item.order ?? ''), x, y)
  })

  // 起终点图标也要画进图里，否则导出的图看不出从哪出发
  anchorMarkers.forEach((marker) => {
    const { lng, lat } = marker.getLngLat()
    const point = map.project([lng, lat])
    const x = point.x * dpr
    const y = point.y * dpr
    const size = 24 * dpr
    const isOrigin = marker
      .getElement()
      .classList.contains('anchor-marker--origin')

    ctx.fillStyle = isOrigin ? '#3f6b5c' : '#7e241f'
    ctx.fillRect(x - size / 2, y - size / 2, size, size)
    ctx.lineWidth = 2 * dpr
    ctx.strokeStyle = '#fffaf0'
    ctx.strokeRect(x - size / 2, y - size / 2, size, size)

    ctx.fillStyle = '#ffffff'
    ctx.font = `700 ${11 * dpr}px "PingFang SC", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(isOrigin ? '起' : '住', x, y)
  })

  if (caption) {
    const barHeight = 56 * dpr
    ctx.fillStyle = 'rgba(33, 29, 23, 0.72)'
    ctx.fillRect(0, out.height - barHeight, out.width, barHeight)

    ctx.fillStyle = '#f4ecdf'
    ctx.font = `600 ${16 * dpr}px "PingFang SC", system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(caption, 20 * dpr, out.height - barHeight / 2)
  }

  try {
    return out.toDataURL('image/png')
  } catch (error) {
    // 瓦片服务没给 CORS 头 → canvas 被污染 → 浏览器禁止导出
    throw new Error('底图瓦片不允许跨域导出，换 OSM 或 CARTO 底图再试')
  }
}

function openStationPopup(feature) {
  const properties = feature.properties
  const lineNames = Array.isArray(properties.lines)
    ? properties.lines.join(' · ')
    : properties.lines
  const lineColor =
    Array.isArray(properties.line_colors) && properties.line_colors.length
      ? properties.line_colors[0]
      : '#4d6b78'

  closePopup()
  emit('map-click')

  nextTick(() => {
    if (!map) return

    popup = new maplibregl.Popup({
      offset: 14,
      closeButton: true,
      closeOnClick: false,
      maxWidth: '260px',
      className: 'poi-popup station-popup'
    })
      .setLngLat(feature.geometry.coordinates)
      .setHTML(
        `
          <div class="popup-category" style="--cat:${lineColor}">
            <span class="popup-dot"></span>西安地铁
          </div>
          <h3>${escapeHtml(properties.name)}</h3>
          <p class="popup-desc">${escapeHtml(lineNames || '地铁车站')}</p>
          <div class="popup-meta">
            <span>${properties.is_transfer ? '换乘站' : '普通站'}</span>
            <span>${escapeHtml(properties.line_count ?? '')} 条线</span>
          </div>
        `
      )
      .addTo(map)

    currentPopupId = ''

    popup.on('close', () => {
      popup = null
      currentPopupId = ''
    })
  })
}

function closePopup() {
  if (!popup) return
  const oldPopup = popup
  popup = null
  currentPopupId = ''
  oldPopup.remove()
}

function showDistrictTooltip(feature, lngLat) {
  const properties = feature.properties
  const tooltipId = properties.adcode ?? properties.name

  if (!districtPopup) {
    districtPopup = new maplibregl.Popup({
      offset: 10,
      closeButton: false,
      closeOnClick: false,
      maxWidth: '240px',
      className: 'district-tooltip'
    }).addTo(map)
  }

  districtPopup.setLngLat(lngLat)

  if (tooltipId !== districtTooltipId) {
    districtTooltipId = tooltipId
    districtPopup.setHTML(
      `<strong>${escapeHtml(properties.name)}</strong><span>包含 ${escapeHtml(properties.poi_count)} 个景点</span>`
    )
  }
}

function hideDistrictTooltip() {
  if (!districtPopup) return
  districtPopup.remove()
  districtPopup = null
  districtTooltipId = ''
}

function focusPoi(feature) {
  if (!map || !feature?.geometry?.coordinates) return

  map.flyTo({
    center: feature.geometry.coordinates,
    zoom: Math.max(map.getZoom(), 13.4),
    duration: 900
  })

  openPopup(feature)
  emit('select', feature.properties)
}

function resetView() {
  if (!map) return
  closePopup()
  hideDistrictTooltip()
  map.flyTo({
    ...INITIAL_VIEW,
    duration: 900
  })
}

/* ------------------------------------------------------------------ */
/* 地名标签：只显示重点点位，按屏幕矩形做避让                         */
/* ------------------------------------------------------------------ */

function rebuildLabels() {
  labelMarkers.forEach(({ marker }) => marker.remove())
  labelMarkers = []

  if (!map || !props.showLabels) return

  const isDark = BASEMAP_BY_ID[props.basemap]?.dark

  props.geojson.features
    .filter(
      (feature) =>
        feature.properties.featured || feature.properties.id === props.selectedId
    )
    .sort((a, b) => {
      const aSelected = a.properties.id === props.selectedId ? 1 : 0
      const bSelected = b.properties.id === props.selectedId ? 1 : 0
      return bSelected - aSelected || b.properties.heat - a.properties.heat
    })
    .forEach((feature) => {
      if (feature.geometry?.type !== 'Point') return

      const element = document.createElement('div')
      element.className = 'poi-label'
      element.textContent = feature.properties.name
      element.dataset.id = feature.properties.id

      if (feature.properties.id === props.selectedId) {
        element.classList.add('is-selected')
      }
      if (isDark) {
        element.classList.add('is-dark')
      }

      const marker = new maplibregl.Marker({
        element,
        anchor: 'left',
        offset: [12, 0]
      })
        .setLngLat(feature.geometry.coordinates)
        .addTo(map)

      labelMarkers.push({ marker, element, feature })
    })

  updateLabelVisibility()
}

function updateLabelVisibility() {
  if (!map) return

  const bounds = map.getBounds()
  const zoom = map.getZoom()
  const placed = []

  labelMarkers.forEach(({ element, feature }) => {
    const [lng, lat] = feature.geometry.coordinates
    const isSelected = feature.properties.id === props.selectedId
    const inView = bounds.contains([lng, lat])
    const point = map.project([lng, lat])
    const width = feature.properties.name.length * 11 + 12
    const rect = {
      left: point.x + 12,
      top: point.y - 10,
      right: point.x + 12 + width,
      bottom: point.y + 10
    }

    const overlaps = placed.some(
      (other) =>
        !(
          rect.right < other.left ||
          rect.left > other.right ||
          rect.bottom < other.top ||
          rect.top > other.bottom
        )
    )

    const show =
      !props.showHeatmap &&
      inView &&
      (isSelected || (zoom >= 12.6 && !overlaps))

    element.style.display = show ? '' : 'none'

    if (show) placed.push(rect)
  })
}

function scheduleLabelUpdate() {
  cancelAnimationFrame(labelFrame)
  labelFrame = requestAnimationFrame(updateLabelVisibility)
}

/* ------------------------------------------------------------------ */
/* 聚合数字标签                                                        */
/* ------------------------------------------------------------------ */

function clearClusterLabels() {
  clusterMarkers.forEach((marker) => marker.remove())
  clusterMarkers = []
}

function scheduleClusterSync(delay = 120) {
  clearTimeout(clusterSyncTimer)
  clusterSyncTimer = setTimeout(syncClusterLabels, delay)
}

function syncClusterLabels() {
  clearClusterLabels()

  if (!map || props.showHeatmap || !map.getLayer('poi-clusters')) return

  let features = map.queryRenderedFeatures({ layers: ['poi-clusters'] })

  // resize / style.load 后的某个瞬间，rendered query 可能暂时为空；
  // 用 source query 兜底，避免聚合圆点已经出现、数字却消失。
  if (!features.length && map.getZoom() <= 12.5) {
    features = map.querySourceFeatures('pois', {
      filter: ['has', 'point_count']
    })
  }

  const seen = new Set()

  features.forEach((feature) => {
    const clusterId = feature.properties.cluster_id
    if (clusterId === undefined || seen.has(clusterId)) return
    seen.add(clusterId)

    const element = document.createElement('div')
    element.className = 'cluster-count'
    element.textContent =
      feature.properties.point_count_abbreviated ??
      String(feature.properties.point_count)

    const marker = new maplibregl.Marker({
      element,
      anchor: 'center'
    })
      .setLngLat(feature.geometry.coordinates)
      .addTo(map)

    clusterMarkers.push(marker)
  })

  // 首次加载时 source 可能还没准备好，短重试几次就够。
  if (
    !clusterMarkers.length &&
    !props.showHeatmap &&
    map.getZoom() <= 12 &&
    clusterSyncRetry < 3
  ) {
    clusterSyncRetry += 1
    scheduleClusterSync(450)
  } else {
    clusterSyncRetry = 0
  }
}

/* ------------------------------------------------------------------ */
/* 选中点的呼吸动画                                                    */
/* ------------------------------------------------------------------ */

function syncPulseMarker() {
  pulseMarker?.remove()
  pulseMarker = null

  if (!map || !props.selectedId || props.showHeatmap) return

  const feature = props.geojson.features.find(
    (item) => item.properties.id === props.selectedId
  )
  if (!feature?.geometry?.coordinates) return

  const element = document.createElement('div')
  element.className = 'poi-pulse'

  pulseMarker = new maplibregl.Marker({ element, anchor: 'center' })
    .setLngLat(feature.geometry.coordinates)
    .addTo(map)
}

/* ------------------------------------------------------------------ */
/* 测距 / 测面积                                                       */
/* ------------------------------------------------------------------ */

function updateMeasureMode(mode) {
  if (!map) return

  const isMeasuring = mode === 'line' || mode === 'area'
  map.getCanvas().style.cursor = isMeasuring ? 'crosshair' : ''

  if (isMeasuring) {
    map.doubleClickZoom.disable()
  } else {
    map.doubleClickZoom.enable()
  }

  if (!isMeasuring) {
    measurePoints = []
    resetMeasureSources()
  }
}

function resetMeasureSources() {
  if (!map) return

  const lineSource = map.getSource('measure-line')
  const pointSource = map.getSource('measure-points')

  if (lineSource) lineSource.setData(emptyFeatureCollection())
  if (pointSource) pointSource.setData(emptyFeatureCollection())

  if (map.getLayer('measure-polygon-fill')) {
    map.setLayoutProperty('measure-polygon-fill', 'visibility', 'none')
  }
}

function updateMeasureSources() {
  if (!map) return

  const lineSource = map.getSource('measure-line')
  const pointSource = map.getSource('measure-points')
  if (!lineSource || !pointSource) return

  let data = emptyFeatureCollection()

  if (activeMeasureMode === 'line') {
    if (measurePoints.length >= 2) {
      data = lineString(measurePoints)
    }
    if (map.getLayer('measure-polygon-fill')) {
      map.setLayoutProperty('measure-polygon-fill', 'visibility', 'none')
    }
  } else if (activeMeasureMode === 'area') {
    if (measurePoints.length >= 3) {
      data = polygon([[...measurePoints, measurePoints[0]]])
    } else if (measurePoints.length === 2) {
      data = lineString(measurePoints)
    }
    if (map.getLayer('measure-polygon-fill')) {
      map.setLayoutProperty('measure-polygon-fill', 'visibility', 'visible')
    }
  }

  lineSource.setData(data)
  pointSource.setData(
    featureCollection(measurePoints.map((coordinate) => point(coordinate)))
  )
}

function measureValues() {
  let km = 0
  let areaKm2 = 0

  if (activeMeasureMode === 'line' && measurePoints.length >= 2) {
    km = length(lineString(measurePoints), { units: 'kilometers' })
  }

  if (activeMeasureMode === 'area' && measurePoints.length >= 3) {
    areaKm2 = area(polygon([[...measurePoints, measurePoints[0]]])) / 1_000_000
  }

  return {
    points: measurePoints.length,
    km,
    area: areaKm2
  }
}

function addMeasurePoint(lngLat) {
  measurePoints.push([lngLat.lng, lngLat.lat])
  updateMeasureSources()
  emit('measure-change', measureValues())
}

function startMeasure(mode) {
  if (!map) return

  activeMeasureMode = mode
  closePopup()
  hideDistrictTooltip()
  measurePoints = []
  resetMeasureSources()
  map.getCanvas().style.cursor = 'crosshair'
  map.doubleClickZoom.disable()

  emit('measure-change', { points: 0, km: 0, area: 0 })
}

function undoMeasurePoint() {
  if (!measurePoints.length) return

  measurePoints.pop()
  updateMeasureSources()
  emit('measure-change', measureValues())
}

function clearMeasure() {
  measurePoints = []
  activeMeasureMode = 'none'
  resetMeasureSources()

  if (map) {
    map.getCanvas().style.cursor = ''
    map.doubleClickZoom.enable()
  }

  emit('measure-change', { points: 0, km: 0, area: 0 })
}

/* ------------------------------------------------------------------ */
/* 定位与导入                                                          */
/* ------------------------------------------------------------------ */

function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('当前浏览器不支持定位'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { longitude, latitude, accuracy } = position.coords

        if (userMarker) userMarker.remove()

        const element = document.createElement('div')
        element.className = 'user-dot'
        element.title = '我的位置'

        userMarker = new maplibregl.Marker({ element })
          .setLngLat([longitude, latitude])
          .addTo(map)

        map.flyTo({
          center: [longitude, latitude],
          zoom: 14,
          duration: 1200
        })

        const radiusInKm = Math.max(accuracy / 1000, 0.02)
        const circlePolygon = circle([longitude, latitude], radiusInKm, {
          steps: 64,
          units: 'kilometers'
        })

        if (map.getSource('location-source')) {
          map.getSource('location-source').setData(circlePolygon)
        } else {
          map.addSource('location-source', {
            type: 'geojson',
            data: circlePolygon
          })
        }

        if (!map.getLayer('location-layer')) {
          map.addLayer(
            {
              id: 'location-layer',
              type: 'fill',
              source: 'location-source',
              paint: {
                'fill-color': '#4d6b78',
                'fill-opacity': 0.16,
                'fill-outline-color': '#4d6b78'
              }
            },
            'poi-circles'
          )
        }

        resolve({ accuracy })
      },
      (error) => {
        const message =
          error.code === 1
            ? '定位权限被拒绝，请在浏览器地址栏允许定位'
            : error.code === 2
              ? '暂时无法获取位置，请检查网络或系统定位服务'
              : '定位超时，请重试'
        reject(new Error(message))
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000
      }
    )
  })
}

function fitImported() {
  if (!map || !props.importedGeojson?.features?.length) return

  const bounds = boundsOf(props.importedGeojson)
  if (!bounds) return

  map.fitBounds(bounds, {
    padding: { top: 90, right: 90, bottom: 90, left: 90 },
    maxZoom: 15,
    duration: 1000
  })
}

/* ------------------------------------------------------------------ */
/* 错误处理                                                            */
/* ------------------------------------------------------------------ */

function handleMapError(event) {
  const sourceId = event?.sourceId

  if (!basemapSourceIds.has(sourceId) || tileErrorEmitted) return

  tileErrorCount += 1
  clearTimeout(tileErrorTimer)
  tileErrorTimer = setTimeout(() => {
    tileErrorCount = 0
  }, 8000)

  if (tileErrorCount >= 8) {
    tileErrorEmitted = true
    emit('tile-error')
  }
}

/* ------------------------------------------------------------------ */
/* props 变化同步到地图                                                */
/* ------------------------------------------------------------------ */

watch(
  () => props.geojson,
  (data) => {
    if (!map?.getSource('pois')) return
    map.getSource('pois').setData(data)
    map.getSource('poi-heat-source')?.setData(data)
    rebuildLabels()
    syncPulseMarker()
    clusterSyncRetry = 0
    scheduleClusterSync(250)
  }
)

watch(
  () => props.selectedId,
  (id) => {
    syncSelectedFilter()
    rebuildLabels()
    syncPulseMarker()
    if (!id) closePopup()
  }
)

watch(
  () => props.showLabels,
  () => rebuildLabels()
)

watch(
  () => props.showHeatmap,
  (visible) => {
    if (!map) return

    const pointVisibility = visible ? 'none' : 'visible'

    if (map.getLayer('poi-heat')) {
      map.setLayoutProperty('poi-heat', 'visibility', visible ? 'visible' : 'none')
    }

    ;['poi-clusters', 'poi-halo', 'poi-circles', 'poi-selected'].forEach(
      (layerId) => {
        if (map.getLayer(layerId)) {
          map.setLayoutProperty(layerId, 'visibility', pointVisibility)
        }
      }
    )

    rebuildLabels()
    syncClusterLabels()
    syncPulseMarker()
    clusterSyncRetry = 0
  }
)

watch(
  () => props.showMetro,
  (visible) => {
    if (!map) return
    const visibility = visible ? 'visible' : 'none'
    if (map.getLayer('metro-lines')) {
      map.setLayoutProperty('metro-lines', 'visibility', visibility)
    }
    if (map.getLayer('metro-stations')) {
      map.setLayoutProperty('metro-stations', 'visibility', visibility)
    }
  }
)

watch(
  () => props.showDistricts,
  (visible) => {
    if (!map) return
    const visibility = visible ? 'visible' : 'none'
    if (map.getLayer('district-fill')) {
      map.setLayoutProperty('district-fill', 'visibility', visibility)
    }
    if (map.getLayer('district-line')) {
      map.setLayoutProperty('district-line', 'visibility', visibility)
    }
    if (!visible) hideDistrictTooltip()
  }
)

watch(
  () => props.isMobile,
  (isMobile) => {
    if (!map?.getLayer('poi-clusters')) return
    map.setPaintProperty(
      'poi-clusters',
      'circle-radius',
      clusterRadiusExpression(isMobile)
    )
    scheduleClusterSync()
  }
)

watch(
  () => props.basemap,
  (id) => {
    tileErrorCount = 0
    clearTimeout(tileErrorTimer)
    tileErrorEmitted = false
    updateBasemap(id)
  }
)

watch(
  () => props.measureMode,
  (mode) => {
    activeMeasureMode = mode === 'line' || mode === 'area' ? mode : 'none'
    updateMeasureMode(mode)
  }
)

watch(
  () => props.importedGeojson,
  (data) => {
    if (!map?.getSource('imported')) return
    map.getSource('imported').setData(data ?? emptyFeatureCollection())
    if (data?.features?.length) fitImported()
  }
)

watch(
  () => props.metroGeojson,
  (data) => {
    if (!map?.getSource('metro')) return
    map.getSource('metro').setData(data ?? emptyFeatureCollection())
  }
)

watch(
  () => props.districtGeojson,
  (data) => {
    if (!map?.getSource('districts')) return
    map.getSource('districts').setData(data ?? emptyFeatureCollection())
    if (props.showDistricts) hideDistrictTooltip()
  }
)

watch(
  () => props.itinerary,
  (itinerary) => syncItinerary(itinerary)
)

watch(
  () => props.anchors,
  () => syncItinerary(props.itinerary),
  { deep: true }
)

defineExpose({
  focusPoi,
  resetView,
  startMeasure,
  clearMeasure,
  locate,
  fitImported,
  undoMeasurePoint,
  flyToPoi,
  captureItineraryImage
})
</script>

<template>
  <div ref="container" class="map-container"></div>
</template>

<style scoped>
.map-container {
  position: absolute;
  inset: 0;
}
</style>
