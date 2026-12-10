<script setup>
import { computed } from 'vue'
import ItineraryPanel from './ItineraryPanel.vue'
import { CATEGORY_BY_ID, categoryColor } from '../lib/categories'

const props = defineProps({
  search: { type: String, default: '' },
  categories: { type: Array, required: true },
  counts: { type: Object, required: true },
  activeCategories: { type: Object, required: true },
  results: { type: Array, required: true },
  selectedId: { type: String, default: '' },
  showLabels: { type: Boolean, default: true },
  showHeatmap: { type: Boolean, default: false },
  showMetro: { type: Boolean, default: false },
  showDistricts: { type: Boolean, default: false },
  districtCoverage: { type: Number, default: 0 },
  importedName: { type: String, default: '' },
  total: { type: Number, default: 0 },
  minRating: { type: Number, default: 0 },
  sortBy: { type: String, default: 'heat' },
  itineraryLoading: { type: Boolean, default: false },
  itineraryError: { type: String, default: '' }
})

defineEmits([
  'update:search',
  'toggle-category',
  'select-all',
  'clear-all',
  'select-poi',
  'toggle-labels',
  'toggle-heatmap',
  'toggle-metro',
  'toggle-districts',
  'import-file',
  'clear-import',
  'close',
  'update:min-rating',
  'update:sort-by',
  'generate-itinerary',
  'add-poi'
])

function categoryLabel(id) {
  return CATEGORY_BY_ID[id]?.name ?? '未分类'
}

const chartCategories = computed(() => {
  const counts = {}

  props.results.forEach((feature) => {
    const category = feature.properties.category
    counts[category] = (counts[category] ?? 0) + 1
  })

  return props.categories.map((category) => ({
    ...category,
    count: counts[category.id] ?? 0
  }))
})

const donutGradient = computed(() => {
  const total = props.results.length
  if (!total) return 'conic-gradient(#e2d6c2 0 100%)'

  let cursor = 0
  const stops = []

  chartCategories.value.forEach((category) => {
    if (!category.count) return
    const start = (cursor / total) * 100
    cursor += category.count
    const end = (cursor / total) * 100
    stops.push(`${category.color} ${start}% ${end}%`)
  })

  return `conic-gradient(${stops.join(', ')})`
})
</script>

