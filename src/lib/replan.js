/**
 * 行程的空间合理性检查 + 本地重排兜底。
 *
 * 距离用 @turf/length 量（已在依赖里），不额外装 @turf/distance。
 * 一格两点连成 LineString 再量长度，结果单位是公里。
 */

import length from '@turf/length'
import { lineString } from '@turf/helpers'

/** 相邻两站超过这个距离，一天基本跑不动 */
export const MAX_SEGMENT_KM = 30
/** 一天总路程上限 */
export const MAX_DAY_KM = 80

const DURATION_BY_CATEGORY = {
  history: 120,
  museum: 120,
  religion: 90,
  nature: 150,
  park: 90,
  mall: 90,
  street: 90,
  culture: 90,
  fun: 120,
  transport: 30
}

export function durationFor(category) {
  return DURATION_BY_CATEGORY[category] ?? 90
}

export function segmentKm(from, to) {
  if (!from || !to) return 0

  const [lng1, lat1] = from
  const [lng2, lat2] = to

  return length(lineString([[lng1, lat1], [lng2, lat2]]), {
    units: 'kilometers'
  })
}

/**
 * 返回给人看的警告文案，前端直接丢进黄色提示框。
 */
export function analyzeItinerary(days) {
  const warnings = []

  ;(days ?? []).forEach((day) => {
    const items = day.items ?? []
    let total = 0

    for (let i = 1; i < items.length; i += 1) {
      const prev = items[i - 1].poi
      const current = items[i].poi
      const km = segmentKm(
        [prev.lng, prev.lat],
        [current.lng, current.lat]
      )
      total += km

      if (km > MAX_SEGMENT_KM) {
        warnings.push(
          `第 ${day.day} 天：「${prev.name}」到「${current.name}」相距 ${km.toFixed(0)} km，建议删掉一个或调整顺序`
        )
      }
    }

    if (total > MAX_DAY_KM) {
      warnings.push(
        `第 ${day.day} 天总路程约 ${total.toFixed(0)} km，一天跑不完，建议拆成两天`
      )
    }

    // 排到太晚也是一种“不合理”：最后一站 20:00 之后才结束
    const last = items[items.length - 1]
    if (last?.start_time && last?.duration_min) {
      const [hour, minute] = last.start_time.split(':').map(Number)
      const endMinutes = hour * 60 + minute + Number(last.duration_min)

      if (Number.isFinite(endMinutes) && endMinutes > 20 * 60) {
        warnings.push(
          `第 ${day.day} 天要到 ${minutesToClock(endMinutes)} 才结束，行程排得过满`
        )
      }
    }
  })

  return warnings
}

function minutesToClock(minutes) {
  const hour = Math.floor(minutes / 60) % 24
  const minute = minutes % 60
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/** 一天里出现次数最多的区县，用来给这一天起标题 */
function dominantDistrict(group) {
  const counts = {}
  group.forEach((item) => {
    const district = item.poi?.district
    if (district) counts[district] = (counts[district] ?? 0) + 1
  })

  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1])
  return ranked[0]?.[0]
}

/**
 * 不依赖后端的重排：按热度选锚点 → 同区县抱团 → 重新分配时间。
 * 只在 /itinerary/replan 不可用时兜底，逻辑刻意保持简单可预测。
 */
export function replanLocally(days, { dayCount } = {}) {
  const items = (days ?? []).flatMap((day) => day.items ?? [])
  if (!items.length) return []

  const targetDays = Math.max(1, dayCount ?? days?.length ?? 1)
  const perDay = Math.max(1, Math.ceil(items.length / targetDays))

  const pool = [...items]
  const groups = []

  while (pool.length && groups.length < targetDays) {
    pool.sort((a, b) => (b.poi.heat ?? 0) - (a.poi.heat ?? 0))

    const anchor = pool.shift()
    const neighbours = pool
      .filter((item) => item.poi.district === anchor.poi.district)
      .slice(0, perDay - 1)

    neighbours.forEach((item) => {
      const index = pool.indexOf(item)
      if (index >= 0) pool.splice(index, 1)
    })

    groups.push([anchor, ...neighbours])
  }

  if (pool.length && groups.length) {
    groups[groups.length - 1].push(...pool)
  }

  return groups.map((group, dayIndex) => {
    // 09:00 出发，每站之间留 30 分钟路上时间
    let cursor = 9 * 60
    const ordered = [...group].sort(
      (a, b) => (b.poi.heat ?? 0) - (a.poi.heat ?? 0)
    )

    const district = dominantDistrict(group)

    return {
      day: dayIndex + 1,
      title: district ? `${district}一日` : undefined,
      items: ordered.map((item, index) => {
        const duration = durationFor(item.poi.category)
        const startTime = minutesToClock(cursor)
        cursor += duration + 30

        return {
          ...item,
          order: index + 1,
          start_time: startTime,
          duration_min: duration
        }
      })
    }
  })
}
