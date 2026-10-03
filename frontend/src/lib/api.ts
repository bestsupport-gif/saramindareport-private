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
  youtubeSubscriberFallback: number | null
  youtubeSubscriberFallbackUpdatedAt: string | null
}

export async function fetchSettings(): Promise<AppSettings> {
  const res = await fetch(`${API_BASE}/settings`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch settings")
  return res.json()
}

// ASA 지출(USD) 원화 환산용 날짜별 환율 — 백엔드가 Frankfurter API(ECB 기준,
// 인증키 불필요)로 조회해 디스크 캐시에 누적한다. rates 는 요청 범위의 모든
// 날짜를 덮는다(주말/공휴일은 직전 영업일 환율로 보간, API 자체가 실패하면
// 고정 폴백 환율로 채움 — isFallback 이 그 경우를 알린다).
export interface FxRatesResponse {
  rates: Record<string, number>
  source: "frankfurter" | "cache" | "fallback"
  isFallback: boolean
  partialFallbackDates: string[]
  fallbackRate: number
}

export async function fetchFxRates(start: string, end: string): Promise<FxRatesResponse> {
  const res = await fetch(`${API_BASE}/fx-rates?start=${start}&end=${end}`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch fx rates")
  return res.json()
}

// VVC 탭 요약 카드 3번째("유튜브 채널 실시간 구독자 수")용 — 백엔드가
// YouTube Data API 로 조회해 60분 캐싱한다(YOUTUBE_API_KEY 없거나 호출
// 실패 시 더미 고정값 + isFallback:true 로 폴백).
export interface YoutubeSubscribersResponse {
  count: number
  isFallback: boolean
  fetchedAt: string | null
  reason?: string
}

export async function fetchYoutubeSubscribers(): Promise<YoutubeSubscribersResponse> {
  const res = await fetch(`${API_BASE}/youtube-subscribers`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch youtube subscribers")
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

export async function saveYoutubeSubscriberFallback(count: number): Promise<AppSettings> {
  const res = await fetch(`${API_BASE}/settings/youtube-subscriber-fallback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ count }),
  })
  if (!res.ok) throw new Error("failed to save youtube subscriber fallback")
  return res.json()
}

// "현재 필터 저장" — 탭(prefix)별 공유 저장소(모두가 같은 목록을 봄). 이전엔
// 브라우저 localStorage 라 저장한 사람에게만 보였다.
export async function fetchSavedViews(prefix: string): Promise<Record<string, any>[]> {
  const res = await fetch(`${API_BASE}/settings/views/${encodeURIComponent(prefix)}`, { cache: "no-store" })
  if (!res.ok) throw new Error(`failed to fetch saved views for ${prefix}`)
  const data = await res.json()
  return data.views || []
}

export async function saveSavedViews(prefix: string, views: Record<string, any>[]): Promise<Record<string, any>[]> {
  const res = await fetch(`${API_BASE}/settings/views/${encodeURIComponent(prefix)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ views }),
  })
  if (!res.ok) throw new Error(`failed to save views for ${prefix}`)
  const data = await res.json()
  return data.views || []
}

// Appier/Inmobi — 구글시트/에어브릿지 자동 연동 대신 마케터가 매체 리포트
// 엑셀을 직접 올리는 방식. 백엔드가 DATA_DIR/{source}.json 에 다른 매체와
// 같은 모양으로 저장하므로, 업로드 후엔 fetchReport(source) 로 똑같이 읽힌다.
export type UploadableSource = "appier" | "inmobi"

export interface UploadResult {
  ok: boolean
  rows: number
  droppedByDate: number
  droppedByChannel: number
}

export async function uploadReport(source: UploadableSource, file: File): Promise<UploadResult> {
  const form = new FormData()
  form.append("file", file)
  const res = await fetch(`${API_BASE}/upload/${source}`, { method: "POST", body: form })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body?.detail) detail = body.detail
    } catch {
      // 응답이 JSON 이 아니면(프록시 에러 페이지 등) 상태코드만 쓴다
    }
    throw new Error(detail)
  }
  return res.json()
}

// ---------------------------------------------------------------- 목표 지표(목표 CPI/CPA 등)
export interface GoalTarget {
  value: number | null
  updatedAt: string | null
}

export async function fetchGoalTarget(prefix: string): Promise<GoalTarget> {
  const res = await fetch(`${API_BASE}/settings/targets/${encodeURIComponent(prefix)}`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch goal target")
  return res.json()
}

export async function saveGoalTarget(prefix: string, value: number): Promise<GoalTarget> {
  const res = await fetch(`${API_BASE}/settings/targets/${encodeURIComponent(prefix)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value }),
  })
  if (!res.ok) throw new Error("failed to save goal target")
  return res.json()
}

// ---------------------------------------------------------------- 월 예산(예산 페이싱)
export interface BudgetSetting {
  monthlyBudget: number | null
  updatedAt: string | null
}

export async function fetchBudget(prefix: string): Promise<BudgetSetting> {
  const res = await fetch(`${API_BASE}/settings/budget/${encodeURIComponent(prefix)}`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch budget")
  return res.json()
}

export async function saveBudget(prefix: string, monthlyBudget: number): Promise<BudgetSetting> {
  const res = await fetch(`${API_BASE}/settings/budget/${encodeURIComponent(prefix)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ monthlyBudget }),
  })
  if (!res.ok) throw new Error("failed to save budget")
  return res.json()
}

// ---------------------------------------------------------------- 날짜별 메모
export type DailyNotes = Record<string, string>

export async function fetchNotes(prefix: string): Promise<DailyNotes> {
  const res = await fetch(`${API_BASE}/settings/notes/${encodeURIComponent(prefix)}`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch notes")
  return res.json()
}

export async function saveNote(prefix: string, date: string, text: string): Promise<DailyNotes> {
  const res = await fetch(`${API_BASE}/settings/notes/${encodeURIComponent(prefix)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, text }),
  })
  if (!res.ok) throw new Error("failed to save note")
  return res.json()
}

// ---------------------------------------------------------------- Summary 스냅샷(주간 리포트)
export interface Snapshot {
  takenAt: string
  totals: Record<string, number>
}

export async function fetchSnapshots(): Promise<Snapshot[]> {
  const res = await fetch(`${API_BASE}/snapshots`, { cache: "no-store" })
  if (!res.ok) throw new Error("failed to fetch snapshots")
  return res.json()
}

export async function saveSnapshot(totals: Record<string, number>): Promise<Snapshot[]> {
  const res = await fetch(`${API_BASE}/snapshots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ totals }),
  })
  if (!res.ok) throw new Error("failed to save snapshot")
  return res.json()
}

export async function deleteSnapshot(index: number): Promise<Snapshot[]> {
  const res = await fetch(`${API_BASE}/snapshots/${index}`, { method: "DELETE" })
  if (!res.ok) throw new Error("failed to delete snapshot")
  return res.json()
}
