<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import type { MenuDetail, InProgressSet } from '../types'
import { errorMsg, okMsg, tab, inProgress } from '../store'
import { todayYMD } from '../utils'

// =========================================================================
// 紀錄狀態 (逐 set 存檔、resume in-progress)
// =========================================================================
const logId = ref<number | null>(null)                  // 目前 in-progress log
const logMenuLoaded = ref<MenuDetail | null>(null)      // 該 log 的菜單詳細 (有 groups)
const logSets = ref<InProgressSet[]>([])                // 該 log 已存的所有 set
const currentPosition = ref(1)                          // 使用者目前停在哪個 position
const activeLaneIdx = ref(0)                             // group 內哪一個 lane (動作) 是 active
const activeField = ref<'weight' | 'reps'>('weight')    // keypad 寫到哪個 tile
const inputW = ref('')                                  // weight 輸入緩衝
const inputR = ref('')                                  // reps 輸入緩衝
const replaceOnNextDigit = ref(false)                   // 下一次按數字時要先清空當前欄位
const logNotes = ref('')                                // 整次訓練備註 (resume 用)

// 正在編輯的已存 set (事後編輯用；null = 目前是新增模式)
const editingSetId = ref<number | null>(null)
const submitting = ref(false)
const justApplied = ref(false)
let appliedTimer: ReturnType<typeof setTimeout> | null = null

// 完成訓練 modal
const showFinishModal = ref(false)
const finishNotes = ref('')
const finishDate = ref('')

const currentGroup = computed(() => {
  return logMenuLoaded.value?.groups.find(g => g.position === currentPosition.value) || null
})
const currentLane = computed(() => {
  return currentGroup.value?.exercises[activeLaneIdx.value] || null
})
const positionsCount = computed(() => logMenuLoaded.value?.groups.length || 0)
const positions = computed(() => logMenuLoaded.value?.groups.map(g => g.position).sort((a, b) => a - b) || [])
const currentPositionIdx = computed(() => positions.value.indexOf(currentPosition.value))
const hasNextPosition = computed(() => currentPositionIdx.value >= 0 && currentPositionIdx.value < positions.value.length - 1)
const hasPrevPosition = computed(() => currentPositionIdx.value > 0)
const progressPct = computed(() => {
  if (!positionsCount.value || currentPositionIdx.value < 0) return 0
  return Math.round(((currentPositionIdx.value + 1) / positionsCount.value) * 100)
})
function setsCountFor(exerciseId: number): number {
  return logSets.value.filter(s => s.exerciseId === exerciseId).length
}

const setsForCurrentLane = computed(() => {
  if (!currentLane.value) return []
  return logSets.value
    .filter(s => s.exerciseId === currentLane.value!.id)
    .sort((a, b) => a.setNumber - b.setNumber)
})
const totalVolumeForLane = computed(() => {
  return setsForCurrentLane.value.reduce((sum, s) =>
    sum + (Number(s.weightKg) || 0) * (s.reps || 0), 0,
  )
})

// ---- in-progress log lifecycle ----
async function resumeInProgress(): Promise<boolean> {
  try {
    const r = await fetch('/api/fitness/in-progress', { credentials: 'include' })
    if (!r.ok) return false
    const d = await r.json()
    if (!d.log) {
      logId.value = null
      logMenuLoaded.value = null
      logSets.value = []
      inProgress.value = false
      return false
    }
    logId.value = d.log.id
    inProgress.value = true
    currentPosition.value = d.log.current_position || 1
    logNotes.value = d.log.notes || ''
    logMenuLoaded.value = null
    if (d.log.menu_id) {
      const mr = await fetch(`/api/fitness/menus/${d.log.menu_id}`, { credentials: 'include' })
      if (mr.ok) logMenuLoaded.value = await mr.json()
    }
    logSets.value = (d.sets || []).map((s: any) => ({
      id: s.id,
      exerciseId: s.exercise_id,
      exerciseName: s.exercise_name,
      setNumber: s.set_number,
      weightKg: s.weight_kg !== null ? Number(s.weight_kg) : null,
      reps: s.reps,
    }))
    activeLaneIdx.value = 0
    activeField.value = 'weight'
    inputW.value = ''
    inputR.value = ''
    return true
  } catch { return false }
}

