const API_BASE = "/api"

export interface ReportRow {
  date: string
  [key: string]: string | number | undefined
}

export interface ReportData {
  updatedAt: string
  rows: ReportRow[]
  creativeImages?: Record<string, string>
  liveCampaignsByBucket?: Record<string, string[]>
}

// 수집 스크립트가 만드는 날짜가 소스에 따라 "20260809" 형태일 수 있어 ISO 로 통일
export function normalizeDate(d: string): string {
  if (/^\d{8}$/.test(d)) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`
  return d
}

// 백엔드 SCRIPTS(main.py)와 1:1 — 새 매체를 붙이면 여기에도 추가한다.
export type ReportSource =
  | "meta" | "taboola" | "rtbhouse" | "reward" | "criteo" | "asa" | "google-ads" | "appier" | "inmobi"
  | "cpi-mmp" | "da-mmp"

export async function fetchReport(source: ReportSource): Promise<ReportData> {
  const res = await fetch(`${API_BASE}/reports/${source}`, { cache: "no-store" })
  if (!res.ok) throw new Error(`failed to fetch ${source}`)
  const data: ReportData = await res.json()
  data.rows = (data.rows || []).map((r) => ({ ...r, date: normalizeDate(String(r.date)) }))
  return data
}

// 마케터가 화면에서 직접 입력하는 값들(지금은 ASA 월 환율 하나). 값이 없으면
// null — 호출부는 그 경우 자연스럽게 기존 표시(USD만)로 폴백해야 한다.
export interface AppSettings {
  asaFxRate: number | null
  asaFxRateUpdatedAt: string | null
}

export async function fetchSettings(): Promise<AppSettings> {
  const res = await fetch(`${API_BASE}/settings`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch settings")
  return res.json()
}

export async function saveAsaFxRate(rate: number): Promise<AppSettings> {
  const res = await fetch(`${API_BASE}/settings/asa-fx-rate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rate }),
  })
  if (!res.ok) throw new Error("failed to save asa fx rate")
  return res.json()
}
