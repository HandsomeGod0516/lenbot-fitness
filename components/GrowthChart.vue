<script setup lang="ts">
// 純 SVG 自繪折線圖。x = 日期、y = 當日數值。每個使用者一條線，顏色依 username hash 決定。
// 點擊某個資料點 → onPointClick(day, userId, username)。
// 防重疊：pixel 座標相近的點會被歸成一群，群內用小間距水平排開「視覺位置」方便個別點擊；
// 折線本身 (lines) 仍然使用真實座標，不受影響。
// 每個點畫兩層 circle：外層是較大的透明點擊熱區，內層才是實際可視的小圓點。
import { ref, computed, onMounted, onUnmounted } from 'vue'
import type { ChartData } from '../types'
import { colorFor } from '../utils'

const props = withDefaults(defineProps<{
  data: ChartData
  yLabel?: string
  onPointClick?: (day: string, userId: number, username: string) => void
}>(), { yLabel: 'kg' })

// RWD：用 ResizeObserver 追容器寬，viewBox 跟著實際寬同步，文字字體就維持實際 px 大小
const wrapper = ref<HTMLElement | null>(null)
const containerW = ref(720)
let ro: ResizeObserver | null = null

onMounted(() => {
  if (!wrapper.value) return
  ro = new ResizeObserver(entries => {
    for (const e of entries) {
      if (e.contentRect.width > 0) containerW.value = Math.max(280, Math.floor(e.contentRect.width))
    }
  })
  ro.observe(wrapper.value)
})
onUnmounted(() => ro?.disconnect())

const dims = computed(() => {
  const W = containerW.value
  const isMobile = W < 480
  const H = Math.min(Math.max(W * (isMobile ? 0.7 : 0.4), 200), 280)
  const pad = isMobile
    ? { l: 38, r: 14, t: 22, b: 30 }
    : { l: 48, r: 24, t: 22, b: 36 }
  return { W, H, pad, isMobile }
})
const fs = computed(() => dims.value.isMobile ? 12 : 11)
const fsLabel = computed(() => dims.value.isMobile ? 13 : 11)
const ptR = computed(() => dims.value.isMobile ? 5 : 4)

const plot = computed(() => {
  const { W, H, pad } = dims.value
  const all = props.data.series.flatMap(s => s.points)
  if (!all.length) return null
  const days = Array.from(new Set(all.map(p => p.day))).sort()
  const dayIdx = new Map<string, number>(days.map((d, i) => [d, i]))
  const minV = Math.min(...all.map(p => p.value))
  const maxV = Math.max(...all.map(p => p.value))
  const yMin = Math.max(0, minV - 5)
  const yMax = maxV + 5
  const innerW = W - pad.l - pad.r
  const innerH = H - pad.t - pad.b
  const xOf = (day: string) => days.length === 1
    ? pad.l + innerW / 2
    : pad.l + ((dayIdx.get(day) || 0) / (days.length - 1)) * innerW
  const yOf = (v: number) => pad.t + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH
  return { days, yMin, yMax, xOf, yOf }
})

const yTicks = computed(() => {
  const p = plot.value
  if (!p) return [] as { key: string; y: number; label: string }[]
  const steps = dims.value.isMobile ? 3 : 4
  const out: { key: string; y: number; label: string }[] = []
  for (let i = 0; i <= steps; i++) {
    const v = p.yMin + (p.yMax - p.yMin) * (i / steps)
    out.push({ key: 'yt' + i, y: p.yOf(v), label: v.toFixed(0) })
  }
  return out
})

const xTicks = computed(() => {
  const p = plot.value
  if (!p) return [] as { key: string; x: number; label: string }[]
  const maxTicks = dims.value.isMobile ? 4 : 6
  const showEvery = Math.max(1, Math.ceil(p.days.length / maxTicks))
  const out: { key: string; x: number; label: string }[] = []
  p.days.forEach((day, i) => {
    if (i % showEvery !== 0 && i !== p.days.length - 1) return
    out.push({ key: 'xt' + i, x: p.xOf(day), label: day.slice(5) })
  })
  return out
})

const lines = computed(() => {
  const p = plot.value
  if (!p) return [] as { userId: number; d: string; color: string }[]
  return props.data.series.map(s => {
    const sorted = [...s.points].sort((a, b) => a.day.localeCompare(b.day))
    const d = sorted.map((pt, i) =>
      `${i === 0 ? 'M' : 'L'} ${p.xOf(pt.day).toFixed(1)} ${p.yOf(pt.value).toFixed(1)}`,
    ).join(' ')
    return { userId: s.userId, d, color: colorFor(s.username) }
  })
})

