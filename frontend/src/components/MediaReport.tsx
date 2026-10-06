// Meta(스토어/Install)/Taboola 공용 리포트 — 기존 setupMediaReport 로직 이식
import { useEffect, useMemo, useRef, useState } from "react"
import { Image as ImageIcon } from "lucide-react"
import { fetchReport, type ReportData, type ReportRow } from "#/lib/api"
import {
  MMP_FUNNEL_METRIC_DEFS, aggregateMetrics, fmt, fmtMetric, getPreviousPeriod, loadImageOverrides, loadSavedState,
  perDayAverage, persistState, resolveObjectiveMetric, saveImageOverride, sortList, totalsRowClassName,
  type MetricDef, type SavedView, type SortState,
} from "#/lib/report"
import { GlobalDateRangeControl, useGlobalDateRange } from "#/lib/globalDateRange"
import {
  Card, ChartToggleButton, CollapsibleSection, DateCell, KpiCards, MetricDepthToggle, MetricLabelTag, StatusPill,
  TopBar, type KpiCardSpec,
} from "#/components/ui"
import { OptimizationSuggestions, type OptimizationItem } from "#/components/OptimizationSuggestions"
import { GoalProgress } from "#/components/GoalProgress"
import { BudgetPacing } from "#/components/BudgetPacing"
import { DailyNotes } from "#/components/DailyNotes"
import { CampaignMultiSelect, Chips, SavedViews } from "#/components/filters"
import { SortableTable, type Column } from "#/components/SortableTable"
import { ChartByKind } from "#/components/ChartByKind"
import { SpikeBadge } from "#/components/SpikeBadge"
import { ChartKindPicker, type ChartKind } from "#/components/ChartKindPicker"
import { ExportXlsxButton } from "#/components/ExportXlsxButton"
import { toExportRows } from "#/lib/exportXlsx"
import {
  demoMmpFunnelRowsForDatesWithChannel, demoMmpFunnelRowsWithChannel, distributeMmpAcrossRows, fillMissingMetrics,
  fullHistoryDates, synthesizeMissingDateRows,
} from "#/lib/demoData"

// 소재 이미지 미리보기 툴팁 — 커서에 더 가깝게(6px).
// ⚠ 예전엔 "max-width/max-height 캡 숫자"를 몇 차례(660→1980→5940) 올렸는데도
// 체감상 안 커졌다 — 진짜 원인은 숫자가 아니라 <img> 에 max-w-full/max-h-full
// 만 주고 있었던 것이었다. max-* 는 "이 크기를 넘지 마라"는 상한일 뿐이라,
// 원본 이미지가 그 캡보다 작으면(대부분의 소재 썸네일이 캡보다 훨씬 작다)
// img 는 그냥 원본 그대로의 작은 크기로 뜨고, 캡 숫자를 아무리 올려도
// 아무 변화가 없다. 지금은 박스 크기를 실제 width/height 로 고정하고
// img 에 object-fit: contain + w-full h-full 을 줘서, 작은 원본도 그 박스를
// 꽉 채우도록 실제로 확대해서 그린다(비율은 유지, 레터박스 허용).
// 실제 이미지 크기를 미리 알 수 없으므로(로드 전) 고정 크기를 가정해 겹침을 계산하지
// 않는다 — 대신 커서가 화면 어느 쪽에 있는지에 따라 CSS로 앵커(왼쪽/오른쪽,
// 위/아래)를 반대로 붙이고, 박스 크기 자체를 뷰포트 여유 공간으로 캡핑해서
// 어느 쪽에 붙어도 화면을 벗어나지 않게 한다.
const TOOLTIP_PAD = 6
// 미리보기 박스의 "상한" — 아주 큰 원본 소재가 화면을 가리지 않게 막는
// 역할만 한다. 실제 박스 크기는 naturalSize(이미지 실제 해상도)를 읽어
// 그보다 작게는 절대 업스케일하지 않는다(화질 저하 방지) — 이 상한보다
// 원본이 작으면 원본 크기 그대로 보여준다. 화질 저하의 근본 원인 중
// 하나였던 백엔드 쪽 기본(작은) thumbnail_url 도 fetch-meta.js 에서
// thumbnail_width/height 파라미터로 고해상도를 요청하도록 같이 고쳤다
// (다음 "지금 갱신" 이후 적용 — 기존에 이미 받아둔 캐시는 재갱신 전까지
// 여전히 작은 원본일 수 있는데, 그래도 이 로직 덕에 "작은 원본을 억지로
// 키워서 깨지게" 보여주진 않는다).
const TOOLTIP_MAX = 900

export interface MediaReportConfig {
  prefix: string
  source: "meta" | "taboola"
  title: string
  desc: string
  /* 매체 브랜드 로고 이미지 경로 (frontend/public/logos/*). 있으면 제목 텍스트 대신 표시. */
  logo?: string
  logoScale?: number
  liveCampaignsKey: string | null
  defaultBucket: string | null
  metricDefs: MetricDef[]
  /* DA MMP(에어브릿지) 퍼널 지표를 channel(+objective)로 골라 KPI/일별 표에 같이
     보여준다(fetch-da-mmp.js 참고). 캠페인/소재별 표는 합치지 않는다 — MMP 쪽
     "Campaign" 값이 이 매체의 캠페인명과 문자열이 정확히 같은지 확인할 방법이
     없어서, 잘못 매칭된 캠페인 단위 귀속을 보여주는 대신 기간 합계로만 쓴다. */
  mmpMerge?: { channel: string; objective?: string }
  /* SimpleReport 의 같은 이름 옵션과 동일 — 상단 요약 카드 3개를 탭별 지표로 교체. */
  kpiCards?: (totals: Record<string, number>, prevTotals: Record<string, number> | null) => KpiCardSpec[]
  /* SimpleReport 의 같은 이름 옵션과 동일 — campaignList(캠페인별 집계, MMP
     분배분 포함) 기준으로 "최적화 제안" 배너를 계산한다. spendKey 는 안 주면 'spend'. */
  optimization?: { spendKey?: string; conversionKey: string; conversionLabel: string }
  /* SimpleReport 의 같은 이름 옵션과 동일. */
  goal?: { label: string; unit: string; currentValue: (totals: Record<string, number>) => number; lowerIsBetter?: boolean }
  budget?: { spendKey: string }
  notes?: boolean
}

