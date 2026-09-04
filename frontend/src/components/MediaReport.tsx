// Meta(스토어/Install)/Taboola 공용 리포트 — 기존 setupMediaReport 로직 이식
import { useEffect, useMemo, useRef, useState } from "react"
import { fetchReport, type ReportData, type ReportRow } from "#/lib/api"
import {
  aggregateMetrics, fmtMetric, loadImageOverrides, loadSavedState, persistState,
  saveImageOverride, sortList, type MetricDef, type SavedView, type SortState,
} from "#/lib/report"
import { Card, KpiCards, SectionRow, StatusPill, TopBar } from "#/components/ui"
import { CampaignMultiSelect, Chips, DateRange, SavedViews } from "#/components/filters"
import { SortableTable, type Column } from "#/components/SortableTable"
import { DailyChart } from "#/components/DailyChart"

// 소재 이미지 미리보기 툴팁 — 커서에 더 가깝게(6px), 이미지는 기존(660px) 대비 3배(1980px).
// 실제 이미지 크기를 미리 알 수 없으므로(로드 전) 고정 크기를 가정해 겹침을 계산하지
// 않는다 — 대신 커서가 화면 어느 쪽에 있는지에 따라 CSS로 앵커(왼쪽/오른쪽,
// 위/아래)를 반대로 붙이고, 이미지 자체 최대 크기를 뷰포트 비율로 캡핑해서
// 어느 쪽에 붙어도 화면을 벗어나지 않게 한다.
const TOOLTIP_PAD = 6

export interface MediaReportConfig {
  prefix: string
  source: "meta" | "taboola"
  title: string
  desc: string
  liveCampaignsKey: string | null
  defaultBucket: string | null
  metricDefs: MetricDef[]
}