// ---- keypad ----
const setListRef = ref<HTMLElement | null>(null)
function scrollSetsToBottom() {
  nextTick(() => {
    const el = setListRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function setActiveField(f: 'weight' | 'reps') {
  activeField.value = f
  replaceOnNextDigit.value = true
  if (f === 'weight') scrollSetsToBottom()
}
function selectLane(idx: number) {
  activeLaneIdx.value = idx
  editingSetId.value = null
  activeField.value = 'weight'
  // 切換動作不清空目前顯示的重量與次數，但下一次按數字時自動清空該欄位再輸入
  replaceOnNextDigit.value = true
}

function applyLastSet() {
  if (!peekInfo.value) return
  inputW.value = peekInfo.value.weightKg != null ? String(peekInfo.value.weightKg) : ''
  inputR.value = peekInfo.value.reps != null ? String(peekInfo.value.reps) : ''
  replaceOnNextDigit.value = true
  justApplied.value = true
  if (appliedTimer) clearTimeout(appliedTimer)
  appliedTimer = setTimeout(() => { justApplied.value = false }, 420)
}

function pressDigit(d: string) {
  if (replaceOnNextDigit.value) {
    if (activeField.value === 'weight') inputW.value = ''
    else inputR.value = ''
    replaceOnNextDigit.value = false
  }
  if (activeField.value === 'weight') {
    if (inputW.value === '0') inputW.value = d
    else if (inputW.value.length < 6) inputW.value += d
  } else {
    if (inputR.value === '0') inputR.value = d
    else if (inputR.value.length < 4) inputR.value += d
  }
}
function pressDot() {
  if (activeField.value !== 'weight') return
  if (replaceOnNextDigit.value) {
    inputW.value = ''
    replaceOnNextDigit.value = false
  }
  if (!inputW.value.includes('.')) inputW.value = (inputW.value || '0') + '.'
}
function pressBackspace() {
  replaceOnNextDigit.value = false
  if (activeField.value === 'weight') inputW.value = inputW.value.slice(0, -1)
  else inputR.value = inputR.value.slice(0, -1)
}
function pressClear() {
  if (activeField.value === 'weight') inputW.value = ''
  else inputR.value = ''
  replaceOnNextDigit.value = false
}

// ---- 事後編輯：點某一組已存的 set，把值灌進 tiles，Confirm 變成更新而不是新增 ----
function startEditSet(s: InProgressSet) {
  editingSetId.value = s.id
  inputW.value = s.weightKg != null ? String(s.weightKg) : ''
  inputR.value = s.reps != null ? String(s.reps) : ''
  activeField.value = 'weight'
  replaceOnNextDigit.value = true
}
function cancelEditSet() {
  editingSetId.value = null
  inputW.value = ''
  inputR.value = ''
  replaceOnNextDigit.value = false
}

async function submitEditSet() {
  const id = editingSetId.value
  if (!logId.value || id == null || submitting.value) return
  const w = inputW.value ? parseFloat(inputW.value) : null
  const r = inputR.value ? parseInt(inputR.value) : null
  if (w === null && r === null) {
    errorMsg.value = '請至少輸入重量或次數'
    return
  }
  errorMsg.value = ''
  submitting.value = true
  try {
    const res = await fetch(`/api/fitness/logs/${logId.value}/sets/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ weightKg: w, reps: r }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const idx = logSets.value.findIndex(s => s.id === id)
    if (idx !== -1) logSets.value[idx] = { ...logSets.value[idx], weightKg: w, reps: r }
    cancelEditSet()
  } catch (e: any) { errorMsg.value = e?.message || '更新失敗' }
  finally { submitting.value = false }
}

async function pressConfirm() {
  if (submitting.value) return
  if (editingSetId.value !== null) { await submitEditSet(); return }
  if (!logId.value || !currentLane.value) return
  const w = inputW.value ? parseFloat(inputW.value) : null
  const r = inputR.value ? parseInt(inputR.value) : null
  if (w === null && r === null) {
    errorMsg.value = '請至少輸入重量或次數'
    return
  }
  errorMsg.value = ''
  submitting.value = true
  try {
    const res = await fetch(`/api/fitness/logs/${logId.value}/sets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        exerciseId: currentLane.value.id,
        exerciseName: currentLane.value.name,
        weightKg: w,
        reps: r,
      }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const d = await res.json()
    logSets.value.push({
      id: d.id,
      exerciseId: d.exerciseId,
      exerciseName: d.exerciseName,
      setNumber: d.setNumber,
      weightKg: d.weightKg,
      reps: d.reps,
    })
    // 送出後保留重量與 reps 數值，方便連續記錄同樣的組數；
    // 想改欄位時，按下第一個數字會自動取代舊值。
    activeField.value = 'reps'
    replaceOnNextDigit.value = true
    scrollSetsToBottom()
  } catch (e: any) { errorMsg.value = e?.message || '存檔失敗' }
  finally { submitting.value = false }
}

// ---- per-set delete ----
async function deleteRecordedSet(setId: number) {
  if (!logId.value) return
  if (!confirm('刪除這組？')) return
  try {
    await fetch(`/api/fitness/logs/${logId.value}/sets/${setId}`, {
      method: 'DELETE', credentials: 'include',
    })
    logSets.value = logSets.value.filter(s => s.id !== setId)
    if (editingSetId.value === setId) cancelEditSet()
  } catch (e: any) { errorMsg.value = e?.message || '刪除失敗' }
}

// ---- position navigation ----
async function patchLog(payload: any) {
  if (!logId.value) return
  await fetch(`/api/fitness/logs/${logId.value}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
}

async function nextPosition() {
  if (!hasNextPosition.value) return
  const newPos = positions.value[currentPositionIdx.value + 1]
  await patchLog({ currentPosition: newPos })
  currentPosition.value = newPos
  selectLane(0)
}
async function prevPosition() {
  if (!hasPrevPosition.value) return
  const newPos = positions.value[currentPositionIdx.value - 1]
  await patchLog({ currentPosition: newPos })
  currentPosition.value = newPos
  selectLane(0)
}

// ---- 完成 / 放棄 ----
function openFinishModal() {
  if (!logId.value) return
  finishNotes.value = logNotes.value || ''
  finishDate.value = todayYMD()
  showFinishModal.value = true
}

async function confirmFinish() {
  if (!logId.value) return
  errorMsg.value = ''
  try {
    const r = await fetch(`/api/fitness/logs/${logId.value}/finish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        notes: finishNotes.value.trim() || null,
        performedAt: finishDate.value || null,
      }),
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    okMsg.value = '✓ 訓練已完成'
    showFinishModal.value = false
    logId.value = null
    logMenuLoaded.value = null
    logSets.value = []
    inProgress.value = false
    tab.value = 'stats'
  } catch (e: any) { errorMsg.value = e?.message || '完成失敗' }
}

async function cancelLog() {
  if (!logId.value) return
  if (!confirm('放棄這次訓練？整筆 log 跟已記錄的組都會被刪掉、無法復原。')) return
  try {
    await fetch(`/api/fitness/logs/${logId.value}`, { method: 'DELETE', credentials: 'include' })
    logId.value = null
    logMenuLoaded.value = null
    logSets.value = []
    inProgress.value = false
    okMsg.value = '✓ 已放棄並刪除這次訓練'
    tab.value = 'menus'
  } catch (e: any) { errorMsg.value = e?.message || '刪除失敗' }
}

// =========================================================================
// 按住看上次同組數重量
// =========================================================================
interface LastSet { setNumber: number; weightKg: number | null; reps: number | null }
const lastSetsByExercise = ref<Map<string, LastSet[]>>(new Map())

async function ensureLastSets(exerciseName: string) {
  if (lastSetsByExercise.value.has(exerciseName)) return
  try {
    const r = await fetch(
      `/api/fitness/last-sets?exercise=${encodeURIComponent(exerciseName)}&excludeLogId=${logId.value ?? 0}`,
      { credentials: 'include' },
    )
    if (!r.ok) return
    const d = await r.json()
    const sets: LastSet[] = (d.sets || []).map((s: any) => ({
      setNumber: s.set_number,
      weightKg: s.weight_kg !== null ? Number(s.weight_kg) : null,
      reps: s.reps,
    }))
    lastSetsByExercise.value.set(exerciseName, sets)
    lastSetsByExercise.value = new Map(lastSetsByExercise.value)   // 觸發 reactivity
  } catch { /* ignore */ }
}
watch(currentLane, (lane) => { if (lane) ensureLastSets(lane.name) }, { immediate: true })

const peekTargetSetNumber = computed(() => {
  if (editingSetId.value !== null) {
    const s = logSets.value.find(s => s.id === editingSetId.value)
    if (s) return s.setNumber
  }
  return setsForCurrentLane.value.length + 1
})
const peekInfo = computed<LastSet | null>(() => {
  if (!currentLane.value) return null
  const arr = lastSetsByExercise.value.get(currentLane.value.name)
  if (!arr) return null
  return arr.find(s => s.setNumber === peekTargetSetNumber.value) || null
})

// =========================================================================
// 鍵盤操作 — 這個 tab 掛載期間生效
// =========================================================================
function onGlobalKeydown(e: KeyboardEvent) {
  if (!logId.value || !currentLane.value) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  if (e.metaKey || e.ctrlKey || e.altKey) return

  const k = e.key
  if (/^[0-9]$/.test(k)) { e.preventDefault(); pressDigit(k); return }
  if (k === '.')         { e.preventDefault(); pressDot();    return }
  if (k === 'Backspace') { e.preventDefault(); pressBackspace(); return }
  if (k === 'Enter')     { e.preventDefault(); pressConfirm(); return }
  if (k === 'Escape' || k.toLowerCase() === 'c') {
    e.preventDefault(); pressClear(); return
  }
  if (k.toLowerCase() === 'w') { e.preventDefault(); setActiveField('weight'); return }
  if (k.toLowerCase() === 'r') { e.preventDefault(); setActiveField('reps');   return }
}

onMounted(async () => {
  window.addEventListener('keydown', onGlobalKeydown)
  await resumeInProgress()
})
onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<template>
  <section class="page log-page">
    <div v-if="!logId" class="empty">
      請先到「菜單」tab 選一份菜單，按「▶ 開始紀錄」進來。
    </div>

    <template v-else-if="!logMenuLoaded || !currentGroup">
      <div class="orphan-log">
        <p class="orphan-title">⚠ 這次訓練無法繼續</p>
        <p class="muted">
          {{ !logMenuLoaded
            ? '這次訓練使用的菜單已被刪除，找不到動作內容。'
            : '這份菜單沒有任何動作資料。' }}
        </p>
        <p v-if="logSets.length" class="muted">
          已經記錄 {{ logSets.length }} 組，可以「完成並保存」留到歷史紀錄，或直接放棄。
        </p>
        <div class="orphan-actions">
          <button v-if="logSets.length" class="btn-primary" @click="openFinishModal">✓ 完成並保存</button>
          <button class="btn-ghost danger" @click="cancelLog">🗑 放棄這次訓練</button>
        </div>
      </div>
    </template>

    <template v-else>
      <header class="pos-nav">
        <button class="ico-btn" :disabled="!hasPrevPosition" @click="prevPosition" aria-label="上一個動作">‹</button>
        <div class="pos-label">
          <p class="ex-sub">
            <span v-if="currentGroup.exercises.length == 1" class="ex-title">{{ currentGroup.exercises[0].name }}</span>
            <span v-if="setsForCurrentLane.length" class="ex-sets-pill">{{ setsForCurrentLane.length }} 組</span>
            <span v-if="currentLane?.target_sets || currentLane?.target_reps" class="ex-target">
              建議 {{ currentLane.target_sets || '?' }} × {{ currentLane.target_reps || '?' }}
            </span>
          </p>
          <span class="pos-num">{{ currentPositionIdx + 1 }} / {{ positionsCount }}</span>
          <p class="vol">
            <span class="vol-num">{{ totalVolumeForLane.toFixed(0) }}</span>
            <span class="vol-unit">kg total</span>
          </p>
        </div>
        <button class="ico-btn" :disabled="!hasNextPosition" @click="nextPosition" aria-label="下一個動作">›</button>
        <div class="pos-progress" aria-hidden="true">
          <span class="pos-progress-bar" :style="{ width: `${progressPct}%` }" />
        </div>
      </header>

      <div v-if="currentGroup.exercises.length > 1" class="lane-tabs">
        <button
          v-for="(ex, i) in currentGroup.exercises"
          :key="ex.id"
          :class="['lane-tab', { active: activeLaneIdx === i }]"
          @click="selectLane(i)"
        >
          <span class="lane-name">{{ ex.name }}</span>
          <span v-if="setsCountFor(ex.id)" class="lane-count">{{ setsCountFor(ex.id) }}</span>
        </button>
      </div>

      <div class="log-body">
        <div class="log-left" ref="setListRef">
          <ul class="set-list">
            <li
              v-for="s in setsForCurrentLane"
              :key="s.id"
              :class="['set-li', { editing: editingSetId === s.id }]"
            >
              <span class="set-li-num">{{ s.setNumber }}</span>
              <button type="button" class="set-li-body" @click="startEditSet(s)" title="點擊編輯這組">
                <span class="num">{{ s.weightKg ?? '-' }}</span>
                <span class="lbl">kg</span>
                <span class="x">×</span>
                <span class="num">{{ s.reps ?? '-' }}</span>
                <span class="lbl">reps</span>
              </button>
              <button class="trash" @click="deleteRecordedSet(s.id)" title="刪除">🗑</button>
            </li>
            <li v-if="!setsForCurrentLane.length" class="set-li empty-li">
              這個動作還沒紀錄任何組
            </li>
          </ul>
        </div>

        <div class="log-right">
          <div v-if="editingSetId !== null" class="editing-banner">
            <span>正在編輯第 {{ peekTargetSetNumber }} 組</span>
            <button class="btn-ghost tiny" @click="cancelEditSet">取消編輯</button>
          </div>

          <div class="keypad-section">
            <div v-if="editingSetId === null" class="log-actions">
              <button
                type="button"
                class="finish-dot"
                title="完成訓練"
                aria-label="完成訓練"
                @click="openFinishModal"
              >✓ 結束</button>
            </div>

            <div class="tiles">
              <button type="button" :class="['tile', { active: activeField === 'weight', flash: justApplied }]" @click="setActiveField('weight')">
                <span class="tile-val">{{ inputW || '0' }}</span>
                <span class="tile-unit">kg</span>
              </button>

              <button
                type="button"
                :class="['last-set', { flash: justApplied }]"
                :disabled="!peekInfo"
                :title="peekInfo ? `點擊帶入上次第 ${peekTargetSetNumber} 組` : '沒有上次紀錄'"
                @click="applyLastSet"
              >
                <span class="last-lbl">上次<template v-if="peekInfo"> ↙</template></span>
                <span class="last-val" :class="{ muted: !peekInfo }">
                  {{ peekInfo ? `${peekInfo.weightKg ?? '-'}×${peekInfo.reps ?? '-'}` : '—' }}
                </span>
              </button>

              <button type="button" :class="['tile', { active: activeField === 'reps', flash: justApplied }]" @click="setActiveField('reps')">
                <span class="tile-val">{{ inputR || '0' }}</span>
                <span class="tile-unit">reps</span>
              </button>
            </div>

            <div class="keypad">
              <button class="key" @click="pressDigit('7')">7</button>
              <button class="key" @click="pressDigit('8')">8</button>
              <button class="key" @click="pressDigit('9')">9</button>
              <button class="key fn" @click="pressBackspace">⌫</button>

              <button class="key" @click="pressDigit('4')">4</button>
              <button class="key" @click="pressDigit('5')">5</button>
              <button class="key" @click="pressDigit('6')">6</button>
              <button class="key fn" @click="pressClear">C</button>

              <button class="key" @click="pressDigit('1')">1</button>
              <button class="key" @click="pressDigit('2')">2</button>
              <button class="key" @click="pressDigit('3')">3</button>
              <button :class="['key', 'confirm', { editing: editingSetId !== null }]" :disabled="submitting" @click="pressConfirm">✓</button>

              <button class="key dot" @click="pressDot">.</button>
              <button class="key zero" @click="pressDigit('0')">0</button>
              <button class="key cancel" @click="cancelLog" title="放棄這次訓練">放棄</button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Finish modal -->
    <div v-if="showFinishModal" class="overlay" @click.self="showFinishModal = false">
      <div class="finish-modal">
        <header class="finish-head">
          <div>
            <p class="kicker">FINISH</p>
            <h3>完成訓練</h3>
          </div>
          <button class="ico" @click="showFinishModal = false">×</button>
        </header>
        <div class="finish-body">
          <label class="field">
            <span>訓練日期</span>
            <input v-model="finishDate" type="date" class="finish-date" />
            <small class="hint">忘記填寫的可以改成當天日期補填</small>
          </label>
          <label class="field">
            <span>備註 (選填)</span>
            <textarea
              v-model="finishNotes"
              rows="4"
              placeholder="今天感受、配重、注意事項… 留空就不會出現在留言板"
            />
          </label>
        </div>
        <footer class="finish-foot">
          <button class="btn-ghost" @click="showFinishModal = false">取消</button>
          <button class="btn-primary" @click="confirmFinish">✓ 確認完成</button>
        </footer>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* ==================== 紀錄頁 (RWD: 手機單欄 / 桌機左右兩欄) ==================== */
.log-page { display: flex; flex-direction: column; gap: 14px; width: 100%; }
@media (max-width: 767px) {
  .log-page {
    max-width: 540px;
    align-self: center;
    gap: 8px;
    height: calc(100dvh - 130px);
    min-height: 0;
  }
}

/* 孤兒訓練 (菜單已被刪除) 的提示 + 出口 */
.orphan-log {
  text-align: center; padding: 48px 24px;
  background: var(--bg-tile);
  border: 1px solid var(--line-3);
  border-radius: var(--r-md);
  display: flex; flex-direction: column; gap: 12px; align-items: center;
}
.orphan-title { font-size: 16px; font-weight: 600; color: var(--danger); }
.orphan-actions { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; margin-top: 8px; }

/* 主體 = set-list (左) + keypad (右) */
.log-body { display: flex; flex-direction: column; gap: 14px; }
.log-left { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.log-right { display: flex; flex-direction: column; gap: 14px; }
@media (max-width: 767px) {
  .log-body { flex: 1; min-height: 0; gap: 8px; }
  .log-left { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
  .log-right { flex: 0 0 auto; gap: 8px; }
}
@media (min-width: 768px) {
  .log-body { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 24px; align-items: start; }
  .log-right { position: sticky; top: 16px; }
}

.pos-nav {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: 34px 1fr 34px;
  align-items: center;
  gap: 10px;
  padding: 6px 12px 8px;
  background: var(--bg-tile);
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
}
.pos-progress {
  position: absolute;
  left: 0; right: 0; bottom: 0;
  height: 2px;
  background: rgba(255,255,255,.06);
}
.pos-progress-bar {
  display: block;
  height: 100%;
  background: var(--tx-1);
  opacity: .55;
  transition: width .22s ease;
}
@media (max-width: 767px) {
  .pos-nav { padding: 7px 8px 9px; gap: 8px; grid-template-columns: 44px 1fr 44px; }
}
.ico-btn {
  width: 30px; height: 30px;
  border-radius: var(--r-sm);
  background: var(--bg-input);
  border: 1px solid var(--line-2);
  color: var(--tx-1);
  font-size: 16px;
  cursor: pointer;
  transition: background .12s, color .12s;
  display: grid; place-items: center;
}
.ico-btn:hover:not(:disabled) { background: var(--hover-bg); }
.ico-btn:disabled { opacity: .25; cursor: not-allowed; }
@media (max-width: 767px) { .ico-btn { width: 44px; height: 44px; font-size: 22px; } }

.pos-label { display: flex; align-items: baseline; justify-content: center; gap: 8px; }
@media (max-width: 767px) { .pos-label { flex-wrap: wrap; gap: 10px; row-gap: 2px; } }
.pos-label .kicker { font-size: 9.5px; letter-spacing: .22em; }
.pos-num { font-size: 13px; font-weight: 600; font-family: 'JetBrains Mono', ui-monospace, monospace; }
@media (max-width: 767px) { .pos-num { font-size: 15px; } }

.ex-sub { display: inline-flex; align-items: baseline; flex-wrap: wrap; justify-content: center; gap: 6px; font-size: 12px; color: var(--tx-3); margin-top: 4px; }
.ex-title { color: var(--tx-1); font-weight: 500; }
.ex-sets-pill { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: var(--tx-2); }
@media (max-width: 767px) { .ex-sub { font-size: 13px; color: var(--tx-2); margin-top: 0; } }
.ex-target { margin-left: 0; }
@media (max-width: 767px) { .ex-target { font-size: 11px; } }

.vol { display: flex; align-items: baseline; gap: 5px; margin: 0; }
.vol-num { font-size: 26px; font-weight: 600; line-height: 1; font-family: 'JetBrains Mono', ui-monospace, monospace; color: var(--tx-1); }
.vol-unit { font-size: 10px; color: var(--tx-3); letter-spacing: .14em; }
@media (max-width: 767px) { .vol-num { font-size: 18px; } .vol-unit { font-size: 10px; } }

/* lane tabs (superset) */
.lane-tabs { display: flex; gap: 6px; flex-wrap: wrap; padding: 6px; background: var(--bg-tile); border: 1px solid var(--line-2); border-radius: var(--r-md); }
.lane-tab {
  flex: 1; min-width: 0;
  padding: 9px 11px;
  background: transparent;
  color: var(--tx-2);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  transition: background .12s, border-color .12s, color .12s;
}
.lane-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lane-count {
  flex-shrink: 0;
  min-width: 20px; height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  display: inline-grid; place-items: center;
  background: rgba(255,255,255,.08);
  color: var(--tx-2);
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 11px; font-weight: 600;
}
.lane-tab.active .lane-count { background: rgba(0,0,0,.16); color: #000; }
.lane-tab:hover { background: rgba(255,255,255,.04); color: var(--tx-1); }
.lane-tab.active { background: var(--tx-1); color: #000; border-color: var(--tx-1); font-weight: 500; }
@media (max-width: 767px) { .lane-tab { font-size: 13px; padding: 8px 10px; } }

/* 已紀錄 sets list */
.set-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 3px; }
@media (max-width: 767px) {
  .set-list { display: grid; grid-template-columns: repeat(2, 1fr); gap: 5px; }
}
.set-li {
  display: grid;
  grid-template-columns: 24px 1fr 26px;
  gap: 8px;
  align-items: center;
  padding: 4px 10px;
  background: var(--bg-tile);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
}
.set-li.editing { border-color: var(--tx-1); background: rgba(255,255,255,.06); }
@media (max-width: 767px) { .set-li { padding: 4px 7px; grid-template-columns: 21px 1fr 26px; gap: 6px; } }
.set-li-num {
  width: 24px; height: 24px;
  display: grid; place-items: center;
  background: var(--bg-input);
  border-radius: 6px;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 12px; font-weight: 600; color: var(--tx-1);
}
@media (max-width: 767px) { .set-li-num { width: 21px; height: 21px; font-size: 11px; border-radius: 6px; } }
.set-li-body {
  display: flex; align-items: baseline; gap: 6px;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  background: none; border: none; padding: 0; text-align: left; width: 100%; cursor: pointer;
}
.set-li-body .num { font-size: 18px; color: var(--tx-1); font-weight: 600; line-height: 1; }
.set-li-body .lbl { font-size: 10px; color: var(--tx-3); letter-spacing: .1em; }
.set-li-body .x { color: var(--tx-3); margin: 0 4px; font-size: 14px; }
@media (max-width: 767px) {
  .set-li-body { gap: 4px; }
  .set-li-body .num { font-size: 16px; }
  .set-li-body .lbl { font-size: 9.5px; color: var(--tx-3); }
  .set-li-body .lbl:last-child { display: none; }
  .set-li-body .x { font-size: 12px; margin: 0 2px; }
}
.trash {
  width: 26px; height: 26px;
  border-radius: 6px;
  background: transparent;
  border: 1px solid var(--line-2);
  color: var(--tx-3);
  font-size: 13px;
  cursor: pointer;
  transition: color .12s, background .12s;
}
.trash:hover { color: var(--danger); background: rgba(255,77,79,.08); }
@media (max-width: 767px) { .trash { width: 26px; height: 26px; font-size: 12px; } }
.empty-li { grid-template-columns: 1fr; color: var(--tx-3); font-size: 12.5px; text-align: center; padding: 12px; border-style: dashed; }
@media (max-width: 767px) { .empty-li { grid-column: 1 / -1; grid-template-columns: 1fr; padding: 10px 12px; font-size: 12.5px; } }

/* 正在編輯提示 */
.editing-banner {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: rgba(255,255,255,.06);
  border: 1px solid var(--tx-2);
  border-radius: var(--r-sm);
  font-size: 12.5px;
  color: var(--tx-1);
}

/* 完成訓練：縮成一個小圓點，避免跟下面鍵盤太近、手滑誤觸。
   手機版懸浮在 tiles (重量/次數) 正上方、靠右，貼近鍵盤區但不佔版面空間，
   捲動時也不會被內容推走。定位錨點是 .keypad-section，跟有沒有 lane-tabs
   或編輯提示列無關，位置不會跑掉。 */
.log-actions { display: flex; justify-content: flex-end; }
.finish-dot {
  height: 28px;
  padding: 0 11px;
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  background: rgba(0, 209, 138, .10);
  border: 1px solid rgba(0, 209, 138, .38);
  border-radius: 999px;
  color: var(--success);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: .04em;
  cursor: pointer;
  transition: background .12s, transform .05s;
}
.finish-dot:hover { background: rgba(0, 209, 138, .18); }
.finish-dot:active { transform: scale(.94); }
@media (max-width: 767px) {
  .keypad-section { position: relative; }
  .log-actions { position: absolute; top: -36px; right: 0; z-index: 15; }
  .finish-dot { height: 28px; padding: 0 10px; font-size: 11.5px; box-shadow: 0 6px 18px rgba(0,0,0,.5); backdrop-filter: blur(6px); }
}

/* 數字鍵盤區 */
.keypad-section { margin-top: 4px; display: flex; flex-direction: column; gap: 6px; }
@media (max-width: 767px) { .keypad-section { gap: 5px; margin-top: 0; } }
.tiles { display: grid; grid-template-columns: 1fr auto 1fr; gap: 6px; }
@media (max-width: 767px) { .tiles { gap: 6px; } }
.tile {
  width: 100%;
  height: 48px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: var(--bg-tile);
  border: 2px solid var(--line-2);
  border-radius: var(--r-md);
  cursor: pointer;
  touch-action: manipulation;
  transition: border-color .15s, background .15s;
  padding: 4px 8px;
}
.tile.active { border-color: var(--tx-1); background: rgba(255,255,255,.05); }
.tile.flash { border-color: var(--success); background: rgba(0, 209, 138, .08); }
@media (max-width: 767px) { .tile { height: 46px; padding: 2px 8px; } }
.tile-val { font-size: 21px; font-weight: 500; color: var(--tx-1); font-family: 'JetBrains Mono', ui-monospace, monospace; line-height: 1; }
.tile-unit { font-size: 9px; color: var(--tx-3); margin-top: 2px; letter-spacing: .14em; }
@media (max-width: 767px) { .tile-val { font-size: 21px; } .tile-unit { font-size: 9.5px; margin-top: 1px; } }

/* 上次紀錄：直接顯示在重量/次數中間的快捷按鈕，點擊可自動帶入重量與次數 */
.last-set {
  min-width: 72px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px;
  padding: 4px 9px;
  background: var(--bg-input);
  border: 1px solid rgba(255,255,255,.16);
  border-radius: var(--r-md);
  cursor: pointer;
  touch-action: manipulation;
  transition: background .12s, border-color .15s, transform .05s;
}
.last-set:hover:not(:disabled) { background: rgba(255,255,255,.08); border-color: var(--tx-2); }
.last-set:active:not(:disabled) { transform: scale(.94); }
.last-set.flash { border-color: var(--success); background: rgba(0, 209, 138, .12); }
.last-set:disabled { cursor: default; border-color: var(--line-2); opacity: .65; }
.last-lbl { font-size: 9px; letter-spacing: .06em; color: var(--tx-3); line-height: 1; white-space: nowrap; }
.last-val {
  font-size: 12.5px;
  font-weight: 500;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  color: var(--tx-1);
  line-height: 1.25;
  white-space: nowrap;
}
.last-val.muted { color: var(--tx-3); font-weight: 400; }

.keypad { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
@media (max-width: 767px) { .keypad { gap: 5px; } }
.key {
  height: 36px;
  background: var(--bg-tile);
  color: var(--tx-1);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  font-size: 18px;
  font-weight: 500;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  cursor: pointer;
  touch-action: manipulation;
  transition: background .12s, transform .05s;
}
.key:hover { background: var(--hover-bg); }
.key:active { transform: scale(.96); }
.key.fn { font-size: 16px; color: var(--tx-2); }
.key.dot { grid-column: span 1; font-size: 22px; }
.key.zero { grid-column: span 2; font-size: 18px; }
.key.confirm { background: var(--tx-1); color: #000; font-size: 18px; font-weight: 700; border-color: var(--tx-1); grid-row: span 1; }
.key.confirm:hover:not(:disabled) { opacity: .9; }
.key.confirm:disabled { opacity: .45; cursor: wait; }
.key.confirm.editing { background: #fbbf24; border-color: #fbbf24; }
.key.cancel { background: rgba(255,77,79,.08); color: var(--danger); border-color: rgba(255,77,79,.30); font-size: 13px; font-family: inherit; letter-spacing: .04em; }
.key.cancel:hover { background: rgba(255,77,79,.16); }
@media (max-width: 767px) {
  .key { height: 40px; font-size: 21px; font-weight: 500; }
  .key.fn { font-size: 16px; }
  .key.dot { font-size: 24px; }
  .key.zero { font-size: 21px; }
  .key.confirm { font-size: 20px; }
  .key.cancel { font-size: 14px; }
}

/* ==================== Finish modal ==================== */
.finish-modal {
  width: 100%;
  max-width: 460px;
  background: var(--bg-elev);
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  display: flex; flex-direction: column;
  overflow: hidden;
}
.finish-head { display: flex; justify-content: space-between; align-items: flex-start; padding: 16px 22px; border-bottom: 1px solid var(--line-2); }
.finish-head h3 { font-size: 18px; font-weight: 500; margin-top: 4px; }
.finish-head .ico { font-size: 22px; }
.finish-body { padding: 18px 22px; display: flex; flex-direction: column; gap: 16px; }
.finish-body .field span { text-transform: uppercase; }
.finish-body .field input,
.finish-body .field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  background: var(--bg-input);
  color: var(--tx-1);
  border-radius: var(--r-sm);
  outline: none;
  font: inherit;
  font-size: 14px;
  resize: vertical;
  transition: border-color .15s;
}
.finish-body .field input:focus,
.finish-body .field textarea:focus { border-color: var(--tx-2); }
.finish-date {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  -webkit-appearance: none;
  appearance: none;
  text-align: left;
  min-height: 44px;
}
.finish-date::-webkit-date-and-time-value { text-align: left; }
.finish-body .hint { display: block; font-size: 11px; color: var(--tx-3); margin-top: 6px; }
.finish-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 22px; border-top: 1px solid var(--line-2); background: rgba(0,0,0,.25); }
</style>
