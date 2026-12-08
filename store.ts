import { ref, computed } from 'vue'
import type { Me, MenuSummary } from './types'

// Module-level singleton (不是 composable function) — 所有元件 import 到的都是同一份，
// 讓 tab 之間不用手動傳資料。所有會寫入這些 ref 的程式碼都只能放在 onMounted / 使用者互動的
// event handler 裡 (不能放在 <script setup> 頂層同步執行的地方)，因為 portal-main 是 ssr:true，
// 這個 module 在 SSR 時會被 Node process 快取、重複使用；onMounted 不會在 SSR 執行，
// 所以只要維持「所有 fetch 都在 onMounted/互動時才觸發」，就不會有跨 request 的狀態污染。

export const me = ref<Me | null>(null)
export const isAdmin = computed(() => me.value?.role === 'admin')

export const tab = ref<'menus' | 'log' | 'stats' | 'feed'>('menus')

export const menus = ref<MenuSummary[]>([])
export const exerciseNames = ref<string[]>([])

export const loading = ref(false)
export const errorMsg = ref('')
export const okMsg = ref('')
export const inProgress = ref(false)

export async function fetchMe() {
  try {
    const r = await fetch('/api/auth/me', { credentials: 'include' })
    const d = await r.json()
    if (d?.user) me.value = { id: d.user.id, username: d.user.username, role: d.user.role }
  } catch { /* ignore */ }
}

export async function loadMenus() {
  loading.value = true
  errorMsg.value = ''
  try {
    const r = await fetch('/api/fitness/menus', { credentials: 'include' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const d = await r.json()
    menus.value = d.menus
  } catch (e: any) { errorMsg.value = e?.message || '載入失敗' }
  finally { loading.value = false }
}

export async function loadExerciseNames() {
  try {
    const r = await fetch('/api/fitness/exercise-names', { credentials: 'include' })
    if (!r.ok) return
    const d = await r.json()
    exerciseNames.value = d.names || []
  } catch { /* ignore */ }
}

/** 能不能編輯/刪除這份菜單：本人或 admin */
export function canManage(m: MenuSummary): boolean {
  return !!me.value && (me.value.id === m.created_by || me.value.role === 'admin')
}

/** 開機用：純粹判斷有沒有 in-progress log，決定要不要自動切去「紀錄」tab。
 *  完整的 in-progress 資料 (menu/sets...) 由 LogTab 自己掛載時再抓一次。 */
export async function hasInProgressLog(): Promise<boolean> {
  try {
    const r = await fetch('/api/fitness/in-progress', { credentials: 'include' })
    if (!r.ok) return false
    const d = await r.json()
    inProgress.value = !!d.log
    return inProgress.value
  } catch { return false }
}
