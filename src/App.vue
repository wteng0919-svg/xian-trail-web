<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MapView from './components/MapView.vue'
import Sidebar from './components/Sidebar.vue'
import ItineraryDrawer from './components/ItineraryDrawer.vue'
import metroSource from './data/xian_metro.geojson?raw'
import districtSource from './data/xian_districts.geojson?raw'
import {
  createTrip,
  fetchPois,
  generateItinerary,
  getTrip,
  replanItinerary as replanItineraryRequest
} from './api/pois'
import { adaptCollection } from './api/adapter'
import { BASEMAPS } from './lib/basemaps'
import { CATEGORIES, CATEGORY_BY_ID } from './lib/categories'
import { itineraryToMarkdown } from './lib/itineraryText'
import { analyzeItinerary, replanLocally } from './lib/replan'
import { withPoiCounts } from './lib/spatialJoin'

const pois = ref({ type: 'FeatureCollection', features: [], total: 0 })
const metro = JSON.parse(metroSource)
const districts = JSON.parse(districtSource)

const ALL_FEATURES = computed(() =>
  [...pois.value.features].sort((a, b) => b.properties.heat - a.properties.heat)
)

const TOTAL = computed(() => pois.value.features.length)

const COUNTS = computed(() =>
  Object.fromEntries(
    CATEGORIES.map((category) => [
      category.id,
      pois.value.features.filter((f) => f.properties.category === category.id)
        .length
   ])
  )
)

const search = ref('')
const activeCategories = ref(new Set(CATEGORIES.map((category) => category.id)))
const showLabels = ref(true)
const showHeatmap = ref(false)
const showMetro = ref(false)
const showDistricts = ref(false)
const mobileQuery = window.matchMedia('(max-width: 767px)')
const isMobile = ref(mobileQuery.matches)
const basemap = ref('carto-voyager')
const immersive = ref(false)
const measureMode = ref('none')
const measure = ref(emptyMeasure())
const selectedId = ref('')
const importedGeojson = ref(null)
const importedName = ref('')
const toast = ref('')
const tileError = ref(false)
const sidebarOpen = ref(false)
const mapRef = ref(null)
const minRating = ref(0)
const sortBy = ref('heat')

// ---------- AI 行程 ----------
const itineraryResult = ref(null)
const itineraryLoading = ref(false)
const itineraryError = ref('')
const drawerOpen = ref(false)
const activeItineraryId = ref(null)
const shareUrl = ref('')
const shareBusy = ref(false)

// 记住最后一次请求，MapView 画「回不回起点」要知道
const lastRequest = ref(null)

// MapView 只关心「每一天的站点」，不关心 summary / warnings
const itineraryDays = computed(() => itineraryResult.value?.itinerary ?? null)

// 地图上的两个锚点：起点（机场/车站）与住宿
const itineraryAnchors = computed(() => ({
  origin: itineraryResult.value?.origin ?? null,
  hotel: itineraryResult.value?.hotel ?? null,
  returnToOrigin: lastRequest.value?.return_to_origin ?? true
}))

// 首屏引导：还没生成行程时，在地图中央给三个一键方案
const heroDismissed = ref(false)
const showHero = computed(
  () => !itineraryResult.value && !itineraryLoading.value && !heroDismissed.value
)

const PRESETS = [
  {
    id: 'classic',
    title: '经典 2 日',
    subtitle: '历史 + 文博',
    payload: {
      days: 2,
      preferences: ['history', 'museum'],
      pace: 'normal',
      must_visit: [],
      budget_level: 'comfort',
      return_to_origin: true
    }
  },
  {
    id: 'family',
    title: '亲子 2 日',
    subtitle: '公园 + 乐园',
    payload: {
      days: 2,
      preferences: ['park', 'fun'],
      pace: 'relaxed',
      must_visit: [],
      budget_level: 'comfort',
      return_to_origin: true
    }
  },
  {
    id: 'deep',
    title: '深度 3 日',
    subtitle: '历史 + 宗教 + 自然',
    payload: {
      days: 3,
      preferences: ['history', 'religion', 'nature'],
      pace: 'normal',
      must_visit: [],
      budget_level: 'comfort',
      return_to_origin: true
    }
  }
]

function runPreset(preset) {
  heroDismissed.value = true
  handleGenerateItinerary(preset.payload)
}