export function MediaReport({ config }: { config: MediaReportConfig }) {
  const {
    prefix, source, title, desc, logo, logoScale, liveCampaignsKey, defaultBucket, metricDefs, mmpMerge,
    kpiCards, optimization, goal, budget, notes,
  } = config
  const effectiveMetricDefs = useMemo(
    () => (mmpMerge ? [...metricDefs, ...MMP_FUNNEL_METRIC_DEFS] : metricDefs),
    [metricDefs, mmpMerge],
  )

  const { start, end } = useGlobalDateRange() // 기간은 화면 우상단에서 전역으로 고른다
  const [data, setData] = useState<ReportData | null>(null)
  const [mmpRows, setMmpRows] = useState<ReportRow[]>([])
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: false, text: "데이터 불러오는 중..." })
  const [campaignFilters, setCampaignFilters] = useState<string[]>([])
  const [creativeExcluded, setCreativeExcluded] = useState<Set<string>>(new Set())
  const [campaignSort, setCampaignSort] = useState<SortState>({ key: "spend", dir: "desc" })
  const [creativeSort, setCreativeSort] = useState<SortState>({ key: "spend", dir: "desc" })
  const [overrideVersion, setOverrideVersion] = useState(0)
  const [tooltip, setTooltip] = useState<{ url: string; x: number; y: number } | null>(null)
  // 미리보기 박스를 고정 크기로 두고 img 를 object-contain 으로 "꽉 채우면"
  // 원본이 그 박스보다 작을 때 브라우저가 CSS 로 늘려 그리면서 화질이
  // 깨진다(이전 라운드에서 TOOLTIP_MAX 를 900→450 으로 줄여도 원본 자체가
  // 더 작으면 여전히 업스케일이라 똑같이 깨졌다 — 근본 원인은 박스 크기가
  // 원본 해상도와 무관하게 정해진다는 것이었다). 원본 이미지를 실제로
  // 미리 읽어 naturalWidth/Height 를 알아낸 뒤, 그 크기를 그대로 쓰거나
  // (원본이 작으면 업스케일하지 않고 원본 그대로) 가용 공간보다 클 때만
  // 비율 유지한 채 축소한다 — 둘 다 "업스케일로 인한 화질 저하"는 없다.
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    if (!tooltip?.url) { setNaturalSize(null); return }
    let cancelled = false
    const img = new window.Image()
    img.onload = () => { if (!cancelled) setNaturalSize({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 }) }
    img.src = tooltip.url
    return () => { cancelled = true }
  }, [tooltip?.url])
  // 막대 그래프는 기본으로 "일별 성과"에만 보인다 — SimpleReport.tsx 와
  // 동일한 이유(표가 많은 탭에서 그래프까지 항상 펼쳐두면 스크롤이 길어짐).
  const [campaignChartVisible, setCampaignChartVisible] = useState(false)
  const [campaignChartKind, setCampaignChartKind] = useState<ChartKind>("bar-v")
  const [groupChartVisible, setGroupChartVisible] = useState(false)
  const [groupChartKind, setGroupChartKind] = useState<ChartKind>("bar-v")
  const [creativeChartVisible, setCreativeChartVisible] = useState(false)
  const [creativeChartKind, setCreativeChartKind] = useState<ChartKind>("bar-v")
  const [dailyChartKind, setDailyChartKind] = useState<ChartKind>("bar-v")
  const [groupTableSort, setGroupTableSort] = useState<SortState>({ key: "spend", dir: "desc" })
  const [showAllMetrics, setShowAllMetrics] = useState(false)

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
  useEffect(() => {
    let cancelled = false
    // MMP 는 "있으면 좋은" 보조 소스다 — 실패해도 매체 자체 데이터 표시를 막지 않는다.
    const mmpPromise = mmpMerge
      ? fetchReport("da-mmp").catch(() => ({ updatedAt: "", rows: [] as ReportRow[] }))
      : Promise.resolve({ updatedAt: "", rows: [] as ReportRow[] })
    Promise.all([fetchReport(source), mmpPromise])
      .then(([d, mmp]) => {
        if (cancelled) return
        // 실제 수집 이력이 2026-01~오늘 전체를 못 덮는 구간은 그 매체 실측
        // 평균 규모의 데모 값으로 채운다(SimpleReport.tsx 와 동일한 원리) —
        // 아래 MMP 병합의 realDates 계산도 이 확장된 d.rows 를 그대로 보고
        // 따라 넓어진다.
        if ((d.rows || []).length) {
          const extra = synthesizeMissingDateRows(d.rows, fullHistoryDates(), prefix, "campaign")
          if (extra.length) d = { ...d, rows: [...d.rows, ...extra] }
        }
        setData(d)
        // MMP 병합은 보조 기능이다 — 여기서 뭔가 터져도 이미 setData 된 매체
        // 데이터 표시를 막으면 안 되므로 이 블록만 try/catch 로 격리한다.
        // 바깥 catch 로 새면 전체가 에러 상태로 덮여 매체 데이터까지 안
        // 보이는 회귀가 생긴다.
        if (mmpMerge) {
          try {
            const realMatched = (mmp.rows || [])
              .filter((r) => String(r.channel ?? "").toLowerCase() === mmpMerge.channel.toLowerCase())
              .filter((r) => !mmpMerge.objective || String(r.objective ?? "").toLowerCase() === mmpMerge.objective!.toLowerCase())
              // 채널은 매칭됐는데 퍼널 지표가 전부 0인 행은 수집 스크립트가
              // 에어브릿지 CSV 헤더를 못 찾아 기본값 0으로 채웠을 가능성이
              // 크다(SimpleReport.tsx 와 동일한 원인·동일한 수정) — "매칭
              // 안 된 것"과 동일하게 취급해 데모로 대체한다.
              .filter((r) => !MMP_FUNNEL_METRIC_DEFS.every((m) => !Number(r[m.key])))
              .map((r) => {
                const o: ReportRow = { ...r }
                MMP_FUNNEL_METRIC_DEFS.forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
                return o
              })
            // 데모 날짜 범위를 "오늘 기준 최근 35일" 고정폭 창이 아니라 실제
            // 매체 데이터에 존재하는 날짜 집합 그대로로 맞춘다 — anchorEnd
            // (최신 날짜 하나) 기준으로 35일만 역산하면, 실제 수집 데이터가
            // 그보다 넓은 기간에 걸쳐 있을 때 그 창 밖 날짜는 매체 지표는
            // 정상인데 MMP 열만 데모조차 없이 전부 0으로 보였다(SimpleReport.tsx
            // 와 동일한 원인·동일한 수정). 실제 날짜가 하나도 없을 때만 기존
            // "오늘 기준 35일" 창으로 폴백한다.
            const uniqueRealDates = [...new Set((d.rows || []).map((r) => String(r.date)))].sort()
            const demo = fillMissingMetrics(
              uniqueRealDates.length
                ? demoMmpFunnelRowsForDatesWithChannel(prefix, mmpMerge.channel, "install", uniqueRealDates)
                : demoMmpFunnelRowsWithChannel(prefix, mmpMerge.channel, "install", 35),
              MMP_FUNNEL_METRIC_DEFS,
            ).map((r) => ({ ...r, campaign: "MMP(에어브릿지) 합계 · 데모" }))
            // 실제 매칭 + 데모를 "날짜 단위"로 합친다 — 예전엔 실제 매칭 행이
            // 전체 기간 중 단 하나라도 있으면 데모 생성 자체를 건너뛰었다
            // ("전부 아니면 전무"). 연동이 이제 막 붙어 일부 날짜만 데이터가
            // 있으면, 커버 못 하는 날짜는 "일별 성과" 표에서 0으로 찍혔다 —
            // SimpleReport.tsx 와 동일한 원인·동일한 수정.
            const realCoveredDates = new Set(realMatched.map((r) => String(r.date)))
            setMmpRows([...realMatched, ...demo.filter((r) => !realCoveredDates.has(String(r.date)))])
          } catch (e) {
            console.error("MMP 병합 실패 — 매체 데이터는 정상 표시하고 MMP 열만 비웁니다:", e)
          }
        }
        const dRows = d.rows
        const live = liveCampaignsKey && d.liveCampaignsByBucket ? d.liveCampaignsByBucket[liveCampaignsKey] || [] : []
        if (!dRows.length && !live.length) {
          setStatus({ ok: false, text: "※ 해당 분류의 데이터가 없습니다 (분류 규칙 확인 필요)" })
          return
        }
        const saved = loadSavedState(prefix)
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
        if (!cancelled) setStatus({ ok: false, text: "※ 아직 수집된 데이터가 없습니다 (GitHub Actions 실행 필요)" })
      })
    return () => { cancelled = true }
    // config 는 라우트별 상수라 매 렌더마다 새 객체 참조라도 안전하다 — mmpMerge
    // 자체가 아니라 그 안의 원시값(channel/objective)만 의존성에 넣어 다크모드
    // 토글 같은 무관한 리렌더로 불필요하게 재요청되는 걸 막는다.
  }, [source, prefix, liveCampaignsKey, defaultBucket, mmpMerge?.channel, mmpMerge?.objective])

  const persist = (cf: string[]) => persistState(prefix, { campaignFilters: cf })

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

  // MMP 는 기간으로만 거른다(캠페인 선택으로는 안 거른다) — MMP 쪽 "Campaign"
  // 값이 이 매체의 실제 캠페인명과 문자열 단위로 일치한다는 보장이 없어서,
  // 캠페인을 좁혀도 MMP 합계가 조용히 0이 되는 것보다는 기간 전체 합계를
  // 그대로 보여주는 쪽이 안전하다.
  const mmpFiltered = useMemo(
    () => mmpRows.filter((r) => (!start || r.date >= start) && (!end || r.date <= end)),
    [mmpRows, start, end],
  )

  const totals = useMemo(
    () => aggregateMetrics([...filtered, ...mmpFiltered], effectiveMetricDefs),
    [filtered, mmpFiltered, effectiveMetricDefs],
  )

  // 예산 페이싱용 "이번 달 지출" — SimpleReport 와 동일한 방식, 전역 기간
  // 필터와 무관하게 rows(필터 전 전체)에서 직접 계산한다.
  const monthToDateSpend = useMemo(() => {
    if (!budget) return 0
    const now = new Date()
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
    return rows.filter((r) => r.date.startsWith(ym)).reduce((s, r) => s + (Number((r as Record<string, any>)[budget.spendKey]) || 0), 0)
  }, [rows, budget])

  // KPI 카드 "직전 동기간 대비" — SimpleReport 와 동일한 방식(같은 일수의
  // 바로 이전 구간, 캠페인 필터는 유지). "전체 기간" 상태에선 비교 기준이
  // 없어 null.
  const prevPeriod = useMemo(() => getPreviousPeriod(start, end), [start, end])
  const prevTotals = useMemo(() => {
    if (!prevPeriod) return null
    const prevFiltered = rows.filter((r) => {
      if (r.date < prevPeriod.start || r.date > prevPeriod.end) return false
      if (campaignFilters.length && !campaignFilters.includes(String(r.campaign))) return false
      return true
    })
    const prevMmpFiltered = mmpRows.filter((r) => r.date >= prevPeriod.start && r.date <= prevPeriod.end)
    return aggregateMetrics([...prevFiltered, ...prevMmpFiltered], effectiveMetricDefs)
  }, [rows, mmpRows, prevPeriod, campaignFilters, effectiveMetricDefs])

  const campaignList = useMemo(() => {
    const map = new Map<string, ReportRow[]>()
    filtered.forEach((r) => {
      const c = String(r.campaign)
      if (!map.has(c)) map.set(c, [])
      map.get(c)!.push(r)
    })
    let list = Array.from(map.entries()).map(([campaign, rs]) => ({ campaign, ...aggregateMetrics(rs, metricDefs) }))
    // MMP 퍼널은 캠페인 단위로 진짜 귀속되지 않지만(위 mmpMerge 주석 참고),
    // 표에 빈 칸/반복된 합계 한 줄 대신 spend 비중으로 나눈 값을 넣는다.
    if (mmpMerge && mmpFiltered.length) {
      const mmpTotals = aggregateMetrics(mmpFiltered, MMP_FUNNEL_METRIC_DEFS)
      const dist = distributeMmpAcrossRows(
        list.map((r) => ({ key: r.campaign, weight: Number((r as Record<string, any>).spend) || 0 })),
        mmpTotals, MMP_FUNNEL_METRIC_DEFS.map((m) => m.key), prefix,
      )
      list = list.map((r) => ({ ...r, ...dist[r.campaign] }))
    }
    const sorted = sortList(list, campaignSort)
    if (!sorted.length) return sorted
    // "합계" 행은 정렬과 무관하게 항상 맨 아래 고정 — SimpleReport.tsx 와 동일.
    return [...sorted, { campaign: "합계", ...totals, _isTotal: true }]
  }, [filtered, metricDefs, campaignSort, mmpMerge, mmpFiltered, prefix, totals])

  // "최적화 제안" 배너용 — SimpleReport.tsx 와 동일한 패턴.
  const optimizationItems: OptimizationItem[] = useMemo(() => {
    if (!optimization) return []
    const spendKey = optimization.spendKey ?? "spend"
    return campaignList.filter((r) => !(r as Record<string, any>)._isTotal).map((r) => ({
      key: String(r.campaign),
      label: String(r.campaign),
      spend: Number((r as Record<string, any>)[spendKey]) || 0,
      conversions: Number((r as Record<string, any>)[optimization.conversionKey]) || 0,
    }))
  }, [campaignList, optimization])

  /* ---------- 소재별 성과 ---------- */
  const creativeCampaigns = useMemo(() => [...new Set(filtered.map((r) => String(r.campaign)))].sort(), [filtered])
  const creativeDates = useMemo(() => [...new Set(filtered.map((r) => r.date))].sort(), [filtered])

  /* ---------- 그룹명별 성과 ---------- */
  // "그룹명" = 캠페인명. 예전엔 그룹 하나를 골라 그 날짜별 추이를 보여줬는데
  // (일별 성과와 중복된다는 피드백), 이제 캠페인별 성과와 같은 모양으로
  // 그룹(=캠페인)별 총 지출·목적 전환수를 한 번에 모아 보여준다. 실제 캠페인
  // 명명 관례(APPLY/TRAFFIC/INSTALL/CONVERSION 키워드 포함)에서 그룹마다
  // 오른쪽 지표가 바뀔 수 있어(resolveObjectiveMetric) metricLabel 컬럼으로
  // 같이 보여준다.
  // "일별 성과" 차트의 오른쪽 축 — 탭 전체에 하나의 목적 키워드만 적용(날짜별
  // 추이라 그룹을 가리지 않는다).
  const objectiveMetric = useMemo(() => resolveObjectiveMetric(""), [])
  const groupTotalRows = useMemo(() => {
    const mmpTotals = mmpMerge && mmpFiltered.length ? aggregateMetrics(mmpFiltered, MMP_FUNNEL_METRIC_DEFS) : null
    const totalSpendAll = creativeCampaigns.reduce((sum, g) => {
      const groupRows = filtered.filter((r) => String(r.campaign) === g)
      return sum + groupRows.reduce((s, r) => s + Number(r.spend ?? 0), 0)
    }, 0)
    return creativeCampaigns.map((g) => {
      const groupRows = filtered.filter((r) => String(r.campaign) === g)
      const spend = groupRows.reduce((s, r) => s + Number(r.spend ?? 0), 0)
      const metric = resolveObjectiveMetric(g)
      let right = 0
      if (metric.fromClicks) {
        right = groupRows.reduce((s, r) => s + Number(r.clicks ?? 0), 0)
      } else if (mmpTotals && totalSpendAll > 0) {
        // MMP 퍼널 지표는 캠페인 단위 귀속이 안 돼(위 mmpMerge 주석 참고)
        // 캠페인별 표(campaignList)와 같은 방식 — 탭 전체 MMP 합계를 그룹의
        // 지출 비중만큼 나눠 추정치로 보여준다.
        right = Number(mmpTotals[metric.key] ?? 0) * (spend / totalSpendAll)
      }
      return { group: g, spend, right, metricLabel: metric.label, costPerObjective: right > 0 ? spend / right : null }
    })
  }, [filtered, creativeCampaigns, mmpMerge, mmpFiltered])

  const groupChartData = useMemo(() => groupTotalRows.map((r) => ({ date: r.group, spend: r.spend, right: r.right })), [groupTotalRows])

  // "일별 성과" 섹션의 차트 — 그룹명별 성과 차트와 같은 이중축 막대 포맷(왼쪽=
  // 광고비, 오른쪽=MMP 지표)으로, 특정 캠페인에 묶지 않고 전체 합계로 뽑는다.
  const dailyChartData = useMemo(() => {
    return creativeDates.map((date) => {
      const dayRows = filtered.filter((r) => r.date === date)
      const spend = dayRows.reduce((s, r) => s + Number(r.spend ?? 0), 0)
      let right = 0
      if (objectiveMetric.fromClicks) {
        right = dayRows.reduce((s, r) => s + Number(r.clicks ?? 0), 0)
      } else if (mmpMerge) {
        right = mmpFiltered.filter((r) => r.date === date).reduce((s, r) => s + Number(r[objectiveMetric.key] ?? 0), 0)
      }
      return { date, spend, right }
    })
  }, [filtered, mmpFiltered, creativeDates, objectiveMetric, mmpMerge])

  // "캠페인별 성과" 섹션의 그래프 — 날짜가 아니라 campaignList 의 각 행(이미
  // spend 비중으로 나눈 MMP 분배값 포함)을 그대로 막대 하나씩으로 보여준다.
  // 기본으로는 안 보이고(campaignChartVisible) 버튼을 눌러야 만들어진다.
  const campaignChartData = useMemo(() => {
    return campaignList.filter((r) => !(r as Record<string, any>)._isTotal).map((r) => {
      const row = r as Record<string, any>
      const spend = Number(row.spend) || 0
      const right = objectiveMetric.fromClicks
        ? Number(row.clicks) || 0
        : Number(row[objectiveMetric.key] ?? 0)
      return { date: String(row.campaign), spend, right }
    })
  }, [campaignList, objectiveMetric])

  const mergedImages = useMemo(() => {
    void overrideVersion
    return { ...(data?.creativeImages || {}), ...loadImageOverrides(prefix) } // 직접 업로드한 이미지가 우선
  }, [data, prefix, overrideVersion])

  // 소재명으로 매칭하는 소스(Taboola 등)는 리포트 쪽 ad_name 과 소재 목록 API
  // 쪽 title 표기가 공백/대소문자만 다를 수 있어, 정확히 일치하는 키가 없으면
  // 트림+소문자로 한 번 더 찾는다. 숫자 ad_id 로 매칭하는 Meta 는 원래 정확히
  // 일치하니 이 폴백이 쓰일 일이 거의 없다.
  const normalizedImageLookup = useMemo(() => {
    const map = new Map<string, string>()
    Object.entries(mergedImages).forEach(([k, v]) => {
      const norm = k.trim().toLowerCase()
      if (!map.has(norm)) map.set(norm, v)
    })
    return map
  }, [mergedImages])

  const creativeList = useMemo(() => {
    // 날짜는 화면 우상단 전역 기간 필터 하나만 따른다(filtered/mmpFiltered 가
    // 이미 그 기간으로 걸러져 있다) — 이 표만 따로 더 좁히는 로컬 날짜
    // 필터는 모든 데이터가 전역 필터를 참조한다는 원칙과 안 맞고 혼란만
    // 줘서(캠페인 칩만 남기고) 없앴다.
    const creativeRows = filtered.filter((r) => !creativeExcluded.has(String(r.campaign)))
    const map = new Map<string, { ad: string; adId: string; rows: ReportRow[] }>()
    creativeRows.forEach((r) => {
      const key = String(r.ad || "(이름 없음)")
      if (!map.has(key)) map.set(key, { ad: key, adId: String(r.adId || ""), rows: [] })
      map.get(key)!.rows.push(r)
    })
    let list = Array.from(map.values()).map(({ ad, adId, rows: rs }) => ({ ad, adId, ...aggregateMetrics(rs, metricDefs) }))
    // MMP 퍼널은 소재 단위로 진짜 귀속되지 않지만, 표에 빈 칸 대신 spend
    // 비중으로 나눈 값을 넣는다(캠페인별 표와 동일한 방식 — 위 참고).
    if (mmpMerge && mmpFiltered.length) {
      const mmpTotals = aggregateMetrics(mmpFiltered, MMP_FUNNEL_METRIC_DEFS)
      const dist = distributeMmpAcrossRows(
        list.map((r) => ({ key: r.ad, weight: Number((r as Record<string, any>).spend) || 0 })),
        mmpTotals, MMP_FUNNEL_METRIC_DEFS.map((m) => m.key), prefix,
      )
      list = list.map((r) => ({ ...r, ...dist[r.ad] }))
    }
    return sortList(list, creativeSort)
  }, [filtered, creativeExcluded, metricDefs, creativeSort, mmpMerge, mmpFiltered, prefix])

  // "소재별 성과" 섹션의 그래프 — campaignChartData 와 같은 방식으로,
  // creativeList 의 각 행(소재 하나)을 막대 하나씩으로 보여준다. 기본으로는
  // 안 보이고(creativeChartVisible) 버튼을 눌러야 만들어진다.
  const creativeChartData = useMemo(() => {
    return creativeList.map((r) => {
      const row = r as Record<string, any>
      const spend = Number(row.spend) || 0
      const right = objectiveMetric.fromClicks
        ? Number(row.clicks) || 0
        : Number(row[objectiveMetric.key] ?? 0)
      return { date: String(row.ad), spend, right }
    })
  }, [creativeList, objectiveMetric])

  const groupTableRows = useMemo(() => sortList(groupTotalRows, groupTableSort), [groupTotalRows, groupTableSort])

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

  // 전일 대비 급등락 하이라이트 대상 필드 — SimpleReport 와 동일한 기준.
  const spendLikeKey = metricDefs.find((m) => m.raw && (m.key === "cost" || m.key === "spend"))?.key

  /* ---------- 일별 성과 ---------- */
  const dailyList = useMemo(() => {
    const dates = [...new Set([...filtered.map((r) => r.date), ...mmpFiltered.map((r) => r.date)])].sort()
    const list = dates.map((d) => ({
      date: d,
      ...aggregateMetrics(
        [...filtered.filter((r) => r.date === d), ...mmpFiltered.filter((r) => r.date === d)],
        effectiveMetricDefs,
      ),
    }))
    const flagged = !spendLikeKey
      ? list
      : list.map((row, i) => {
          if (i === 0) return { ...row, _spike: false }
          const prev = Number((list[i - 1] as Record<string, any>)[spendLikeKey]) || 0
          const cur = Number((row as Record<string, any>)[spendLikeKey]) || 0
          const pct = prev > 0 ? (cur - prev) / prev : 0
          return { ...row, _spike: prev > 0 && Math.abs(pct) >= 0.5, _spikePct: pct, _spikePrev: prev }
        })
    if (!flagged.length) return flagged
    // "합계"/"일평균" 두 행을 맨 아래 고정 — SimpleReport.tsx 와 동일한 관례.
    return [
      ...flagged,
      { date: "합계", ...totals, _isTotal: true },
      { date: "일평균", ...perDayAverage(totals, effectiveMetricDefs, dates.length), _isAvg: true },
    ]
  }, [filtered, mmpFiltered, effectiveMetricDefs, spendLikeKey, totals])

  // 캠페인·소재·일별 표 전부 effectiveMetricDefs(매체 지표 + MMP 퍼널) 기준
  // — MMP 값은 캠페인/소재별 표에서는 실제 귀속이 아니라 spend 비중으로 나눈
  // 추정치(distributeMmpAcrossRows)다. 지출 계열 컬럼만 _spike 플래그(일별
  // 표에만 있음)가 있으면 강조한다.
  const extendedMetricColumns: Column<Record<string, any>>[] = effectiveMetricDefs.map((m) => ({
    key: m.key,
    label: m.label,
    render: (row) =>
      m.key === spendLikeKey && row._spike ? (
        <SpikeBadge pct={row._spikePct} prevValue={row._spikePrev} curValue={row[m.key]} unit={m.unit} decimals={m.decimals}>
          {fmtMetric(row[m.key], m)}
        </SpikeBadge>
      ) : (
        fmtMetric(row[m.key], m)
      ),
  }))
  // 캠페인·소재·일별 표 헤더에 "광고 지표"/"앱 지표(MMP)" 2단 그룹을
  // 보여준다 — SimpleReport.tsx 와 동일한 원리.
  const metricColumnGroups = mmpMerge
    ? [
        { label: "광고 지표", span: metricDefs.length, tone: "primary" as const },
        { label: "앱 지표(MMP)", span: MMP_FUNNEL_METRIC_DEFS.length, tone: "da" as const },
      ]
    : undefined

  // MMP 컬럼이 많아(DA MMP=17개) 표가 옆으로 너무 길어지는 것을 막는다 —
  // SimpleReport.tsx 와 동일한 원리.
  const CORE_MMP_COLUMN_COUNT = 10
  const canCollapseMetrics = mmpMerge != null && MMP_FUNNEL_METRIC_DEFS.length > CORE_MMP_COLUMN_COUNT
  const visibleMmpCount = showAllMetrics || !canCollapseMetrics ? MMP_FUNNEL_METRIC_DEFS.length : CORE_MMP_COLUMN_COUNT
  const visibleMetricColumns = canCollapseMetrics
    ? extendedMetricColumns.slice(0, metricDefs.length + visibleMmpCount)
    : extendedMetricColumns
  const visibleMetricColumnGroups = metricColumnGroups && canCollapseMetrics
    ? [metricColumnGroups[0], { ...metricColumnGroups[1], span: visibleMmpCount }]
    : metricColumnGroups
  const metricDepthToggle = canCollapseMetrics ? (
    <MetricDepthToggle
      coreCount={metricDefs.length + CORE_MMP_COLUMN_COUNT}
      totalCount={metricDefs.length + MMP_FUNNEL_METRIC_DEFS.length}
      showAll={showAllMetrics}
      onChange={setShowAllMetrics}
    />
  ) : null

  const toggleSort = (sort: SortState, set: (s: SortState) => void) => (key: string) => {
    if (sort.key === key) set({ key, dir: sort.dir === "desc" ? "asc" : "desc" })
    else set({ key, dir: "desc" })
  }

  const applyView = (v: SavedView) => {
    const cf = Array.isArray(v.campaignFilters) ? v.campaignFilters.slice() : []
    setCampaignFilters(cf)
    persist(cf)
  }

  return (
    <section>
      <TopBar title={title} badge="DA" desc={desc} logo={logo} logoScale={logoScale}
        right={status.ok ? <StatusPill ok>{status.text}</StatusPill> : null} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <GlobalDateRangeControl />
          <CampaignMultiSelect allCampaigns={allCampaigns} selected={campaignFilters}
            onChange={(sel) => { setCampaignFilters(sel); persist(sel) }} />
          <SavedViews prefix={prefix} onApply={applyView}
            buildView={(name) => ({ name, start: null, end: null, campaignFilters })} />
          <ExportXlsxButton
            filename={`${prefix}_${new Date().toISOString().slice(0, 10)}.xlsx`}
            sheets={[
              { name: "캠페인별 성과", rows: toExportRows(campaignList, { key: "campaign", label: "캠페인" }, metricDefs) },
              { name: "소재별 성과", rows: toExportRows(creativeList, { key: "ad", label: "소재" }, effectiveMetricDefs) },
              { name: "일별 성과", rows: toExportRows(dailyList, { key: "date", label: "날짜" }, effectiveMetricDefs) },
            ]}
          />
        </div>
      </Card>

      {optimization && <OptimizationSuggestions items={optimizationItems} conversionLabel={optimization.conversionLabel} />}

      <KpiCards
        metricDefs={effectiveMetricDefs} totals={totals} prevTotals={prevTotals} variant="stat"
        cards={kpiCards ? kpiCards(totals, prevTotals) : undefined}
      />

      {(goal || budget) && (
        <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {goal && <GoalProgress prefix={prefix} label={goal.label} unit={goal.unit} current={goal.currentValue(totals)} lowerIsBetter={goal.lowerIsBetter} />}
          {budget && <BudgetPacing prefix={prefix} monthToDateSpend={monthToDateSpend} />}
        </div>
      )}
      {notes && <DailyNotes prefix={prefix} />}

      <CollapsibleSection
        title="캠페인별 성과"
        hint="선택한 기간·캠페인 기준, 헤더 클릭으로 정렬"
        headerExtra={(
          <div className="flex items-center gap-2">
            {metricDepthToggle}
            {campaignChartVisible && <ChartKindPicker value={campaignChartKind} onChange={setCampaignChartKind} />}
            <ChartToggleButton visible={campaignChartVisible} onToggle={() => setCampaignChartVisible((v) => !v)} />
          </div>
        )}
      >
        {campaignChartVisible && (
          <Card>
            <ChartByKind kind={campaignChartKind} data={campaignChartData} rightLabel={objectiveMetric.label} categorical />
          </Card>
        )}
        <Card className="px-0 py-2">
          <SortableTable
            columns={[{ key: "campaign", label: "캠페인", sortable: false }, ...visibleMetricColumns]}
            columnGroups={visibleMetricColumnGroups}
            rows={campaignList}
            sort={campaignSort}
            onSort={toggleSort(campaignSort, setCampaignSort)}
            rowKey={(r) => String(r.campaign)}
            rowClassName={totalsRowClassName}
          />
        </Card>
      </CollapsibleSection>

      {creativeCampaigns.length > 0 && (
        <CollapsibleSection
          title="그룹명별 성과"
          hint="그룹명(캠페인명)에 포함된 목적 키워드(APPLY/TRAFFIC/INSTALL/CONVERSION)에 따라 그룹마다 목적 지표가 자동으로 바뀝니다 — 선택한 기간 전체 합계"
          headerExtra={(
            <div className="flex items-center gap-2">
              {groupChartVisible && <ChartKindPicker value={groupChartKind} onChange={setGroupChartKind} />}
              <ChartToggleButton visible={groupChartVisible} onToggle={() => setGroupChartVisible((v) => !v)} />
            </div>
          )}
        >
          {groupChartVisible && (
            <Card>
              <ChartByKind kind={groupChartKind} data={groupChartData} rightLabel="목적 전환수" categorical />
            </Card>
          )}
          <Card className="px-0 py-2">
            <SortableTable
              columns={[
                { key: "group", label: "그룹명(캠페인명)" },
                { key: "spend", label: "지출", render: (r) => fmt(r.spend) },
                { key: "metricLabel", label: "목적 지표", align: "center", render: (r) => <MetricLabelTag label={String(r.metricLabel)} /> },
                { key: "right", label: "목적값", render: (r) => fmt(r.right) },
                { key: "costPerObjective", label: "목적당 비용", render: (r) => (r.costPerObjective != null ? `${fmt(r.costPerObjective)}원` : "—") },
              ]}
              rows={groupTableRows}
              sort={groupTableSort}
              onSort={toggleSort(groupTableSort, setGroupTableSort)}
              rowKey={(r) => String(r.group)}
            />
          </Card>
        </CollapsibleSection>
      )}

      <CollapsibleSection
        title="소재별 성과"
        hint="아래에서 특정 캠페인만 골라 볼 수 있어요 (기간은 상단 전역 필터를 따릅니다)"
        headerExtra={(
          <div className="flex items-center gap-2">
            {metricDepthToggle}
            {creativeChartVisible && <ChartKindPicker value={creativeChartKind} onChange={setCreativeChartKind} />}
            <ChartToggleButton visible={creativeChartVisible} onToggle={() => setCreativeChartVisible((v) => !v)} />
          </div>
        )}
      >
        {creativeChartVisible && (
          <Card>
            <ChartByKind kind={creativeChartKind} data={creativeChartData} rightLabel={objectiveMetric.label} categorical />
          </Card>
        )}
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-[66px] text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">Campaign</span>
            <Chips items={creativeCampaigns} excluded={creativeExcluded}
              onToggle={(c) => {
                const next = new Set(creativeExcluded)
                if (next.has(c)) next.delete(c); else next.add(c)
                setCreativeExcluded(next)
              }} />
          </div>
        </Card>
        <Card className="px-0 py-2">
          <SortableTable
            columns={[
              {
                key: "ad",
                label: "소재",
                sortable: false,
                render: (r) => {
                  const adKey = String(r.adId || r.ad)
                  const img = mergedImages[adKey] ?? normalizedImageLookup.get(adKey.trim().toLowerCase())
                  // 마우스 hover 전용이면 키보드·스크린리더 사용자는 소재 이미지를
                  // 확인할 방법이 아예 없었다 — tabIndex 로 포커스 가능하게 하고
                  // onFocus/onBlur 를 hover 와 나란히 둬서 Tab 으로도 같은 미리보기가
                  // 뜨게 한다(Escape 지원까진 아니지만, Tab 으로 다음 요소로 넘어가면
                  // onBlur 가 자연히 닫아준다).
                  return (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        tabIndex={img ? 0 : undefined}
                        role={img ? "button" : undefined}
                        aria-label={img ? `${String(r.ad)} 소재 이미지 미리보기` : undefined}
                        className={img ? "cursor-help border-b border-dashed border-ink-faint focus:outline-2 focus:outline-offset-2 focus:outline-primary" : undefined}
                        onMouseEnter={img ? (e) => setTooltip({ url: img, x: e.clientX, y: e.clientY }) : undefined}
                        onMouseMove={img ? (e) => setTooltip((t) => (t ? { ...t, x: e.clientX, y: e.clientY } : t)) : undefined}
                        onMouseLeave={img ? () => setTooltip(null) : undefined}
                        onFocus={img ? (e) => { const r = e.currentTarget.getBoundingClientRect(); setTooltip({ url: img, x: r.left, y: r.bottom }) } : undefined}
                        onBlur={img ? () => setTooltip(null) : undefined}
                      >
                        {String(r.ad)}
                      </span>
                      {prefix !== "metaStore" && prefix !== "metaInstall" && (
                        <button
                          type="button"
                          title="이미지 직접 등록/교체"
                          aria-label={`${String(r.ad)} 이미지 직접 등록/교체`}
                          className="cursor-pointer rounded p-1.5 opacity-40 hover:bg-bg hover:opacity-100"
                          onClick={() => { uploadTargetRef.current = adKey; uploadInputRef.current?.click() }}
                        >
                          <ImageIcon size={13} strokeWidth={2} />
                        </button>
                      )}
                    </span>
                  )
                },
              },
              ...visibleMetricColumns,
            ]}
            columnGroups={visibleMetricColumnGroups}
            rows={creativeList}
            sort={creativeSort}
            onSort={toggleSort(creativeSort, setCreativeSort)}
            rowKey={(r) => String(r.ad)}
          />
        </Card>
      </CollapsibleSection>

      <CollapsibleSection title="일별 성과"
        hint={mmpMerge ? "선택한 기간 기준 (MMP 퍼널은 캠페인 선택과 무관하게 기간 전체 합계)" : "선택한 기간·캠페인 기준"}
        headerExtra={(
          <div className="flex items-center gap-2">
            {metricDepthToggle}
            <ChartKindPicker value={dailyChartKind} onChange={setDailyChartKind} allowed={["bar-v", "line", "calendar"]} />
          </div>
        )}>
        <Card>
          <ChartByKind kind={dailyChartKind} data={dailyChartData} rightLabel={objectiveMetric.label} />
        </Card>
        <Card className="px-0 py-2">
          <SortableTable
            columns={[{ key: "date", label: "날짜", render: (row) => <DateCell date={String(row.date)} /> }, ...visibleMetricColumns]}
            columnGroups={visibleMetricColumnGroups}
            rows={dailyList}
            rowKey={(r) => String(r.date)}
            rowClassName={totalsRowClassName}
          />
        </Card>
      </CollapsibleSection>

      <input ref={uploadInputRef} type="file" accept="image/*" className="hidden"
        onChange={(e) => { onUploadFile(e.target.files?.[0] ?? null); e.target.value = "" }} />

      {tooltip && (() => {
        // 커서를 기준으로 화면 여유 공간이 많은 쪽에 붙이고(왼/오, 위/아래 반전),
        // 그 방향으로 실제 남는 공간(px)만큼만 박스가 커지도록 캡핑한다 — 화면
        // 밖으로 넘치는 걸 막는다.
        const vw = window.innerWidth
        const vh = window.innerHeight
        const edge = 4
        const useRight = tooltip.x > vw / 2
        const useBottom = tooltip.y > vh / 2
        const maxW = Math.min(TOOLTIP_MAX, Math.max(60, (useRight ? tooltip.x : vw - tooltip.x) - TOOLTIP_PAD - edge))
        const maxH = Math.min(TOOLTIP_MAX, Math.max(60, (useBottom ? tooltip.y : vh - tooltip.y) - TOOLTIP_PAD - edge))
        // naturalSize 를 아직 못 읽었으면(막 hover 시작) 캡 크기 그대로 잠깐
        // 보여주다가, 로드되는 즉시 아래 scale 계산으로 교체된다. scale 은
        // 1을 절대 넘지 않는다 — 원본이 캡보다 작으면 "축소 안 함"(원본
        // 그대로, 업스케일 금지), 크면 비율 유지한 채 캡에 맞춰 축소만 한다.
        const scale = naturalSize ? Math.min(1, maxW / naturalSize.w, maxH / naturalSize.h) : 1
        const boxW = naturalSize ? Math.round(naturalSize.w * scale) : maxW
        const boxH = naturalSize ? Math.round(naturalSize.h * scale) : maxH
        return (
          <div
            className="pointer-events-none fixed z-[999] rounded-[10px] border border-line bg-surface p-2 shadow-[0_12px_32px_rgba(0,0,0,.18)]"
            style={{
              ...(useRight ? { right: Math.max(edge, vw - tooltip.x + TOOLTIP_PAD) } : { left: tooltip.x + TOOLTIP_PAD }),
              ...(useBottom ? { bottom: Math.max(edge, vh - tooltip.y + TOOLTIP_PAD) } : { top: tooltip.y + TOOLTIP_PAD }),
              width: boxW,
              height: boxH,
            }}
          >
            <img src={tooltip.url} alt="" className="block h-full w-full rounded-lg object-contain" />
          </div>
        )
      })()}
    </section>
  )
}
