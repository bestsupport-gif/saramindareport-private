// Reward / RTB House / 유튜브 동영상(버즈빌 CPY) / ASA / Criteo / Google Ads 공용 리포트
// — 기존 setupReward / setupRtbh / setupYoutubeVideo / setupCampaignReport 로직 이식
import { useEffect, useMemo, useState } from "react"
import { fetchReport, type ReportRow, type ReportSource } from "#/lib/api"
import {
  MMP_FUNNEL_METRIC_DEFS, aggregateMetrics, fmtMetric, getPreviousPeriod, loadSavedState, persistState, sortList,
  type MetricDef, type SavedView, type SortState,
} from "#/lib/report"
import { GlobalDateRangeControl, useGlobalDateRange } from "#/lib/globalDateRange"
import { Card, CollapsibleSection, KpiCards, StatusPill, TopBar } from "#/components/ui"
import { CampaignMultiSelect, Chips, SavedViews } from "#/components/filters"
import { SortableTable, type Column } from "#/components/SortableTable"
import { DailyChart } from "#/components/DailyChart"
import { ExportXlsxButton } from "#/components/ExportXlsxButton"
import { ExcelUploadButton } from "#/components/ExcelUploadButton"
import { toExportRows } from "#/lib/exportXlsx"
import type { UploadableSource } from "#/lib/api"
import { demoAppierInmobiRows, demoMmpFunnelRowsWithChannel, fillMissingMetrics } from "#/lib/demoData"

/* 이미 다른 탭이 수집해 정상 동작 중인 소스 여러 개를 한 화면에 합칠 때 쓴다
   (CPI 통합 = ASA + Google Ads). 각 소스를 공통 필드명으로 맞추고 channel 값을
   붙인다 — 새로 어디서 안 가져오고 기존 탭 데이터를 그대로 재사용하는 것이 핵심. */
export interface MultiSourceSpec {
  source: ReportSource
  channel: string
  normalize?: (r: ReportRow) => ReportRow
}

export interface SimpleReportConfig {
  prefix: string
  source: ReportSource | MultiSourceSpec[]
  title: string
  badge?: "CPI" | "DA"
  desc: string
  /* 매체 브랜드 로고 이미지 경로 (frontend/public/logos/*). 있으면 제목 텍스트 대신 표시. */
  logo?: string
  logoScale?: number
  metricDefs: MetricDef[]
  /* 차원 필터(리워드=network, RTBH=os, ASA·Criteo=campaign). 없으면 일별만(유튜브 CPY) */
  dimension?: { key: string; label: string }
  /* 차원 선택 UI. 기본은 칩(클릭해서 제외). "multiselect"면 Meta 탭과 같은 드롭다운
     검색형 다중선택(선택된 것만 포함, 비우면 전체)으로 바뀐다 — Google Ads 용. */
  dimensionUi?: "chips" | "multiselect"
  rowFilter?: (r: ReportRow) => boolean
  statusPrefix?: string
  emptyText: string
  /* MMP(에어브릿지) 퍼널 지표를 map 에 매칭되는 channel 값으로 골라 같이
     보여준다(기본 소스 fetch-da-mmp.js, CPI 통합은 fetch-cpi-mmp.js). 매치된
     행은 channel 필드를 map 항목의 as 값으로 다시 써서 저장한다 — dimension
     이 "channel"인 탭(CPI 통합)에서 매체 쪽이 쓰는 표시용 라벨("ASA")과
     MMP 시트의 원문 값("asa")이 다를 수 있어, 같은 차원 행으로 합치려면
     라벨을 통일해야 한다(안 그러면 표에 별도 행으로 갈라져 보인다). 매체
     자체 수집이 비어 있어도 MMP 쪽만 있으면 화면에 나온다 — "아직 수집된
     데이터가 없습니다" 는 매체 소스 기준으로만 판단한다. */
  mmpMerge?: {
    map: { match: string[]; as: string }[]
    source?: ReportSource
    metricDefs?: MetricDef[]
  }
  /* 주 dimension 외에 추가로 보여줄 차원 섹션(그룹별/키워드별 등) — ASA·Google
     Ads 의 adGroup/term 처럼 MMP 병합 데이터에만 있는 필드를 다룰 때 쓴다.
     그 필드 값이 있는 행이 하나도 없으면(그 매체엔 해당 없음) 섹션 자체를
     안 만든다. */
  extraDimensions?: { key: string; label: string }[]
  /* Appier/Inmobi 전용 — 구글시트/에어브릿지 자동 연동 대신 마케터가 매체
     리포트 엑셀을 직접 올리는 탭에 설정한다. 있으면 필터 Card 줄에 업로드
     버튼이 추가된다(POST /api/upload/{source}). */
  uploadSource?: UploadableSource
}

