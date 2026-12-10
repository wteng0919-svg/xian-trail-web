import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { point } from '@turf/helpers'

/**
 * 用 Turf 做一次简单的空间连接（Spatial Join）：
 * 对每个区县面，数出当前筛选结果里落在它内部的 POI 数量。
 *
 * 13 个区县 × 306 个点 ≈ 4000 次 point-in-polygon，
 * 对浏览器来说很轻，筛选时实时重算即可。
 */
export function withPoiCounts(districtGeojson, features) {
  if (!districtGeojson?.features) {
    return { type: 'FeatureCollection', features: [] }
  }

  const points = features
    .filter((feature) => feature.geometry?.type === 'Point')
    .map((feature) => point(feature.geometry.coordinates))

  return {
    ...districtGeojson,
    features: districtGeojson.features.map((district) => {
      const poiCount = points.reduce(
        (count, poi) =>
          count + (booleanPointInPolygon(poi, district) ? 1 : 0),
        0
      )

      return {
        ...district,
        properties: {
          ...district.properties,
          poi_count: poiCount
        }
      }
    })
  }
}
