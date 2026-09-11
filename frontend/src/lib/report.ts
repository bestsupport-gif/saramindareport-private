// 매체 리포트 공통 로직 — 기존 index.html 의 비즈니스 로직을 그대로 이식
import { normalizeDate } from "#/lib/api"

export interface MetricDef {
  key: string
  label: string
  unit?: string
  color: string
  decimals?: number
  raw?: boolean
  compute?: (totals: Record<string, number>) => number
}

export interface SortState {
  key: string
  dir: "asc" | "desc"
}

export function fmtMetric(v: number | null | undefined, m: MetricDef): string {
  if (v == null || isNaN(v)) return "—"
  const decimals = m.decimals ?? 0
  return v.toLocaleString("ko-KR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

export function fmt(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "—"
  return Math.round(n).toLocaleString("ko-KR")
}

export function aggregateMetrics(rows: Record<string, any>[], metricDefs: MetricDef[]): Record<string, number> {
  const o: Record<string, number> = {}
  metricDefs.filter((m) => m.raw).forEach((m) => {
    o[m.key] = rows.reduce((s, r) => s + (Number(r[m.key]) || 0), 0)
  })
  metricDefs.filter((m) => m.compute).forEach((m) => {
    o[m.key] = m.compute!(o)
  })
  return o
}

export function sortList<T extends Record<string, any>>(list: T[], sort: SortState): T[] {
  const mul = sort.dir === "asc" ? 1 : -1
  return list.slice().sort((a, b) => {
    const av = a[sort.key]
    const bv = b[sort.key]
    if (typeof av === "string") return String(av).localeCompare(String(bv)) * mul
    return ((av || 0) - (bv || 0)) * mul
  })
}

// CPI/DA 공통 5지표 (Meta/Taboola)
export const STANDARD_METRIC_DEFS: MetricDef[] = [
  { key: "impressions", label: "노출", unit: "건", color: "#322470", raw: true },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "ctr", label: "CTR", unit: "%", color: "#0EA5B7", decimals: 2, compute: (o) => (o.impressions ? (o.clicks / o.impressions) * 100 : 0) },
  { key: "cpc", label: "CPC", unit: "원", color: "#E4609B", compute: (o) => (o.clicks ? o.spend / o.clicks : 0) },
  { key: "spend", label: "Spent", unit: "원", color: "#3E9A63", raw: true },
]

// 리워드/RTBH 계열 4지표
export const COST_METRIC_DEFS: MetricDef[] = [
  { key: "impression", label: "노출", unit: "건", color: "#322470", raw: true },
  { key: "click", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "action", label: "액션(전환)", unit: "건", color: "#0EA5B7", raw: true },
  { key: "cost", label: "비용", unit: "원", color: "#3E9A63", raw: true },
]

// 매체마다 지출/클릭/노출 필드명이 다르다(spend vs cost, clicks vs click, impressions
// vs impression). CPI/DA 카테고리 합계처럼 여러 매체를 한 번에 더할 때 공통 이름으로
// 맞추는 용도 — Summary 페이지와 그룹 합계 페이지가 같이 쓴다.
export interface CommonMetrics {
  date: string
  spend: number
  clicks: number
  impressions: number
}

export function normalizeCommonRow(row: Record<string, any>): CommonMetrics {
  return {
    date: normalizeDate(String(row.date ?? "")),
    spend: Number(row.spend ?? row.cost ?? 0),
    clicks: Number(row.clicks ?? row.click ?? 0),
    impressions: Number(row.impressions ?? row.impression ?? 0),
  }
}

// metricDefs 안에서 "지출" 개념의 필드(spend 또는 cost)를 찾아 그 단위(원/달러 등)를
// 돌려준다. 매체별 통화가 다를 수 있어 그룹 합계 화면에서 매체별 지출을 표시할 때 쓴다.
export function findSpendUnit(metricDefs: MetricDef[]): string {
  const def = metricDefs.find((m) => m.key === "spend" || m.key === "cost")
  return def?.unit ?? "원"
}

/* ---------- localStorage — 기존 대시보드와 동일한 키 유지 ---------- */
export interface SavedView {
  name: string
  start: string | null
  end: string | null
  campaignFilters?: string[]
  networkExcluded?: string[]
  osExcluded?: string[]
}

export function loadSavedState(prefix: string): Record<string, any> | null {
  try {
    return JSON.parse(localStorage.getItem("mediaReportState:" + prefix) || "null")
  } catch {
    return null
  }
}
export function persistState(prefix: string, state: Record<string, any>) {
  try {
    localStorage.setItem("mediaReportState:" + prefix, JSON.stringify(state))
  } catch { /* quota */ }
}
export function loadSavedViews(prefix: string): SavedView[] {
  try {
    return JSON.parse(localStorage.getItem("mediaReportViews:" + prefix) || "[]") || []
  } catch {
    return []
  }
}
export function persistSavedViews(prefix: string, list: SavedView[]) {
  try {
    localStorage.setItem("mediaReportViews:" + prefix, JSON.stringify(list))
  } catch { /* quota */ }
}
export function loadImageOverrides(prefix: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem("creativeImgOverrides:" + prefix) || "{}") || {}
  } catch {
    return {}
  }
}
export function saveImageOverride(prefix: string, creativeKey: string, dataUrl: string) {
  const map = loadImageOverrides(prefix)
  map[creativeKey] = dataUrl
  try {
    localStorage.setItem("creativeImgOverrides:" + prefix, JSON.stringify(map))
  } catch {
    alert("이미지 저장에 실패했습니다 (용량이 너무 클 수 있어요, 더 작은 이미지로 시도해주세요).")
  }
}