// 后端给的 warnings（降级原因、模型编造 id）+ 前端算的空间冲突
const itineraryWarnings = computed(() => {
  const fromServer = itineraryResult.value?.warnings ?? []
  const fromClient = analyzeItinerary(itineraryResult.value?.itinerary)
  return [...fromServer, ...fromClient]
})

let toastTimer = 0

const filteredFeatures = computed(() => {
  const keyword = search.value.trim().toLowerCase()

  const result = ALL_FEATURES.value.filter((feature) => {
    const properties = feature.properties
    const category = CATEGORY_BY_ID[properties.category]

    const matchesCategory = activeCategories.value.has(properties.category)
    const matchesRating = Number(properties.rating) >= minRating.value

    const haystack = [
      properties.name,
      properties.district,
      properties.description,
      properties.address,
      properties.type_label,
      properties.category_name,
      category?.name
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return matchesCategory && matchesRating && (!keyword || haystack.includes(keyword))
  })

  return result.sort((a, b) => {
    if (sortBy.value === 'rating') {
      return Number(b.properties.rating) - Number(a.properties.rating)
    }
    return b.properties.heat - a.properties.heat
  })
})

const filteredGeojson = computed(() => ({
  type: 'FeatureCollection',
  features: filteredFeatures.value
}))

// Turf Spatial Join：当前筛选结果落在每个区县面内的数量。
// 搜索、分类、评分变化时，区县填色和看板的“覆盖区县”会一起更新。
const districtStats = computed(() =>
  withPoiCounts(districts, filteredFeatures.value)
)

const districtCoverage = computed(
  () =>
    districtStats.value.features.filter(
      (feature) => feature.properties.poi_count > 0
    ).length
)

watch(filteredFeatures, (features) => {
  if (
    selectedId.value &&
    !features.some((feature) => feature.properties.id === selectedId.value)
  ) {
    selectedId.value = ''
  }
})

watch(basemap, () => {
  tileError.value = false
})

function emptyMeasure() {
  return { points: 0, km: 0, area: 0 }
}

function toggleCategory(id) {
  const next = new Set(activeCategories.value)

  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }

  activeCategories.value = next
}

function selectAllCategories() {
  activeCategories.value = new Set(CATEGORIES.map((category) => category.id))
}

function clearAllCategories() {
  activeCategories.value = new Set()
}

function onMapSelect(properties) {
  selectedId.value = properties.id
}

function onMapClick() {
  selectedId.value = ''
  // 抽屉只认右上角的 X，点地图不再收起，避免误触
}

function openSidebar() {
  immersive.value = false
  sidebarOpen.value = true
}

function toggleImmersive() {
  immersive.value = !immersive.value

  if (immersive.value) {
    sidebarOpen.value = false
  }
}

function handleKeydown(event) {
  if (event.key !== 'Escape') return

  if (drawerOpen.value) {
    closeDrawer()
    return
  }

  if (immersive.value) {
    immersive.value = false
  }
}

function handleViewportChange(event) {
  isMobile.value = event.matches
}

function selectFromList(feature) {
  selectedId.value = feature.properties.id
  mapRef.value?.focusPoi(feature)

  if (window.innerWidth <= 900) {
    sidebarOpen.value = false
  }
}

function onMeasureChange(payload) {
  measure.value = payload
}

function setMeasureMode(nextMode) {
  if (measureMode.value === nextMode) {
    measureMode.value = 'none'
    measure.value = emptyMeasure()
    mapRef.value?.clearMeasure()
    return
  }

  measureMode.value = nextMode
  selectedId.value = ''
  mapRef.value?.startMeasure(nextMode)
  showToast(
    nextMode === 'area'
      ? '点击地图添加节点，连续点 3 个以上形成面积'
      : '点击地图添加节点，至少 2 个点计算距离'
  )
}

function toggleMeasure() {
  setMeasureMode('line')
}

function toggleArea() {
  setMeasureMode('area')
}

function clearMeasure() {
  measureMode.value = 'none'
  measure.value = emptyMeasure()
  mapRef.value?.clearMeasure()
}

function undoMeasurePoint() {
  mapRef.value?.undoMeasurePoint()
}

