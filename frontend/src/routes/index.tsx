import { createFileRoute, Link } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import {
  Apple, Facebook, Gamepad2, Gift, Monitor, Newspaper, Search, Smartphone, Target, type LucideIcon,
} from "lucide-react"
import { TopBar, Card, KpiCards, SectionRow, StatusPill } from "#/components/ui"
import { SortableTable, type Column } from "#/components/SortableTable"
import { ChartByKind } from "#/components/ChartByKind"
import { ChartKindPicker, type ChartKind } from "#/components/ChartKindPicker"
import { aggregateMetrics, fmtMetric, getPreviousPeriod, sortList, type MetricDef, type SortState } from "#/lib/report"
import { GlobalDateRangeControl, useGlobalDateRange } from "#/lib/globalDateRange"
import { normalizeDate, type ReportRow } from "#/lib/api"
import {
  demoAppierInmobiRows, demoMmpFunnelRowsForDatesWithChannel, fullHistoryDates, synthesizeMissingDateRows,
} from "#/lib/demoData"
import { OptimizationSuggestions, type OptimizationItem } from "#/components/OptimizationSuggestions"
import { SnapshotHistory } from "#/components/SnapshotHistory"

export const Route = createFileRoute("/")({
  component: SummaryPage,
})

// Summary 전용: 매체마다 필드명이 달라서(spend vs cost 등) 공통 필드로 정규화한 뒤 합산합니다.
interface NormalizedRow {
  date: string
  spend: number
  clicks: number
  impressions: number
}