export function SimpleReport({ config }: { config: SimpleReportConfig }) {
  const {
    prefix, source, title, badge, desc, logo, logoScale, metricDefs, dimension, dimensionUi,
    rowFilter, statusPrefix, emptyText, mmpMerge, extraDimensions, uploadSource,
  } = config
  const isMultiSelect = dimensionUi === "multiselect"
  const mmpMetricDefs = mmpMerge?.metricDefs ?? MMP_FUNNEL_METRIC_DEFS
  const effectiveMetricDefs = useMemo(
    () => (mmpMerge ? [...metricDefs, ...mmpMetricDefs] : metricDefs),
    [metricDefs, mmpMerge, mmpMetricDefs],
  )
  const { start, end } = useGlobalDateRange() // 기간은 화면 우상단에서 전역으로 고른다

  const [rows, setRows] = useState<ReportRow[]>([])
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: false, text: "데이터 불러오는 중..." })
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [campaignFilters, setCampaignFilters] = useState<string[]>([])
  const [dimSort, setDimSort] = useState<SortState>({ key: "cost", dir: "desc" })
  const [dailySort, setDailySort] = useState<SortState>({ key: "date", dir: "asc" })

  // localStorage 저장 키. 기존 저장분(osExcluded/networkExcluded)과 호환된다.
  const excludedKey = dimension ? `${dimension.key}Excluded` : null

  useEffect(() => {
    let cancelled = false
    let primaryIsDemo = false
    // 여러 소스를 합칠 때(CPI 통합 = ASA+Google Ads)도 각 소스는 이미 다른 탭이
    // 쓰고 있는 fetchReport 그대로 재사용한다 — 새로 어디서 안 가져온다.
    const primaryPromise: Promise<{ updatedAt: string; rows: ReportRow[] }> = Array.isArray(source)
      ? Promise.all(
          source.map((s) =>
            fetchReport(s.source).then((d) => ({
              updatedAt: d.updatedAt,
              rows: (d.rows || []).map((r) => ({ ...(s.normalize ? s.normalize(r) : r), channel: s.channel })),
            })),
          ),
        ).then((results) => ({
          updatedAt: results.map((r) => r.updatedAt).sort().pop() || "",
          rows: results.flatMap((r) => r.rows),
        }))
      : fetchReport(source).catch((e) => {
          // Appier/Inmobi 는 업로드 전엔 백엔드가 404 를 낸다(파일 자체가 없음) —
          // 서비스 오픈 전 미리보기 목적으로, 업로드 전까지는 데모 데이터를
          // 대신 보여준다. 업로드하면 다음 로드부턴 이 catch 를 안 타고 실제
          // 데이터가 그대로 보인다(별도 분기 없이 자동으로 교체됨).
          if (uploadSource) {
            primaryIsDemo = true
            return { updatedAt: new Date().toISOString(), rows: fillMissingMetrics(demoAppierInmobiRows(prefix), metricDefs) }
          }
          throw e
        })
    // MMP 는 "있으면 좋은" 보조 소스다 — 아직 안 돌았거나 실패해도 매체 자체
    // 데이터 표시를 막으면 안 되므로 실패를 삼키고 빈 배열로 취급한다.
    const mmpPromise = mmpMerge
      ? fetchReport(mmpMerge.source ?? "da-mmp").catch(() => ({ updatedAt: "", rows: [] as ReportRow[] }))
      : Promise.resolve({ updatedAt: "", rows: [] as ReportRow[] })
    Promise.all([primaryPromise, mmpPromise])
      .then(([d, mmp]) => {
        if (cancelled) return
        // MMP 병합은 "있으면 좋은" 보조 기능이다 — 여기서 예상 못 한 모양의
        // 데이터를 만나 뭔가 터지더라도, 이미 정상적으로 받아온 매체 데이터(d)
        // 표시까지 같이 막으면 안 된다. try/catch 로 이 블록만 격리한다(실패 시
        // MMP 열만 없이 정상 진행) — 바깥 catch 로 새면 전체가 emptyText 로
        // 덮여 매체 데이터까지 안 보이는 회귀가 생긴다.
        let mmpRows: ReportRow[] = []
        if (mmpMerge) {
          try {
            mmpRows = (mmp.rows || []).flatMap((r) => {
              const raw = String(r.channel ?? "").toLowerCase()
              const hit = mmpMerge.map.find((e) => e.match.some((m) => m.toLowerCase() === raw))
              if (!hit) return []
              const o: ReportRow = { ...r, channel: hit.as }
              mmpMetricDefs.forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
              return [o]
            })
          } catch (e) {
            console.error("MMP 병합 실패 — 매체 데이터는 정상 표시하고 MMP 열만 비웁니다:", e)
          }
          // 실제 MMP 연동이 아직 안 붙었거나(수집 실패) 이 채널로 매칭된 행이
          // 없으면 — 서비스 오픈 전 미리보기 목적으로 데모 값을 채운다. 실제
          // 매칭 행이 하나라도 있으면 이 분기를 안 타므로, 연동되는 순간
          // 자동으로 실제 값으로 교체된다.
          if (!mmpRows.length) {
            const installKey = mmpMetricDefs.some((m) => m.key === "installsApp") ? "installsApp" : "install"
            const demoChannel = mmpMerge.map[0]?.as ?? prefix
            // 데모 날짜 범위를 "오늘"이 아니라 실제 매체 데이터(primary)의 최신
            // 날짜에 맞춘다 — 매체 수집이 뜸한 사이 데모/MMP 쪽만 오늘까지
            // 뻗어나가면, 실제 데이터가 끝나는 지점부터 매체 지표가 0으로
            // 뚝 떨어져 "일별 성과 차트가 멈춘 것처럼" 보이는 버그가 있었다
            // (primaryIsDemo 인 경우 — 즉 매체 데이터 자체도 데모라 — 는 이미
            // 오늘까지 뻗어 있으니 anchorEnd 없이 그대로 둬도 서로 맞는다).
            const realDates = primaryIsDemo ? [] : (d.rows || []).map((r) => String(r.date)).sort()
            const anchorEnd = realDates.length ? realDates[realDates.length - 1] : undefined
            let demo = fillMissingMetrics(
              demoMmpFunnelRowsWithChannel(prefix, demoChannel, installKey, 35, anchorEnd),
              mmpMetricDefs,
            )
            // dimension(캠페인/OS 등) 이 있는 탭은 이 데모 행에 그 값이 없으면
            // 표에 "undefined" 행이 생긴다 — MediaReport 의 MMP 합계 행과
            // 같은 관례로, 특정 캠페인에 귀속시키지 않고 데모임을 밝힌
            // 합계 한 행으로 표시한다.
            if (dimension) {
              demo = demo.map((r) => ({ ...r, [dimension.key]: "MMP(에어브릿지) 합계 · 데모" }))
            }
            mmpRows = demo
          }
        }
        const filteredRows = (d.rows || [])
          .filter((r) => (rowFilter ? rowFilter(r) : true))
          .map((r) => {
            const o: ReportRow = { ...r }
            metricDefs.forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
            return o
          })
          .concat(mmpRows)
        if (!filteredRows.length) {
          setStatus({ ok: false, text: emptyText })
          return
        }
        setRows(filteredRows)
        const saved = loadSavedState(prefix)
        if (isMultiSelect) setCampaignFilters(saved && Array.isArray(saved.campaignFilters) ? saved.campaignFilters : [])
        else if (excludedKey) setExcluded(new Set((saved && saved[excludedKey]) || []))
        setStatus({
          ok: true,
          text: primaryIsDemo
            ? `${statusPrefix || ""}※ 데모 데이터 표시 중 — 엑셀 업로드 시 실제 데이터로 교체됩니다`
            : `${statusPrefix || ""}최신 데이터 · 갱신 ${new Date(d.updatedAt).toLocaleString("ko-KR")}`,
        })
      })
      .catch(() => {
        if (!cancelled) setStatus({ ok: false, text: emptyText })
      })
    return () => { cancelled = true }
    // eslint 없음 — 설정 객체는 라우트별 상수
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const persist = (ex: Set<string>, cf?: string[]) => {
    const state: Record<string, any> = {}
    if (isMultiSelect) state.campaignFilters = cf ?? campaignFilters
    else if (excludedKey) state[excludedKey] = [...ex]
    persistState(prefix, state)
  }

  // MMP 데모/실제 병합 행은 dimension.key 자리에 이 라벨을 채워 넣는다(위 useEffect
  // 참고) — 캠페인/OS 단위 귀속이 없다는 뜻이라, 필터 칩·드롭다운이나 차원별
  // 표에 실제 값인 것처럼 섞여 나오면 안 된다. 날짜별 합계(KPI·일별 표)에는
  // 그대로 포함해야 하므로 rows/filtered 에서는 안 뺀다 — 표시 단계에서만 뺀다.
  const MMP_DEMO_DIM_LABEL = "MMP(에어브릿지) 합계 · 데모"

  const dimValues = useMemo(
    () => (dimension ? [...new Set(rows.map((r) => String(r[dimension.key])))].filter((v) => v !== MMP_DEMO_DIM_LABEL).sort() : []),
    [rows, dimension],
  )

  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (start && r.date < start) return false
        if (end && r.date > end) return false
        if (dimension) {
          const v = String(r[dimension.key])
          if (isMultiSelect) {
            if (campaignFilters.length && !campaignFilters.includes(v)) return false
          } else if (excluded.has(v)) return false
        }
        return true
      }),
    [rows, start, end, excluded, campaignFilters, isMultiSelect, dimension],
  )

  const totals = useMemo(() => aggregateMetrics(filtered, effectiveMetricDefs), [filtered, effectiveMetricDefs])

  // KPI 카드의 "직전 동기간 대비" 증감율 — 선택한 기간과 같은 일수의 바로
  // 이전 구간. "전체 기간"(start/end 미지정) 상태에선 비교 기준이 없어
  // getPreviousPeriod 가 null 을 돌려주고, 그 경우 KpiCards 에 null 을 넘겨
  // 배지 자체를 안 보여준다. 캠페인/차원 선택 등 날짜 외 필터는 filtered 와
  // 동일하게 유지해서 "같은 조건의 다른 기간"끼리 비교되게 한다.
  const prevPeriod = useMemo(() => getPreviousPeriod(start, end), [start, end])
  const prevTotals = useMemo(() => {
    if (!prevPeriod) return null
    const prevFiltered = rows.filter((r) => {
      if (r.date < prevPeriod.start || r.date > prevPeriod.end) return false
      if (dimension) {
        const v = String(r[dimension.key])
        if (isMultiSelect) {
          if (campaignFilters.length && !campaignFilters.includes(v)) return false
        } else if (excluded.has(v)) return false
      }
      return true
    })
    return aggregateMetrics(prevFiltered, effectiveMetricDefs)
  }, [rows, prevPeriod, excluded, campaignFilters, isMultiSelect, dimension, effectiveMetricDefs])

  // 일별 표는 MMP 열까지 포함(날짜 단위 합계는 의미가 있다).
  const metricColumns: Column<Record<string, any>>[] = effectiveMetricDefs.map((m) => ({
    key: m.key,
    label: m.label,
    render: (row) => fmtMetric(row[m.key], m),
  }))
  // 차원(OS/캠페인/네트워크 등)별 표는 MMP 열을 안 붙인다 — MMP 는 그 차원에
  // 귀속되지 않아(위 MMP_DEMO_DIM_LABEL 처리 참고) 실제 값 행은 항상 0으로만
  // 찍혀서 표만 옆으로 길어지고 지저분해 보였다. 매체 자체 지표만 보여주고,
  // MMP 합계는 아래 mmpDimSummary 로 이름 옆에 한 줄 요약해서 보여준다.
  const dimMetricColumns: Column<Record<string, any>>[] = metricDefs.map((m) => ({
    key: m.key,
    label: m.label,
    render: (row) => fmtMetric(row[m.key], m),
  }))

  const dimList = useMemo(() => {
    if (!dimension) return []
    const map = new Map<string, ReportRow[]>()
    filtered.forEach((r) => {
      const v = String(r[dimension.key])
      if (v === MMP_DEMO_DIM_LABEL) return
      if (!map.has(v)) map.set(v, [])
      map.get(v)!.push(r)
    })
    const list = Array.from(map.entries()).map(([v, rs]) => ({ [dimension.key]: v, ...aggregateMetrics(rs, metricDefs) }))
    return sortList(list, dimSort)
  }, [filtered, dimension, metricDefs, dimSort])

  const mmpDimSummary = useMemo(() => {
    if (!dimension || !mmpMerge) return null
    const mmpInRange = filtered.filter((r) => String(r[dimension.key]) === MMP_DEMO_DIM_LABEL)
    if (!mmpInRange.length) return null
    const totalsMmp = aggregateMetrics(mmpInRange, mmpMetricDefs)
    return mmpMetricDefs.filter((m) => totalsMmp[m.key]).map((m) => `${m.label} ${fmtMetric(totalsMmp[m.key], m)}`)
  }, [filtered, dimension, mmpMerge, mmpMetricDefs])

  const dailyList = useMemo(() => {
    const dates = [...new Set(filtered.map((r) => r.date))].sort()
    const list = dates.map((d) => ({ date: d, ...aggregateMetrics(filtered.filter((r) => r.date === d), effectiveMetricDefs) }))
    return sortList(list, dailySort)
  }, [filtered, effectiveMetricDefs, dailySort])

  const [extraSorts, setExtraSorts] = useState<Record<string, SortState>>({})
  const extraDimLists = useMemo(() => {
    return (extraDimensions ?? [])
      .map((ed) => {
        const rowsWithVal = filtered.filter((r) => String(r[ed.key] ?? "").trim() !== "")
        const map = new Map<string, ReportRow[]>()
        rowsWithVal.forEach((r) => {
          const v = String(r[ed.key])
          if (!map.has(v)) map.set(v, [])
          map.get(v)!.push(r)
        })
        const sort = extraSorts[ed.key] ?? { key: "date", dir: "desc" as const }
        const list = Array.from(map.entries()).map(([v, rs]) => ({ [ed.key]: v, ...aggregateMetrics(rs, effectiveMetricDefs) }))
        return { dim: ed, list: sortList(list, sort), sort }
      })
      .filter((x) => x.list.length > 0) // 이 매체 데이터엔 해당 차원이 없으면 섹션 자체를 스킵
  }, [filtered, extraDimensions, effectiveMetricDefs, extraSorts])

  const chartData = useMemo(() => dailyList.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))), [dailyList])

  const toggleSort = (sort: SortState, set: (s: SortState) => void) => (key: string) => {
    if (sort.key === key) set({ key, dir: sort.dir === "asc" ? "desc" : "asc" })
    else set({ key, dir: key === "date" ? "asc" : "desc" })
  }

  const applyView = (v: SavedView) => {
    if (isMultiSelect) {
      const cf = Array.isArray(v.campaignFilters) ? v.campaignFilters.slice() : []
      setCampaignFilters(cf)
      persist(excluded, cf)
    } else {
      const ex = new Set<string>((excludedKey && (v as any)[excludedKey]) || [])
      setExcluded(ex)
      persist(ex)
    }
  }

  return (
    <section>
      <TopBar title={title} badge={badge ?? "DA"} desc={desc} logo={logo} logoScale={logoScale}
        right={status.ok ? <StatusPill ok>{status.text}</StatusPill> : null} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <GlobalDateRangeControl />
          {dimension && isMultiSelect && (
            <CampaignMultiSelect allCampaigns={dimValues} selected={campaignFilters} label={dimension.label}
              onChange={(sel) => { setCampaignFilters(sel); persist(excluded, sel) }} />
          )}
          {dimension && !isMultiSelect && (
            <Chips items={dimValues} excluded={excluded}
              onToggle={(v) => {
                const next = new Set(excluded)
                if (next.has(v)) next.delete(v); else next.add(v)
                setExcluded(next)
                persist(next)
              }} />
          )}
          <SavedViews prefix={prefix} onApply={applyView}
            buildView={(name) => {
              const v: SavedView = { name, start: null, end: null }
              if (isMultiSelect) v.campaignFilters = campaignFilters
              else if (excludedKey) (v as any)[excludedKey] = [...excluded]
              return v
            }} />
          <ExportXlsxButton
            filename={`${prefix}_${new Date().toISOString().slice(0, 10)}.xlsx`}
            sheets={[
              ...(dimension ? [{ name: `${dimension.label}별 성과`, rows: toExportRows(dimList, dimension, metricDefs) }] : []),
              ...extraDimLists.map(({ dim, list }) => ({ name: `${dim.label}별 성과`, rows: toExportRows(list, dim, metricDefs) })),
              { name: "일별 성과", rows: toExportRows(dailyList, { key: "date", label: "날짜" }, effectiveMetricDefs) },
            ]}
          />
          {uploadSource && <ExcelUploadButton source={uploadSource} />}
        </div>
      </Card>

      <KpiCards metricDefs={effectiveMetricDefs} totals={totals} prevTotals={prevTotals} />

      {dimension && (
        <CollapsibleSection title={`${dimension.label}별 성과`} hint={`선택한 기간·${dimension.label} 기준, 헤더 클릭으로 정렬`}>
          {mmpDimSummary && (
            <Card>
              <span className="text-[11.5px] text-ink-sub">
                <span className="font-bold">MMP(에어브릿지) 합계 · 데모</span>
                {" "}({dimension.label} 단위 귀속 불가 — 기간 전체 합계: {mmpDimSummary.join(" · ")})
              </span>
            </Card>
          )}
          <Card className="px-0 py-2">
            <SortableTable
              columns={[{ key: dimension.key, label: dimension.label }, ...dimMetricColumns]}
              rows={dimList}
              sort={dimSort}
              onSort={toggleSort(dimSort, setDimSort)}
              rowKey={(r) => String(r[dimension.key])}
            />
          </Card>
        </CollapsibleSection>
      )}

      {extraDimLists.map(({ dim, list, sort }) => (
        <CollapsibleSection key={dim.key} title={`${dim.label}별 성과`} hint={`선택한 기간·${dim.label} 기준, 헤더 클릭으로 정렬`}>
          <Card className="px-0 py-2">
            <SortableTable
              columns={[{ key: dim.key, label: dim.label }, ...dimMetricColumns]}
              rows={list}
              sort={sort}
              onSort={toggleSort(sort, (s) => setExtraSorts((prev) => ({ ...prev, [dim.key]: s })))}
              rowKey={(r) => String(r[dim.key])}
            />
          </Card>
        </CollapsibleSection>
      ))}

      <CollapsibleSection title="일별 성과" hint={dimension ? `선택한 기간·${dimension.label} 기준` : "선택한 기간 기준, 헤더 클릭으로 정렬"}>
        <Card>
          <DailyChart data={chartData} metricDefs={effectiveMetricDefs} />
        </Card>
        <Card className="px-0 py-2">
          <SortableTable
            columns={[{ key: "date", label: "날짜" }, ...metricColumns]}
            rows={dailyList}
            sort={dailySort}
            onSort={toggleSort(dailySort, setDailySort)}
            rowKey={(r) => String(r.date)}
          />
        </Card>
      </CollapsibleSection>
    </section>
  )
}
