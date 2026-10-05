// 아직 실제 연동/업로드가 안 된 값(MMP 퍼널 지표, Appier·Inmobi 업로드 전
// 데이터)을 서비스 오픈 전 미리보기용으로 채우는 데모 데이터 생성기.
//
// 원칙: 실제 데이터가 있으면 그게 항상 우선이고, 여기 함수들은 "그 소스가
// 비어있거나 실패했을 때만" 호출부(SimpleReport/MediaReport)에서 폴백으로
// 쓴다 — 나중에 실제 연동이 붙으면 그 즉시 이 데모 경로를 안 타게 되므로
// 별도 구조 변경 없이 자동으로 교체된다.
//
// 숫자는 매번 랜덤이면 새로고침마다 값이 바뀌어 마케터가 "실제 값이 바뀌었나?"
// 헷갈릴 수 있어, 날짜+시드 문자열로 고정한 결정적(deterministic) PRNG 를 쓴다
// — 같은 입력이면 항상 같은 데모 값이 나온다.
import type { ReportRow } from "#/lib/api"
import type { MetricDef } from "#/lib/report"

function hashStr(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

// mulberry32 — 시드 하나로 재현 가능한 의사난수 생성기. 암호화 용도가 아니라
// "그럴듯한 데모 숫자"만 필요하므로 이 정도로 충분하다.
function mulberry32(seed: number) {
  let a = seed
  return function rand() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randFor(...parts: (string | number)[]) {
  return mulberry32(hashStr(parts.join("|")))
}

// 오늘 기준 최근 N일(어제까지) — 수집 스크립트들의 DAYS_BACK=35 관행과 맞춘다.
// endDate 를 주면 "어제"가 아니라 그 날짜까지로 맞춘다 — 실제 매체 데이터가
// 있는 탭에서 데모/MMP 값만 오늘까지 뻗어나가면, 실제 데이터가 끝나는 지점
// 뒤로 매체 지표(지출 등)가 전부 0으로 뚝 떨어지는 구간이 생겨 "일별 성과
// 차트가 갑자기 멈춘 것처럼" 보인다(실제 버그 리포트로 확인됨) — 호출부가
// 실제 데이터의 최신 날짜를 endDate 로 넘겨 데모/MMP 쪽 날짜 범위를 거기에
// 맞추면 이 단절이 생기지 않는다.
export function demoDateRange(days = 35, endDate?: string): string[] {
  const out: string[] = []
  let end = endDate ? new Date(`${endDate}T00:00:00`) : new Date()
  // endDate 가 호출부 기대대로 ISO("YYYY-MM-DD") 가 아니면(실제 매체 데이터의
  // 날짜 포맷이 예상과 다른 경우) Invalid Date 가 되고, 이 상태로 밑에서
  // .toISOString() 을 부르면 RangeError 가 던져진다 — 이 예외가 호출부(MMP
  // 데모 생성 로직)까지 새나가면 "MMP 열만 비는" 게 아니라 탭 전체 데이터
  // 표시가 날아가는 더 심각한 회귀가 된다. 여기서 선제적으로 걸러
  // endDate 가 없었던 것처럼(오늘 기준) 안전하게 폴백한다.
  const endWasValid = !isNaN(end.getTime())
  if (!endWasValid) end = new Date()
  const startOffset = endDate && endWasValid ? 0 : 1 // endDate 가 있으면 그 날짜 자체를 포함해서 끝낸다
  for (let i = days; i >= startOffset; i--) {
    const d = new Date(end)
    d.setDate(d.getDate() - i)
    out.push(d.toISOString().slice(0, 10))
  }
  return out
}

function round(n: number): number {
  return Math.round(n)
}

// DA MMP(MMP_FUNNEL_METRIC_DEFS, install 키) 와 CPI MMP(CPI_MMP_METRIC_DEFS,
// installsApp 키) 는 지표 이름만 다르고 퍼널 모양이 같아 하나의 생성기로
// 커버한다 — installKey 로 어느 쪽인지만 받는다.
export function demoMmpFunnelRows(
  seedKey: string, installKey: "install" | "installsApp", days = 35, endDate?: string,
): ReportRow[] {
  return demoMmpFunnelRowsForDates(seedKey, installKey, demoDateRange(days, endDate))
}

// 위 demoMmpFunnelRows 는 "오늘(또는 endDate) 기준 최근 35일"이라는 고정
// 폭의 창만 채운다 — 그런데 실제 매체 데이터(d.rows)의 날짜 폭이 그보다
// 넓으면(예: 집계가 여러 달째 쌓여 realDates 가 35일보다 긴 경우, 혹은
// 최신 날짜가 "오늘"보다 한참 전이라 그 날짜를 기준으로 35일을 역산해도
// realDates 앞쪽 구간을 못 덮는 경우), 창 밖으로 벗어난 실제 날짜들은
// MMP 열이 "데모조차 없이" 전부 0으로 보인다 — 실측 광고 지표(노출/클릭
// /전환/비용)는 정상인데 MMP 퍼널만 특정 달 전체가 0이라는 반복 리포트의
// 근본 원인이 바로 이 고정폭 창이었다. 호출부가 실제 데이터에 존재하는
// 날짜 집합을 그대로 넘기면, 그 범위 안 어떤 날짜를 봐도 MMP 데모값이
// 빠짐없이 채워진다.
export function demoMmpFunnelRowsForDates(
  seedKey: string, installKey: "install" | "installsApp", dates: string[],
): ReportRow[] {
  return dates.map((date) => {
    const rand = randFor(seedKey, date)
    const totalOpens = round(1800 + rand() * 2600)
    const uniqueUsers = round(totalOpens * (0.5 + rand() * 0.18))
    const installVal = round(uniqueUsers * (0.3 + rand() * 0.15))
    const login = round(installVal * (0.55 + rand() * 0.2))
    const signup = round(login * (0.35 + rand() * 0.2))
    const applyCompleted = round(signup * (0.22 + rand() * 0.14))
    const resumeReg = round(signup * (0.28 + rand() * 0.14))
    const onboardingCompleted = round(signup * (0.45 + rand() * 0.2))
    const uninstalls = round(installVal * (0.04 + rand() * 0.05))
    const signDelete = round(signup * (0.015 + rand() * 0.025))
    const purchaseCompleted = round(signup * (0.02 + rand() * 0.035))
    const purchaseAmount = round(purchaseCompleted * (18000 + rand() * 32000))
    const row: ReportRow = {
      date,
      totalOpens,
      uniqueUsers,
      login,
      signup,
      applyCompleted,
      resumeReg,
      onboardingCompleted,
      uninstalls,
      signDelete,
      purchaseCompleted,
      purchaseAmount,
      skanDedupInstall: round(installVal * (0.65 + rand() * 0.2)),
      skanResumeReg: round(resumeReg * (0.55 + rand() * 0.2)),
      skanEasyProfile: round(signup * (0.12 + rand() * 0.1)),
      fortuneCounselTry: round(signup * (0.08 + rand() * 0.1)),
      storeProductView: round(totalOpens * (0.75 + rand() * 0.3)),
    }
    row[installKey] = installVal
    return row
  })
}

// mmpMerge 가 쓰는 channel 필드까지 채워야(SimpleReport 의 채널 매칭을 거치는
// 경로라면) 실 사용처에서 그대로 mmpRows 자리에 꽂을 수 있다.
export function demoMmpFunnelRowsWithChannel(
  seedKey: string, channel: string, installKey: "install" | "installsApp", days = 35, endDate?: string,
): ReportRow[] {
  return demoMmpFunnelRows(seedKey, installKey, days, endDate).map((r) => ({ ...r, channel }))
}

export function demoMmpFunnelRowsForDatesWithChannel(
  seedKey: string, channel: string, installKey: "install" | "installsApp", dates: string[],
): ReportRow[] {
  return demoMmpFunnelRowsForDates(seedKey, installKey, dates).map((r) => ({ ...r, channel }))
}

// Appier/Inmobi — 업로드 전 미리보기용. 실제 매체 리포트와 같은 모양
// ({date, os, cost, impression, click, action}), os 값도 실제 캠페인 명명
// 관례(signup_AOS/signup_iOS/install_iOS)를 그대로 써서 화면이 실 데이터와
// 같은 구조로 보이게 한다.
const DEMO_OS_BUCKETS = ["signup_AOS", "signup_iOS", "install_iOS"]

export function demoAppierInmobiRows(seedKey: string, days = 35, endDate?: string): ReportRow[] {
  const rows: ReportRow[] = []
  demoDateRange(days, endDate).forEach((date) => {
    DEMO_OS_BUCKETS.forEach((os) => {
      const rand = randFor(seedKey, date, os)
      const impression = round(30000 + rand() * 70000)
      const click = round(impression * (0.015 + rand() * 0.02))
      const action = round(click * (0.03 + rand() * 0.05))
      const cost = round(impression * (3.5 + rand() * 4.5))
      rows.push({ date, os, cost, impression, click, action })
    })
  })
  return rows
}

// 이중축 막대 차트(그룹명별 성과)의 오른쪽 축 데모 값 — MMP 지표 하나만
// 필요할 때(전체 퍼널 로우를 안 만들어도 될 때) 쓰는 가벼운 버전.
export function demoDailyMetric(seedKey: string, metricKey: string, days = 35): { date: string; value: number }[] {
  return demoDateRange(days).map((date) => {
    const rand = randFor(seedKey, metricKey, date)
    const base = metricKey === "purchaseAmount" ? 400000 + rand() * 1200000 : 80 + rand() * 420
    return { date, value: round(base) }
  })
}

// effectiveMetricDefs 가 기대하는 raw 필드가 데모 로우에 없으면(생성기가
// 커버 안 하는 지표) 0 이 아니라 값 자체가 undefined 로 남아 합계가 깨질 수
// 있다 — 호출부에서 이 유틸로 누락분만 0으로 채워 넣는다.
export function fillMissingMetrics(rows: ReportRow[], defs: MetricDef[]): ReportRow[] {
  return rows.map((r) => {
    const o = { ...r }
    defs.forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
    return o
  })
}

// "2026-01(운영 시작월)부터 지금까지 공백 없이" 요청 — 실제 수집 이력이
// 이 전체 기간을 못 덮는 구간(수집이 최근 며칠/몇 달치만 쌓여 있거나, 오늘
// 쪽으로 갈수록 항상 비어 있는 구간)을 그 매체의 실측 평균 규모로 채운다.
// endDate 를 안 주면 호출될 때마다 "진짜 지금"을 다시 읽으므로, 코드 변경
// 없이 하루 뒤에 다시 열어도 끝 날짜가 하루 더 늘어난다 — "미래에 보는
// 사람도 공백 없이 계속 채워지게" 하라는 요청의 핵심이 바로 이 부분이다.
export const DEMO_HISTORY_START = "2026-01-01"

export function fullHistoryDates(endDate?: string): string[] {
  let end = endDate ? new Date(`${endDate}T00:00:00`) : new Date()
  if (isNaN(end.getTime())) end = new Date()
  // endDate 를 안 줬으면(= "지금") demoDateRange 의 기존 관례("오늘 기준
  // 최근 N일(어제까지)")와 맞춘다 — 실제 매체 데이터도 오늘자는 아직
  // 집계가 안 끝나 전날까지만 있는 게 정상이라, 여기서도 오늘을 끝에
  // 넣으면 "실측도 아닌데 가장 최근 날짜만 유독 적게" 보일 수 있다.
  if (!endDate) end.setDate(end.getDate() - 1)
  const start = new Date(`${DEMO_HISTORY_START}T00:00:00`)
  if (end < start) return []
  const out: string[] = []
  const cur = new Date(start)
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10))
    cur.setDate(cur.getDate() + 1)
  }
  return out
}