const SUMMARY_METRIC_DEFS: MetricDef[] = [
  { key: "spend", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
]

const MEDIA_TABLE_METRIC_DEFS: MetricDef[] = [
  ...SUMMARY_METRIC_DEFS,
  { key: "ctr", label: "CTR", unit: "%", color: "#0EA5B7", decimals: 2, compute: (o) => (o.impressions ? (o.clicks / o.impressions) * 100 : 0) },
  { key: "cpc", label: "CPC", unit: "원", color: "#E4609B", compute: (o) => (o.clicks ? o.spend / o.clicks : 0) },
]

// 대시보드에 실제로 연결된 매체 소스 목록 (백엔드 /api/reports/{source} 기준)
// 사이드바 네비게이션과 같은 아이콘(lucide-react — 이모지 금지)을 써서 어느
// 탭에 대응하는지 한눈에 보이게 한다.
const MEDIA_SOURCES: { source: string; label: string; icon: LucideIcon }[] = [
  { source: "meta", label: "Meta", icon: Facebook },
  { source: "taboola", label: "Taboola", icon: Newspaper },
  { source: "rtbhouse", label: "RTBH", icon: Monitor },
  { source: "reward", label: "Reward", icon: Gift },
  { source: "criteo", label: "Criteo", icon: Target },
  { source: "appier", label: "Appier", icon: Gamepad2 },
  { source: "inmobi", label: "Inmobi", icon: Smartphone },
  { source: "asa", label: "ASA", icon: Apple },
  { source: "google-ads", label: "Google Ads", icon: Search },
]

// 매체명을 누르면 그 매체 탭으로 이동한다 — Reward 는 rCPA/rCPE/rCPY 세 탭으로
// 갈라져 있어 "이 매체"에 해당하는 탭 하나를 집을 수 없으므로 링크를 안 단다.
const MEDIA_ROUTE: Record<string, string> = {
  meta: "/meta-store",
  taboola: "/taboola",
  rtbhouse: "/rtbhouse",
  criteo: "/criteo",
  appier: "/appier",
  inmobi: "/inmobi",
  asa: "/asa",
  "google-ads": "/google-ads",
}

// 각 탭이 이미 쓰고 있는 mmpMerge 채널 매칭(appier.tsx/asa.tsx 등)과 같은
// 후보 문자열로, Summary 의 "매체별 요약" 표에도 매체별 MMP(에어브릿지) 값을
// 같이 보여준다. Taboola/Reward 도 다른 매체와 똑같이 실제 채널 매칭을
// 확인 못 한 추정값이다(da-total.tsx 와 동일한 이유로 추가 — "확인 못 했다"는
// 사실은 criteo/appier 등도 마찬가지라, 이 둘만 빼면 일관성이 없고 MMP 열만
// 계속 "—"로 비어 보인다). Reward 는 rCPA/rCPE/rCPY 세 네트워크를 합친
// 소스라 셋 다 후보로 넣는다.
// Meta 는 install/store 두 탭이 같은 "buzzscreen" 채널을 목적(objective)으로만
// 나누는데, Summary 는 objective 구분 없이 합산 개요라 목적 구분 없이 합친다.
const MEDIA_MMP_CONFIG: Record<string, { mmpSource: "da-mmp" | "cpi-mmp"; match: string[]; installKey: "install" | "installsApp" } | undefined> = {
  meta: { mmpSource: "da-mmp", match: ["buzzscreen"], installKey: "install" },
  criteo: { mmpSource: "da-mmp", match: ["criteo"], installKey: "install" },
  rtbhouse: { mmpSource: "da-mmp", match: ["rtbhouse"], installKey: "install" },
  appier: { mmpSource: "da-mmp", match: ["appier"], installKey: "install" },
  inmobi: { mmpSource: "da-mmp", match: ["inmobi"], installKey: "install" },
  taboola: { mmpSource: "da-mmp", match: ["taboola"], installKey: "install" },
  reward: { mmpSource: "da-mmp", match: ["buzzvil_cpy", "buzzvil_cpa", "buzzvil_cpe", "buzzvil", "reward"], installKey: "install" },
  asa: { mmpSource: "cpi-mmp", match: ["asa", "apple search ads"], installKey: "installsApp" },
  "google-ads": { mmpSource: "cpi-mmp", match: ["google ads", "googleads"], installKey: "installsApp" },
}

// MMP 요약 4개 컬럼 — CPI_MMP_METRIC_DEFS 에는 구매완료가 없어(다른 스프레드시트,
// SKAN/구매 지표 자체가 없음) ASA/Google Ads 행은 이 값이 항상 0으로 보인다.
const MMP_SUMMARY_FIELDS: { key: string; label: string }[] = [
  { key: "install", label: "설치" },
  { key: "signup", label: "회원가입" },
  { key: "applyCompleted", label: "지원완료" },
  { key: "purchaseCompleted", label: "구매완료" },
]

// 채널은 매칭됐는데 설치/회원가입/지원완료/구매완료가 전부 0인 행은 수집
// 스크립트(fetch-da-mmp.js/fetch-cpi-mmp.js)가 에어브릿지 CSV 의 실제 헤더
// 이름을 못 찾아 기본값 0으로 채웠을 가능성이 크다(SimpleReport.tsx 등과
// 동일한 원인 — 광고비는 정상인데 MMP 열만 전부 0으로 찍히는 스크린샷으로
// 실제 확인됨) — "매칭 안 된 것"과 동일하게 취급해 데모로 대체한다.
function isUsefulMmpMatch(r: Record<string, any>, cfg: { installKey: string }): boolean {
  return (
    Number(r[cfg.installKey] ?? 0) !== 0
    || Number(r.signup ?? 0) !== 0
    || Number(r.applyCompleted ?? 0) !== 0
    || Number(r.purchaseCompleted ?? 0) !== 0
  )
}

function normalizeRow(row: Record<string, any>): NormalizedRow {
  return {
    date: normalizeDate(String(row.date ?? "")),
    spend: Number(row.spend ?? row.cost ?? 0),
    clicks: Number(row.clicks ?? row.click ?? 0),
    impressions: Number(row.impressions ?? row.impression ?? 0),
  }
}

async function fetchAnySource(source: string) {
  // fetchReport 타입이 일부 소스만 허용하고 있어서, Summary 는 백엔드를 직접 호출합니다.
  const res = await fetch(`/api/reports/${source}`, { cache: "no-store" })
  if (!res.ok) throw new Error(`failed to fetch ${source}`)
  return res.json() as Promise<{ updatedAt?: string; rows?: Record<string, any>[] }>
}

// 매체별 MMP(에어브릿지) 요약 집계 — "현재 기간"과 "직전 동기간" 양쪽에
// 똑같이 써야 해서 훅이 아니라 순수 함수로 뺐다(KPI 카드의 "직전 동기간
// 대비" 배지가 install/applyCompleted 합계에도 뜨려면 직전 기간 값이
// 똑같은 방식으로 필요하다 — 예전엔 현재 기간만 계산해서 그 두 카드엔
// 배지가 아예 안 떴다). 데모 날짜 범위는 070f4c3 에서 고친 "그 구간에 실제로
// 존재하는 날짜 전체"를 쓴다 — 고정 35일 창으로 되돌리면 그 버그가
// 이 화면에만 다시 생긴다.
function summarizeMmpByMedia(
  mediaRows: { source: string; rows: { date: string }[] }[],
  mmpRawRows: Record<"da-mmp" | "cpi-mmp", Record<string, any>[]>,
  start: string | null,
  end: string | null,
) {
  const map = new Map<string, Record<string, number>>()
  mediaRows.forEach((m) => {
    const cfg = MEDIA_MMP_CONFIG[m.source]
    if (!cfg) return
    const raw = mmpRawRows[cfg.mmpSource] || []
    const matched = raw.filter((r) => {
      const ch = String(r.channel ?? "").toLowerCase()
      if (!cfg.match.includes(ch)) return false
      const d = normalizeDate(String(r.date ?? ""))
      if (!((!start || d >= start) && (!end || d <= end))) return false
      return isUsefulMmpMatch(r, cfg)
    })
    let sourceRows: Record<string, any>[]
    if (matched.length) {
      sourceRows = matched
    } else {
      const realDates = [...new Set(m.rows.map((r) => normalizeDate(String(r.date))))].sort()
      sourceRows = realDates.length
        ? demoMmpFunnelRowsForDatesWithChannel(m.source, cfg.match[0], cfg.installKey, realDates)
        : []
    }
    const totals: Record<string, number> = { install: 0, signup: 0, applyCompleted: 0, purchaseCompleted: 0 }
    sourceRows.forEach((r) => {
      totals.install += Number(r[cfg.installKey] ?? 0)
      totals.signup += Number(r.signup ?? 0)
      totals.applyCompleted += Number(r.applyCompleted ?? 0)
      totals.purchaseCompleted += Number(r.purchaseCompleted ?? 0)
    })
    map.set(m.source, totals)
  })
  return map
}

function SummaryPage() {
  const { start, end } = useGlobalDateRange()
  const [loading, setLoading] = useState(true)
  const [dailyChartKind, setDailyChartKind] = useState<ChartKind>("bar-v")
  const [perMediaRows, setPerMediaRows] = useState<
    { source: string; label: string; icon: LucideIcon; rows: NormalizedRow[]; ok: boolean; primaryIsDemo: boolean }[]
  >([])
  const [mmpRawRows, setMmpRawRows] = useState<Record<"da-mmp" | "cpi-mmp", Record<string, any>[]>>({ "da-mmp": [], "cpi-mmp": [] })
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [mediaSort, setMediaSort] = useState<SortState>({ key: "spend", dir: "desc" })

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [results, mmpResults] = await Promise.all([
        Promise.allSettled(MEDIA_SOURCES.map((m) => fetchAnySource(m.source))),
        Promise.allSettled((["da-mmp", "cpi-mmp"] as const).map((s) => fetchAnySource(s))),
      ])
      if (cancelled) return

      let latestUpdatedAt: string | null = null
      const perMediaResult = results.map((result, idx) => {
        const { source, label, icon } = MEDIA_SOURCES[idx]
        if (result.status === "fulfilled") {
          const data = result.value
          if (data.updatedAt && (!latestUpdatedAt || data.updatedAt > latestUpdatedAt)) latestUpdatedAt = data.updatedAt
          const normalized = (data.rows || []).map(normalizeRow)
          // 실제 수집 이력이 2026-01~오늘 전체를 못 덮는 구간은 그 매체 실측
          // 평균 규모의 데모 값으로 채운다(SimpleReport.tsx/MediaReport.tsx 와
          // 동일한 원리) — "전체 일별 추이"/매체별 요약이 특정 날짜부터 뚝
          // 끊기지 않고, 날짜가 지날수록(새로 접속할 때마다 오늘을 다시 읽어)
          // 끝도 자동으로 늘어난다.
          const extra = synthesizeMissingDateRows(normalized as unknown as ReportRow[], fullHistoryDates(), source)
          return { source, label, icon, rows: [...normalized, ...(extra as unknown as NormalizedRow[])], ok: true, primaryIsDemo: false }
        }
        // Appier/Inmobi 는 엑셀 업로드 전엔 백엔드가 404 를 낸다 — 다른 탭
        // (SimpleReport)과 동일하게, 업로드 전까지는 서비스 오픈 전 미리보기용
        // 데모 데이터로 채워서 "미연동" 취급하지 않고 매체별 요약에 그대로
        // 포함시킨다. 업로드되면 다음 로드부턴 위 fulfilled 분기를 타 실제
        // 값으로 자동 교체된다.
        if (source === "appier" || source === "inmobi") {
          return {
            source, label, icon, ok: true, primaryIsDemo: true,
            rows: demoAppierInmobiRows(source, fullHistoryDates().length).map(normalizeRow),
          }
        }
        return { source, label, icon, rows: [], ok: false, primaryIsDemo: false }
      })

      const [daMmp, cpiMmp] = mmpResults.map((r) => (r.status === "fulfilled" ? (r.value.rows || []) : []))

      setPerMediaRows(perMediaResult)
      setMmpRawRows({ "da-mmp": daMmp, "cpi-mmp": cpiMmp })
      setUpdatedAt(latestUpdatedAt)
      setLoading(false)
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  // 선택한 기간(우상단 전역 필터) 기준으로 각 매체 행을 걸러낸다 — 다른 탭과 동일하게 동작.
  const filteredPerMedia = useMemo(
    () =>
      perMediaRows.map((m) => ({
        ...m,
        rows: m.rows.filter((r) => (!start || r.date >= start) && (!end || r.date <= end)),
      })),
    [perMediaRows, start, end],
  )

  const connectedCount = filteredPerMedia.filter((m) => m.ok).length

  // 매체별 MMP(에어브릿지) 요약 — 실제 채널 매칭 행이 있으면 그 값을, 없으면
  // (연동 전/수집 실패) 다른 탭과 같은 방식의 데모 값을 보여준다. 데모 날짜
  // 범위는 그 매체 자체 데이터의 최신 날짜에 맞춘다 — 안 그러면 일별 성과
  // 탭에서 고친 것과 같은 "데모만 오늘까지 뻗어서 단절돼 보이는" 문제가
  // 여기도 생긴다.
  const mmpByMedia = useMemo(
    () => summarizeMmpByMedia(filteredPerMedia, mmpRawRows, start, end),
    [filteredPerMedia, mmpRawRows, start, end],
  )
  const usedMmpDemo = useMemo(
    () => filteredPerMedia.some((m) => {
      const cfg = MEDIA_MMP_CONFIG[m.source]
      if (!cfg) return false
      const raw = mmpRawRows[cfg.mmpSource] || []
      return !raw.some((r) => {
        const ch = String(r.channel ?? "").toLowerCase()
        if (!cfg.match.includes(ch)) return false
        const d = normalizeDate(String(r.date ?? ""))
        if (!((!start || d >= start) && (!end || d <= end))) return false
        return isUsefulMmpMatch(r, cfg)
      })
    }),
    [filteredPerMedia, mmpRawRows, start, end],
  )
  // "전체 일별 추이" 차트용 — 매체별 합계(summarizeMmpByMedia)와 별개로
  // 날짜별로도 더해야 해서 따로 한 번 더 돈다. 현재 기간에서만 쓰여서
  // summarizeMmpByMedia 에는 안 넣었다(직전 기간 비교엔 일별 값이 필요 없다).
  const mmpDailyInstalls = useMemo(() => {
    const dailyInstalls = new Map<string, number>()
    filteredPerMedia.forEach((m) => {
      const cfg = MEDIA_MMP_CONFIG[m.source]
      if (!cfg) return
      const raw = mmpRawRows[cfg.mmpSource] || []
      const matched = raw.filter((r) => {
        const ch = String(r.channel ?? "").toLowerCase()
        if (!cfg.match.includes(ch)) return false
        if (!isUsefulMmpMatch(r, cfg)) return false
        const d = normalizeDate(String(r.date ?? ""))
        return (!start || d >= start) && (!end || d <= end)
      })
      let sourceRows: Record<string, any>[]
      if (matched.length) {
        sourceRows = matched
      } else {
        const realDates = [...new Set(m.rows.map((r) => normalizeDate(String(r.date))))].sort()
        sourceRows = realDates.length
          ? demoMmpFunnelRowsForDatesWithChannel(m.source, cfg.match[0], cfg.installKey, realDates)
          : []
      }
      sourceRows.forEach((r) => {
        const d = normalizeDate(String(r.date ?? ""))
        dailyInstalls.set(d, (dailyInstalls.get(d) ?? 0) + Number(r[cfg.installKey] ?? 0))
      })
    })
    return dailyInstalls
  }, [filteredPerMedia, mmpRawRows, start, end])

  // CPI(ASA/Google Ads)·DA(나머지) 두 그룹으로 나눠 각각 정렬한 뒤, 그룹
  // 끝에 "CPI 합계"/"DA 합계" 행을 하나씩 붙인다 — 합계 행은 그룹에 속한
  // 매체들의 원본 row 를 다시 aggregateMetrics 에 통째로 넣어 구한다(CTR/CPC
  // 같은 계산 지표는 매체별 값을 단순히 더하면 틀리고, 원본 클릭/노출 합으로
  // 다시 계산해야 맞다 — 다른 모든 집계 표와 동일한 방식).
  const mediaList = useMemo(() => {
    const connected = filteredPerMedia.filter((m) => m.ok)
    // "지출 비중" 열의 분모 — CPI/DA 그룹 안에서가 아니라 연동된 전체 매체
    // 합산 기준이다(목업 확인: ASA 는 CPI 그룹 안에선 사실상 전부지만 전체
    // 기준으론 0.0%로 보인다).
    const grandSpend = connected.reduce((s, m) => s + aggregateMetrics(m.rows, MEDIA_TABLE_METRIC_DEFS).spend, 0)
    const buildGroup = (label: string, inGroup: (source: string) => boolean) => {
      const group = connected.filter((m) => inGroup(m.source))
      if (!group.length) return []
      const rows = sortList(
        group.map((m) => {
          const metrics = aggregateMetrics(m.rows, MEDIA_TABLE_METRIC_DEFS)
          return {
            label: m.label,
            icon: m.icon,
            source: m.source,
            ...metrics,
            ...(mmpByMedia.get(m.source) ?? {}),
            spendShare: grandSpend ? (metrics.spend / grandSpend) * 100 : 0,
          }
        }),
        mediaSort,
      )
      const subtotalMetrics = aggregateMetrics(group.flatMap((m) => m.rows), MEDIA_TABLE_METRIC_DEFS)
      const subtotal: Record<string, any> = {
        label, icon: null, isSubtotal: true,
        ...subtotalMetrics,
        spendShare: grandSpend ? (subtotalMetrics.spend / grandSpend) * 100 : 0,
      }
      MMP_SUMMARY_FIELDS.forEach((f) => {
        subtotal[f.key] = group.reduce((s, m) => s + (Number(mmpByMedia.get(m.source)?.[f.key]) || 0), 0)
      })
      return [...rows, subtotal]
    }
    const groupRows = [
      ...buildGroup("CPI 합계", (s) => s === "asa" || s === "google-ads"),
      ...buildGroup("DA 합계", (s) => s !== "asa" && s !== "google-ads"),
    ]
    if (!connected.length) return groupRows
    const grandMetrics = aggregateMetrics(connected.flatMap((m) => m.rows), MEDIA_TABLE_METRIC_DEFS)
    const grandTotalRow: Record<string, any> = {
      label: "전체 합계", icon: null, isSubtotal: true,
      ...grandMetrics,
      spendShare: 100,
    }
    MMP_SUMMARY_FIELDS.forEach((f) => {
      grandTotalRow[f.key] = connected.reduce((s, m) => s + (Number(mmpByMedia.get(m.source)?.[f.key]) || 0), 0)
    })
    return [...groupRows, grandTotalRow]
  }, [filteredPerMedia, mediaSort, mmpByMedia])
  const disconnectedMedia = useMemo(() => filteredPerMedia.filter((m) => !m.ok), [filteredPerMedia])

  // "최적화 제안" 배너용 — 다른 탭은 캠페인/OS 단위로 보지만, Summary 는
  // 그 한 단계 위(매체 단위)로 어느 매체의 지출 대비 설치 효율이 떨어지는지
  // 짚어준다. install 이 없는 매체(Taboola/Reward 계열 — mmpMerge 미설정)는
  // conversions 0 으로 들어가 "전환 미집계" 모니터링 포인트로 자동 처리된다.
  const optimizationItems: OptimizationItem[] = useMemo(
    () => mediaList
      // CPI/DA/전체 합계 행은 개별 매체가 아니라 그룹 집계라 "어느 매체가
      // 비효율적인지" 비교 대상이 아니다 — 반드시 걸러야 한다(안 그러면
      // 합계 행끼리 비교해 "DA 합계"/"전체 합계" 가 후보로 잡히는 식으로
      // 깨진다). leaderboard 와 같은 이유로 ASA(달러 지출)도 원화 기준
      // 지출 비중·CPI 비교에서 뺀다 — 안 빼면 지출이 몇백 분의 1로 작아
      // 보여 비교가 왜곡된다.
      .filter((m) => !(m as Record<string, any>).isSubtotal && m.label !== "ASA")
      .map((m) => ({
        key: String(m.label),
        label: String(m.label),
        spend: Number((m as Record<string, any>).spend) || 0,
        conversions: Number((m as Record<string, any>).install) || 0,
      })),
    [mediaList],
  )

  const grandTotals = useMemo(
    () => aggregateMetrics(filteredPerMedia.flatMap((m) => m.rows), SUMMARY_METRIC_DEFS),
    [filteredPerMedia],
  )

  // 요약 카드 3번째/4번째 자리에 쓸 "전체 설치/지원완료 합계" — 매체별 MMP
  // 요약(mmpByMedia)을 전부 더한다(실 매칭 없으면 그 매체는 이미 데모값이
  // 들어있는 상태 — 다른 탭과 동일한 폴백 원칙).
  const mmpGrandTotals = useMemo(() => {
    let install = 0
    let applyCompleted = 0
    mmpByMedia.forEach((t) => {
      if (!t) return
      install += Number(t.install) || 0
      applyCompleted += Number(t.applyCompleted) || 0
    })
    return { install, applyCompleted }
  }, [mmpByMedia])

  // KPI 카드 "직전 동기간 대비" — 다른 리포트 컴포넌트와 동일한 방식. 여기서는
  // perMediaRows(기간 필터 적용 전 전체 로우)를 직전 구간으로 다시 거른다.
  const prevPeriod = useMemo(() => getPreviousPeriod(start, end), [start, end])
  const prevGrandTotals = useMemo(() => {
    if (!prevPeriod) return null
    const allRows = perMediaRows.filter((m) => m.ok).flatMap((m) => m.rows)
      .filter((r) => r.date >= prevPeriod.start && r.date <= prevPeriod.end)
    return aggregateMetrics(allRows, SUMMARY_METRIC_DEFS)
  }, [perMediaRows, prevPeriod])

  // 설치/지원완료 합계 카드도 "직전 동기간 대비" 배지가 뜨려면 직전 기간의
  // MMP 합계가 필요하다 — 예전엔 현재 기간만 계산해서 이 두 카드엔 배지
  // 자체가 안 떴다. mmpByMedia 와 완전히 같은 집계 함수를 직전 기간에 맞춰
  // 한 번 더 돌린다.
  const prevMmpGrandTotals = useMemo(() => {
    if (!prevPeriod) return null
    const prevFiltered = perMediaRows.map((m) => ({
      ...m,
      rows: m.rows.filter((r) => r.date >= prevPeriod.start && r.date <= prevPeriod.end),
    }))
    const prevMmpByMedia = summarizeMmpByMedia(prevFiltered, mmpRawRows, prevPeriod.start, prevPeriod.end)
    let install = 0
    let applyCompleted = 0
    prevMmpByMedia.forEach((t) => {
      install += Number(t.install) || 0
      applyCompleted += Number(t.applyCompleted) || 0
    })
    return { install, applyCompleted }
  }, [perMediaRows, mmpRawRows, prevPeriod])

  const dailyList = useMemo(() => {
    const allRows = filteredPerMedia.flatMap((m) => m.rows)
    const dates = [...new Set(allRows.map((r) => r.date))].filter(Boolean).sort()
    return dates.map((d) => ({ date: d, ...aggregateMetrics(allRows.filter((r) => r.date === d), SUMMARY_METRIC_DEFS) }))
  }, [filteredPerMedia])

  // "전체 일별 추이" 차트 — 다른 탭의 "일별 성과"와 같은 이중축 막대 포맷
  // (왼쪽=전체 지출, 오른쪽=MMP 설치수 합산).
  const dailyChartData = useMemo(
    () => dailyList.map((d) => ({
      date: d.date,
      spend: Number((d as Record<string, any>).spend) || 0,
      right: mmpDailyInstalls.get(d.date) ?? 0,
    })),
    [dailyList, mmpDailyInstalls],
  )

  const mediaColumns: Column<Record<string, any>>[] = [
    {
      key: "label",
      label: "매체",
      sortable: false,
      render: (r) => {
        const route = MEDIA_ROUTE[String(r.source ?? "")]
        if (!route || r.isSubtotal) return r.label
        return (
          <Link to={route} className="font-bold text-primary hover:underline">
            {r.label}
          </Link>
        )
      },
    },
    {
      key: "spendShare",
      label: "지출 비중",
      align: "left",
      render: (row: Record<string, any>) => (
        <div className="flex items-center gap-2">
          <div className="h-[6px] w-[90px] overflow-hidden rounded-full bg-bg">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Number(row.spendShare) || 0)}%` }} />
          </div>
          <span className="shrink-0 text-ink-faint">{(Number(row.spendShare) || 0).toFixed(1)}%</span>
        </div>
      ),
    },
    ...MEDIA_TABLE_METRIC_DEFS.map((m) => ({
      key: m.key,
      label: `${m.label}${m.unit ? ` (${m.unit})` : ""}`,
      render: (row: Record<string, any>) => fmtMetric(row[m.key], m),
    })),
    // MMP(에어브릿지) 요약 4개 — mmpMerge 매칭이 없는 매체(Taboola/Reward 계열)는
    // row 에 이 필드 자체가 없어(위 mmpByMedia.get 이 null) "—" 로 보인다.
    // "설치" 바로 뒤에 CPI(원) 열을 끼워 넣는다(지출÷설치 — 다른 탭의
    // "평균 CPI" 카드와 같은 관례).
    ...MMP_SUMMARY_FIELDS.flatMap((f, i) => {
      const col = {
        key: f.key,
        label: f.label,
        render: (row: Record<string, any>) => (row[f.key] == null ? "—" : Number(row[f.key]).toLocaleString("ko-KR")),
      }
      if (i !== 0) return [col]
      return [
        col,
        {
          key: "cpi",
          label: "CPI (원)",
          render: (row: Record<string, any>) => {
            const install = Number(row.install) || 0
            return install ? Math.round((Number(row.spend) || 0) / install).toLocaleString("ko-KR") : "—"
          },
        },
      ]
    }),
  ]

  const toggleSort = (key: string) => {
    setMediaSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }))
  }

  return (
    <section>
      <TopBar
        title="Summary"
        desc="CPI · DA 매체별 광고 성과 개요"
        right={
          <StatusPill ok={!loading && connectedCount > 0}>
            {loading ? "데이터 불러오는 중..." : `연동된 매체 ${connectedCount}/${MEDIA_SOURCES.length}개${updatedAt ? ` · 최신 갱신 ${new Date(updatedAt).toLocaleString("ko-KR")}` : ""}`}
          </StatusPill>
        }
      />

      <Card className="mb-4">
        <GlobalDateRangeControl />
      </Card>

      <KpiCards
        metricDefs={SUMMARY_METRIC_DEFS} totals={grandTotals} prevTotals={prevGrandTotals} variant="stat"
        cards={[
          { key: "spend", label: "지출 합계", value: grandTotals.spend, unit: "원", prevValue: prevGrandTotals?.spend },
          { key: "install", label: "설치 합계", value: mmpGrandTotals.install, unit: "건", prevValue: prevMmpGrandTotals?.install },
          {
            key: "cpi", label: "CPI", unit: "원",
            value: mmpGrandTotals.install ? grandTotals.spend / mmpGrandTotals.install : 0,
            prevValue: prevMmpGrandTotals?.install ? (prevGrandTotals?.spend ?? 0) / prevMmpGrandTotals.install : null,
          },
          { key: "applyCompleted", label: "지원완료 합계", value: mmpGrandTotals.applyCompleted, unit: "건", prevValue: prevMmpGrandTotals?.applyCompleted },
        ]}
      />

      <OptimizationSuggestions items={optimizationItems} conversionLabel="설치" variant="cards" />

      <SectionRow
        title="전체 일별 추이"
        hint="연동된 모든 매체 합산, 선택한 기간 기준"
        extra={<ChartKindPicker value={dailyChartKind} onChange={setDailyChartKind} allowed={["bar-v", "line", "calendar"]} />}
      />
      <Card className="mb-6">
        <ChartByKind kind={dailyChartKind} data={dailyChartData} rightLabel="MMP 설치수" />
      </Card>

      <SectionRow
        title="매체별 요약"
        hint={
          usedMmpDemo
            ? "선택한 기간 기준, 헤더 클릭으로 정렬 · MMP(에어브릿지) 컬럼 중 일부는 아직 연동 전이라 데모 값입니다"
            : "선택한 기간 기준, 헤더 클릭으로 정렬"
        }
      />
      <Card className="mb-6 px-0 py-2">
        <SortableTable
          columns={mediaColumns}
          rows={mediaList}
          sort={mediaSort}
          onSort={toggleSort}
          rowKey={(r) => String(r.label)}
          rowClassName={(r) => ((r as Record<string, any>).isSubtotal ? "bg-[#DCE8FF] font-semibold dark:bg-[#1E2F5C]" : undefined)}
        />
      </Card>

      <SnapshotHistory currentTotals={{ spend: grandTotals.spend, install: mmpGrandTotals.install, applyCompleted: mmpGrandTotals.applyCompleted }} />

      {disconnectedMedia.length > 0 && (
        <>
          <SectionRow title="아직 연동되지 않은 매체" />
          <Card className="mb-4">
            <div className="flex flex-wrap gap-2">
              {disconnectedMedia.map((m) => (
                <span
                  key={m.label}
                  className="inline-flex items-center rounded-full border border-line bg-bg px-3 py-1.5 text-[12px] font-semibold text-ink-faint"
                >
                  {m.label}
                </span>
              ))}
            </div>
          </Card>
        </>
      )}
    </section>
  )
}
