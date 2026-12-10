/**
 * 后端 ↔ 前端的形状适配层。
 *
 * 后端 properties.id 是数据库整数主键；
 * 前端全部组件（App / Sidebar / MapView）认的是高德字符串 ID。
 *
 * 在这里一次性对齐，就不用去改 500 行组件。
 */

export function adaptFeature(feature) {
  const p = feature.properties || {}

  return {
    type: 'Feature',
    // MapLibre 用顶层 id 做 feature-state，也统一成字符串
    id: p.source_id,
    geometry: feature.geometry,   // 后端已经是标准 GeoJSON，原样透传
    properties: {
      ...p,
      id: p.source_id,            // ← 关键：把前端认的 id 还原成字符串
      poiId: p.id                 // 数据库主键另存一份，详情接口用它
    }
  }
}

export function adaptCollection(collection) {
  return {
    type: 'FeatureCollection',
    features: (collection.features || []).map(adaptFeature),
    total: collection.total ?? 0
  }
}