/**
 * 一个很小的 GeoJSON 工具集。
 * 不依赖第三方库，方便看清“边界计算”和“HTML 转义”到底在做什么。
 */

/** 递归遍历任意深度的坐标数组。 */
function eachCoordinate(coordinates, visit) {
  if (!Array.isArray(coordinates)) return

  if (typeof coordinates[0] === 'number') {
    visit(coordinates)
    return
  }

  coordinates.forEach((child) => eachCoordinate(child, visit))
}

function eachGeometry(geometry, visit) {
  if (!geometry) return

  if (geometry.type === 'GeometryCollection') {
    geometry.geometries.forEach((child) => eachGeometry(child, visit))
    return
  }

  eachCoordinate(geometry.coordinates, visit)
}

/**
 * 计算 GeoJSON 的经纬度包围盒。
 * 返回 [[minLng, minLat], [maxLng, maxLat]]，没有有效坐标时返回 null。
 */
export function boundsOf(geojson) {
  let minLng = Infinity
  let minLat = Infinity
  let maxLng = -Infinity
  let maxLat = -Infinity

  const record = ([lng, lat]) => {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return
    minLng = Math.min(minLng, lng)
    minLat = Math.min(minLat, lat)
    maxLng = Math.max(maxLng, lng)
    maxLat = Math.max(maxLat, lat)
  }

  if (geojson?.type === 'FeatureCollection') {
    geojson.features.forEach((feature) => eachGeometry(feature.geometry, record))
  } else if (geojson?.type === 'Feature') {
    eachGeometry(geojson.geometry, record)
  } else if (geojson?.type) {
    eachGeometry(geojson, record)
  }

  if (!Number.isFinite(minLng)) return null
  return [
    [minLng, minLat],
    [maxLng, maxLat]
  ]
}

/** 防止把用户数据直接拼进 Popup 的 HTML 里。 */
export function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[character]
  )
}

/** 生成一个空 FeatureCollection，作为图层初始数据。 */
export function emptyFeatureCollection() {
  return { type: 'FeatureCollection', features: [] }
}