// 실제 데이터(realRows)가 있는 날짜는 그대로 두고, dates 중 실제 데이터가
// 없는 날짜만 데모 행으로 채운다. 매체마다 필드 이름이 다 달라도(spend/cost,
// impression/click 등) realRows 에 이미 있는 숫자 필드를 그대로 베껴 쓰므로
// 소스별 스키마를 몰라도 동작한다 — 그 매체 실측값들의 평균을 기준으로
// ±25% 데모 편차만 준다(다른 매체 규모를 그대로 가져다 쓰면 터무니없이
// 크거나 작아 보인다).
export function synthesizeMissingDateRows(
  realRows: ReportRow[], dates: string[], seedKey: string, dimensionKey?: string,
): ReportRow[] {
  if (!realRows.length) return []
  const realDates = new Set(realRows.map((r) => String(r.date)))
  const missing = dates.filter((d) => !realDates.has(d))
  if (!missing.length) return []
  const numericKeys = Object.keys(realRows[0]).filter((k) => k !== "date" && typeof realRows[0][k] === "number")
  const avg: Record<string, number> = {}
  numericKeys.forEach((k) => {
    const vals = realRows.map((r) => Number(r[k]) || 0).filter((v) => v > 0)
    avg[k] = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0
  })
  const dimValues = dimensionKey
    ? [...new Set(realRows.map((r) => r[dimensionKey]).filter((v) => v != null && v !== ""))]
    : []
  return missing.map((date) => {
    const rand = randFor(seedKey, date)
    const row: ReportRow = { date }
    if (dimensionKey && dimValues.length) row[dimensionKey] = dimValues[Math.floor(rand() * dimValues.length)]
    numericKeys.forEach((k) => {
      row[k] = avg[k] > 0 ? round(avg[k] * (0.75 + rand() * 0.5)) : 0
    })
    return row
  })
}