async function locate() {
  if (!mapRef.value) return

  try {
    const { accuracy } = await mapRef.value.locate()
    showToast(`定位成功，精度约 ±${Math.round(accuracy)} 米`)
  } catch (error) {
    showToast(error.message || '定位失败')
  }
}

function resetView() {
  selectedId.value = ''
  mapRef.value?.resetView()
}

async function loadGeojsonFile(file) {
  if (!file) return

  if (file.size > 5 * 1024 * 1024) {
    throw new Error('文件超过 5 MB')
  }

  const text = (await file.text()).replace(/^\uFEFF/, '')
  let data = JSON.parse(text)

  if (data.type === 'Feature') {
    data = { type: 'FeatureCollection', features: [data] }
  }

  if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    throw new Error('需要 FeatureCollection 或 Feature')
  }

  if (!data.features.length) {
    throw new Error('文件中没有要素')
  }

  importedGeojson.value = data
  importedName.value = file.name
  showToast(`已导入 ${data.features.length} 个要素`)
}

async function importGeojson(event) {
  const input = event.target
  const file = input.files?.[0]

  if (!file) return

  try {
    await loadGeojsonFile(file)
  } catch (error) {
    showToast(`导入失败：${error.message}`)
  } finally {
    input.value = ''
  }
}

async function onDrop(event) {
  const file = event.dataTransfer.files?.[0]
  if (!file) return

  if (!/\.(geojson|json)$/i.test(file.name)) {
    showToast('请拖入 .geojson 或 .json 格式的文件')
    return
  }

  try {
    await loadGeojsonFile(file)
  } catch (error) {
    showToast(`导入失败：${error.message}`)
  }
}

async function loadPois() {
  try {
    const payload = await fetchPois({ limit: 1000 })
    pois.value = adaptCollection(payload)
  } catch (error) {
    showToast(`景点加载失败：${error.message}`)
  }
}

async function handleGenerateItinerary(payload) {
  itineraryLoading.value = true
  itineraryError.value = ''

  try {
    lastRequest.value = payload
    const result = await generateItinerary(payload)
    itineraryResult.value = result
    shareUrl.value = ''
    activeItineraryId.value = null
    drawerOpen.value = true

    showToast(
      result.source === 'llm'
        ? '行程已生成'
        : 'AI 暂时不可用，已按热度与区县为你排序'
    )
  } catch (error) {
    itineraryError.value = error.message
    showToast(`行程生成失败：${error.message}`)
  } finally {
    itineraryLoading.value = false
  }
}

function closeDrawer() {
  drawerOpen.value = false
  activeItineraryId.value = null
}

/** 所有增删都走这里：重排 day / order，删掉空天，保证地图和列表一致 */
function commitDays(days) {
  const cleaned = days
    .filter((day) => (day.items?.length ?? 0) > 0)
    .map((day, dayIndex) => ({
      ...day,
      day: dayIndex + 1,
      items: day.items.map((item, index) => ({ ...item, order: index + 1 }))
    }))

  if (!cleaned.length) {
    itineraryResult.value = null
    drawerOpen.value = false
    return
  }

  itineraryResult.value = {
    ...itineraryResult.value,
    days: cleaned.length,
    itinerary: cleaned
  }
  shareUrl.value = ''
}

function removeItineraryStop(dayNumber, index) {
  const days = (itineraryResult.value?.itinerary ?? []).map((day) => ({
    ...day,
    items: [...(day.items ?? [])]
  }))

  const target = days.find((day) => day.day === dayNumber)
  if (!target) return

  target.items.splice(index, 1)
  commitDays(days)
}

function addPoiToItinerary(feature) {
  const properties = feature?.properties ?? {}
  const [lng, lat] = feature?.geometry?.coordinates ?? []

  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return

  const poiId = properties.poiId ?? properties.id
  const days = (itineraryResult.value?.itinerary ?? []).map((day) => ({
    ...day,
    items: [...(day.items ?? [])]
  }))

  const duplicated = days.some((day) =>
    day.items.some((item) => item.poi?.id === poiId)
  )

  if (duplicated) {
    showToast('这个景点已经在行程里了')
    return
  }

  if (!days.length) {
    days.push({ day: 1, title: '我的清单', items: [] })
  }

  days[0].items.push({
    order: days[0].items.length + 1,
    start_time: null,
    duration_min: 120,
    reason: '手动加入',
    poi: {
      id: poiId,
      source_id: properties.source_id ?? null,
      name: properties.name,
      category: properties.category,
      district: properties.district ?? null,
      rating: properties.rating ?? null,
      heat: properties.heat ?? null,
      lng,
      lat
    }
  })

  if (!itineraryResult.value) {
    itineraryResult.value = {
      source: 'manual',
      days: 1,
      preferences: [],
      summary: '手动挑选的行程',
      warnings: [],
      itinerary: days
    }
  }

  commitDays(days)
  drawerOpen.value = true
  showToast(`已加入「${properties.name}」`)
}

