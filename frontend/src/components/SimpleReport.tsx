// Reward / RTB House / 유튜브 동영상(버즈빌 CPY) / ASA / Criteo / Google Ads 공용 리포트
// — 기존 setupReward / setupRtbh / setupYoutubeVideo / setupCampaignReport 로직 이식
import { useEffect, useMemo, useState } from "react"
import { fetchReport, type ReportRow, type ReportSource } from "#/lib/api"
import {
  aggregateMetrics, fmtMetric, loadSavedState, persistState, sortList,
  type MetricDef, type SavedView, type SortState,
} from "#/lib/report"
import { Card, KpiCards, SectionRow, StatusPill, TopBar } from "#/components/ui"
import { CampaignMultiSelect, Chips, DateRange, SavedViews } from "#/components/filters"
import { SortableTable, type Column } from "#/components/SortableTable"
import { DailyChart } from "#/components/DailyChart"

export interface SimpleReportConfig {
  prefix: string
  source: ReportSource
  title: string
  badge?: "CPI" | "DA"
  desc: string
  metricDefs: MetricDef[]
  /* 차원 필터(리워드=network, RTBH=os, ASA·Criteo=campaign). 없으면 일별만(유튜브 CPY) */
  dimension?: { key: string; label: string }
  /* 차원 선택 UI. 기본은 칩(클릭해서 제외). "multiselect"면 Meta 탭과 같은 드롭다운
     검색형 다중선택(선택된 것만 포함, 비우면 전체)으로 바뀐다 — Google Ads 용. */
  dimensionUi?: "chips" | "multiselect"
  rowFilter?: (r: ReportRow) => boolean
  statusPrefix?: string
  emptyText: string
}

