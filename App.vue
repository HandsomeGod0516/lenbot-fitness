<script setup lang="ts">
import { onMounted, watch } from 'vue'
import './shared.css'
import { tab, errorMsg, okMsg, inProgress, fetchMe, loadMenus, loadExerciseNames, hasInProgressLog } from './store'
import MenusTab from './components/MenusTab.vue'
import LogTab from './components/LogTab.vue'
import StatsTab from './components/StatsTab.vue'
import FeedTab from './components/FeedTab.vue'

let okTimer: ReturnType<typeof setTimeout> | null = null
watch(okMsg, (v) => {
  if (okTimer) { clearTimeout(okTimer); okTimer = null }
  if (v) {
    okTimer = setTimeout(() => { okMsg.value = '' }, 3200)
  }
})

onMounted(async () => {
  await fetchMe()
  await loadMenus()
  await loadExerciseNames()
  if (await hasInProgressLog()) tab.value = 'log'
})
</script>

<template>
  <div class="fit">
    <nav class="tabs">
      <button :class="['tab', { active: tab === 'menus' }]" @click="tab = 'menus'">
        <span class="tab-glyph">▤</span> 菜單
      </button>
      <button :class="['tab', { active: tab === 'log' }]" @click="tab = 'log'">
        <span class="tab-glyph">✎</span> 紀錄
        <span v-if="inProgress" class="live-dot" title="訓練進行中" />
      </button>
      <button :class="['tab', { active: tab === 'stats' }]" @click="tab = 'stats'">
        <span class="tab-glyph">📈</span> 大家的成長
      </button>
      <button :class="['tab', { active: tab === 'feed' }]" @click="tab = 'feed'">
        <span class="tab-glyph">💬</span> 留言板
      </button>
    </nav>

    <div v-if="errorMsg" class="alert toast-bar" role="alert" @click="errorMsg = ''" title="點擊關閉">
      <span>{{ errorMsg }}</span>
      <span class="toast-x">×</span>
    </div>
    <div v-if="okMsg" class="ok toast-bar" role="status" @click="okMsg = ''" title="點擊關閉">
      <span>{{ okMsg }}</span>
      <span class="toast-x">×</span>
    </div>

    <MenusTab v-if="tab === 'menus'" />
    <LogTab v-if="tab === 'log'" />
    <StatsTab v-if="tab === 'stats'" />
    <FeedTab v-if="tab === 'feed'" />
  </div>
</template>

<style scoped>
/* touch-action: manipulation → 停掉手機「快速點兩下放大」(double-tap zoom)，
   仍保留正常捲動與雙指縮放 */
.fit { display: flex; flex-direction: column; gap: 18px; touch-action: manipulation; }
@media (max-width: 767px) { .fit { gap: 10px; } }

.tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.tab {
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 16px;
  background: var(--bg-tile);
  color: var(--tx-2);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  font-size: 12.5px;
  letter-spacing: .04em;
  font-weight: 500;
  transition: background .15s, color .15s, border-color .15s;
}
.tab:hover { background: var(--hover-bg); color: var(--tx-1); }
.tab.active { background: var(--tx-1); color: #000; border-color: var(--tx-1); }
.tab-glyph { font-size: 14px; }
.live-dot {
  width: 7px; height: 7px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 0 rgba(0, 209, 138, .55);
  animation: live-pulse 2s infinite;
}
.tab.active .live-dot { background: #00a86b; }
@keyframes live-pulse {
  0% { box-shadow: 0 0 0 0 rgba(0, 209, 138, .55); }
  70% { box-shadow: 0 0 0 6px rgba(0, 209, 138, 0); }
  100% { box-shadow: 0 0 0 0 rgba(0, 209, 138, 0); }
}
@media (max-width: 767px) {
  .tab { padding: 7px 12px; font-size: 11.5px; gap: 6px; }
  .tab-glyph { font-size: 13px; }
}

.toast-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  cursor: pointer;
}
.toast-x { opacity: .6; font-size: 16px; line-height: 1; flex-shrink: 0; }
.toast-bar:hover .toast-x { opacity: 1; }

.ok {
  background: rgba(0, 209, 138, .10);
  border: 1px solid rgba(0, 209, 138, .30);
  color: var(--success);
  font-size: 13px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
}
</style>
