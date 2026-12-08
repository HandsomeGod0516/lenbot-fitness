<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import type { StatRow, MyLogRow, DaySetRow, MenuDetail, ChartData } from '../types'
import { menus, loading, errorMsg } from '../store'
import { colorFor, fmtTime } from '../utils'
import GrowthChart from './GrowthChart.vue'
import MyLogsHistory from './MyLogsHistory.vue'

const stats = ref<StatRow[]>([])
const myLogs = ref<MyLogRow[]>([])

async function loadStats() {
  loading.value = true
  errorMsg.value = ''
  try {
    const r = await fetch('/api/fitness/stats', { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    stats.value = d.stats
    myLogs.value = d.myLogs
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
  finally { loading.value = false }
}
onMounted(loadStats)

// 下拉選單：菜單 + 動作 + 使用者 + 日期區間 + 指標 + 排序
const selectedExercise = ref<string>('__ALL__')
const selectedUser = ref<string>('__ALL__')
const selectedMenu = ref<string>('__ALL__')
type MetricType = 'max_weight' | 'total_volume'
type SortMode = 'name' | 'recent' | 'volume'
const dateFrom = ref<string>('')
const dateTo = ref<string>('')
const selectedMetric = ref<MetricType>('max_weight')
const selectedSort = ref<SortMode>('name')
const mobileFiltersOpen = ref(false)

const activeFilterCount = computed(() => {
  let n = 0
  if (selectedMenu.value !== '__ALL__') n++
  if (selectedExercise.value !== '__ALL__') n++
  if (selectedUser.value !== '__ALL__') n++
  if (dateFrom.value || dateTo.value) n++
  if (selectedMetric.value !== 'max_weight') n++
  if (selectedSort.value !== 'name') n++
  return n
})

function resetAllFilters() {
  selectedMenu.value = '__ALL__'
  selectedExercise.value = '__ALL__'
  selectedUser.value = '__ALL__'
  dateFrom.value = ''
  dateTo.value = ''
  selectedMetric.value = 'max_weight'
  selectedSort.value = 'name'
}

// 菜單 → 該菜單包含的動作名稱 (用於過濾 charts)
const menuExerciseNames = ref<Map<number, Set<string>>>(new Map())
async function ensureMenuExercises(menuId: number) {
  if (menuExerciseNames.value.has(menuId)) return
  try {
    const r = await fetch(`/api/fitness/menus/${menuId}`, { credentials: 'include' })
    if (!r.ok) return
    const d = await r.json() as MenuDetail
    const names = new Set<string>()
    for (const g of d.groups) for (const ex of g.exercises) names.add(ex.name)
    menuExerciseNames.value.set(menuId, names)
    menuExerciseNames.value = new Map(menuExerciseNames.value)
  } catch { /* ignore */ }
}
watch(selectedMenu, (v) => { if (v !== '__ALL__') ensureMenuExercises(Number(v)) })

const metricLabel = computed(() => selectedMetric.value === 'max_weight' ? 'kg' : 'vol')
const metricCaption = computed(() => selectedMetric.value === 'max_weight' ? '最大重量' : '訓練總量')

// 把 stats 按 exercise 分組，每個 exercise 內按 user 分組
const chartsByExercise = computed<ChartData[]>(() => {
  const from = dateFrom.value || null
  const to = dateTo.value || null
  const byEx = new Map<string, Map<number, { userId: number; username: string; points: { day: string; value: number }[] }>>()
  for (const r of stats.value) {
    if (from && r.day < from) continue
    if (to && r.day > to) continue
    const v = selectedMetric.value === 'max_weight'
      ? (r.max_weight ? Number(r.max_weight) : null)
      : (r.total_volume ? Number(r.total_volume) : null)
    if (v === null || isNaN(v)) continue
    let users = byEx.get(r.exercise_name)
    if (!users) { users = new Map(); byEx.set(r.exercise_name, users) }
    let series = users.get(r.user_id)
    if (!series) {
      series = { userId: r.user_id, username: r.display_name || r.username, points: [] }
      users.set(r.user_id, series)
    }
    series.points.push({ day: r.day, value: v })
  }
  const out: ChartData[] = []
  for (const [name, users] of byEx) out.push({ exerciseName: name, series: Array.from(users.values()) })
  return out.sort((a, b) => a.exerciseName.localeCompare(b.exerciseName))
})

const allUsers = computed(() => {
  const map = new Map<number, { id: number; name: string }>()
  for (const r of stats.value) {
    if (!map.has(r.user_id)) map.set(r.user_id, { id: r.user_id, name: r.display_name || r.username })
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
})

function chartLastDay(c: ChartData): string {
  let last = ''
  for (const s of c.series) for (const p of s.points) if (p.day > last) last = p.day
  return last
}
function chartPointCount(c: ChartData): number {
  let n = 0
  for (const s of c.series) n += s.points.length
  return n
}

const visibleCharts = computed(() => {
  let list = chartsByExercise.value
  if (selectedMenu.value !== '__ALL__') {
    const names = menuExerciseNames.value.get(Number(selectedMenu.value))
    if (names) list = list.filter(c => names.has(c.exerciseName))
    else list = []
  }
  if (selectedExercise.value !== '__ALL__') {
    list = list.filter(c => c.exerciseName === selectedExercise.value)
  }
  if (selectedUser.value !== '__ALL__') {
    const uid = Number(selectedUser.value)
    list = list
      .map(c => ({ exerciseName: c.exerciseName, series: c.series.filter(s => s.userId === uid) }))
      .filter(c => c.series.length > 0)
  }
  const sortMode = selectedSort.value
  list = [...list].sort((a, b) => {
    if (sortMode === 'recent') return chartLastDay(b).localeCompare(chartLastDay(a))
    if (sortMode === 'volume') return chartPointCount(b) - chartPointCount(a)
    return a.exerciseName.localeCompare(b.exerciseName)
  })
  return list
})

// ---- 點圖表的某個點 → 該日該動作所有人的詳細 sets ----
interface DetailGroup { key: string; label: string; dotColor: string; sets: DaySetRow[] }
const dayDetailFor = ref<{ exerciseName: string; day: string; userName: string | null } | null>(null)
const dayDetailSets = ref<DaySetRow[]>([])
const dayDetailLoading = ref(false)

async function openDayDetail(exerciseName: string, day: string, userId?: number, userName?: string) {
  day = String(day).slice(0, 10)
  closeUserHistory()
  dayDetailFor.value = { exerciseName, day, userName: userName ?? null }
  dayDetailSets.value = []
  dayDetailLoading.value = true
  try {
    let url = `/api/fitness/sets?day=${encodeURIComponent(day)}&exercise=${encodeURIComponent(exerciseName)}`
    if (userId) url += `&user=${userId}`
    const r = await fetch(url, { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    dayDetailSets.value = d.sets || []
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
  finally { dayDetailLoading.value = false }
}
function closeDayDetail() { dayDetailFor.value = null; dayDetailSets.value = [] }

const dayDetailGroups = computed<DetailGroup[]>(() => {
  const map = new Map<string, DetailGroup>()
  for (const s of dayDetailSets.value) {
    const key = String(s.user_id)
    let g = map.get(key)
    if (!g) {
      const label = s.display_name || s.username
      g = { key, label, dotColor: colorFor(label), sets: [] }
      map.set(key, g)
    }
    g.sets.push(s)
  }
  return Array.from(map.values())
})

// ---- 點圖例的使用者名字 → 該使用者這個動作的完整歷史 (不限日期) ----
const userHistoryFor = ref<{ exerciseName: string; userName: string } | null>(null)
const userHistorySets = ref<DaySetRow[]>([])
const userHistoryLoading = ref(false)

async function openUserHistory(exerciseName: string, userId: number, userName: string) {
  closeDayDetail()
  userHistoryFor.value = { exerciseName, userName }
  userHistorySets.value = []
  userHistoryLoading.value = true
  try {
    const url = `/api/fitness/sets?exercise=${encodeURIComponent(exerciseName)}&user=${userId}`
    const r = await fetch(url, { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    userHistorySets.value = d.sets || []
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
  finally { userHistoryLoading.value = false }
}
function closeUserHistory() { userHistoryFor.value = null; userHistorySets.value = [] }

const userHistoryGroups = computed<DetailGroup[]>(() => {
  const seen = new Set<string>()
  const order: string[] = []
  const map = new Map<string, DetailGroup>()
  for (const s of userHistorySets.value) {
    const day = s.performed_at.slice(0, 10)
    if (!seen.has(day)) { seen.add(day); order.push(day) }
    let g = map.get(day)
    if (!g) {
      const label = s.display_name || s.username
      g = { key: day, label: day, dotColor: colorFor(label), sets: [] }
      map.set(day, g)
    }
    g.sets.push(s)
  }
  return order.map(day => map.get(day)!)
})
</script>

<template>
  <section class="page">
    <header class="head">
      <div>
        <p class="kicker">DASHBOARD</p>
        <h2>大家的成長曲線</h2>
      </div>
      <div class="mobile-filter-bar">
        <button
          type="button"
          class="btn-ghost small filter-toggle"
          @click="mobileFiltersOpen = !mobileFiltersOpen"
        >
          篩選與排序
          <span v-if="activeFilterCount" class="filter-badge">{{ activeFilterCount }}</span>
          <span>{{ mobileFiltersOpen ? '▴' : '▾' }}</span>
        </button>
        <button v-if="activeFilterCount" type="button" class="btn-ghost small" @click="resetAllFilters">× 重設</button>
        <button type="button" class="btn-ghost small" @click="loadStats">↻</button>
      </div>
      <div :class="['head-actions', { open: mobileFiltersOpen }]">
        <label class="filter-field">
          <span class="filter-label">菜單</span>
          <select v-model="selectedMenu" class="ex-select" :disabled="!menus.length">
            <option value="__ALL__">所有菜單 ({{ menus.length }})</option>
            <option v-for="m in menus" :key="m.id" :value="String(m.id)">{{ m.name }}</option>
          </select>
        </label>
        <label class="filter-field">
          <span class="filter-label">動作</span>
          <select v-model="selectedExercise" class="ex-select" :disabled="!chartsByExercise.length">
            <option value="__ALL__">所有動作 ({{ chartsByExercise.length }})</option>
            <option v-for="c in chartsByExercise" :key="c.exerciseName" :value="c.exerciseName">{{ c.exerciseName }}</option>
          </select>
        </label>
        <label class="filter-field">
          <span class="filter-label">使用者</span>
          <select v-model="selectedUser" class="ex-select" :disabled="!allUsers.length">
            <option value="__ALL__">所有使用者 ({{ allUsers.length }})</option>
            <option v-for="u in allUsers" :key="u.id" :value="String(u.id)">{{ u.name }}</option>
          </select>
        </label>
        <div class="filter-field date-range-field">
          <span class="filter-label">日期區間</span>
          <div class="date-range">
            <input v-model="dateFrom" type="date" class="ex-select date-input" :max="dateTo || undefined" aria-label="起日" />
            <span class="date-sep">–</span>
            <input v-model="dateTo" type="date" class="ex-select date-input" :min="dateFrom || undefined" aria-label="迄日" />
          </div>
        </div>
        <label class="filter-field">
          <span class="filter-label">指標</span>
          <select v-model="selectedMetric" class="ex-select">
            <option value="max_weight">最大重量 (kg)</option>
            <option value="total_volume">訓練總量 (vol)</option>
          </select>
        </label>
        <label class="filter-field">
          <span class="filter-label">排序</span>
          <select v-model="selectedSort" class="ex-select">
            <option value="name">名稱</option>
            <option value="recent">最近活動</option>
            <option value="volume">最多資料點</option>
          </select>
        </label>
        <button v-if="activeFilterCount" class="btn-ghost small desktop-only" @click="resetAllFilters" title="重設所有篩選">× 重設</button>
        <button class="btn-ghost desktop-only" @click="loadStats">↻ 重新載入</button>
      </div>
    </header>

    <div v-if="loading && !chartsByExercise.length" class="muted">LOADING…</div>
    <div v-else-if="!chartsByExercise.length" class="empty">還沒有任何紀錄。先去記一次！</div>
    <div v-else-if="!visibleCharts.length" class="empty">目前篩選條件下沒有資料，試著放寬條件。</div>

    <div v-else class="charts">
      <article v-for="c in visibleCharts" :key="c.exerciseName" class="chart-card">
        <header class="chart-head">
          <h3>{{ c.exerciseName }}</h3>
          <p class="muted">{{ metricCaption }} · 點資料點看當天詳細，點下方名字看這個人的完整紀錄</p>
        </header>
        <GrowthChart
          :data="c"
          :y-label="metricLabel"
          :on-point-click="(day: string, uid: number, uname: string) => openDayDetail(c.exerciseName, day, uid, uname)"
        />
        <ul class="legend">
          <li v-for="s in c.series" :key="s.userId">
            <button type="button" class="legend-btn" @click="openUserHistory(c.exerciseName, s.userId, s.username)">
              <span class="legend-dot" :style="{ background: colorFor(s.username) }" />
              {{ s.username }} <em>{{ s.points.length }} 天</em>
              <span class="legend-arrow">›</span>
            </button>
          </li>
        </ul>

        <!-- 當日詳細 sets 面板 -->
        <div v-if="dayDetailFor && dayDetailFor.exerciseName === c.exerciseName" class="day-detail">
          <div class="day-detail-head">
            <p class="kicker">
              {{ dayDetailFor.day }} · {{ dayDetailFor.exerciseName }}<span v-if="dayDetailFor.userName"> · {{ dayDetailFor.userName }}</span>
            </p>
            <button class="ico-x" @click="closeDayDetail">×</button>
          </div>
          <div v-if="dayDetailLoading" class="muted">LOADING…</div>
          <div v-else-if="!dayDetailGroups.length" class="muted">當天沒有紀錄</div>
          <div v-else class="day-detail-body">
            <div v-for="g in dayDetailGroups" :key="g.key" class="day-group">
              <div class="day-group-head">
                <span class="user-dot" :style="{ background: g.dotColor }" />
                <span class="group-label-text">{{ g.label }}</span>
                <span class="group-count">{{ g.sets.length }} 組</span>
              </div>
              <ul class="day-set-list">
                <li v-for="s in g.sets" :key="s.log_id + '-' + s.set_number">
                  <span class="dset-num">#{{ s.set_number }}</span>
                  <span class="dset-body">
                    <span class="num">{{ s.weight_kg ?? '-' }}</span>
                    <span class="lbl">kg</span>
                    <span class="x">×</span>
                    <span class="num">{{ s.reps ?? '-' }}</span>
                    <span class="lbl">reps</span>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <!-- 使用者完整歷史紀錄面板 -->
        <div v-if="userHistoryFor && userHistoryFor.exerciseName === c.exerciseName" class="day-detail">
          <div class="day-detail-head">
            <p class="kicker">{{ userHistoryFor.userName }} · {{ userHistoryFor.exerciseName }} · 完整紀錄</p>
            <button class="ico-x" @click="closeUserHistory">×</button>
          </div>
          <div v-if="userHistoryLoading" class="muted">LOADING…</div>
          <div v-else-if="!userHistoryGroups.length" class="muted">還沒有紀錄</div>
          <div v-else class="day-detail-body">
            <div v-for="g in userHistoryGroups" :key="g.key" class="day-group">
              <div class="day-group-head">
                <span class="user-dot" :style="{ background: g.dotColor }" />
                <span class="group-label-text">{{ g.label }}</span>
                <span class="group-count">{{ g.sets.length }} 組</span>
              </div>
              <ul class="day-set-list">
                <li v-for="s in g.sets" :key="s.log_id + '-' + s.set_number">
                  <span class="dset-num">#{{ s.set_number }}</span>
                  <span class="dset-body">
                    <span class="num">{{ s.weight_kg ?? '-' }}</span>
                    <span class="lbl">kg</span>
                    <span class="x">×</span>
                    <span class="num">{{ s.reps ?? '-' }}</span>
                    <span class="lbl">reps</span>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </article>
    </div>

    <header class="head" style="margin-top: 32px">
      <div>
        <p class="kicker">MY RECENT</p>
        <h2>我最近的訓練</h2>
      </div>
    </header>
    <MyLogsHistory :logs="myLogs" />
  </section>
</template>

<style scoped>
/* 圖表要比其他分頁 (菜單/紀錄/留言板) 寬一點才不會留白，蓋掉 shared.css
   .page 預設的 1400px 上限。 */
@media (min-width: 768px) {
  .page { max-width: 1800px; }
}
.mobile-filter-bar { display: none; gap: 6px; align-items: center; }
.filter-toggle { display: inline-flex; align-items: center; gap: 6px; }
.filter-badge {
  min-width: 18px; height: 18px; padding: 0 5px;
  border-radius: 999px;
  background: var(--tx-1); color: #000;
  font-size: 10.5px; font-weight: 700;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  display: inline-grid; place-items: center;
}
.head-actions { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; width: 100%; }
@media (max-width: 767px) {
  .mobile-filter-bar { display: flex; }
  .desktop-only { display: none; }
  .head-actions { display: none; padding-top: 4px; }
  .head-actions.open { display: flex; }
}
.date-input {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  color-scheme: dark;
  min-width: 0;
  -webkit-appearance: none;
  appearance: none;
  text-align: left;
}
.date-input::-webkit-date-and-time-value { text-align: left; }
.date-range-field { flex: 1 1 260px; min-width: 220px; }
.date-range { display: flex; align-items: center; gap: 6px; }
.date-range .date-input { flex: 1 1 0; width: 100%; padding: 8px 8px; font-size: 12px; }
.date-sep { color: var(--tx-3); font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 14px; flex: 0 0 auto; }
@media (min-width: 768px) {
  .date-range-field { flex: 0 0 auto; min-width: 260px; }
}

.charts { display: flex; flex-direction: column; gap: 18px; }
.chart-card { background: var(--bg-tile); border: 1px solid var(--line-2); border-radius: var(--r-md); padding: 18px 22px; }
.chart-head h3 { font-size: 16px; font-weight: 500; margin-bottom: 4px; }

.legend { list-style: none; padding: 0; margin: 12px 0 0; display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; color: var(--tx-2); }
.legend-btn {
  display: inline-flex; align-items: center; gap: 6px;
  background: var(--bg-input);
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 4px 10px 4px 8px;
  color: var(--tx-2);
  cursor: pointer;
  transition: background .12s, border-color .12s, color .12s;
}
.legend-btn:hover { background: var(--hover-bg); color: var(--tx-1); border-color: var(--line-3); }
.legend-dot { width: 10px; height: 10px; border-radius: 999px; display: inline-block; flex-shrink: 0; }
.legend-btn em { color: var(--tx-3); font-style: normal; font-size: 11px; }
.legend-arrow { color: var(--tx-3); font-size: 13px; margin-left: 2px; }

/* 點圖表/圖例後出現的詳細 panel (當日 或 使用者完整歷史) */
.day-detail { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line-2); }
.day-detail-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.day-detail-head .kicker { font-size: 11px; letter-spacing: .14em; color: var(--tx-2); }
.ico-x {
  width: 28px; height: 28px;
  border-radius: 6px;
  background: transparent;
  color: var(--tx-3);
  border: 1px solid var(--line-2);
  font-size: 16px;
  cursor: pointer;
}
.ico-x:hover { background: rgba(255,255,255,.04); color: var(--tx-1); }

.day-detail-body { display: flex; flex-direction: column; gap: 12px; }
.day-group { background: var(--bg-input); border: 1px solid var(--line-1); border-radius: var(--r-sm); padding: 10px 12px; }
.day-group-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.user-dot { width: 10px; height: 10px; border-radius: 999px; }
.group-label-text { font-size: 13px; font-weight: 500; color: var(--tx-1); flex: 1; }
.group-count { font-size: 11px; color: var(--tx-3); font-family: 'JetBrains Mono', ui-monospace, monospace; }
.day-set-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 4px; }
.day-set-list li { display: grid; grid-template-columns: 40px 1fr; gap: 10px; align-items: center; padding: 4px 0; }
.dset-num { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: var(--tx-3); }
.dset-body { display: flex; align-items: baseline; gap: 4px; font-family: 'JetBrains Mono', ui-monospace, monospace; }
.dset-body .num { font-size: 14px; color: var(--tx-1); font-weight: 500; }
.dset-body .lbl { font-size: 10px; color: var(--tx-3); letter-spacing: .1em; }
.dset-body .x { color: var(--tx-3); margin: 0 4px; }
</style>