<template>
  <aside class="sidebar">
    <header class="brand">
      <div class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 48 48" role="presentation">
          <rect x="1.5" y="1.5" width="45" height="45" rx="7" fill="#9d2f28" stroke="#d6b77a" stroke-width="1" />
          <text x="24" y="18.5" text-anchor="middle" font-family="Songti SC, STSong, SimSun, serif" font-size="13.5" fill="#f6ecda">長</text>
          <text x="24" y="32" text-anchor="middle" font-family="Songti SC, STSong, SimSun, serif" font-size="13.5" fill="#f6ecda">安</text>
          <path d="M11 37.5h26" stroke="#d6b77a" stroke-width="1" opacity=".7" />
          <path d="M14 37.5v-3h3v3M21 37.5v-3h6v3M30 37.5v-3h3v3" fill="#f6ecda" opacity=".92" />
        </svg>
      </div>
      <div class="brand-text">
        <h1>寻迹长安</h1>
        <p>西安沉浸式旅游地图</p>
        <span class="brand-en">XI'AN IMMERSIVE TOURIST MAP</span>
      </div>
      <button class="icon-button sidebar-close" type="button" aria-label="关闭侧栏" @click="$emit('close')">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
        </svg>
      </button>
    </header>

    <div class="sidebar-scroll">
      <ItineraryPanel
        :categories="categories"
        :loading="itineraryLoading"
        :error="itineraryError"
        @generate="$emit('generate-itinerary', $event)"
      />

      <section class="dashboard-panel">
        <div class="dashboard-head">
          <h2>数据看板</h2>
          <span>当前筛选</span>
        </div>

        <div class="kpi-row">
          <div class="kpi">
            <strong>{{ results.length }}</strong>
            <span>景点总数</span>
          </div>
          <div class="kpi">
            <strong>{{ districtCoverage }}</strong>
            <span>覆盖区县</span>
          </div>
        </div>

        <div class="dashboard-chart">
          <div class="donut" :style="{ background: donutGradient }">
            <div class="donut-center">
              <strong>{{ results.length }}</strong>
              <span>处</span>
            </div>
          </div>
          <div class="chart-legend">
            <div
              v-for="category in chartCategories"
              :key="category.id"
              class="chart-legend-item"
            >
              <i :style="{ background: category.color }" aria-hidden="true"></i>
              <span>{{ category.name }}</span>
              <b>{{ category.count }}</b>
            </div>
          </div>
        </div>
      </section>

      <section class="panel search-panel">
        <label class="search-box">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input
            :value="search"
            type="search"
            placeholder="搜索景点、街区、区县…"
            aria-label="搜索地点"
            @input="$emit('update:search', $event.target.value)"
          />
          <button
            v-if="search"
            class="search-clear"
            type="button"
            aria-label="清空搜索"
            @click="$emit('update:search', '')"
          >
            ×
          </button>
        </label>
      </section>

      <section class="panel">
        <div class="section-head">
          <h2>十类长安</h2>
          <div class="section-actions">
            <button type="button" @click="$emit('select-all')">全选</button>
            <span aria-hidden="true">/</span>
            <button type="button" @click="$emit('clear-all')">清空</button>
          </div>
        </div>

        <div class="chips category-grid">
          <button
            v-for="category in categories"
            :key="category.id"
            class="chip"
            :class="{ active: activeCategories.has(category.id) }"
            :style="{ '--cat': category.color }"
            type="button"
            @click="$emit('toggle-category', category.id)"
          >
            <span class="chip-dot" aria-hidden="true"></span>
            <span class="chip-name">{{ category.name }}</span>
            <span class="chip-count">{{ counts[category.id] ?? 0 }}</span>
          </button>
        </div>

        <div class="filter-row">
          <span>最低评分</span>
          <select
            :value="minRating"
            @change="$emit('update:min-rating', Number($event.target.value))"
          >
            <option :value="0">不限</option>
            <option :value="4">4.0 分以上</option>
            <option :value="4.5">4.5 分以上</option>
            <option :value="4.8">4.8 分以上</option>
          </select>
        </div>

        <div class="switches">
          <button class="switch-row" type="button" @click="$emit('toggle-labels')">
            <span>
              <strong>地名标签</strong>
              <small>放大后显示 20 个重点地名</small>
            </span>
            <span class="switch" :class="{ on: showLabels }" aria-hidden="true"></span>
          </button>
          <button class="switch-row" type="button" @click="$emit('toggle-heatmap')">
            <span>
              <strong>热度图层</strong>
              <small>观察点位聚集与热度</small>
            </span>
            <span class="switch" :class="{ on: showHeatmap }" aria-hidden="true"></span>
          </button>
          <button class="switch-row" type="button" @click="$emit('toggle-metro')">
            <span>
              <strong>地铁线网</strong>
              <small>13 条线 · 247 座车站</small>
            </span>
            <span class="switch" :class="{ on: showMetro }" aria-hidden="true"></span>
          </button>
          <button class="switch-row" type="button" @click="$emit('toggle-districts')">
            <span>
              <strong>区县分级</strong>
              <small>按 POI 数量填色，悬浮看统计</small>
            </span>
            <span class="switch" :class="{ on: showDistricts }" aria-hidden="true"></span>
          </button>
        </div>
      </section>

      <section class="panel results-panel">
        <div class="section-head">
          <h2>地点 <span class="result-count">{{ results.length }}</span></h2>
          <select
            class="sort-select"
            :value="sortBy"
            aria-label="排序方式"
            @change="$emit('update:sort-by', $event.target.value)"
          >
            <option value="heat">按热度</option>
            <option value="rating">按评分</option>
          </select>
        </div>

        <div v-if="results.length" class="results">
          <div
            v-for="feature in results"
            :key="feature.properties.id"
            class="result-shell"
          >
            <button
              class="result"
              :class="{ selected: feature.properties.id === selectedId }"
              type="button"
              @click="$emit('select-poi', feature)"
            >
              <span class="result-bar" :style="{ background: categoryColor(feature.properties.category) }" aria-hidden="true"></span>
              <span class="result-main">
                <strong>{{ feature.properties.name }}</strong>
                <small>{{ feature.properties.district }} · {{ feature.properties.type_label || categoryLabel(feature.properties.category) }}</small>
              </span>
              <span class="result-rating">★ {{ feature.properties.rating }}</span>
            </button>

            <button
              class="result-add"
              type="button"
              :aria-label="`把 ${feature.properties.name} 加入第一天行程`"
              title="加入第一天行程"
              @click.stop="$emit('add-poi', feature)"
            >
              +
            </button>
          </div>
        </div>

        <div v-else class="empty-state">
          <div class="empty-icon" aria-hidden="true">⌕</div>
          <strong>没有匹配的地点</strong>
          <p>试试减少筛选条件，或换一个关键词。</p>
        </div>
      </section>

      <section class="panel import-panel">
        <div class="section-head">
          <h2>导入数据</h2>
          <button v-if="importedName" type="button" class="text-button" @click="$emit('clear-import')">移除</button>
        </div>

        <label class="import-button">
          <input
            type="file"
            accept=".geojson,.json,application/geo+json,application/json"
            @change="$emit('import-file', $event)"
          />
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M12 16V4M7 9l5-5 5 5" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" stroke-linecap="round" />
          </svg>
          <span>选择或拖入 GeoJSON</span>
        </label>

        <p v-if="importedName" class="import-name" :title="importedName">已导入：{{ importedName }}</p>
        <p v-else class="hint">支持 Point / LineString / Polygon，文件不超过 5 MB。</p>
      </section>

      <p class="data-note">点位为 WGS84 · 高德 POI 已转坐标 · 底图请选 OSM / Esri / Google</p>
    </div>

    <footer class="sidebar-foot">
      <span>{{ results.length }} / {{ total }} 处</span>
      <span class="foot-build">v2 · AI</span>
      <span class="foot-tech">长乐未央</span>
    </footer>
  </aside>
</template>
