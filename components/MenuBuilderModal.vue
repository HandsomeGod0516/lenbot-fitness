<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import type { MenuDetail, MenuSummary } from '../types'
import { exerciseNames, errorMsg, okMsg } from '../store'

const props = defineProps<{ menu: MenuSummary | null }>()
const emit = defineEmits<{ close: []; saved: [editedId: number | null] }>()

interface DraftExercise {
  name: string
  position: number
  slot: number
  target_sets: string
  target_reps: string
  notes: string
}
interface Draft {
  name: string
  description: string
  exercises: DraftExercise[]
}

const editingMenuId = computed(() => props.menu?.id ?? null)
const builderTitle = computed(() => editingMenuId.value ? '編輯菜單' : '新增菜單')

const draft = ref<Draft>({
  name: '',
  description: '',
  exercises: [{ name: '', position: 1, slot: 1, target_sets: '', target_reps: '', notes: '' }],
})

onMounted(async () => {
  if (!props.menu) return
  errorMsg.value = ''
  try {
    const r = await fetch(`/api/fitness/menus/${props.menu.id}`, { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const detail = await r.json() as MenuDetail
    const exs: DraftExercise[] = []
    for (const g of detail.groups) {
      for (const ex of g.exercises) {
        exs.push({
          name: ex.name,
          position: g.position,
          slot: ex.slot,
          target_sets: ex.target_sets != null ? String(ex.target_sets) : '',
          target_reps: ex.target_reps != null ? String(ex.target_reps) : '',
          notes: ex.notes || '',
        })
      }
    }
    if (!exs.length) exs.push({ name: '', position: 1, slot: 1, target_sets: '', target_reps: '', notes: '' })
    draft.value = { name: detail.menu.name, description: detail.menu.description || '', exercises: exs }
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
})

function addSlot(position: number) {
  const lastSlot = Math.max(...draft.value.exercises.filter(e => e.position === position).map(e => e.slot), 0)
  draft.value.exercises.push({
    name: '', position, slot: lastSlot + 1, target_sets: '', target_reps: '', notes: '',
  })
}

// 把 draft.exercises 依 position 分群，保留每筆原本的 index 給 v-model 用
const groupedDraft = computed(() => {
  const positions = [...new Set(draft.value.exercises.map(e => e.position))].sort((a, b) => a - b)
  return positions.map(pos => ({
    position: pos,
    items: draft.value.exercises
      .map((ex, idx) => ({ idx, ex }))
      .filter(item => item.ex.position === pos),
  }))
})
function addPosition() {
  const lastPos = Math.max(...draft.value.exercises.map(e => e.position), 0)
  draft.value.exercises.push({
    name: '', position: lastPos + 1, slot: 1, target_sets: '', target_reps: '', notes: '',
  })
}
function removeExercise(idx: number) {
  if (draft.value.exercises.length <= 1) return
  draft.value.exercises.splice(idx, 1)
}

async function saveMenu() {
  errorMsg.value = ''
  okMsg.value = ''
  if (!draft.value.name.trim()) { errorMsg.value = '菜單名稱必填'; return }
  const exs = draft.value.exercises
    .filter(e => e.name.trim())
    .map(e => ({
      name: e.name.trim(),
      position: e.position,
      slot: e.slot,
      target_sets: e.target_sets ? Number(e.target_sets) : null,
      target_reps: e.target_reps ? Number(e.target_reps) : null,
      notes: e.notes || null,
    }))
  if (!exs.length) { errorMsg.value = '至少要一個動作'; return }
  const isEdit = editingMenuId.value !== null
  try {
    const r = await fetch(
      isEdit ? `/api/fitness/menus/${editingMenuId.value}` : '/api/fitness/menus',
      {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: draft.value.name.trim(),
          description: draft.value.description.trim() || null,
          exercises: exs,
        }),
      },
    )
    if (!r.ok) {
      const err = await r.json().catch(() => ({}))
      throw new Error(err?.statusMessage || `HTTP ${r.status}`)
    }
    okMsg.value = isEdit ? '✓ 菜單已更新' : '✓ 菜單已建立'
    emit('saved', editingMenuId.value)
  } catch (e: any) { errorMsg.value = e?.message || '儲存失敗' }
}
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <div class="builder">
      <header class="builder-head">
        <p class="kicker">{{ editingMenuId ? 'EDIT MENU' : 'NEW MENU' }} · {{ builderTitle }}</p>
        <button class="ico" @click="emit('close')">×</button>
      </header>

      <div class="builder-body">
        <label class="field">
          <span>菜單名稱 *</span>
          <input v-model="draft.name" type="text" placeholder="例：上肢日 A" />
        </label>
        <label class="field">
          <span>描述 (選填)</span>
          <input v-model="draft.description" type="text" placeholder="例：胸 + 三頭主練" />
        </label>

        <p class="kicker">EXERCISES</p>
        <p class="muted small">同一 position 多個 slot = 超組合 (superset)。第一個 position 想做組合，按下方「+ 加超組合到此 group」</p>

        <template v-for="g in groupedDraft" :key="g.position">
          <div class="builder-group">
            <p class="group-label">
              <span class="kicker">POSITION {{ g.position }}</span>
              <span v-if="g.items.length > 1" class="superset-badge">SUPERSET ×{{ g.items.length }}</span>
            </p>
            <div v-for="item in g.items" :key="item.idx" class="builder-ex">
              <span class="ex-tag">{{ g.position }}.{{ item.ex.slot }}</span>
              <input
                v-model="item.ex.name"
                type="text"
                list="exercise-name-options"
                placeholder="動作名稱 * (可搜尋過往動作)"
                class="grow field-name"
              />
              <input v-model="item.ex.target_sets" type="number" placeholder="組" class="num-input field-sets" />
              <input v-model="item.ex.target_reps" type="number" placeholder="次" class="num-input field-reps" />
              <input v-model="item.ex.notes" type="text" placeholder="備註" class="grow field-notes" />
              <button class="ico field-del" @click="removeExercise(item.idx)" :disabled="draft.exercises.length <= 1">×</button>
            </div>
            <button class="btn-ghost tiny" @click="addSlot(g.position)">+ 加超組合到此 group</button>
          </div>
        </template>

        <button class="btn-ghost" @click="addPosition">+ 加下一個 position (新動作)</button>

        <datalist id="exercise-name-options">
          <option v-for="n in exerciseNames" :key="n" :value="n" />
        </datalist>
      </div>

      <footer class="builder-foot">
        <button class="btn-ghost" @click="emit('close')">取消</button>
        <button class="btn-primary" @click="saveMenu">儲存菜單</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.builder {
  width: 100%;
  max-width: 720px;
  max-height: 90dvh;
  background: var(--bg-elev);
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  display: flex; flex-direction: column;
  overflow: hidden;
}
.builder-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 22px;
  border-bottom: 1px solid var(--line-2);
}
.builder-head .ico { font-size: 22px; }
.builder-body {
  padding: 20px 22px;
  display: flex; flex-direction: column; gap: 16px;
  overflow-y: auto;
}
@media (max-width: 767px) {
  .builder-head { padding: 12px 14px; }
  .builder-body { padding: 14px; gap: 12px; }
  .builder-foot { padding: 12px 14px; }
}
.builder-body .field input,
.builder-body .field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  background: var(--bg-input);
  color: var(--tx-1);
  border-radius: var(--r-sm);
  outline: none;
  font: inherit;
  font-size: 13.5px;
}
.builder-body .field input:focus { border-color: var(--tx-2); }
.builder-group {
  background: var(--bg-tile);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  padding: 12px 14px;
  display: flex; flex-direction: column; gap: 8px;
}
.group-label { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; }
.superset-badge {
  font-size: 10px; letter-spacing: .14em; font-weight: 500;
  color: #fbbf24;
  background: rgba(245, 158, 11, .10);
  border: 1px solid rgba(245, 158, 11, .30);
  padding: 2px 8px; border-radius: 999px;
}
.builder-ex {
  display: grid;
  grid-template-columns: 38px 2fr 60px 60px 1.5fr 30px;
  gap: 8px;
  align-items: center;
}
.builder-ex input {
  padding: 8px 10px;
  border: 1px solid var(--line-2);
  background: var(--bg-input);
  color: var(--tx-1);
  border-radius: var(--r-sm);
  outline: none;
  font-size: 12.5px;
}
.builder-ex input:focus { border-color: var(--tx-2); }
.ex-tag {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 11.5px; color: var(--tx-3);
  text-align: center;
}
/* 手機版：原本 6 欄硬擠一排會被 .builder 的 overflow:hidden 切掉 (備註欄、
   刪除按鈕根本點不到)，改成 3 排 grid-template-areas，欄位都留得下、也夠寬。 */
@media (max-width: 767px) {
  .builder-ex {
    grid-template-columns: 34px 1fr 1fr 34px;
    grid-template-areas:
      "tag   name  name  del"
      "sets  sets  reps  reps"
      "notes notes notes notes";
    row-gap: 6px;
  }
  .ex-tag { grid-area: tag; }
  .field-name { grid-area: name; }
  .field-sets { grid-area: sets; }
  .field-reps { grid-area: reps; }
  .field-notes { grid-area: notes; }
  .field-del { grid-area: del; justify-self: end; }
}
.builder-foot {
  display: flex; justify-content: flex-end; gap: 10px;
  padding: 14px 22px;
  border-top: 1px solid var(--line-2);
  background: rgba(0,0,0,.25);
}
</style>