export function SimpleReport({ config }: { config: SimpleReportConfig }) {
  const { prefix, source, title, badge, desc, metricDefs, dimension, dimensionUi, rowFilter, statusPrefix, emptyText } = config
  const isMultiSelect = dimensionUi === "multiselect"

  const [rows, setRows] = useState<ReportRow[]>([])
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: false, text: "데이터 불러오는 중..." })
  const [start, setStart] = useState<string | null>(null)
  const [end, setEnd] = useState<string | null>(null)
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [campaignFilters, setCampaignFilters] = useState<string[]>([])
  const [dimSort, setDimSort] = useState<SortState>({ key: "cost", dir: "desc" })
  const [dailySort, setDailySort] = useState<SortState>({ key: "date", dir: "asc" })

  // localStorage 저장 키. 기존 저장분(osExcluded/networkExcluded)과 호환된다.
  const excludedKey = dimension ? `${dimension.key}Excluded` : null

  useEffect(() => {
    let cancelled = false
    fetchReport(source)
      .then((d) => {
        if (cancelled) return
        const filteredRows = (d.rows || [])
          .filter((r) => (rowFilter ? rowFilter(r) : true))
          .map((r) => {
            const o: ReportRow = { ...r }
            metricDefs.forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
            return o
          })
        if (!filteredRows.length) {
          setStatus({ ok: false, text: emptyText })
          return
        }
        setRows(filteredRows)
        const dates = filteredRows.map((r) => r.date).sort()
        const saved = loadSavedState(prefix)
        setStart((saved && saved.start) || dates[0])
        setEnd((saved && saved.end) || dates[dates.length - 1])
        if (isMultiSelect) setCampaignFilters(saved && Array.isArray(saved.campaignFilters) ? saved.campaignFilters : [])
        else if (excludedKey) setExcluded(new Set((saved && saved[excludedKey]) || []))
        setStatus({
          ok: true,
          text: `${statusPrefix || ""}최신 데이터 · 갱신 ${new Date(d.updatedAt).toLocaleString("ko-KR")}`,
        })
      })
      .catch(() => {
        if (!cancelled) setStatus({ ok: false, text: emptyText })
      })
    return () => { cancelled = true }
    // eslint 없음 — 설정 객체는 라우트별 상수
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const persist = (s: string | null, e: string | null, ex: Set<string>, cf?: string[]) => {
    const state: Record<string, any> = { start: s, end: e }
    if (isMultiSelect) state.campaignFilters = cf ?? campaignFilters
    else if (excludedKey) state[excludedKey] = [...ex]
    persistState(prefix, state)
  }

  const dateBounds = useMemo(() => {
    const dates = rows.map((r) => r.date).sort()
    return { min: dates[0], max: dates[dates.length - 1] }
  }, [rows])

  const dimValues = useMemo(
    () => (dimension ? [...new Set(rows.map((r) => String(r[dimension.key])))].sort() : []),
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

  const totals = useMemo(() => aggregateMetrics(filtered, metricDefs), [filtered, metricDefs])

  const metricColumns: Column<Record<string, any>>[] = metricDefs.map((m) => ({
    key: m.key,
    label: m.label,
    render: (row) => fmtMetric(row[m.key], m),
  }))

  const dimList = useMemo(() => {
    if (!dimension) return []
    const map = new Map<string, ReportRow[]>()
    filtered.forEach((r) => {
      const v = String(r[dimension.key])
      if (!map.has(v)) map.set(v, [])
      map.get(v)!.push(r)
    })
    const list = Array.from(map.entries()).map(([v, rs]) => ({ [dimension.key]: v, ...aggregateMetrics(rs, metricDefs) }))
    return sortList(list, dimSort)
  }, [filtered, dimension, metricDefs, dimSort])

  const dailyList = useMemo(() => {
    const dates = [...new Set(filtered.map((r) => r.date))].sort()
    const list = dates.map((d) => ({ date: d, ...aggregateMetrics(filtered.filter((r) => r.date === d), metricDefs) }))
    return sortList(list, dailySort)
  }, [filtered, metricDefs, dailySort])

  const chartData = useMemo(() => dailyList.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))), [dailyList])

  const toggleSort = (sort: SortState, set: (s: SortState) => void) => (key: string) => {
    if (sort.key === key) set({ key, dir: sort.dir === "asc" ? "desc" : "asc" })
    else set({ key, dir: key === "date" ? "asc" : "desc" })
  }

  const applyView = (v: SavedView) => {
    setStart(v.start)
    setEnd(v.end)
    if (isMultiSelect) {
      const cf = Array.isArray(v.campaignFilters) ? v.campaignFilters.slice() : []
      setCampaignFilters(cf)
      persist(v.start, v.end, excluded, cf)
    } else {
      const ex = new Set<string>((excludedKey && (v as any)[excludedKey]) || [])
      setExcluded(ex)
      persist(v.start, v.end, ex)
    }
  }

  return (
    <section>
      <TopBar title={title} badge={badge ?? "DA"} desc={desc} right={<StatusPill ok={status.ok}>{status.text}</StatusPill>} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <DateRange start={start} end={end} min={dateBounds.min} max={dateBounds.max}
            onChange={(s, e) => { setStart(s); setEnd(e); persist(s, e, excluded) }} />
          {dimension && isMultiSelect && (
            <CampaignMultiSelect allCampaigns={dimValues} selected={campaignFilters}
              onChange={(sel) => { setCampaignFilters(sel); persist(start, end, excluded, sel) }} />
          )}
          {dimension && !isMultiSelect && (
            <Chips items={dimValues} excluded={excluded}
              onToggle={(v) => {
                const next = new Set(excluded)
                if (next.has(v)) next.delete(v); else next.add(v)
                setExcluded(next)
                persist(start, end, next)
              }} />
          )}
          <SavedViews prefix={prefix} onApply={applyView}
            buildView={(name) => {
              const v: SavedView = { name, start, end }
              if (isMultiSelect) v.campaignFilters = campaignFilters
              else if (excludedKey) (v as any)[excludedKey] = [...excluded]
              return v
            }} />
        </div>
      </Card>

      <KpiCards metricDefs={metricDefs} totals={totals} />

      {dimension && (
        <>
          <SectionRow title={`${dimension.label}별 성과`} hint={`선택한 기간·${dimension.label} 기준, 헤더 클릭으로 정렬`} />
          <Card className="mb-6 px-0 py-2">
            <SortableTable
              columns={[{ key: dimension.key, label: dimension.label }, ...metricColumns]}
              rows={dimList}
              sort={dimSort}
              onSort={toggleSort(dimSort, setDimSort)}
              rowKey={(r) => String(r[dimension.key])}
            />
          </Card>
        </>
      )}

      <SectionRow title="일별 성과" hint={dimension ? `선택한 기간·${dimension.label} 기준` : "선택한 기간 기준, 헤더 클릭으로 정렬"} />
      <Card className="mb-4">
        <DailyChart data={chartData} metricDefs={metricDefs} />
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
    </section>
  )
}