interface RenderPoint {
  key: string; day: string; userId: number; username: string
  value: number; cx: number; cy: number; color: string
}
const points = computed<RenderPoint[]>(() => {
  const p = plot.value
  if (!p) return []
  const raw: RenderPoint[] = []
  for (const s of props.data.series) {
    for (const pt of s.points) {
      raw.push({
        key: `${s.userId}-${pt.day}`,
        day: pt.day, userId: s.userId, username: s.username, value: pt.value,
        cx: p.xOf(pt.day), cy: p.yOf(pt.value),
        color: colorFor(s.username),
      })
    }
  }
  // 分群：座標四捨五入到一個小格子，同格子視為「重疊」，群內沿水平方向排開
  const cell = ptR.value * 2.5
  const clusters = new Map<string, RenderPoint[]>()
  for (const pt of raw) {
    const ck = `${Math.round(pt.cx / cell)}:${Math.round(pt.cy / cell)}`
    const arr = clusters.get(ck)
    if (arr) arr.push(pt); else clusters.set(ck, [pt])
  }
  for (const cluster of clusters.values()) {
    if (cluster.length < 2) continue
    const cx0 = cluster.reduce((sum, pt) => sum + pt.cx, 0) / cluster.length
    const gap = ptR.value * 2.4
    const startX = cx0 - (gap * (cluster.length - 1)) / 2
    cluster.forEach((pt, i) => { pt.cx = startX + gap * i })
  }
  return raw
})

function handlePointClick(pt: RenderPoint) {
  props.onPointClick?.(pt.day, pt.userId, pt.username)
}
</script>

<template>
  <div ref="wrapper" class="chart-wrapper">
    <div v-if="!plot" class="chart-empty">無資料</div>
    <svg
      v-else width="100%" :height="dims.H" class="chart-svg"
      :viewBox="`0 0 ${dims.W} ${dims.H}`"
      preserveAspectRatio="xMidYMid meet"
    >
      <g v-for="yt in yTicks" :key="yt.key">
        <line
          :x1="dims.pad.l" :x2="dims.W - dims.pad.r" :y1="yt.y" :y2="yt.y"
          stroke="rgba(255,255,255,.05)" stroke-dasharray="2 4"
        />
        <line
          :x1="dims.pad.l - 4" :x2="dims.pad.l" :y1="yt.y" :y2="yt.y"
          stroke="rgba(255,255,255,.45)" stroke-width="1"
        />
        <text :x="dims.pad.l - 6" :y="yt.y + 4" text-anchor="end" fill="rgba(255,255,255,.6)" :font-size="fs">{{ yt.label }}</text>
      </g>

      <g v-for="xt in xTicks" :key="xt.key">
        <line
          :x1="xt.x" :x2="xt.x" :y1="dims.H - dims.pad.b" :y2="dims.H - dims.pad.b + 4"
          stroke="rgba(255,255,255,.45)" stroke-width="1"
        />
        <text :x="xt.x" :y="dims.H - dims.pad.b + 16" text-anchor="middle" fill="rgba(255,255,255,.6)" :font-size="fs">{{ xt.label }}</text>
      </g>

      <line
        :x1="dims.pad.l" :y1="dims.pad.t" :x2="dims.pad.l" :y2="dims.H - dims.pad.b"
        stroke="rgba(255,255,255,.22)" stroke-width="1"
      />
      <line
        :x1="dims.pad.l" :y1="dims.H - dims.pad.b" :x2="dims.W - dims.pad.r" :y2="dims.H - dims.pad.b"
        stroke="rgba(255,255,255,.22)" stroke-width="1"
      />
      <text :x="dims.pad.l - 4" :y="dims.pad.t - 8" text-anchor="end" fill="rgba(255,255,255,.7)" :font-size="fsLabel" font-weight="600">{{ yLabel }}</text>
      <text :x="dims.W - dims.pad.r" :y="dims.H - 6" text-anchor="end" fill="rgba(255,255,255,.7)" :font-size="fsLabel" font-weight="600">日期</text>

      <path v-for="ln in lines" :key="'l' + ln.userId" :d="ln.d" fill="none" :stroke="ln.color" stroke-width="2" stroke-linecap="round" />

      <g v-for="pt in points" :key="pt.key">
        <circle
          :cx="pt.cx" :cy="pt.cy" :r="ptR + 9" fill="transparent"
          style="cursor: pointer" @click="handlePointClick(pt)"
        >
          <title>{{ pt.username }} · {{ pt.day }} · {{ pt.value }} kg (點看 {{ pt.username }} 當天詳細)</title>
        </circle>
        <circle
          :cx="pt.cx" :cy="pt.cy" :r="ptR" :fill="pt.color"
          stroke="#0d0d0d" stroke-width="1.5" style="pointer-events: none"
        />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.chart-svg { display: block; width: 100%; height: auto; max-width: 100%; margin-top: 8px; }
.chart-empty { color: var(--tx-3); padding: 40px 0; text-align: center; }
</style>
