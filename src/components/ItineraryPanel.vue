<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { fetchPois } from '../api/pois'

const props = defineProps({
  categories: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' }
})

const emit = defineEmits(['generate'])

const days = ref(1)
const selected = ref([])
const mustVisit = ref([])
const draftMustVisit = ref('')
const religionPreset = ref('')

const origins = ref([])
const originId = ref('')

const hotelQuery = ref('')
const hotelResults = ref([])
const hotel = ref(null)
const hotelSearching = ref(false)

const budgetLevel = ref('comfort')
const returnToOrigin = ref(true)
const foodPref = ref([])

const dayOptions = [1, 2, 3]

const BUDGET_OPTIONS = [
  { id: 'budget', label: '穷游', hint: '青旅 · 公交' },
  { id: 'comfort', label: '舒适', hint: '连锁 · 打车' },
  { id: 'luxury', label: '豪华', hint: '五星 · 包车' }
]

const FOOD_OPTIONS = ['小吃', '陕菜', '清真', '面食', '夜市']

const RELIGION_PRESETS = [
  {
    id: 'buddhist',
    label: '佛寺',
    include: ['寺'],
    exclude: ['清真', '观', '宫', '教堂', '天主', '基督', '城隍']
  },
  {
    id: 'taoist',
    label: '道观',
    include: ['观', '宫'],
    exclude: ['寺', '教堂', '天主', '基督']
  },
  {
    id: 'mosque',
    label: '清真寺',
    include: ['清真'],
    exclude: []
  }
]

const selectedOrigin = computed(
  () => origins.value.find((item) => String(item.id) === String(originId.value)) ?? null
)

onMounted(async () => {
  try {
    const payload = await fetchPois({ category: 'transport', limit: 30 })
    origins.value = (payload.features ?? []).map((feature) => ({
      // 原始响应里主键叫 properties.id；poiId 是 adaptCollection 才加的
      id: feature.properties.id,
      name: feature.properties.name
    }))
  } catch {
    origins.value = []
  }
})

let hotelTimer = 0

watch(hotelQuery, (keyword) => {
  clearTimeout(hotelTimer)

  const text = keyword.trim()
  if (!text) {
    hotelResults.value = []
    return
  }

  hotelTimer = setTimeout(async () => {
    hotelSearching.value = true
    try {
      const payload = await fetchPois({ keyword: text, limit: 6 })
      hotelResults.value = (payload.features ?? []).map((feature) => ({
        id: feature.properties.id,
        name: feature.properties.name,
        district: feature.properties.district
      }))
    } catch {
      hotelResults.value = []
    } finally {
      hotelSearching.value = false
    }
  }, 300)
})

function pickHotel(item) {
  hotel.value = item
  hotelQuery.value = ''
  hotelResults.value = []
}

function clearHotel() {
  hotel.value = null
}

function toggle(id) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((item) => item !== id)
    : [...selected.value, id]

  if (!selected.value.includes('religion')) religionPreset.value = ''
}

function pickReligionPreset(id) {
  religionPreset.value = religionPreset.value === id ? '' : id
}

function toggleFood(name) {
  foodPref.value = foodPref.value.includes(name)
    ? foodPref.value.filter((item) => item !== name)
    : [...foodPref.value, name]
}

function addMustVisit() {
  const name = draftMustVisit.value.trim()
  if (!name) return
  if (!mustVisit.value.includes(name)) {
    mustVisit.value = [...mustVisit.value, name]
  }
  draftMustVisit.value = ''
}

function removeMustVisit(name) {
  mustVisit.value = mustVisit.value.filter((item) => item !== name)
}

function submit() {
  if (props.loading) return

  const preset = RELIGION_PRESETS.find(
    (item) => item.id === religionPreset.value
  )

  emit('generate', {
    days: days.value,
    preferences: [...selected.value],
    pace: 'normal',
    must_visit: [...mustVisit.value],
    include_keywords: preset?.include ?? [],
    exclude_keywords: preset?.exclude ?? [],
    origin_poi_id: selectedOrigin.value?.id ?? null,
    origin_name: selectedOrigin.value?.name ?? null,
    hotel_poi_id: hotel.value?.id ?? null,
    hotel_name: hotel.value?.name ?? null,
    return_to_origin: returnToOrigin.value,
    budget_level: budgetLevel.value,
    food_preference: [...foodPref.value]
  })
}
</script>

