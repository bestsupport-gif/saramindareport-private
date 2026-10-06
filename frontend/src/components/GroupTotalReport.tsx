// CPI/DA 카테고리 합계 — 사이드바 그룹 헤더(CPI/DA)를 눌렀을 때 그 그룹 하위
// 매체 전부를 합산해서 보여준다. 매체마다 필드명이 달라서(spend vs cost 등)
// lib/report 의 normalizeCommonRow 로 공통 지표(지출·클릭·노출)로 맞춘 뒤 더한다.
import { useEffect, useMemo, useState } from "react"
import { Info, type LucideIcon } from "lucide-react"
import { fetchFxRates, fetchReport, type ReportData, type ReportRow, type ReportSource } from "#/lib/api"
import {
  findSpendUnit, fmt, getPreviousPeriod, normalizeCommonRow, sortList, type MetricDef, type SortState,
} from "#/lib/report"
import { demoAppierInmobiRows, demoMmpFunnelRowsForDatesWithChannel } from "#/lib/demoData"
import { GlobalDateRangeControl, useGlobalDateRange } from "#/lib/globalDateRange"
import { Card, CollapsibleSection, KpiCards, StatusPill, TopBar, type KpiCardSpec } from "#/components/ui"
import { SortableTable, type Column } from "#/components/SortableTable"
import { ChartByKind } from "#/components/ChartByKind"
import { ChartKindPicker, type ChartKind } from "#/components/ChartKindPicker"
import { ExportXlsxButton } from "#/components/ExportXlsxButton"

export interface GroupMediaSpec {
  source: ReportSource
  label: string
  icon: LucideIcon
  metricDefs: MetricDef[] // 이 매체 고유 지표 정의 — 지출 단위(원/달러)를 여기서 읽는다
  rowFilter?: (r: ReportRow) => boolean
  // MMP(에어브릿지) 채널 매칭 — 각 탭(asa.tsx/criteo.tsx 등)이 이미 쓰는
  // mmpMerge.map 과 같은 값을 그대로 넣는다. 없으면(Taboola/Reward 등) 이
  // 매체는 MMP 설치수 집계에서 빠진다(Summary 의 MEDIA_MMP_CONFIG 와 동일
  // 원칙 — 실제 채널 매칭을 확인 못 한 매체까지 섣불리 추정하지 않는다).
  mmp?: { source: "da-mmp" | "cpi-mmp"; match: string[]; installKey: "install" | "installsApp" }
  // 매체 자체 지출이 다른 통화(ASA=달러)일 때 켠다 — asa.tsx 와 동일한
  // Frankfurter API 일자별 환율로 spendKRW 를 추가 계산해 표에 같이 보여준다.
  // blendSpend 는 안 건드린다 — 통화가 섞인 매체가 하나 있다는 사실 자체는
  // 바뀌지 않으니, 상단 KPI 합산 여부는 그대로 두고 표에만 참고용으로 덧붙인다.
  convertToKRW?: boolean
}

export interface GroupTotalConfig {
  title: string
  badge: "CPI" | "DA"
  media: GroupMediaSpec[]
  // true(DA): 매체 통화가 전부 같아서(원화) 지출을 하나로 더한 총합 KPI 를 보여준다.
  // false(CPI): 달러/원이 섞여 있어 지출은 매체별 표에서만 각자 단위로 보여주고
  // 상단 KPI 에서는 합산하지 않는다(다른 통화를 더하면 숫자가 의미 없어진다).
  blendSpend: boolean
  // 탭별 커스텀 KPI 카드 — asa.tsx 등 SimpleReport 탭과 같은 패턴. 주면
  // metricDefs 기반 자동 추출(라벨에 자동으로 " 합계" 를 덧붙이는 기본 동작,
  // 그래서 라벨에 이미 "합계"가 들어간 지표를 쓰면 "설치 합계 합계"처럼
  // 중복되던 문제가 있었다)을 건너뛰고 이 사양 그대로 카드를 그린다.
  kpiCards?: (totals: Record<string, number>, prevTotals: Record<string, number> | null) => KpiCardSpec[]
}

