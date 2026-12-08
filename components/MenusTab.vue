<script setup lang="ts">
import { ref, computed } from 'vue'
import type { MenuDetail, MenuSummary } from '../types'
import { menus, me, loading, errorMsg, okMsg, tab, inProgress, canManage, loadMenus } from '../store'
import { fmtTime } from '../utils'
import MenuBuilderModal from './MenuBuilderModal.vue'

const menuDetail = ref<MenuDetail | null>(null)

async function openMenu(id: number, forceReload = false) {
  if (!forceReload && menuDetail.value?.menu.id === id) {
    menuDetail.value = null
    return
  }
  errorMsg.value = ''
  loading.value = true
  try {
    const r = await fetch(`/api/fitness/menus/${id}`, { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    menuDetail.value = await r.json()
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
  finally { loading.value = false }
}

async function deleteMenu(id: number, name: string) {
  const typed = prompt(`刪除菜單「${name}」？歷史紀錄會保留（menu_id 清空），但菜單本身會消失。\n\n請輸入菜單名稱以確認刪除：`)
  if (typed === null) return
  if (typed.trim() !== name) { errorMsg.value = '名稱不符，已取消刪除'; return }
  try {
    const r = await fetch(`/api/fitness/menus/${id}`, { method: 'DELETE', credentials: 'include' })
    if (!r.ok) {
      const err = await r.json().catch(() => ({}))
      throw new Error(err?.statusMessage || `HTTP ${r.status}`)
    }
    menus.value = menus.value.filter(m => m.id !== id)
    if (menuDetail.value?.menu.id === id) menuDetail.value = null
    okMsg.value = `✓ 已刪除「${name}」，歷史紀錄保留`
  } catch (e: any) { errorMsg.value = e?.message || '刪除失敗' }
}

async function startLog(menuId: number) {
  errorMsg.value = ''
  okMsg.value = ''
  try {
    const r = await fetch('/api/fitness/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ menuId }),
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    inProgress.value = true
    if (d.resumed) okMsg.value = '已接續未完成的訓練 (請先完成或新開另一筆)'
    tab.value = 'log'
  } catch (e: any) { errorMsg.value = e?.message || '開始失敗' }
}

// 搜尋 / 篩選
const menuSearch = ref('')
const menuCreatorFilter = ref('__ALL__')
const menuCreators = computed(() => {
  const map = new Map<number, string>()
  for (const m of menus.value) map.set(m.created_by, m.created_by_username)
  return Array.from(map, ([id, username]) => ({ id, username }))
    .sort((a, b) => a.username.localeCompare(b.username))
})
const filteredMenus = computed(() => {
  const kw = menuSearch.value.trim().toLowerCase()
  const creator = menuCreatorFilter.value
  return menus.value.filter((m) => {
    if (creator !== '__ALL__' && String(m.created_by) !== creator) return false
    if (kw) {
      const hay = `${m.name} ${m.description || ''} ${m.created_by_username}`.toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })
})

// 新增/編輯菜單 modal
const builderOpen = ref(false)
const builderTargetMenu = ref<MenuSummary | null>(null)
function openBuilder() { builderTargetMenu.value = null; builderOpen.value = true }
function openEditMenu(m: MenuSummary) { builderTargetMenu.value = m; builderOpen.value = true }
async function onBuilderSaved(editedId: number | null) {
  builderOpen.value = false
  await loadMenus()
  if (editedId && menuDetail.value?.menu.id === editedId) await openMenu(editedId, true)
}
</script>

<template>
  <section class="page">
    <header class="head">
      <div>
        <p class="kicker">MENUS</p>
        <h2>健身菜單</h2>
      </div>
      <button class="btn-primary" @click="openBuilder">+ 新增菜單</button>
    </header>

    <div v-if="menus.length" class="menu-filters">
      <input
        v-model="menuSearch"
        type="search"
        class="ex-select menu-search"
        placeholder="🔍 搜尋菜單名稱 / 描述 / 建立者"
      />
      <label class="filter-field">
        <span class="filter-label">建立者</span>
        <select v-model="menuCreatorFilter" class="ex-select">
          <option value="__ALL__">所有人 ({{ menuCreators.length }})</option>
          <option v-for="c in menuCreators" :key="c.id" :value="String(c.id)">{{ c.username }}</option>
        </select>
      </label>
      <button
        v-if="menuSearch || menuCreatorFilter !== '__ALL__'"
        class="btn-ghost small"
        @click="() => { menuSearch = ''; menuCreatorFilter = '__ALL__' }"
      >× 清除</button>
    </div>

    <div v-if="loading && !menus.length" class="muted">LOADING…</div>
    <div v-else-if="!menus.length" class="empty">尚無菜單，點上方「+ 新增菜單」開始</div>
    <div v-else-if="!filteredMenus.length" class="empty">找不到符合條件的菜單，試著放寬搜尋。</div>

    <div v-else class="menu-list">
      <article v-for="m in filteredMenus" :key="m.id" :class="['menu-card', { expanded: menuDetail?.menu.id === m.id }]">
        <div class="menu-head">
          <div>
            <h3>{{ m.name }}</h3>
            <p class="muted">{{ m.description || '—' }}</p>
            <p class="meta">建立者 {{ m.created_by_username }} · {{ m.exercise_count }} 個動作 · {{ fmtTime(m.created_at) }}</p>
          </div>
          <div class="menu-actions">
            <button class="btn-ghost" @click="openMenu(m.id)">
              {{ menuDetail?.menu.id === m.id ? '收合 ▴' : '查看 ▾' }}
            </button>
            <button class="btn-primary" @click="startLog(m.id)">▶ 開始紀錄</button>
            <button v-if="canManage(m)" class="btn-ghost small" @click="openEditMenu(m)">編輯</button>
            <button v-if="canManage(m)" class="btn-ghost danger small" @click="deleteMenu(m.id, m.name)">刪除</button>
          </div>
        </div>

        <div v-if="menuDetail?.menu.id === m.id" class="menu-detail">
          <div v-for="g in menuDetail.groups" :key="g.position" class="group">
            <p class="group-label">
              <span class="kicker">POSITION {{ g.position }}</span>
              <span v-if="g.exercises.length > 1" class="superset-badge">SUPERSET ×{{ g.exercises.length }}</span>
            </p>
            <ul class="ex-list">
              <li v-for="ex in g.exercises" :key="ex.id">
                <span class="ex-name">{{ ex.name }}</span>
                <span v-if="ex.target_sets || ex.target_reps" class="ex-target">
                  {{ ex.target_sets || '?' }} × {{ ex.target_reps || '?' }}
                </span>
                <span v-if="ex.notes" class="ex-notes">— {{ ex.notes }}</span>
              </li>
            </ul>
          </div>
        </div>
      </article>
    </div>

    <MenuBuilderModal
      v-if="builderOpen"
      :menu="builderTargetMenu"
      @close="builderOpen = false"
      @saved="onBuilderSaved"
    />
  </section>
</template>

<style scoped>
.menu-filters {
  display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end;
  margin-bottom: 16px;
}
.menu-search { flex: 1 1 240px; min-width: 180px; }
.menu-list { display: flex; flex-direction: column; gap: 12px; }
.menu-card {
  background: var(--bg-tile);
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  padding: 18px 22px;
  transition: border-color .15s;
}
.menu-card:hover { border-color: var(--line-3); }
.menu-card.expanded { border-color: var(--tx-3); }
.menu-head { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.menu-head h3 { font-size: 17px; font-weight: 500; margin-bottom: 4px; }
.menu-head .meta { font-size: 11.5px; color: var(--tx-3); margin-top: 8px; letter-spacing: .04em; }
.menu-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-start; }

.menu-detail {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--line-2);
  display: flex; flex-direction: column; gap: 14px;
}
.group-label { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; }
.superset-badge {
  font-size: 10px; letter-spacing: .14em; font-weight: 500;
  color: #fbbf24;
  background: rgba(245, 158, 11, .10);
  border: 1px solid rgba(245, 158, 11, .30);
  padding: 2px 8px; border-radius: 999px;
}
.ex-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
.ex-list li { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; font-size: 13.5px; }
.ex-name { color: var(--tx-1); font-weight: 500; }
.ex-target {
  color: var(--tx-2);
  background: var(--bg-input);
  border: 1px solid var(--line-2);
  padding: 1px 8px; border-radius: 999px;
  font-size: 11.5px;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
}
.ex-notes { color: var(--tx-3); font-size: 12.5px; }
</style>
