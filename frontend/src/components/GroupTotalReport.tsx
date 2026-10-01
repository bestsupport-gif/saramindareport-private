// CPI/DA 카테고리 합계 — 사이드바 그룹 헤더(CPI/DA)를 눌렀을 때 그 그룹 하위
// 매체 전부를 합산해서 보여준다. 매체마다 필드명이 달라서(spend vs cost 등)
// lib/report 의 normalizeCommonRow 로 공통 지표(지출·클릭·노출)로 맞춘 뒤 더한다.
import { useEffect, useMemo, useState } from "react"
import { Info, type LucideIcon } from "lucide-react"
import { fetchReport, type ReportData, type ReportRow, type ReportSource } from "#/lib/api"
import {
  findSpendUnit, fmt, getPreviousPeriod, normalizeCommonRow, sortList, type MetricDef, type SortState,
} from "#/lib/report"
import { demoAppierInmobiRows } from "#/lib/demoData"
import { GlobalDateRangeControl, useGlobalDateRange } from "#/lib/globalDateRange"
import { Card, CollapsibleSection, KpiCards, StatusPill, TopBar } from "#/components/ui"
import { SortableTable, type Column } from "#/components/SortableTable"
import { DualAxisGroupedBarChart } from "#/components/DualAxisGroupedBarChart"
import { ExportXlsxButton } from "#/components/ExportXlsxButton"

export interface GroupMediaSpec {
  source: ReportSource
  label: string
  icon: LucideIcon
  metricDefs: MetricDef[] // 이 매체 고유 지표 정의 — 지출 단위(원/달러)를 여기서 읽는다
  rowFilter?: (r: ReportRow) => boolean
}

export interface GroupTotalConfig {
  title: string
  badge: "CPI" | "DA"
  media: GroupMediaSpec[]
  // true(DA): 매체 통화가 전부 같아서(원화) 지출을 하나로 더한 총합 KPI 를 보여준다.
  // false(CPI): 달러/원이 섞여 있어 지출은 매체별 표에서만 각자 단위로 보여주고
  // 상단 KPI 에서는 합산하지 않는다(다른 통화를 더하면 숫자가 의미 없어진다).
  blendSpend: boolean
}

