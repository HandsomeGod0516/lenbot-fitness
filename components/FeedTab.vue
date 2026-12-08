<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { FeedRow } from '../types'
import { loading, errorMsg } from '../store'
import { colorFor, relTime, fmtTime } from '../utils'

const feed = ref<FeedRow[]>([])

async function loadFeed() {
  loading.value = true
  errorMsg.value = ''
  try {
    const r = await fetch('/api/fitness/feed', { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    feed.value = d.feed
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
  finally { loading.value = false }
}
onMounted(loadFeed)
</script>

<template>
  <section class="page">
    <header class="head">
      <div>
        <p class="kicker">FEED</p>
        <h2>大家的訓練留言</h2>
      </div>
      <button class="btn-ghost" @click="loadFeed">↻ 重新載入</button>
    </header>

    <div v-if="loading && !feed.length" class="muted">LOADING…</div>
    <div v-else-if="!feed.length" class="empty">
      還沒有任何完成的訓練留言。<br>
      在「紀錄」頁完成訓練時填備註就會出現在這裡。
    </div>

    <ul v-else class="feed-list">
      <li v-for="f in feed" :key="f.id" class="feed-card">
        <div class="feed-head">
          <div
            class="feed-avatar"
            :style="{
              borderColor: colorFor(f.display_name || f.username),
              color: colorFor(f.display_name || f.username),
            }"
          >
            {{ (f.display_name || f.username).slice(0, 1).toUpperCase() }}
          </div>
          <div class="feed-meta">
            <p class="feed-user">{{ f.display_name || f.username }}</p>
            <p class="feed-time">{{ relTime(f.completed_at) }} · {{ fmtTime(f.completed_at) }}</p>
          </div>
        </div>

        <p v-if="f.menu_name" class="feed-menu"><span class="kicker">MENU</span> {{ f.menu_name }}</p>

        <p class="feed-notes">{{ f.notes }}</p>

        <ul class="feed-stats">
          <li><span class="n">{{ f.set_count }}</span><span class="lbl">組</span></li>
          <li><span class="n">{{ f.exercise_count }}</span><span class="lbl">動作</span></li>
          <li><span class="n">{{ Number(f.total_volume || 0).toFixed(0) }}</span><span class="lbl">kg total</span></li>
        </ul>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.feed-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px; }
.feed-card {
  background: var(--bg-tile);
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  padding: 16px 18px;
  display: flex; flex-direction: column; gap: 10px;
}
.feed-head { display: flex; align-items: center; gap: 12px; }
.feed-avatar {
  width: 36px; height: 36px;
  border-radius: 999px;
  background: var(--bg-input);
  border: 1.5px solid var(--line-3);
  display: grid; place-items: center;
  color: var(--tx-1);
  font-weight: 600;
  font-size: 14px;
  flex-shrink: 0;
}
.feed-meta { flex: 1; min-width: 0; }
.feed-user { font-size: 14px; font-weight: 500; color: var(--tx-1); margin: 0; }
.feed-time { font-size: 11px; color: var(--tx-3); margin: 2px 0 0; }
.feed-menu {
  font-size: 12.5px;
  color: var(--tx-2);
  margin: 0;
  padding: 6px 10px;
  background: var(--bg-input);
  border-radius: var(--r-sm);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
}
.feed-menu .kicker { font-size: 10px; }
.feed-notes { font-size: 14px; line-height: 1.7; color: var(--tx-1); white-space: pre-wrap; margin: 4px 0 6px; }
.feed-stats {
  list-style: none; padding: 0; margin: 0;
  display: flex; gap: 16px;
  flex-wrap: wrap;
  padding-top: 10px;
  border-top: 1px solid var(--line-1);
}
.feed-stats li { display: flex; align-items: baseline; gap: 4px; }
.feed-stats .n { font-size: 18px; font-weight: 600; color: var(--tx-1); font-family: 'JetBrains Mono', ui-monospace, monospace; }
.feed-stats .lbl { font-size: 11px; color: var(--tx-3); letter-spacing: .14em; }
</style>