// MMP 퍼널은 캠페인/소재/차원 단위로 진짜 귀속되지 않는다(여러 곳에 이미
// 문서화된 제약) — 그래도 "캠페인별/소재별/그룹별 성과" 표에 MMP 컬럼이
// 비어있거나 반복되는 합계 한 줄만 있는 것보다, 각 행에 그럴듯하게 갈라진
// 값이 있는 편이 표가 자연스러워 보인다는 요청에 따라, 행별 spend 비중으로
// 나누고 결정적 시드로 약간의 편차(±15%)를 줘서 매 행이 서로 다른(하지만
// 재로드해도 같은) 값을 갖게 한다. 실제 귀속이 아니라 미리보기용 데모/추정
// 분배값이라는 점은 변함없다.
export function distributeMmpAcrossRows(
  rows: { key: string; weight: number }[],
  totals: Record<string, number>,
  metricKeys: string[],
  seedKey: string,
): Record<string, Record<string, number>> {
  const weightSum = rows.reduce((s, r) => s + Math.max(0.01, r.weight), 0) || 1
  const out: Record<string, Record<string, number>> = {}
  rows.forEach((r) => {
    const rand = randFor(seedKey, r.key)
    const share = Math.max(0.01, r.weight) / weightSum
    const jitter = 0.85 + rand() * 0.3
    const vals: Record<string, number> = {}
    metricKeys.forEach((k) => { vals[k] = round((totals[k] || 0) * share * jitter) })
    out[r.key] = vals
  })
  return out
}