export function MediaReport({ config }: { config: MediaReportConfig }) {
  const { prefix, source, title, desc, liveCampaignsKey, defaultBucket, metricDefs } = config

  const [data, setData] = useState<ReportData | null>(null)
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: false, text: "데이터 불러오는 중..." })
  const [start, setStart] = useState<string | null>(null)
  const [end, setEnd] = useState<string | null>(null)
  const [campaignFilters, setCampaignFilters] = useState<string[]>([])
  const [creativeExcluded, setCreativeExcluded] = useState<Set<string>>(new Set())
  const [creativeStart, setCreativeStart] = useState<string | null>(null)
  const [creativeEnd, setCreativeEnd] = useState<string | null>(null)
  const [campaignSort, setCampaignSort] = useState<SortState>({ key: "spend", dir: "desc" })
  const [creativeSort, setCreativeSort] = useState<SortState>({ key: "spend", dir: "desc" })
  const [overrideVersion, setOverrideVersion] = useState(0)
  const [tooltip, setTooltip] = useState<{ url: string; x: number; y: number } | null>(null)

  const rows = useMemo(() => {
    if (!data) return []
    return data.rows.map((r) => {
      const o: ReportRow = { ...r }
      metricDefs.filter((m) => m.raw).forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
      return o
    })
  }, [data, metricDefs])

  const liveCampaigns = useMemo(
    () => (liveCampaignsKey && data?.liveCampaignsByBucket ? data.liveCampaignsByBucket[liveCampaignsKey] || [] : []),
    [data, liveCampaignsKey],
  )
  const allCampaigns = useMemo(
    () => [...new Set([...rows.map((r) => String(r.campaign)), ...liveCampaigns])].sort(),
    [rows, liveCampaigns],
  )
  const dateBounds = useMemo(() => {
    const dates = rows.map((r) => r.date).sort()
    return { min: dates[0], max: dates[dates.length - 1] }
  }, [rows])

  useEffect(() => {
    let cancelled = false
    fetchReport(source)
      .then((d) => {
        if (cancelled) return
        setData(d)
        const dRows = d.rows
        const live = liveCampaignsKey && d.liveCampaignsByBucket ? d.liveCampaignsByBucket[liveCampaignsKey] || [] : []
        if (!dRows.length && !live.length) {
          setStatus({ ok: false, text: "⚠ 해당 분류의 데이터가 없습니다 (분류 규칙 확인 필요)" })
          return
        }
        const dates = dRows.map((r) => r.date).sort()
        const saved = loadSavedState(prefix)
        setStart((saved && saved.start) || dates[0] || null)
        setEnd((saved && saved.end) || dates[dates.length - 1] || null)
        const bucketDefault = defaultBucket
          ? [...new Set(dRows.filter((r) => r.bucket === defaultBucket).map((r) => String(r.campaign)))]
          : []
        setCampaignFilters(saved && Array.isArray(saved.campaignFilters) ? saved.campaignFilters : bucketDefault)
        setStatus({
          ok: true,
          text: `최신 데이터 · 갱신 ${new Date(d.updatedAt).toLocaleString("ko-KR")} · 라이브 캠페인 ${live.length}개 확인됨`,
        })
      })
      .catch(() => {
        if (!cancelled) setStatus({ ok: false, text: "⚠ 아직 수집된 데이터가 없습니다 (GitHub Actions 실행 필요)" })
      })
    return () => { cancelled = true }
  }, [source, prefix, liveCampaignsKey, defaultBucket])

  const persist = (s: string | null, e: string | null, cf: string[]) =>
    persistState(prefix, { start: s, end: e, campaignFilters: cf })

  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (start && r.date < start) return false
        if (end && r.date > end) return false
        if (campaignFilters.length && !campaignFilters.includes(String(r.campaign))) return false
        return true
      }),
    [rows, start, end, campaignFilters],
  )

  const totals = useMemo(() => aggregateMetrics(filtered, metricDefs), [filtered, metricDefs])

  const campaignList = useMemo(() => {
    const map = new Map<string, ReportRow[]>()
    filtered.forEach((r) => {
      const c = String(r.campaign)
      if (!map.has(c)) map.set(c, [])
      map.get(c)!.push(r)
    })
    const list = Array.from(map.entries()).map(([campaign, rs]) => ({ campaign, ...aggregateMetrics(rs, metricDefs) }))
    return sortList(list, campaignSort)
  }, [filtered, metricDefs, campaignSort])

  /* ---------- 소재별 성과 ---------- */
  const creativeCampaigns = useMemo(() => [...new Set(filtered.map((r) => String(r.campaign)))].sort(), [filtered])
  const creativeDates = useMemo(() => [...new Set(filtered.map((r) => r.date))].sort(), [filtered])
  const cStart = creativeStart ?? creativeDates[0] ?? null
  const cEnd = creativeEnd ?? creativeDates[creativeDates.length - 1] ?? null

  const mergedImages = useMemo(() => {
    void overrideVersion
    return { ...(data?.creativeImages || {}), ...loadImageOverrides(prefix) } // 직접 업로드한 이미지가 우선
  }, [data, prefix, overrideVersion])

  const creativeList = useMemo(() => {
    const creativeRows = filtered.filter((r) => {
      if (creativeExcluded.has(String(r.campaign))) return false
      if (cStart && r.date < cStart) return false
      if (cEnd && r.date > cEnd) return false
      return true
    })
    const map = new Map<string, { ad: string; adId: string; rows: ReportRow[] }>()
    creativeRows.forEach((r) => {
      const key = String(r.ad || "(이름 없음)")
      if (!map.has(key)) map.set(key, { ad: key, adId: String(r.adId || ""), rows: [] })
      map.get(key)!.rows.push(r)
    })
    const list = Array.from(map.values()).map(({ ad, adId, rows: rs }) => ({ ad, adId, ...aggregateMetrics(rs, metricDefs) }))
    return sortList(list, creativeSort)
  }, [filtered, creativeExcluded, cStart, cEnd, metricDefs, creativeSort])

  const uploadInputRef = useRef<HTMLInputElement>(null)
  const uploadTargetRef = useRef<string | null>(null)
  const onUploadFile = (file: File | null) => {
    const key = uploadTargetRef.current
    uploadTargetRef.current = null
    if (!file || !key) return
    const reader = new FileReader()
    reader.onload = () => {
      saveImageOverride(prefix, key, String(reader.result))
      setOverrideVersion((v) => v + 1)
    }
    reader.readAsDataURL(file)
  }

  /* ---------- 일별 성과 ---------- */
  const dailyList = useMemo(() => {
    const dates = [...new Set(filtered.map((r) => r.date))].sort()
    return dates.map((d) => ({ date: d, ...aggregateMetrics(filtered.filter((r) => r.date === d), metricDefs) }))
  }, [filtered, metricDefs])

  const metricColumns: Column<Record<string, any>>[] = metricDefs.map((m) => ({
    key: m.key,
    label: m.label,
    render: (row) => fmtMetric(row[m.key], m),
  }))

  const toggleSort = (sort: SortState, set: (s: SortState) => void) => (key: string) => {
    if (sort.key === key) set({ key, dir: sort.dir === "desc" ? "asc" : "desc" })
    else set({ key, dir: "desc" })
  }

  const applyView = (v: SavedView) => {
    setStart(v.start)
    setEnd(v.end)
    const cf = Array.isArray(v.campaignFilters) ? v.campaignFilters.slice() : []
    setCampaignFilters(cf)
    persist(v.start, v.end, cf)
  }

  return (
    <section>
      <TopBar title={title} badge="DA" desc={desc} right={<StatusPill ok={status.ok}>{status.text}</StatusPill>} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <DateRange start={start} end={end} min={dateBounds.min} max={dateBounds.max}
            onChange={(s, e) => { setStart(s); setEnd(e); persist(s, e, campaignFilters) }} />
          <CampaignMultiSelect allCampaigns={allCampaigns} selected={campaignFilters}
            onChange={(sel) => { setCampaignFilters(sel); persist(start, end, sel) }} />
          <SavedViews prefix={prefix} onApply={applyView}
            buildView={(name) => ({ name, start, end, campaignFilters })} />
        </div>
      </Card>

      <KpiCards metricDefs={metricDefs} totals={totals} />

      <SectionRow title="캠페인별 성과" hint="선택한 기간·캠페인 기준, 헤더 클릭으로 정렬" />
      <Card className="mb-6 px-0 py-2">
        <SortableTable
          columns={[{ key: "campaign", label: "캠페인", sortable: false }, ...metricColumns]}
          rows={campaignList}
          sort={campaignSort}
          onSort={toggleSort(campaignSort, setCampaignSort)}
          rowKey={(r) => String(r.campaign)}
        />
      </Card>

      <SectionRow title="소재별 성과" hint="아래에서 특정 캠페인·날짜만 골라 볼 수 있어요" />
      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="min-w-[66px] text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">Campaign</span>
          <Chips items={creativeCampaigns} excluded={creativeExcluded}
            onToggle={(c) => {
              const next = new Set(creativeExcluded)
              if (next.has(c)) next.delete(c); else next.add(c)
              setCreativeExcluded(next)
            }} />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-3">
          <span className="min-w-[66px] text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">Date</span>
          <DateRange start={cStart} end={cEnd} min={creativeDates[0]} max={creativeDates[creativeDates.length - 1]}
            onChange={(s, e) => { setCreativeStart(s); setCreativeEnd(e) }} />
        </div>
      </Card>
      <Card className="mb-6 px-0 py-2">
        <SortableTable
          columns={[
            {
              key: "ad",
              label: "소재",
              sortable: false,
              render: (r) => {
                const adKey = String(r.adId || r.ad)
                const img = mergedImages[adKey]
                return (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={img ? "cursor-help border-b border-dashed border-ink-faint" : undefined}
                      onMouseEnter={img ? (e) => setTooltip({ url: img, x: e.clientX, y: e.clientY }) : undefined}
                      onMouseMove={img ? (e) => setTooltip((t) => (t ? { ...t, x: e.clientX, y: e.clientY } : t)) : undefined}
                      onMouseLeave={img ? () => setTooltip(null) : undefined}
                    >
                      {String(r.ad)}
                    </span>
                                                                        {prefix !== "metaStore" && prefix !== "metaInstall" && (
                    <button
                      type="button"
                      title="이미지 직접 등록/교체"
                      className="cursor-pointer rounded p-0.5 text-[12px] opacity-40 hover:bg-bg hover:opacity-100"
                      onClick={() => { uploadTargetRef.current = adKey; uploadInputRef.current?.click() }}
                    >
                      🖼️
                    </button>
                                  )}
                  </span>
                )
              },
            },
            ...metricColumns,
          ]}
          rows={creativeList}
          sort={creativeSort}
          onSort={toggleSort(creativeSort, setCreativeSort)}
          rowKey={(r) => String(r.ad)}
        />
      </Card>

      <SectionRow title="일별 성과" hint="선택한 기간·캠페인 기준" />
      <Card className="mb-4">
        <DailyChart data={dailyList} metricDefs={metricDefs} />
      </Card>
      <Card className="px-0 py-2">
        <SortableTable
          columns={[{ key: "date", label: "날짜" }, ...metricColumns]}
          rows={dailyList}
          rowKey={(r) => String(r.date)}
        />
      </Card>

      <input ref={uploadInputRef} type="file" accept="image/*" className="hidden"
        onChange={(e) => { onUploadFile(e.target.files?.[0] ?? null); e.target.value = "" }} />

      {tooltip && (() => {
        // 커서를 기준으로 화면 여유 공간이 많은 쪽에 붙이고(왼/오, 위/아래 반전),
        // 그 방향으로 실제 남는 공간(px)만큼만 이미지가 커지도록 캡핑한다 —
        // 이미지가 로드되기 전엔 실제 크기를 모르므로, "붙인 쪽 공간을 못 벗어난다"는
        // 제약으로 화면 밖으로 넘치는 걸 막는다(최대 1980px, 기존 660px 대비 3배).
        const vw = window.innerWidth
        const vh = window.innerHeight
        const edge = 4
        const useRight = tooltip.x > vw / 2
        const useBottom = tooltip.y > vh / 2
        const maxW = Math.min(1980, Math.max(160, (useRight ? tooltip.x : vw - tooltip.x) - TOOLTIP_PAD - edge))
        const maxH = Math.min(1980, Math.max(160, (useBottom ? tooltip.y : vh - tooltip.y) - TOOLTIP_PAD - edge))
        return (
          <div
            className="pointer-events-none fixed z-[999] rounded-[10px] border border-line bg-surface p-2 shadow-[0_12px_32px_rgba(0,0,0,.18)] dark:border-[#243352] dark:bg-[#141E33]"
            style={{
              ...(useRight ? { right: Math.max(edge, vw - tooltip.x + TOOLTIP_PAD) } : { left: tooltip.x + TOOLTIP_PAD }),
              ...(useBottom ? { bottom: Math.max(edge, vh - tooltip.y + TOOLTIP_PAD) } : { top: tooltip.y + TOOLTIP_PAD }),
              maxWidth: maxW,
              maxHeight: maxH,
            }}
          >
            <img src={tooltip.url} alt="" className="block max-h-full max-w-full rounded-lg" />
          </div>
        )
      })()}
    </section>
  )
}