function focusItineraryStop(item) {
  if (!item?.poi) return
  activeItineraryId.value = item.poi.id
  mapRef.value?.flyToPoi(item.poi.lng, item.poi.lat)
}

async function replanItineraryCurrent() {
  if (!itineraryResult.value || itineraryLoading.value) return

  const days = itineraryResult.value.itinerary ?? []
  const poiIds = days.flatMap((day) =>
    (day.items ?? []).map((item) => item.poi.id)
  )

  if (!poiIds.length) return

  itineraryLoading.value = true

  try {
    // 只把这些 id 交给模型：让它重排顺序、重算时间，但绝不增删景点
    const result = await replanItineraryRequest({
      poi_ids: poiIds,
      days: days.length,
      pace: 'normal'
    })

    itineraryResult.value = result
    shareUrl.value = ''
    showToast('已按新顺序重新规划')
  } catch {
    const rebuilt = replanLocally(days, { dayCount: days.length })

    itineraryResult.value = {
      ...itineraryResult.value,
      source: 'replan',
      days: rebuilt.length,
      itinerary: rebuilt
    }
    shareUrl.value = ''
    showToast('后端暂不支持重排，已用本地算法')
  } finally {
    itineraryLoading.value = false
  }
}

async function copyItineraryText() {
  const text = itineraryToMarkdown(itineraryResult.value)
  if (!text) return

  try {
    await navigator.clipboard.writeText(text)
    showToast('已复制，可直接粘贴')
  } catch {
    // 非安全上下文（http + 局域网 IP）下 clipboard API 不可用
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    document.body.removeChild(area)
    showToast('已复制')
  }
}

async function saveItineraryImage() {
  const dayCount = itineraryResult.value?.itinerary?.length ?? 0

  try {
    const dataUrl = await mapRef.value?.captureItineraryImage(
      `寻迹长安 · ${dayCount} 天行程`
    )

    if (!dataUrl) {
      showToast('图片生成失败，请稍后再试')
      return
    }

    const link = document.createElement('a')
    link.href = dataUrl
    link.download = `xian-itinerary-${Date.now()}.png`
    link.click()
    showToast('地图已保存为 PNG')
  } catch (error) {
    showToast(`图片导出失败：${error.message}`)
  }
}

async function shareItinerary() {
  if (!itineraryResult.value || shareBusy.value) return

  shareBusy.value = true

  try {
    const trip = await createTrip(itineraryResult.value)
    const url = `${location.origin}${location.pathname}?trip_id=${trip.code}`
    shareUrl.value = url

    try {
      await navigator.clipboard.writeText(url)
      showToast('分享链接已复制')
    } catch {
      showToast('链接已生成，请手动复制')
    }
  } catch (error) {
    showToast(`分享失败：${error.message}`)
  } finally {
    shareBusy.value = false
  }
}

async function loadSharedTrip() {
  const code = new URLSearchParams(location.search).get('trip_id')
  if (!code) return

  try {
    const trip = await getTrip(code)
    if (trip?.payload) {
      itineraryResult.value = trip.payload
      drawerOpen.value = true
      showToast('已载入分享的行程')
    }
  } catch {
    showToast('分享链接已失效')
  }
}


function clearImported() {
  importedGeojson.value = null
  importedName.value = ''
  showToast('已移除导入数据')
}

function showToast(message) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = ''
  }, 3600)
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  mobileQuery.addEventListener('change', handleViewportChange)
  loadPois()
  loadSharedTrip()
  maybeRunDemo()
})

/**
 * 仅开发环境：?demo=classic 自动生成一份行程，用来给文档拍图。
 * 生产构建里这段不会执行。
 */
