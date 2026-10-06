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

// Date → "YYYY-MM-DD", 로컬 달력 기준(타임존 무관). d.toISOString() 은 UTC로
// 바꿔서 자르는데, 로컬 자정(예: 9/1 00:00 KST, UTC+9)을 UTC로 바꾸면
// 8/31 15:00 이 돼 날짜가 하루 당겨진다 — "지난달" 등 로컬 자정으로 만든
// 날짜를 UTC 기준 음수 오프셋(한국 등)에서 쓰면 항상 하루 앞선 날짜가
// 나오는 버그의 원인이었다. getFullYear/Month/Date(전부 로컬 기준) 로
// 직접 포맷해 타임존 변환 자체를 건너뛴다.
export function toLocalISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

// KPI 카드의 "직전 동기간 대비" 증감율 — 선택한 기간과 정확히 같은 일수만큼
// 바로 이전 구간을 계산한다(예: 9/10~9/16(7일) 선택 시 직전 동기간은
// 9/3~9/9). 기간을 명시적으로 고르지 않은 상태(start/end 둘 중 하나라도
// null, "전체 기간")는 비교 기준 자체가 없어 null 을 돌려준다 — 호출부는
// 이 경우 증감율 계산/표시를 건너뛴다.
export function getPreviousPeriod(start: string | null, end: string | null): { start: string; end: string } | null {
  if (!start || !end) return null
  const s = new Date(`${start}T00:00:00`)
  const e = new Date(`${end}T00:00:00`)
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || s > e) return null
  const days = Math.round((e.getTime() - s.getTime()) / 86400000) + 1
  const prevEnd = new Date(s)
  prevEnd.setDate(prevEnd.getDate() - 1)
  const prevStart = new Date(prevEnd)
  prevStart.setDate(prevStart.getDate() - (days - 1))
  return { start: toLocalISODate(prevStart), end: toLocalISODate(prevEnd) }
}