<template>
  <section class="panel itinerary-panel">
    <div class="section-head">
      <h2>AI 行程规划</h2>
      <span class="section-note">模型挑点 · 算法排路</span>
    </div>

    <div class="field-row">
      <span class="field-label">天数</span>
      <div class="day-picker">
        <button
          v-for="option in dayOptions"
          :key="option"
          class="day-option"
          :class="{ active: days === option }"
          type="button"
          @click="days = option"
        >
          {{ option }} 天
        </button>
      </div>
    </div>

    <div class="field-row field-row--stack">
      <span class="field-label">起点</span>
      <select v-model="originId" class="field-select">
        <option value="">机场 / 车站（可选）</option>
        <option v-for="item in origins" :key="item.id" :value="item.id">
          {{ item.name }}
        </option>
      </select>
    </div>

    <div class="field-row field-row--stack">
      <span class="field-label">
        住宿
        <small>{{ hotel ? hotel.name : '默认钟楼' }}</small>
      </span>

      <div v-if="hotel" class="hotel-picked">
        <span>{{ hotel.name }}</span>
        <button type="button" aria-label="清除住宿" @click="clearHotel">×</button>
      </div>

      <template v-else>
        <input
          v-model="hotelQuery"
          class="field-input"
          type="text"
          placeholder="搜索酒店 / 地标，如 钟楼、大雁塔"
          aria-label="搜索住宿地"
        />
        <ul v-if="hotelResults.length" class="hotel-results">
          <li v-for="item in hotelResults" :key="item.id">
            <button type="button" @click="pickHotel(item)">
              <strong>{{ item.name }}</strong>
              <small>{{ item.district }}</small>
            </button>
          </li>
        </ul>
        <p v-else-if="hotelSearching" class="hint">搜索中…</p>
      </template>
    </div>

    <div class="field-row field-row--stack">
      <span class="field-label">
        偏好
        <small>{{ selected.length ? `已选 ${selected.length} 类` : '不限' }}</small>
      </span>
      <div class="chips preference-grid">
        <button
          v-for="category in categories"
          :key="category.id"
          class="chip"
          :class="{ active: selected.includes(category.id) }"
          :style="{ '--cat': category.color }"
          type="button"
          @click="toggle(category.id)"
        >
          <span class="chip-dot" aria-hidden="true"></span>
          <span class="chip-name">{{ category.name }}</span>
        </button>
      </div>

      <div v-if="selected.includes('religion')" class="sub-filter">
        <span class="sub-filter-label">细分</span>
        <button
          v-for="preset in RELIGION_PRESETS"
          :key="preset.id"
          type="button"
          class="sub-chip"
          :class="{ active: religionPreset === preset.id }"
          @click="pickReligionPreset(preset.id)"
        >
          {{ preset.label }}
        </button>
      </div>
    </div>

    <div class="field-row field-row--stack">
      <span class="field-label">预算</span>
      <div class="budget-picker">
        <button
          v-for="option in BUDGET_OPTIONS"
          :key="option.id"
          type="button"
          class="budget-option"
          :class="{ active: budgetLevel === option.id }"
          @click="budgetLevel = option.id"
        >
          <strong>{{ option.label }}</strong>
          <small>{{ option.hint }}</small>
        </button>
      </div>
    </div>

    <div class="field-row field-row--stack">
      <span class="field-label">
        必去
        <small>{{ mustVisit.length ? `已加 ${mustVisit.length} 个` : '可留空' }}</small>
      </span>
      <div class="must-visit-input">
        <input
          v-model="draftMustVisit"
          type="text"
          placeholder="如 兵马俑、城墙，回车加入"
          aria-label="添加必去景点"
          @keydown.enter.prevent="addMustVisit"
        />
        <button type="button" :disabled="!draftMustVisit.trim()" @click="addMustVisit">
          加入
        </button>
      </div>
      <div v-if="mustVisit.length" class="must-visit-list">
        <span v-for="name in mustVisit" :key="name" class="must-visit-chip">
          {{ name }}
          <button type="button" :aria-label="`移除 ${name}`" @click="removeMustVisit(name)">×</button>
        </span>
      </div>
    </div>

    <div class="field-row field-row--stack">
      <span class="field-label">想吃</span>
      <div class="sub-filter">
        <button
          v-for="name in FOOD_OPTIONS"
          :key="name"
          type="button"
          class="sub-chip"
          :class="{ active: foodPref.includes(name) }"
          @click="toggleFood(name)"
        >
          {{ name }}
        </button>
      </div>
    </div>

    <label class="return-toggle">
      <input v-model="returnToOrigin" type="checkbox" />
      <span>最后一天回起点</span>
    </label>

    <button
      class="itinerary-submit"
      type="button"
      :disabled="loading"
      @click="submit"
    >
      {{ loading ? '正在规划…' : '生成行程' }}
    </button>

    <p v-if="error" class="itinerary-error">{{ error }}</p>
    <p v-else class="hint">生成后结果从右侧滑出，可在地图上增删点位。</p>
  </section>
</template>