const CLICKS_IMPRESSIONS_DEFS: MetricDef[] = [
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

export function GroupTotalReport({ config }: { config: GroupTotalConfig }) {
  const { title, badge, media, blendSpend, kpiCards } = config
  const { start, end } = useGlobalDateRange()

  const [loading, setLoading] = useState(true)
  const [perMedia, setPerMedia] = useState<{ spec: GroupMediaSpec; rows: ReportRow[]; ok: boolean }[]>([])
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [mediaSort, setMediaSort] = useState<SortState>({ key: "spend", dir: "desc" })
  const [dailyChartKind, setDailyChartKind] = useState<ChartKind>("bar-v")
  // Summary 페이지와 동일한 MMP(에어브릿지) 원본 로우 — mmp 설정이 있는
  // 매체만 여기서 채널 매칭/데모 폴백에 쓴다.
  const [mmpRawRows, setMmpRawRows] = useState<Record<"da-mmp" | "cpi-mmp", ReportRow[]>>({ "da-mmp": [], "cpi-mmp": [] })
  // asa.tsx 와 동일한 이유로 날짜별 환율이 필요하다(월-고정 환율로는 여러
  // 날짜가 섞인 합계에 소급 적용할 수 없다) — convertToKRW 매체가 하나도
  // 없으면 아예 안 부른다.
  const needsFx = media.some((m) => m.convertToKRW)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [results, mmpResults, fxResult] = await Promise.all([
        Promise.allSettled(media.map((m) => fetchReport(m.source))),
        Promise.allSettled((["da-mmp", "cpi-mmp"] as const).map((s) => fetchReport(s))),
        needsFx
          ? fetchFxRates("2025-01-01", new Date().toISOString().slice(0, 10)).catch(() => ({ rates: {} as Record<string, number>, fallbackRate: 1400 }))
          : Promise.resolve({ rates: {} as Record<string, number>, fallbackRate: 1400 }),
      ])
      if (cancelled) return
      setMmpRawRows({
        "da-mmp": mmpResults[0].status === "fulfilled" ? mmpResults[0].value.rows || [] : [],
        "cpi-mmp": mmpResults[1].status === "fulfilled" ? mmpResults[1].value.rows || [] : [],
      })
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
        let rows = (data.rows || []).filter((r) => (spec.rowFilter ? spec.rowFilter(r) : true))
        if (spec.convertToKRW) {
          rows = rows.map((r) => {
            const rate = fxResult.rates[String(r.date)] ?? fxResult.fallbackRate
            return { ...r, spendKRW: (Number(r.cost ?? r.spend) || 0) * rate }
          })
        }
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

  // 매체별 MMP(에어브릿지) 설치수·지원완료수 — Summary 페이지의 mmpByMedia 와
  // 완전히 같은 방식(실 매칭 우선, 없으면 데모 폴백). 데모 날짜 범위는
  // 070f4c3 에서 고친 "실제 데이터 날짜 전체" 함수를 그대로 쓴다 — 예전
  // 고정 35일 창 버그를 이 화면에도 다시 들여오면 안 된다.
  // 직전 동기간 대비 배지(설치/지원완료 KPI 카드)를 계산하려면 같은 로직을
  // 날짜 범위만 바꿔 한 번 더 돌려야 해서 함수로 뽑아 current/prev 양쪽에 쓴다.
  const computeMmpTotals = (rangeStart: string | null, rangeEnd: string | null) => {
    const byLabel = new Map<string, number>()
    const applyByLabel = new Map<string, number>()
    const totalOpensByLabel = new Map<string, number>()
    const dailyInstalls = new Map<string, number>()
    perMedia.forEach((m) => {
      if (!m.ok || !m.spec.mmp) return
      const cfg = m.spec.mmp
      const rangeRows = m.rows.filter((r) => (!rangeStart || r.date >= rangeStart) && (!rangeEnd || r.date <= rangeEnd))
      const raw = mmpRawRows[cfg.source] || []
      const matched = raw.filter((r) => {
        const ch = String(r.channel ?? "").toLowerCase()
        if (!cfg.match.includes(ch)) return false
        const d = String(r.date ?? "")
        if (!((!rangeStart || d >= rangeStart) && (!rangeEnd || d <= rangeEnd))) return false
        // 채널은 매칭됐는데 설치/지원완료가 전부 0인 행은 수집 스크립트가
        // 에어브릿지 CSV 헤더를 못 찾아 기본값 0으로 채웠을 가능성이 크다
        // (SimpleReport.tsx 와 동일한 원인·동일한 수정) — "매칭 안 된 것"과
        // 동일하게 취급해 데모로 대체한다.
        return Number(r[cfg.installKey] ?? 0) !== 0 || Number(r.applyCompleted ?? 0) !== 0
      })
      let sourceRows: ReportRow[]
      if (matched.length) {
        sourceRows = matched
      } else {
        const realDates = [...new Set(rangeRows.map((r) => String(r.date)))].sort()
        sourceRows = realDates.length
          ? demoMmpFunnelRowsForDatesWithChannel(m.spec.source, cfg.match[0], cfg.installKey, realDates)
          : []
      }
      let total = 0
      let applyTotal = 0
      let totalOpensTotal = 0
      sourceRows.forEach((r) => {
        const v = Number(r[cfg.installKey] ?? 0)
        total += v
        applyTotal += Number(r.applyCompleted ?? 0)
        totalOpensTotal += Number(r.totalOpens ?? 0)
        const d = String(r.date ?? "")
        dailyInstalls.set(d, (dailyInstalls.get(d) ?? 0) + v)
      })
      byLabel.set(m.spec.label, total)
      applyByLabel.set(m.spec.label, applyTotal)
      totalOpensByLabel.set(m.spec.label, totalOpensTotal)
    })
    return { byLabel, applyByLabel, totalOpensByLabel, dailyInstalls }
  }

  const mmpByMedia = useMemo(() => computeMmpTotals(start, end), [perMedia, mmpRawRows, start, end])

  const mediaList = useMemo(() => {
    const list = filteredPerMedia.filter((m) => m.ok).map(({ spec, rows }) => {
      const common = rows.map(normalizeCommonRow)
      const totals = common.reduce(
        (acc, r) => ({ spend: acc.spend + r.spend, clicks: acc.clicks + r.clicks, impressions: acc.impressions + r.impressions }),
        { spend: 0, clicks: 0, impressions: 0 },
      )
      // 달러 매체(ASA)는 원화 환산액, 그 외엔 이미 원화인 자체 지출 그대로 —
      // "지출" 열 하나에만 보여주고 달러 금액은 따로 노출하지 않는다.
      const spendWon = spec.convertToKRW
        ? rows.reduce((s, r) => s + (Number((r as Record<string, any>).spendKRW) || 0), 0)
        : totals.spend
      return {
        label: spec.label,
        icon: spec.icon,
        spendWon,
        clicks: totals.clicks,
        impressions: totals.impressions,
        ctr: totals.impressions ? (totals.clicks / totals.impressions) * 100 : 0,
        install: spec.mmp ? mmpByMedia.byLabel.get(spec.label) ?? 0 : null,
        apply: spec.mmp ? mmpByMedia.applyByLabel.get(spec.label) ?? 0 : null,
      }
    })
    return sortList(list, mediaSort)
  }, [filteredPerMedia, mediaSort, mmpByMedia])

  const combinedTotals = useMemo(() => {
    const allCommon = filteredPerMedia.filter((m) => m.ok).flatMap((m) => m.rows.map(normalizeCommonRow))
    const base = allCommon.reduce(
      (acc, r) => ({ spend: acc.spend + r.spend, clicks: acc.clicks + r.clicks, impressions: acc.impressions + r.impressions }),
      { spend: 0, clicks: 0, impressions: 0 },
    )
    let install = 0
    mmpByMedia.byLabel.forEach((v) => { install += v })
    let applyCompleted = 0
    mmpByMedia.applyByLabel.forEach((v) => { applyCompleted += v })
    let totalOpens = 0
    mmpByMedia.totalOpensByLabel.forEach((v) => { totalOpens += v })
    const spendWon = filteredPerMedia.filter((m) => m.ok).reduce((sum, m) => {
      if (m.spec.convertToKRW) return sum + m.rows.reduce((s, r) => s + (Number((r as Record<string, any>).spendKRW) || 0), 0)
      return sum + m.rows.reduce((s, r) => s + normalizeCommonRow(r).spend, 0)
    }, 0)
    return { ...base, install, applyCompleted, totalOpens, spendWon }
  }, [filteredPerMedia, mmpByMedia])

  // KPI 카드 "직전 동기간 대비" — 다른 리포트 컴포넌트와 동일한 방식.
  const prevPeriod = useMemo(() => getPreviousPeriod(start, end), [start, end])
  const prevMmpByMedia = useMemo(
    () => (prevPeriod ? computeMmpTotals(prevPeriod.start, prevPeriod.end) : null),
    [perMedia, mmpRawRows, prevPeriod],
  )
  const prevCombinedTotals = useMemo(() => {
    if (!prevPeriod) return null
    const prevOk = perMedia.filter((m) => m.ok).map((m) => ({
      spec: m.spec,
      rows: m.rows.filter((r) => r.date >= prevPeriod.start && r.date <= prevPeriod.end),
    }))
    const allCommon = prevOk.flatMap((m) => m.rows.map(normalizeCommonRow))
    const base = allCommon.reduce(
      (acc, r) => ({ spend: acc.spend + r.spend, clicks: acc.clicks + r.clicks, impressions: acc.impressions + r.impressions }),
      { spend: 0, clicks: 0, impressions: 0 },
    )
    let install = 0
    prevMmpByMedia?.byLabel.forEach((v) => { install += v })
    let applyCompleted = 0
    prevMmpByMedia?.applyByLabel.forEach((v) => { applyCompleted += v })
    let totalOpens = 0
    prevMmpByMedia?.totalOpensByLabel.forEach((v) => { totalOpens += v })
    const spendWon = prevOk.reduce((sum, m) => {
      if (m.spec.convertToKRW) return sum + m.rows.reduce((s, r) => s + (Number((r as Record<string, any>).spendKRW) || 0), 0)
      return sum + m.rows.reduce((s, r) => s + normalizeCommonRow(r).spend, 0)
    }, 0)
    return { ...base, install, applyCompleted, totalOpens, spendWon }
  }, [perMedia, prevPeriod, prevMmpByMedia])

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
        install: mmpByMedia.dailyInstalls.get(d) ?? 0,
      }
    })
  }, [filteredPerMedia, mmpByMedia])

  // MMP 가 하나라도 설정된 매체가 있는지 — 있으면 일별 차트 오른쪽 축/KPI
  // 카드에 "MMP 설치수"를 쓰고, 없으면(아직 그 매체 Channel 값을 확인 못한
  // 경우) 예전처럼 클릭/노출로 대체한다.
  const hasMmp = media.some((m) => m.mmp)

  // "전체 일별 추이" 차트 — 다른 탭과 같은 이중축 막대 포맷. 통화가 섞이는
  // CPI(blendSpend=false)는 지출을 더할 수 없어 클릭을 왼쪽 축으로 쓴다.
  // 오른쪽 축은 다른 탭들과 통일해서 MMP 설치수 — 집계 안 되는 매체가 있어도
  // 그 매체분만 0으로 빠질 뿐 전체 숫자 자체는 왜곡되지 않는다.
  const dailyChartData = useMemo(
    () => dailyList.map((d) => ({
      date: d.date,
      spend: blendSpend ? d.spend : d.clicks,
      right: hasMmp ? d.install : (blendSpend ? d.clicks : d.impressions),
    })),
    [dailyList, blendSpend, hasMmp],
  )

  // 기본 KPI 지표 정의 — config.kpiCards 를 안 주는(커스텀 카드가 없는) 탭의
  // 폴백 경로. KpiCards 는 cards prop 이 없으면 라벨에 자동으로 " 합계"를
  // 붙이므로, 여기 라벨엔 "합계"를 넣지 않는다("설치 합계 합계" 중복 버그
  // 재발 방지 — 실제 cpi/da-total 은 아래 kpiCards 커스텀 카드를 쓴다).
  const kpiMetricDefs: MetricDef[] = [
    ...(blendSpend
      ? [{ key: "spend", label: "지출", unit: findSpendUnit(media[0]?.metricDefs ?? []), color: "#322470", raw: true }, ...CLICKS_IMPRESSIONS_DEFS]
      : CLICKS_IMPRESSIONS_DEFS),
    ...(hasMmp ? [{ key: "install", label: "설치", unit: "건", color: "#8B5CF6", raw: true }] : []),
  ]

  const mediaColumns: Column<Record<string, any>>[] = [
    {
      key: "label", label: "매체", sortable: false,
      render: (r) => <span className="inline-flex items-center gap-1.5"><r.icon size={14} strokeWidth={2} />{r.label}</span>,
    },
    // 달러 매체(ASA)도 원화 환산액 하나로만 보여준다 — 달러 금액을 별도
    // 열로 노출하지 않는다.
    { key: "spendWon", label: "지출", render: (r) => `${fmt(r.spendWon)} 원` },
    { key: "clicks", label: "클릭 (건)", render: (r) => fmt(r.clicks) },
    { key: "impressions", label: "노출 (건)", render: (r) => fmt(r.impressions) },
    { key: "ctr", label: "CTR (%)", render: (r) => r.ctr.toFixed(2) },
    ...(hasMmp ? [{ key: "install", label: "설치", render: (r: Record<string, any>) => (r.install == null ? "—" : fmt(r.install)) }] : []),
    ...(hasMmp ? [{ key: "apply", label: "지원완료", render: (r: Record<string, any>) => (r.apply == null ? "—" : fmt(r.apply)) }] : []),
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
                  매체: r.label, "지출(원)": r.spendWon,
                  클릭: r.clicks, 노출: r.impressions, "CTR(%)": Number(r.ctr.toFixed(2)),
                  ...(hasMmp ? { 설치: r.install ?? 0, 지원완료: r.apply ?? 0 } : {}),
                })),
              },
              { name: "전체 일별 추이", rows: dailyList.map((r) => ({ 날짜: r.date, 클릭: r.clicks, 노출: r.impressions })) },
            ]}
          />
        </div>
      </Card>

      <KpiCards
        metricDefs={kpiMetricDefs}
        totals={combinedTotals}
        prevTotals={prevCombinedTotals}
        variant="stat"
        cards={kpiCards ? kpiCards(combinedTotals, prevCombinedTotals) : undefined}
      />
      {!blendSpend && !kpiCards && (
        <div className="mb-6 -mt-3 flex items-start gap-1 text-[11.5px] text-ink-faint">
          <Info size={13} strokeWidth={2} className="mt-[1px] shrink-0" />
          <span>매체별 통화가 달라(ASA는 달러, Google Ads는 원) 지출은 합산하지 않고 아래 표에서 매체별로 표시합니다.</span>
        </div>
      )}

      <CollapsibleSection
        title="전체 일별 추이"
        hint="선택한 기간·연동된 매체 합산"
        headerExtra={<ChartKindPicker value={dailyChartKind} onChange={setDailyChartKind} allowed={["bar-v", "line", "calendar"]} />}
      >
        <Card>
          <ChartByKind
            kind={dailyChartKind}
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
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-[12px] font-semibold text-ink-faint"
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
