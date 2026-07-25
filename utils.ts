export function todayYMD(): string {
  const d = new Date()
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export function relTime(iso: string): string {
  const sec = (Date.now() - new Date(iso).getTime()) / 1000
  if (sec < 60) return '剛剛'
  if (sec < 3600) return `${Math.floor(sec / 60)} 分鐘前`
  if (sec < 86400) return `${Math.floor(sec / 3600)} 小時前`
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)} 天前`
  const d = new Date(iso)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

// 顏色給每個 user 一個固定色 (依 username hash)
export function colorFor(username: string): string {
  let h = 0
  for (const c of username) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const hue = h % 360
  return `hsl(${hue}, 60%, 65%)`
}

export function fmtTime(s: string) { return new Date(s).toLocaleString() }
export function fmtDay(s: string) { return s.slice(5) }     // MM-DD
