import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import { TopBar, Card, KpiCards, SectionRow, StatusPill } from "#/components/ui"
import { SortableTable, type Column } from "#/components/SortableTable"
import { DailyChart } from "#/components/DailyChart"
import { aggregateMetrics, fmtMetric, sortList, type MetricDef, type SortState } from "#/lib/report"
import { GlobalDateRangeControl, useGlobalDateRange } from "#/lib/globalDateRange"
import { normalizeDate } from "#/lib/api"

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
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

const MEDIA_TABLE_METRIC_DEFS: MetricDef[] = [
  ...SUMMARY_METRIC_DEFS,
  { key: "ctr", label: "CTR", unit: "%", color: "#0EA5B7", decimals: 2, compute: (o) => (o.impressions ? (o.clicks / o.impressions) * 100 : 0) },
  { key: "cpc", label: "CPC", unit: "원", color: "#E4609B", compute: (o) => (o.clicks ? o.spend / o.clicks : 0) },
]

// 대시보드에 실제로 연결된 매체 소스 목록 (백엔드 /api/reports/{source} 기준)
// 사이드바 네비게이션과 같은 아이콘을 써서 어느 탭에 대응하는지 한눈에 보이게 한다.
const MEDIA_SOURCES: { source: string; label: string; icon: string }[] = [
  { source: "meta", label: "Meta", icon: "📘" },
  { source: "taboola", label: "Taboola", icon: "📰" },
  { source: "rtbhouse", label: "RTBH", icon: "🖥️" },
  { source: "reward", label: "Reward", icon: "🎁" },
  { source: "criteo", label: "Criteo", icon: "🎯" },
  { source: "appier", label: "Appier", icon: "🎮" },
  { source: "inmobi", label: "Inmobi", icon: "📲" },
  { source: "asa", label: "ASA", icon: "🍎" },
  { source: "google-ads", label: "Google Ads", icon: "🔍" },
  { source: "cpi-integrated", label: "CPI 통합", icon: "📊" },
]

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

function SummaryPage() {
  const { start, end } = useGlobalDateRange()
  const [loading, setLoading] = useState(true)
  const [perMediaRows, setPerMediaRows] = useState<{ label: string; icon: string; rows: NormalizedRow[]; ok: boolean }[]>([])
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [mediaSort, setMediaSort] = useState<SortState>({ key: "spend", dir: "desc" })

  useEffect(() => {
    let cancelled = false
    async function load() {
      const results = await Promise.allSettled(MEDIA_SOURCES.map((m) => fetchAnySource(m.source)))
      if (cancelled) return

      let latestUpdatedAt: string | null = null
      const perMediaResult = results.map((result, idx) => {
        const { label, icon } = MEDIA_SOURCES[idx]
        if (result.status !== "fulfilled") return { label, icon, rows: [], ok: false }
        const data = result.value
        if (data.updatedAt && (!latestUpdatedAt || data.updatedAt > latestUpdatedAt)) latestUpdatedAt = data.updatedAt
        return { label, icon, rows: (data.rows || []).map(normalizeRow), ok: true }
      })

      setPerMediaRows(perMediaResult)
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

  const mediaList = useMemo(
    () =>
      sortList(
        filteredPerMedia
          .filter((m) => m.ok)
          .map((m) => ({ label: m.label, icon: m.icon, ...aggregateMetrics(m.rows, MEDIA_TABLE_METRIC_DEFS) })),
        mediaSort,
      ),
    [filteredPerMedia, mediaSort],
  )
  const disconnectedMedia = useMemo(() => filteredPerMedia.filter((m) => !m.ok), [filteredPerMedia])

  const grandTotals = useMemo(
    () => aggregateMetrics(filteredPerMedia.flatMap((m) => m.rows), SUMMARY_METRIC_DEFS),
    [filteredPerMedia],
  )

  const dailyList = useMemo(() => {
    const allRows = filteredPerMedia.flatMap((m) => m.rows)
    const dates = [...new Set(allRows.map((r) => r.date))].filter(Boolean).sort()
    return dates.map((d) => ({ date: d, ...aggregateMetrics(allRows.filter((r) => r.date === d), SUMMARY_METRIC_DEFS) }))
  }, [filteredPerMedia])

  const mediaColumns: Column<Record<string, any>>[] = [
    { key: "label", label: "매체", sortable: false, render: (r) => <span>{r.icon} {r.label}</span> },
    ...MEDIA_TABLE_METRIC_DEFS.map((m) => ({
      key: m.key,
      label: `${m.label}${m.unit ? ` (${m.unit})` : ""}`,
      render: (row: Record<string, any>) => fmtMetric(row[m.key], m),
    })),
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

      <KpiCards metricDefs={SUMMARY_METRIC_DEFS} totals={grandTotals} />

      <SectionRow title="전체 일별 추이" hint="연동된 모든 매체 합산, 선택한 기간 기준" />
      <Card className="mb-6">
        <DailyChart data={dailyList} metricDefs={SUMMARY_METRIC_DEFS} />
      </Card>

      <SectionRow title="매체별 요약" hint="선택한 기간 기준, 헤더 클릭으로 정렬" />
      <Card className="mb-6 px-0 py-2">
        <SortableTable
          columns={mediaColumns}
          rows={mediaList}
          sort={mediaSort}
          onSort={toggleSort}
          rowKey={(r) => String(r.label)}
        />
      </Card>

      {disconnectedMedia.length > 0 && (
        <>
          <SectionRow title="아직 연동되지 않은 매체" />
          <Card className="mb-4">
            <div className="flex flex-wrap gap-2">
              {disconnectedMedia.map((m) => (
                <span
                  key={m.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-[12px] font-semibold text-ink-faint dark:border-[#243352] dark:bg-[#0C1424]"
                >
                  {m.icon} {m.label}
                </span>
              ))}
            </div>
          </Card>
        </>
      )}
    </section>
  )
}