const CLICKS_IMPRESSIONS_DEFS: MetricDef[] = [
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

export function GroupTotalReport({ config }: { config: GroupTotalConfig }) {
  const { title, badge, media, blendSpend } = config
  const { start, end } = useGlobalDateRange()

  const [loading, setLoading] = useState(true)
  const [perMedia, setPerMedia] = useState<{ spec: GroupMediaSpec; rows: ReportRow[]; ok: boolean }[]>([])
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [mediaSort, setMediaSort] = useState<SortState>({ key: "spend", dir: "desc" })

  useEffect(() => {
    let cancelled = false
    async function load() {
      const results = await Promise.allSettled(media.map((m) => fetchReport(m.source)))
      if (cancelled) return
      // Appier/Inmobi 데모(업로드 전) 날짜 범위를 "오늘"이 아니라 이미 연동된
      // 다른 실제 매체들의 최신 날짜에 맞춘다 — 안 그러면 일별 성과 단절
      // 버그와 같은 원리로, 실제 매체들이 끝나는 지점 뒤로 데모만 혼자
      // 뻗어나가며 합계가 뚝 떨어져 "전체 일별 추이가 깨진 것처럼" 보인다.
      const realDatesEnd = results
        .filter((r): r is PromiseFulfilledResult<ReportData> => r.status === "fulfilled")
        .flatMap((r) => (r.value.rows || []).map((row) => String(row.date)))
        .sort()
        .pop()

      let latest: string | null = null
      const next = results.map((result, idx) => {
        const spec = media[idx]
        if (result.status !== "fulfilled") {
          // Appier/Inmobi 는 엑셀 업로드 전엔 백엔드가 404 를 낸다 — 다른
          // 화면(SimpleReport/Summary)과 동일하게, 업로드 전까지는 데모
          // 데이터로 채워서 "미연동" 취급하지 않는다. 업로드되면 다음
          // 로드부턴 위 fulfilled 분기를 타 실제 값으로 자동 교체된다.
          if (spec.source === "appier" || spec.source === "inmobi") {
            const rows = demoAppierInmobiRows(spec.source, 35, realDatesEnd).filter((r) => (spec.rowFilter ? spec.rowFilter(r) : true))
            return { spec, rows, ok: true }
          }
          return { spec, rows: [], ok: false }
        }
        const data = result.value
        if (data.updatedAt && (!latest || data.updatedAt > latest)) latest = data.updatedAt
        const rows = (data.rows || []).filter((r) => (spec.rowFilter ? spec.rowFilter(r) : true))
        return { spec, rows, ok: true }
      })
      setPerMedia(next)
      setUpdatedAt(latest)
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
    // eslint 없음 — media 는 라우트별 상수
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const filteredPerMedia = useMemo(
    () => perMedia.map((m) => ({
      ...m,
      rows: m.rows.filter((r) => (!start || r.date >= start) && (!end || r.date <= end)),
    })),
    [perMedia, start, end],
  )

  const connectedCount = filteredPerMedia.filter((m) => m.ok).length
  const disconnected = useMemo(() => filteredPerMedia.filter((m) => !m.ok), [filteredPerMedia])

  const mediaList = useMemo(() => {
    const list = filteredPerMedia.filter((m) => m.ok).map(({ spec, rows }) => {
      const common = rows.map(normalizeCommonRow)
      const totals = common.reduce(
        (acc, r) => ({ spend: acc.spend + r.spend, clicks: acc.clicks + r.clicks, impressions: acc.impressions + r.impressions }),
        { spend: 0, clicks: 0, impressions: 0 },
      )
      return {
        label: spec.label,
        icon: spec.icon,
        spend: totals.spend,
        spendUnit: findSpendUnit(spec.metricDefs),
        clicks: totals.clicks,
        impressions: totals.impressions,
        ctr: totals.impressions ? (totals.clicks / totals.impressions) * 100 : 0,
      }
    })
    return sortList(list, mediaSort)
  }, [filteredPerMedia, mediaSort])

  const combinedTotals = useMemo(() => {
    const allCommon = filteredPerMedia.filter((m) => m.ok).flatMap((m) => m.rows.map(normalizeCommonRow))
    return allCommon.reduce(
      (acc, r) => ({ spend: acc.spend + r.spend, clicks: acc.clicks + r.clicks, impressions: acc.impressions + r.impressions }),
      { spend: 0, clicks: 0, impressions: 0 },
    )
  }, [filteredPerMedia])

  // KPI 카드 "직전 동기간 대비" — 다른 리포트 컴포넌트와 동일한 방식.
  const prevPeriod = useMemo(() => getPreviousPeriod(start, end), [start, end])
  const prevCombinedTotals = useMemo(() => {
    if (!prevPeriod) return null
    const allCommon = perMedia.filter((m) => m.ok).flatMap((m) => m.rows.map(normalizeCommonRow))
      .filter((r) => r.date >= prevPeriod.start && r.date <= prevPeriod.end)
    return allCommon.reduce(
      (acc, r) => ({ spend: acc.spend + r.spend, clicks: acc.clicks + r.clicks, impressions: acc.impressions + r.impressions }),
      { spend: 0, clicks: 0, impressions: 0 },
    )
  }, [perMedia, prevPeriod])

  const dailyList = useMemo(() => {
    const allCommon = filteredPerMedia.filter((m) => m.ok).flatMap((m) => m.rows.map(normalizeCommonRow))
    const dates = [...new Set(allCommon.map((r) => r.date))].filter(Boolean).sort()
    return dates.map((d) => {
      const dayRows = allCommon.filter((r) => r.date === d)
      return {
        date: d,
        spend: dayRows.reduce((s, r) => s + r.spend, 0),
        clicks: dayRows.reduce((s, r) => s + r.clicks, 0),
        impressions: dayRows.reduce((s, r) => s + r.impressions, 0),
      }
    })
  }, [filteredPerMedia])

  // "전체 일별 추이" 차트 — 다른 탭과 같은 이중축 막대 포맷. 통화가 섞이는
  // CPI(blendSpend=false)는 지출을 더할 수 없어 클릭/노출을 대신 쓴다.
  const dailyChartData = useMemo(
    () => dailyList.map((d) => ({
      date: d.date,
      spend: blendSpend ? d.spend : d.clicks,
      right: blendSpend ? d.clicks : d.impressions,
    })),
    [dailyList, blendSpend],
  )

  const kpiMetricDefs: MetricDef[] = blendSpend
    ? [
      { key: "spend", label: "지출", unit: findSpendUnit(media[0]?.metricDefs ?? []), color: "#322470", raw: true },
      ...CLICKS_IMPRESSIONS_DEFS,
    ]
    : CLICKS_IMPRESSIONS_DEFS

  const mediaColumns: Column<Record<string, any>>[] = [
    {
      key: "label", label: "매체", sortable: false,
      render: (r) => <span className="inline-flex items-center gap-1.5"><r.icon size={14} strokeWidth={2} />{r.label}</span>,
    },
    { key: "spend", label: "지출", render: (r) => `${fmt(r.spend)} ${r.spendUnit}` },
    { key: "clicks", label: "클릭 (건)", render: (r) => fmt(r.clicks) },
    { key: "impressions", label: "노출 (건)", render: (r) => fmt(r.impressions) },
    { key: "ctr", label: "CTR (%)", render: (r) => r.ctr.toFixed(2) },
  ]

  const toggleSort = (key: string) => {
    setMediaSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }))
  }

  return (
    <section>
      <TopBar
        title={title}
        badge={badge}
        desc=""
        right={!loading && connectedCount > 0 ? (
          <StatusPill ok>
            {`연동된 매체 ${connectedCount}/${media.length}개${updatedAt ? ` · 최신 갱신 ${new Date(updatedAt).toLocaleString("ko-KR")}` : ""}`}
          </StatusPill>
        ) : null}
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <GlobalDateRangeControl />
          <ExportXlsxButton
            filename={`${badge.toLowerCase()}-total_${new Date().toISOString().slice(0, 10)}.xlsx`}
            sheets={[
              {
                name: "매체별 요약",
                rows: mediaList.map((r) => ({
                  매체: r.label, 지출: r.spend, "지출 단위": r.spendUnit,
                  클릭: r.clicks, 노출: r.impressions, "CTR(%)": Number(r.ctr.toFixed(2)),
                })),
              },
              { name: "전체 일별 추이", rows: dailyList.map((r) => ({ 날짜: r.date, 클릭: r.clicks, 노출: r.impressions })) },
            ]}
          />
        </div>
      </Card>

      <KpiCards metricDefs={kpiMetricDefs} totals={combinedTotals} prevTotals={prevCombinedTotals} variant="stat" />
      {!blendSpend && (
        <div className="mb-6 -mt-3 flex items-start gap-1 text-[11.5px] text-ink-faint">
          <Info size={13} strokeWidth={2} className="mt-[1px] shrink-0" />
          <span>매체별 통화가 달라(ASA는 달러, Google Ads는 원) 지출은 합산하지 않고 아래 표에서 매체별로 표시합니다.</span>
        </div>
      )}

      <CollapsibleSection title="전체 일별 추이" hint="선택한 기간·연동된 매체 합산">
        <Card>
          <DualAxisGroupedBarChart
            data={dailyChartData}
            spendLabel={blendSpend ? "지출" : "클릭"}
            rightLabel={blendSpend ? "클릭" : "노출"}
          />
        </Card>
      </CollapsibleSection>

      <CollapsibleSection title="매체별 요약" hint="선택한 기간 기준, 헤더 클릭으로 정렬">
        <Card className="px-0 py-2">
          <SortableTable
            columns={mediaColumns}
            rows={mediaList}
            sort={mediaSort}
            onSort={toggleSort}
            rowKey={(r) => String(r.label)}
          />
        </Card>
      </CollapsibleSection>

      {disconnected.length > 0 && (
        <CollapsibleSection title="아직 연동되지 않은 매체">
          <Card>
            <div className="flex flex-wrap gap-2">
              {disconnected.map((m) => (
                <span
                  key={m.spec.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-[12px] font-semibold text-ink-faint dark:border-[#243352] dark:bg-[#0C1424]"
                >
                  <m.spec.icon size={13} strokeWidth={2} />
                  {m.spec.label}
                </span>
              ))}
            </div>
          </Card>
        </CollapsibleSection>
      )}
    </section>
  )
}
