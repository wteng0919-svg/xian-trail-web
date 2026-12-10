/**
 * 底图配置。
 *
 * 免费 / 无需 Key：
 * - OpenFreeMap：Positron、Liberty、Dark 矢量样式
 * - OSM / Esri / Google：栅格
 *
 * 需要 Key：
 * - CARTO Voyager：使用用户提供的公开栅格 Key
 *
 * 这些底图都是 WGS84 / Web Mercator，与项目里的西安 POI 坐标系一致。
 *
 * 注意：高德、腾讯、百度的底图使用 GCJ-02 / BD-09，
 * 直接叠加本项目 WGS84 点位会产生几百米偏移，所以没有放进来。
 * GeoQ 同样是 GCJ-02，暂不作为默认底图，避免“点位整体偏移”的假象。
 */

const CARTO_KEY =
  import.meta.env.VITE_CARTO_KEY ||
  'cb1_5ja0_1_a5e5dbdbaf4ae65c96a764e6'

export const BASEMAPS = [
  {
    id: 'openfreemap-positron',
    label: 'OFM 浅色',
    styleUrl: 'https://tiles.openfreemap.org/styles/positron',
    dark: false
  },
  {
    id: 'openfreemap-liberty',
    label: 'OFM Liberty',
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    dark: false
  },
  {
    id: 'openfreemap-dark',
    label: 'OFM 暗色',
    styleUrl: 'https://tiles.openfreemap.org/styles/dark',
    dark: true
  },
  {
    id: 'carto-voyager',
    label: 'CARTO Voyager',
    layerId: 'basemap-carto-voyager',
    sourceId: 'carto-voyager',
    dark: false
  },
  {
    id: 'osm',
    label: 'OSM 街道',
    layerId: 'basemap-osm',
    sourceId: 'osm',
    dark: false
  },
  {
    id: 'esri-street',
    label: 'Esri 街道',
    layerId: 'basemap-esri-street',
    sourceId: 'esri-street',
    dark: false
  },
  {
    id: 'esri-topo',
    label: 'Esri 地形',
    layerId: 'basemap-esri-topo',
    sourceId: 'esri-topo',
    dark: false
  },
  {
    id: 'google-street',
    label: 'Google 街道',
    layerId: 'basemap-google-street',
    sourceId: 'google-street',
    dark: false
  },
  {
    id: 'google-satellite',
    label: 'Google 卫星',
    layerId: 'basemap-google-satellite',
    sourceId: 'google-satellite',
    dark: true,
    satellite: true
  },
  {
    id: 'arcgis-satellite',
    label: 'ArcGIS 卫星',
    layerId: 'basemap-arcgis',
    sourceId: 'arcgis',
    dark: true,
    satellite: true
  },
  {
    id: 'blank',
    label: '空白底图',
    layerId: null,
    sourceId: null,
    dark: false
  }
]

export const BASEMAP_BY_ID = Object.fromEntries(
  BASEMAPS.map((basemap) => [basemap.id, basemap])
)

const lightRaster = {
  'raster-saturation': -0.32,
  'raster-contrast': -0.08
}

const osmRaster = {
  'raster-saturation': -0.52,
  'raster-contrast': -0.08
}

const satelliteRaster = {
  'raster-saturation': -0.38,
  'raster-contrast': -0.04
}

export function createMapStyle() {
  return {
    version: 8,
    sources: {
      'carto-voyager': {
        type: 'raster',
        tiles: [
          `https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=${CARTO_KEY}`
        ],
        tileSize: 256,
        maxzoom: 20,
        attribution: '© CARTO · © OpenStreetMap contributors'
      },
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors'
      },
      'esri-street': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© Esri'
      },
      'esri-topo': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© Esri'
      },
      'google-street': {
        type: 'raster',
        tiles: ['https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}'],
        tileSize: 256,
        maxzoom: 20,
        attribution: '© Google'
      },
      'google-satellite': {
        type: 'raster',
        tiles: ['https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}'],
        tileSize: 256,
        maxzoom: 20,
        attribution: '© Google'
      },
      arcgis: {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© Esri'
      }
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': '#f2ede4'
        }
      },
      {
        id: 'basemap-carto-voyager',
        type: 'raster',
        source: 'carto-voyager',
        layout: { visibility: 'none' },
        paint: lightRaster
      },
      {
        id: 'basemap-osm',
        type: 'raster',
        source: 'osm',
        layout: { visibility: 'none' },
        paint: osmRaster
      },
      {
        id: 'basemap-esri-street',
        type: 'raster',
        source: 'esri-street',
        layout: { visibility: 'none' },
        paint: lightRaster
      },
      {
        id: 'basemap-esri-topo',
        type: 'raster',
        source: 'esri-topo',
        layout: { visibility: 'none' },
        paint: lightRaster
      },
      {
        id: 'basemap-google-street',
        type: 'raster',
        source: 'google-street',
        layout: { visibility: 'none' },
        paint: lightRaster
      },
      {
        id: 'basemap-google-satellite',
        type: 'raster',
        source: 'google-satellite',
        layout: { visibility: 'none' },
        paint: satelliteRaster
      },
      {
        id: 'basemap-arcgis',
        type: 'raster',
        source: 'arcgis',
        layout: { visibility: 'none' },
        paint: satelliteRaster
      }
    ]
  }
}
