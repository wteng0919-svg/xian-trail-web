/**
 * 行程数据 → 地图要素。
 *
 * 纯函数，不碰 map 实例：输入后端返回的 itinerary 数组，
 * 输出「每天的连线」和「按顺序排好的站点」，方便单独调试。
 */

/** 第 1 天蓝、第 2 天橙，后面按序取色（后端限制 1-7 天）。 */
export const DAY_COLORS = [
  '#2b6cb0',
  '#c2701c',
  '#3f6b5c',
  '#9d2f28',
  '#6b46c1',
  '#0e7490',
  '#8a5a2b'
]

export function dayColor(day) {
  return DAY_COLORS[(Number(day) - 1) % DAY_COLORS.length] ?? DAY_COLORS[0]
}

function isValidCoord(coord) {
  return (
    Array.isArray(coord) &&
    Number.isFinite(coord[0]) &&
    Number.isFinite(coord[1])
  )
}

/**
 * Catmull-Rom 插值，把折线点列加密。
 * 不引 @turf/bezier-spline：省一个依赖，而且这段算法只有十几行。
 */
export function smoothCoords(coords, segments = 12) {
  if (!Array.isArray(coords) || coords.length < 3) return coords

  const out = []
  const last = coords.length - 1

  for (let i = 0; i < last; i++) {
    const p0 = coords[Math.max(0, i - 1)]
    const p1 = coords[i]
    const p2 = coords[i + 1]
    const p3 = coords[Math.min(last, i + 2)]

    for (let s = 0; s < segments; s++) {
      out.push(interpolate(p0, p1, p2, p3, s / segments))
    }
  }

  out.push(coords[last])
  return out
}

function interpolate(p0, p1, p2, p3, t) {
  const t2 = t * t
  const t3 = t2 * t
  const axis = (a, b, c, d) =>
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3)

  return [
    axis(p0[0], p1[0], p2[0], p3[0]),
    axis(p0[1], p1[1], p2[1], p3[1])
  ]
}

/**
 * 把 itinerary 拆成地图能直接吃的两份数据。
 *
 * @returns {{ lines: object, stops: Array<{day:number,color:string,item:object}> }}
 */
export function itineraryToMapData(itinerary) {
  const lines = { type: 'FeatureCollection', features: [] }
  const stops = []

  if (!Array.isArray(itinerary)) return { lines, stops }

  itinerary.forEach((day) => {
    const items = Array.isArray(day.items) ? day.items : []
    const color = dayColor(day.day)

    const coords = items
      .map((item) => (item?.poi ? [item.poi.lng, item.poi.lat] : null))
      .filter(isValidCoord)

    if (coords.length >= 2) {
      lines.features.push({
        type: 'Feature',
        properties: { day: day.day, color },
        geometry: { type: 'LineString', coordinates: smoothCoords(coords) }
      })
    }

    items.forEach((item) => {
      if (!item?.poi) return
      if (!isValidCoord([item.poi.lng, item.poi.lat])) return
      stops.push({ day: day.day, color, item })
    })
  })

  return { lines, stops }
}
