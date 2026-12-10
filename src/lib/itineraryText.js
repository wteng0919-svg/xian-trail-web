/**
 * 行程的「可复制文本」与统计。
 * 纯函数，不依赖 Vue / DOM，方便在控制台里单独试。
 */

export function totalStops(days) {
  return (days ?? []).reduce((sum, day) => sum + (day.items?.length ?? 0), 0)
}

export function totalDurationMinutes(days) {
  return (days ?? []).reduce(
    (sum, day) =>
      sum +
      (day.items ?? []).reduce(
        (daySum, item) => daySum + (Number(item.duration_min) || 0),
        0
      ),
    0
  )
}

export function formatDuration(minutes) {
  const m = Number(minutes)
  if (!Number.isFinite(m) || m <= 0) return ''
  if (m < 60) return `${m} 分钟`
  const hours = m / 60
  return Number.isInteger(hours) ? `${hours} 小时` : `${hours.toFixed(1)} 小时`
}

/**
 * 生成 Markdown 文本，直接粘到小红书 / 公众号 / Notion 都能用。
 */
export function itineraryToMarkdown(result, { title = '寻迹长安' } = {}) {
  const days = result?.itinerary ?? []
  if (!days.length) return ''

  const lines = []
  lines.push(`# ${title} · ${days.length} 天行程`)
  lines.push('')

  if (result?.summary) {
    lines.push(`> ${result.summary}`)
    lines.push('')
  }

  if (result?.source === 'fallback') {
    lines.push('_（本次由规则算法生成，AI 暂时不可用）_')
    lines.push('')
  }

  days.forEach((day) => {
    lines.push(`## 第 ${day.day} 天${day.title ? ` · ${day.title}` : ''}`)
    lines.push('')

    ;(day.items ?? []).forEach((item) => {
      const time = item.start_time ? `\`${item.start_time}\` ` : ''
      const duration = item.duration_min
        ? `（${formatDuration(item.duration_min)}）`
        : ''
      const reason = item.reason ? ` — ${item.reason}` : ''
      lines.push(`- ${time}**${item.poi.name}**${duration}${reason}`)
    })

    lines.push('')
  })

  const minutes = totalDurationMinutes(days)
  lines.push('---')
  lines.push(
    `共 ${totalStops(days)} 站${minutes ? `，预计 ${formatDuration(minutes)}` : ''}`
  )
  lines.push('')
  lines.push('由「寻迹长安」生成 · 西安沉浸式旅游地图')

  return lines.join('\n')
}
