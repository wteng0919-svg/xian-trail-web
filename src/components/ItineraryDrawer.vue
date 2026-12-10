<script setup>
import { computed } from 'vue'
import { dayColor } from '../lib/itinerary'
import {
  formatDuration,
  totalDurationMinutes,
  totalStops
} from '../lib/itineraryText'

const props = defineProps({
  open: { type: Boolean, default: false },
  result: { type: Object, default: null },
  activeId: { type: Number, default: null },
  shareUrl: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  warnings: { type: Array, default: () => [] }
})

const emit = defineEmits([
  'close',
  'focus',
  'remove',
  'copy',
  'save',
  'share',
  'replan'
])

const days = computed(() => props.result?.itinerary ?? [])
const stopCount = computed(() => totalStops(days.value))
const durationText = computed(() =>
  formatDuration(totalDurationMinutes(days.value))
)

const SOURCE_LABELS = {
  llm: 'AI 生成',
  manual: '手动编排',
  replan: '空间优化',
  fallback: '规则兜底（AI 不可用）'
}

const sourceLabel = computed(
  () => SOURCE_LABELS[props.result?.source] ?? SOURCE_LABELS.fallback
)
</script>

<template>
  <Transition name="drawer">
    <aside v-if="open" class="itinerary-drawer" role="dialog" aria-label="AI 行程详情">
      <header class="drawer-head">
        <div class="drawer-title">
          <span class="eyebrow">AI ITINERARY</span>
          <h2>我的长安行程</h2>
        </div>

        <button
          class="drawer-close"
          type="button"
          aria-label="关闭行程面板"
          @click="$emit('close')"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          </svg>
        </button>
      </header>

      <div class="drawer-body">
        <div v-if="warnings.length" class="drawer-alert" role="status">
          <strong>行程提示</strong>
          <ul>
            <li v-for="(warning, index) in warnings" :key="index">
              {{ warning }}
            </li>
          </ul>
        </div>

        <p v-if="result?.summary" class="drawer-summary">{{ result.summary }}</p>

        <div v-if="result?.origin || result?.hotel" class="drawer-anchors">
          <span v-if="result?.origin">✈ {{ result.origin.name }}</span>
          <span v-if="result?.hotel">⌂ {{ result.hotel.name }}</span>
        </div>

        <div class="drawer-stats">
          <div>
            <strong>{{ days.length }}</strong>
            <span>天</span>
          </div>
          <div>
            <strong>{{ stopCount }}</strong>
            <span>站</span>
          </div>
          <div>
            <strong>{{ durationText || '—' }}</strong>
            <span>预计</span>
          </div>
          <div>
            <strong>{{ result?.total_cost ?? 0 }}</strong>
            <span>元/人</span>
          </div>
        </div>

        <span class="itinerary-badge" :class="result?.source">
          {{ sourceLabel }}
        </span>

        <div v-for="day in days" :key="day.day" class="drawer-day">
          <div class="drawer-day-head">
            <i :style="{ background: dayColor(day.day) }" aria-hidden="true"></i>
            <span>第 {{ day.day }} 天{{ day.title ? ` · ${day.title}` : '' }}</span>
            <b>{{ day.items?.length ?? 0 }} 站</b>
          </div>

          <p
            v-if="day.transfer_in_km || day.transfer_out_km"
            class="drawer-day-meta"
          >
            进城 {{ day.transfer_in_km }} km · 回程 {{ day.transfer_out_km }} km
          </p>

          <ol class="stop-list">
            <li
              v-for="(item, index) in day.items"
              :key="`${day.day}-${item.poi.id}`"
              class="stop"
              :class="{ active: item.poi.id === activeId }"
            >
              <button
                class="stop-main"
                type="button"
                @click="$emit('focus', item)"
              >
                <span class="stop-time">{{ item.start_time || '—' }}</span>

                <span class="stop-body">
                  <strong>{{ item.poi.name }}</strong>
                  <small>
                    {{ item.poi.district || '西安' }}
                    <template v-if="item.duration_min">
                      · {{ formatDuration(item.duration_min) }}
                    </template>
                  </small>
                  <em v-if="item.reason">{{ item.reason }}</em>
                </span>
              </button>

              <button
                class="stop-remove"
                type="button"
                :aria-label="`移除 ${item.poi.name}`"
                @click.stop="$emit('remove', day.day, index)"
              >
                ×
              </button>
            </li>
          </ol>

          <div v-if="day.food?.length" class="day-food">
            <span class="day-food-label">顺路吃</span>
            <span v-for="spot in day.food" :key="spot.id" class="food-chip">
              {{ spot.name }}<i>{{ spot.distance_km }}km</i>
            </span>
          </div>

          <div v-if="day.cost" class="day-cost">
            <span>门票 {{ day.cost.tickets }}</span>
            <span>餐 {{ day.cost.meals }}</span>
            <span>住 {{ day.cost.lodging }}</span>
            <span>行 {{ day.cost.transport }}</span>
            <b>{{ day.cost.total }}</b>
          </div>
        </div>
      </div>

      <footer class="drawer-foot">
        <button
          class="replan-button"
          type="button"
          :disabled="busy"
          @click="$emit('replan')"
        >
          {{ busy ? '正在重排…' : '重新规划行程' }}
        </button>

        <div class="drawer-actions">
          <button type="button" :disabled="busy" @click="$emit('copy')">
            复制行程
          </button>
          <button type="button" :disabled="busy" @click="$emit('save')">
            保存图片
          </button>
        </div>

        <div class="drawer-share">
          <input
            v-if="shareUrl"
            :value="shareUrl"
            readonly
            aria-label="分享链接"
            @focus="$event.target.select()"
          />
          <button
            v-else
            type="button"
            class="share-button"
            :disabled="busy"
            @click="$emit('share')"
          >
            生成分享链接
          </button>
        </div>
      </footer>
    </aside>
  </Transition>
</template>