async function maybeRunDemo() {
  if (!import.meta.env.DEV) return

  const demo = new URLSearchParams(location.search).get('demo')
  if (!demo) return

  const preset = PRESETS.find((item) => item.id === demo) ?? PRESETS[0]
  heroDismissed.value = true
  await handleGenerateItinerary(preset.payload)
}

onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  window.removeEventListener('keydown', handleKeydown)
  mobileQuery.removeEventListener('change', handleViewportChange)
})
</script>

<template>
  <div class="app-shell" :class="{ immersive }">
    <Sidebar
      :class="{ open: sidebarOpen }"
      :search="search"
      :categories="CATEGORIES"
      :counts="COUNTS"
      :active-categories="activeCategories"
      :results="filteredFeatures"
      :selected-id="selectedId"
      :show-labels="showLabels"
      :show-heatmap="showHeatmap"
      :show-metro="showMetro"
      :show-districts="showDistricts"
      :district-coverage="districtCoverage"
      :imported-name="importedName"
      :total="TOTAL"
      :min-rating="minRating"
      :sort-by="sortBy"
      :itinerary-loading="itineraryLoading"
      :itinerary-error="itineraryError"
      @update:min-rating="minRating = $event"
      @update:search="search = $event"
      @toggle-category="toggleCategory"
      @select-all="selectAllCategories"
      @clear-all="clearAllCategories"
      @select-poi="selectFromList"
      @toggle-labels="showLabels = !showLabels"
      @toggle-heatmap="showHeatmap = !showHeatmap"
      @toggle-metro="showMetro = !showMetro"
      @toggle-districts="showDistricts = !showDistricts"
      @import-file="importGeojson"
      @clear-import="clearImported"
      @close="sidebarOpen = false"
      @update:sort-by="sortBy = $event"
      @generate-itinerary="handleGenerateItinerary"
      @add-poi="addPoiToItinerary"
    />

    <div v-if="sidebarOpen" class="sidebar-backdrop" @click="sidebarOpen = false"></div>

    <main
      class="map-stage"
      @dragover.prevent
      @drop.prevent="onDrop"
    >
      <MapView
        ref="mapRef"
        :geojson="filteredGeojson"
        :metro-geojson="metro"
        :district-geojson="districtStats"
        :selected-id="selectedId"
        :is-mobile="isMobile"
        :show-labels="showLabels"
        :show-heatmap="showHeatmap"
        :show-metro="showMetro"
        :show-districts="showDistricts"
        :basemap="basemap"
        :measure-mode="measureMode"
        :imported-geojson="importedGeojson"
        :itinerary="itineraryDays"
        :anchors="itineraryAnchors"
        :drawer-open="drawerOpen"
        @select="onMapSelect"
        @map-click="onMapClick"
        @measure-change="onMeasureChange"
        @tile-error="tileError = true"
      />

      <Transition name="hero">
        <div v-if="showHero" class="map-hero">
          <div class="map-hero-card">
            <button
              class="map-hero-close"
              type="button"
              aria-label="关闭引导"
              @click="heroDismissed = true"
            >
              ×
            </button>

            <span class="eyebrow">AI ITINERARY</span>
            <h2>让 AI 把西安排成一条线</h2>
            <p>选一个方案，直接生成带时间轴的行程，连线立刻画在地图上。</p>

            <div class="hero-presets">
              <button
                v-for="preset in PRESETS"
                :key="preset.id"
                type="button"
                @click="runPreset(preset)"
              >
                <strong>{{ preset.title }}</strong>
                <small>{{ preset.subtitle }}</small>
              </button>
            </div>

            <p class="hero-hint">也可以在左侧自定义天数、住宿与预算</p>
          </div>
        </div>
      </Transition>

      <div class="topbar">
        <button
          class="mobile-menu"
          type="button"
          aria-label="打开侧栏"
          @click="openSidebar"
        >
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round" />
          </svg>
        </button>

        <div class="toolbar">
          <label class="basemap-picker">
            <span class="toolbar-label">底图</span>
            <select v-model="basemap" aria-label="选择底图">
              <option v-for="item in BASEMAPS" :key="item.id" :value="item.id">
                {{ item.label }}
              </option>
            </select>
          </label>

          <span class="toolbar-divider" aria-hidden="true"></span>

          <button
            class="tool"
            :class="{ active: measureMode === 'line' }"
            type="button"
            :aria-pressed="measureMode === 'line'"
            @click="toggleMeasure"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M4 20L20 4M7 17l2 2M10 14l2 2M13 11l2 2M16 8l2 2" stroke-linecap="round" />
            </svg>
            <span>测距</span>
          </button>

          <button
            class="tool"
            :class="{ active: measureMode === 'area' }"
            type="button"
            :aria-pressed="measureMode === 'area'"
            @click="toggleArea"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M4 19L18 17 21 7 11 3 3 10Z" stroke-linejoin="round" />
            </svg>
            <span>测面积</span>
          </button>

          <button class="tool" type="button" @click="locate">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="12" cy="12" r="6" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke-linecap="round" />
            </svg>
            <span>定位</span>
          </button>

          <button class="tool" type="button" @click="resetView">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M4 10a8 8 0 111.7 6.7M4 6v4h4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>复位</span>
          </button>

          <button
            class="tool"
            :class="{ active: immersive }"
            type="button"
            :aria-pressed="immersive"
            :title="immersive ? '退出沉浸模式（Esc）' : '隐藏侧栏，只保留地图'"
            @click="toggleImmersive"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>{{ immersive ? '退出' : '沉浸' }}</span>
          </button>
        </div>
      </div>

      <div v-if="tileError" class="tile-warning" role="status">
        <span>底图暂时不可用，可以切换 Esri 或空白底图。</span>
        <button type="button" @click="basemap = 'blank'; tileError = false">切换空白底图</button>
        <button class="tile-dismiss" type="button" aria-label="关闭提示" @click="tileError = false">×</button>
      </div>

      <div class="map-legends">
        <div v-if="showDistricts" class="district-legend">
          <span class="legend-title">区县 POI</span>
          <i class="district-gradient" aria-hidden="true"></i>
          <span>少</span>
          <span>多</span>
        </div>

        <div v-if="showHeatmap" class="heat-legend">
          <span class="legend-title">热度</span>
          <i class="heat-gradient" aria-hidden="true"></i>
          <span>低</span>
          <span>高</span>
        </div>

        <div v-else class="legend" aria-label="分类图例">
          <span
            v-for="category in CATEGORIES"
            :key="category.id"
            class="legend-item"
            :class="{ muted: !activeCategories.has(category.id) }"
          >
            <i :style="{ background: category.color }" aria-hidden="true"></i>
            {{ category.name }}
          </span>
        </div>
      </div>

      <div v-if="measureMode !== 'none'" class="measure-card">
        <div class="measure-copy">
          <span class="eyebrow">{{ measureMode === 'area' ? '测面积中' : '测距中' }}</span>
          <strong v-if="measureMode === 'area'">
            {{ Number(measure.area || 0).toFixed(2) }} <small>km²</small>
          </strong>
          <strong v-else>
            {{ Number(measure.km || 0).toFixed(2) }} <small>km</small>
          </strong>
          <span class="measure-note">{{ measure.points }} 个节点</span>
        </div>

        <div class="measure-actions">
          <button type="button" :disabled="!measure.points" @click="undoMeasurePoint">撤销</button>
          <button type="button" @click="clearMeasure">清除</button>
        </div>
      </div>

      <Transition name="toast">
        <div v-if="toast" class="toast" role="status">{{ toast }}</div>
      </Transition>
    </main>

    <Transition name="fab">
      <button
        v-if="itineraryResult && !drawerOpen"
        class="itinerary-fab"
        type="button"
        title="展开 AI 行程面板"
        @click="drawerOpen = true"
      >
        <span class="fab-dot" aria-hidden="true"></span>
        查看 AI 行程
        <b>{{ itineraryResult.itinerary?.length ?? 0 }} 天</b>
      </button>
    </Transition>

    <ItineraryDrawer
      :open="drawerOpen"
      :result="itineraryResult"
      :active-id="activeItineraryId"
      :share-url="shareUrl"
      :busy="shareBusy || itineraryLoading"
      :warnings="itineraryWarnings"
      @close="closeDrawer"
      @focus="focusItineraryStop"
      @remove="removeItineraryStop"
      @copy="copyItineraryText"
      @save="saveItineraryImage"
      @share="shareItinerary"
      @replan="replanItineraryCurrent"
    />
  </div>
</template>
