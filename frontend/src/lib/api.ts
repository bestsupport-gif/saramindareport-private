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
  | "cpi-integrated" | "da-mmp"

export async function fetchReport(source: ReportSource): Promise<ReportData> {
  const res = await fetch(`${API_BASE}/reports/${source}`, { cache: "no-store" })
  if (!res.ok) throw new Error(`failed to fetch ${source}`)
  const data: ReportData = await res.json()
  data.rows = (data.rows || []).map((r) => ({ ...r, date: normalizeDate(String(r.date)) }))
  return data
}
