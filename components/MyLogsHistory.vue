<script setup lang="ts">
import { ref } from 'vue'
import type { MyLogRow } from '../types'
import { errorMsg } from '../store'
import { fmtTime } from '../utils'

defineProps<{ logs: MyLogRow[] }>()

interface LogSetRow {
  id: number
  exerciseId: number | null
  exerciseName: string
  setNumber: number
  weightKg: number | null
  reps: number | null
}

const expandedId = ref<number | null>(null)
const expandedSets = ref<LogSetRow[]>([])
const expandLoading = ref(false)

async function toggleExpand(logId: number) {
  if (expandedId.value === logId) { expandedId.value = null; expandedSets.value = []; return }
  cancelEdit()
  expandedId.value = logId
  expandedSets.value = []
  expandLoading.value = true
  errorMsg.value = ''
  try {
    const r = await fetch(`/api/fitness/logs/${logId}/sets`, { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    expandedSets.value = (d.sets || []).map((s: any) => ({
      id: s.id,
      exerciseId: s.exercise_id,
      exerciseName: s.exercise_name,
      setNumber: s.set_number,
      weightKg: s.weight_kg !== null ? Number(s.weight_kg) : null,
      reps: s.reps,
    }))
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
  finally { expandLoading.value = false }
}

const editingId = ref<number | null>(null)
const editW = ref('')
const editR = ref('')

function startEdit(s: LogSetRow) {
  editingId.value = s.id
  editW.value = s.weightKg != null ? String(s.weightKg) : ''
  editR.value = s.reps != null ? String(s.reps) : ''
}
function cancelEdit() {
  editingId.value = null
  editW.value = ''
  editR.value = ''
}

async function saveEdit(s: LogSetRow) {
  if (expandedId.value == null) return
  // <input type="number"> 的 v-model 在瀏覽器端會自動把值轉成 number (不是 string)，
  // 所以這裡統一先轉成字串再判斷是否有填寫，避免對 number 呼叫 .trim() 噴錯。
  const wStr = String(editW.value ?? '').trim()
  const rStr = String(editR.value ?? '').trim()
  const w = wStr ? parseFloat(wStr) : null
  const r = rStr ? parseInt(rStr) : null
  if (w === null && r === null) { errorMsg.value = '請至少輸入重量或次數'; return }
  errorMsg.value = ''
  try {
    const res = await fetch(`/api/fitness/logs/${expandedId.value}/sets/${s.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ weightKg: w, reps: r }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const idx = expandedSets.value.findIndex(x => x.id === s.id)
    if (idx !== -1) expandedSets.value[idx] = { ...expandedSets.value[idx], weightKg: w, reps: r }
    cancelEdit()
  } catch (e: any) { errorMsg.value = e?.message || '更新失敗' }
}

async function removeSet(s: LogSetRow) {
  if (expandedId.value == null) return
  if (!confirm('刪除這組？')) return
  try {
    const res = await fetch(`/api/fitness/logs/${expandedId.value}/sets/${s.id}`, {
      method: 'DELETE', credentials: 'include',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    expandedSets.value = expandedSets.value.filter(x => x.id !== s.id)
    if (editingId.value === s.id) cancelEdit()
  } catch (e: any) { errorMsg.value = e?.message || '刪除失敗' }
}
</script>

<template>
  <div v-if="logs.length" class="logs-table-wrap">
  <table class="logs-table">
    <thead>
      <tr><th /><th>時間</th><th>菜單</th><th>組數</th><th>備註</th></tr>
    </thead>
    <tbody>
      <template v-for="l in logs" :key="l.id">
        <tr class="log-row" @click="toggleExpand(l.id)">
          <td class="expand-cell">{{ expandedId === l.id ? '▾' : '▸' }}</td>
          <td>{{ fmtTime(l.performed_at) }}</td>
          <td>{{ l.menu_name || '—' }}</td>
          <td class="num">{{ l.set_count }}</td>
          <td class="muted-cell">{{ l.notes || '' }}</td>
        </tr>
        <tr v-if="expandedId === l.id" class="expand-row">
          <td colspan="5">
            <div v-if="expandLoading" class="muted small">LOADING…</div>
            <div v-else-if="!expandedSets.length" class="muted small">這次訓練沒有任何組數紀錄</div>
            <ul v-else class="hist-set-list">
              <li v-for="s in expandedSets" :key="s.id" class="hist-set-li">
                <span class="hist-ex-name">{{ s.exerciseName }}</span>
                <span class="hist-set-num">#{{ s.setNumber }}</span>

                <template v-if="editingId === s.id">
                  <input v-model="editW" type="number" step="0.01" class="hist-input" placeholder="kg" />
                  <span class="x">×</span>
                  <input v-model="editR" type="number" class="hist-input" placeholder="reps" />
                  <button class="btn-ghost tiny" @click.stop="saveEdit(s)">儲存</button>
                  <button class="btn-ghost tiny" @click.stop="cancelEdit">取消</button>
                </template>
                <template v-else>
                  <span class="hist-body">
                    <span class="num">{{ s.weightKg ?? '-' }}</span>
                    <span class="lbl">kg</span>
                    <span class="x">×</span>
                    <span class="num">{{ s.reps ?? '-' }}</span>
                    <span class="lbl">reps</span>
                  </span>
                  <button class="btn-ghost tiny" @click.stop="startEdit(s)">編輯</button>
                  <button class="ico" @click.stop="removeSet(s)" title="刪除">🗑</button>
                </template>
              </li>
            </ul>
          </td>
        </tr>
      </template>
    </tbody>
  </table>
  </div>
  <p v-else class="muted">尚無紀錄</p>
</template>

<style scoped>
.logs-table-wrap {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin-top: 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--bg-tile);
}
.logs-table {
  width: 100%;
  min-width: 460px;
  border-collapse: collapse;
  font-size: 13px;
}
.logs-table th, .logs-table td { padding: 10px 14px; border-bottom: 1px solid var(--line-1); }
.logs-table th {
  text-align: left;
  background: rgba(255,255,255,.02);
  font-size: 10.5px; letter-spacing: .14em; color: var(--tx-3);
  font-weight: 500; text-transform: uppercase;
}
.logs-table td.num { text-align: right; font-family: 'JetBrains Mono', ui-monospace, monospace; }
.muted-cell { color: var(--tx-3); font-size: 12.5px; }
.muted.small { font-size: 12px; }

.log-row { cursor: pointer; transition: background .12s; }
.log-row:hover { background: rgba(255,255,255,.03); }
.expand-cell { width: 20px; color: var(--tx-3); }

.expand-row td { background: rgba(255,255,255,.015); padding: 12px 14px; }
.hist-set-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
.hist-set-li {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line-1);
}
.hist-set-li:last-child { border-bottom: none; padding-bottom: 0; }
.hist-ex-name { font-family: inherit; font-size: 13px; color: var(--tx-1); min-width: 120px; }
.hist-set-num { color: var(--tx-3); font-size: 11px; }
.hist-body { display: flex; align-items: baseline; gap: 4px; flex: 1; }
.hist-body .num { font-size: 15px; color: var(--tx-1); font-weight: 500; }
.hist-body .lbl { font-size: 10px; color: var(--tx-3); letter-spacing: .1em; }
.hist-body .x { color: var(--tx-3); margin: 0 2px; }
.hist-input {
  width: 64px;
  padding: 4px 6px;
  border: 1px solid var(--line-2);
  background: var(--bg-input);
  color: var(--tx-1);
  border-radius: var(--r-sm);
  outline: none;
  font: inherit;
  font-size: 12.5px;
}
.hist-input:focus { border-color: var(--tx-2); }
</style>
