<script setup lang="ts">
import { onMounted } from 'vue'
import './shared.css'
import { tab, errorMsg, okMsg, fetchMe, loadMenus, loadExerciseNames, hasInProgressLog } from './store'
import MenusTab from './components/MenusTab.vue'
import LogTab from './components/LogTab.vue'
import StatsTab from './components/StatsTab.vue'
import FeedTab from './components/FeedTab.vue'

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
      </button>
      <button :class="['tab', { active: tab === 'stats' }]" @click="tab = 'stats'">
        <span class="tab-glyph">📈</span> 大家的成長
      </button>
      <button :class="['tab', { active: tab === 'feed' }]" @click="tab = 'feed'">
        <span class="tab-glyph">💬</span> 留言板
      </button>
    </nav>

    <p v-if="errorMsg" class="alert">{{ errorMsg }}</p>
    <p v-if="okMsg" class="ok">{{ okMsg }}</p>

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
@media (max-width: 767px) {
  .tab { padding: 7px 12px; font-size: 11.5px; gap: 6px; }
  .tab-glyph { font-size: 13px; }
}

.ok {
  background: rgba(0, 209, 138, .10);
  border: 1px solid rgba(0, 209, 138, .30);
  color: var(--success);
  font-size: 13px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
}
</style>