// (현재값-직전값)/직전값 × 100. 직전값이 0(또는 없음)이면 0으로 나누기를
// 피해 null 을 돌려준다 — 호출부는 "—"/"N/A" 로 표시한다.
export function pctChange(curr: number | null | undefined, prev: number | null | undefined): number | null {
  if (!prev) return null
  if (curr == null || isNaN(curr)) return null
  return ((curr - prev) / prev) * 100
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

// "일별 성과" 표의 "일평균" 행 — 이미 계산된 totals(합계)를 날짜 수로 그냥
// 나누면 CTR/CPC 같은 비율 지표가 틀린다("평균의 평균"이 아니라 "합계÷합계"
// 여야 맞다) — aggregateMetrics 와 같은 2단계(raw 먼저 나누고, compute 는
// 그 나눈 raw 값으로 다시 계산)로 맞춘다.
export function perDayAverage(totals: Record<string, number>, metricDefs: MetricDef[], days: number): Record<string, number> {
  const o: Record<string, number> = {}
  metricDefs.filter((m) => m.raw).forEach((m) => {
    o[m.key] = days > 0 ? (totals[m.key] || 0) / days : 0
  })
  metricDefs.filter((m) => m.compute).forEach((m) => {
    o[m.key] = m.compute!(o)
  })
  return o
}

// "캠페인별/일별 성과" 표 맨 아래 "합계"/"일평균" 행 강조 — SortableTable 의
// rowClassName 에 그대로 넘긴다(두 탭 공용 컴포넌트 양쪽에서 같은 모양을
// 쓰기 위해 report.ts 에 둔다).
export function totalsRowClassName(row: Record<string, any>): string | undefined {
  return row._isTotal || row._isAvg ? "bg-bg font-bold" : undefined
}

// "일별 성과" 표 날짜 컬럼 — "MM-DD 요일"(목업 확인)로 보여주고 주말은 색을
// 넣는다. "합계"/"일평균" 처럼 실제 날짜가 아닌 행은 null 을 돌려줘 호출부가
// 원래 문자열(dateStr) 그대로 보여주게 한다.
const WEEKDAY_KR = ["일", "월", "화", "수", "목", "금", "토"]
export function dateCellParts(dateStr: string): { mmdd: string; weekday: string; isSat: boolean; isSun: boolean } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  const day = new Date(`${dateStr}T00:00:00`).getDay()
  return { mmdd: dateStr.slice(5), weekday: WEEKDAY_KR[day], isSat: day === 6, isSun: day === 0 }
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

// 리워드/RTBH 계열 4지표 — STANDARD_METRIC_DEFS 와 달리 CTR 이 없었는데,
// 노출/클릭이 이미 있어 계산 가능한 지표라 다른 탭과 일관되게 추가했다.
export const COST_METRIC_DEFS: MetricDef[] = [
  { key: "impression", label: "노출", unit: "건", color: "#322470", raw: true },
  { key: "click", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "ctr", label: "CTR", unit: "%", color: "#0EA5B7", decimals: 2, compute: (o) => (o.impression ? (o.click / o.impression) * 100 : 0) },
  { key: "action", label: "액션(전환)", unit: "건", color: "#0EA5B7", raw: true },
  { key: "cost", label: "비용", unit: "원", color: "#3E9A63", raw: true },
]

// DA MMP(에어브릿지) 퍼널 지표 — fetch-da-mmp.js 가 만드는 필드명과 1:1.
// Meta/Criteo/Appier/Inmobi/RTBH 탭에서 매체 자체 지표(위 COST_METRIC_DEFS 등)
// 뒤에 이어 붙여 KPI/표에 같이 보여준다(SimpleReport/MediaReport 의 mmpMerge).
export const MMP_FUNNEL_METRIC_DEFS: MetricDef[] = [
  { key: "totalOpens", label: "Total Opens(App+Web)", unit: "건", color: "#E4609B", raw: true },
  { key: "uniqueUsers", label: "Unique 유저 수(App)", unit: "건", color: "#8B5CF6", raw: true },
  { key: "install", label: "Install(+SKAN)", unit: "건", color: "#F59E0B", raw: true },
  { key: "login", label: "로그인(App+Web)", unit: "건", color: "#10B981", raw: true },
  { key: "signup", label: "회원가입(+SKAN)", unit: "건", color: "#3B82F6", raw: true },
  { key: "applyCompleted", label: "지원완료(App+Web)", unit: "건", color: "#EC4899", raw: true },
  { key: "resumeReg", label: "이력서등록(+SKAN)", unit: "건", color: "#14B8A6", raw: true },
  { key: "onboardingCompleted", label: "온보딩완료(App+Web)", unit: "건", color: "#6366F1", raw: true },
  { key: "uninstalls", label: "삭제(App)", unit: "건", color: "#EF4444", raw: true },
  { key: "signDelete", label: "회원탈퇴(App)", unit: "건", color: "#64748B", raw: true },
  { key: "skanDedupInstall", label: "SKAN dedup Install", unit: "건", color: "#0891B2", raw: true },
  { key: "skanResumeReg", label: "SKAN 이력서등록", unit: "건", color: "#A855F7", raw: true },
  { key: "skanEasyProfile", label: "SKAN 간편프로필", unit: "건", color: "#D97706", raw: true },
  { key: "fortuneCounselTry", label: "운세상담시도(App+Web)", unit: "건", color: "#059669", raw: true },
  { key: "purchaseCompleted", label: "구매완료(App+Web)", unit: "건", color: "#DB2777", raw: true },
  { key: "purchaseAmount", label: "구매액(App+Web)", unit: "원", color: "#4338CA", raw: true },
  // MMP_사람인스토어 CSV 전용 지표 — DA 쪽(MMP_DA) 행에는 없어 0으로 채워진다.
  { key: "storeProductView", label: "Store 상품 조회", unit: "건", color: "#0D9488", raw: true },
]

// CPI MMP(에어브릿지) 퍼널 지표 — fetch-cpi-mmp.js 가 만드는 필드명과 1:1.
// DA MMP 와는 다른 스프레드시트(CPI_Raw_Fin)라 지표 구성이 다르다(SKAN/구매/
// 운세상담 지표 없음). ASA/Google Ads 탭(asa.tsx/google-ads.tsx)이 자기 매체
// 지표 뒤에 이어 붙여 mmpMerge 로 쓴다 — 별도 "CPI 통합" 탭은 없앴다.
export const CPI_MMP_METRIC_DEFS: MetricDef[] = [
  { key: "totalOpens", label: "Total Opens(App)", unit: "건", color: "#E4609B", raw: true },
  { key: "uniqueUsers", label: "Unique 유저 수(App)", unit: "건", color: "#8B5CF6", raw: true },
  { key: "installsApp", label: "Installs(App)", unit: "건", color: "#F59E0B", raw: true },
  { key: "login", label: "로그인(App)", unit: "건", color: "#10B981", raw: true },
  { key: "signup", label: "회원가입(App)", unit: "건", color: "#3B82F6", raw: true },
  { key: "applyCompleted", label: "지원완료(App)", unit: "건", color: "#EC4899", raw: true },
  { key: "resumeReg", label: "이력서등록(App)", unit: "건", color: "#14B8A6", raw: true },
  { key: "onboardingCompleted", label: "온보딩완료(App+Web)", unit: "건", color: "#6366F1", raw: true },
  { key: "uninstalls", label: "삭제(App)", unit: "건", color: "#EF4444", raw: true },
  { key: "signDelete", label: "회원탈퇴(App)", unit: "건", color: "#64748B", raw: true },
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
// "현재 필터 저장" named views 는 더 이상 localStorage 가 아니라 백엔드
// settings.json 공유 저장소를 쓴다 — lib/api.ts 의 fetchSavedViews/
// saveSavedViews, 사용처는 components/filters.tsx 의 SavedViews.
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

// 그룹명(캠페인명)에 들어간 목적 키워드로 이중축 막대 차트의 오른쪽 축 지표를
// 정한다 — 실제 캠페인 명명 관례(예: "260112_WB_Traffic_AOS", "Apply_Web_LF",
// "251229_WB_Install_iOS", "260428_WB_conversion_brand_AOS")에서 이 네 단어가
// 대소문자 섞여 쓰이는 것을 확인했다. 네 단어가 전부 없으면 기본값(MMP
// 설치수) — 나중에 다른 기준이 필요하면 이 배열만 고치면 된다.
export interface ObjectiveMetric {
  key: string
  label: string
  // clicks 는 매체 자체 지표(항상 실측), 나머지는 MMP 퍼널 지표(귀속 불가라
  // 캠페인 무관 기간 합계로만 보여준다 — mmpMerge 가 이미 그렇게 쓰고 있다).
  fromClicks?: boolean
}
// installKey: DA MMP(MMP_FUNNEL_METRIC_DEFS)는 "install", CPI MMP
// (CPI_MMP_METRIC_DEFS)는 "installsApp" — 매체 탭마다 다른 스프레드시트의
// 필드명을 쓴다(ASA/Google Ads 는 CPI MMP). hasPurchase: CPI MMP 는 구매
// 지표 자체가 없어(다른 퍼널) CONVERSION 규칙을 installKey 로 대체한다.
export function resolveObjectiveMetric(
  groupName: string, opts?: { installKey?: "install" | "installsApp"; hasPurchase?: boolean },
): ObjectiveMetric {
  const installKey = opts?.installKey ?? "install"
  const installMetric: ObjectiveMetric = { key: installKey, label: "MMP 설치수" }
  const rules: { test: RegExp; metric: ObjectiveMetric }[] = [
    { test: /APPLY/i, metric: { key: "applyCompleted", label: "MMP 지원수" } },
    { test: /TRAFFIC/i, metric: { key: "clicks", label: "클릭수", fromClicks: true } },
    { test: /INSTALL/i, metric: installMetric },
    { test: /CONVERSION/i, metric: opts?.hasPurchase === false ? installMetric : { key: "purchaseAmount", label: "MMP 매출" } },
  ]
  const hit = rules.find((r) => r.test.test(groupName))
  return hit ? hit.metric : installMetric
}
