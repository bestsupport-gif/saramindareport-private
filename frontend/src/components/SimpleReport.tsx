// Reward / RTB House / 유튜브 동영상(버즈빌 CPY) / ASA / Criteo / Google Ads 공용 리포트
// — 기존 setupReward / setupRtbh / setupYoutubeVideo / setupCampaignReport 로직 이식
import { useEffect, useMemo, useState } from "react"
import { fetchReport, type ReportRow, type ReportSource } from "#/lib/api"
import {
  MMP_FUNNEL_METRIC_DEFS, aggregateMetrics, fmt, fmtMetric, getPreviousPeriod, loadSavedState, perDayAverage,
  persistState, resolveObjectiveMetric, sortList, totalsRowClassName, type MetricDef, type SavedView, type SortState,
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
import { ExcelUploadButton } from "#/components/ExcelUploadButton"
import { toExportRows } from "#/lib/exportXlsx"
import type { UploadableSource } from "#/lib/api"
import {
  demoAppierInmobiRows, demoMmpFunnelRowsForDatesWithChannel, demoMmpFunnelRowsWithChannel,
  distributeMmpAcrossRows, fillMissingMetrics, fullHistoryDates, synthesizeMissingDateRows,
} from "#/lib/demoData"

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
  /* 매체 자체(실제) 행 각각에 파생 필드를 끼워 넣을 때 쓴다(예: ASA 의 날짜별
     환율 환산 costKRW). mmpRows/데모 행에는 적용하지 않는다 — 아직 데이터가
     없는 동안(예: 환율 조회 중) 렌더링을 미뤄서, effect 가 한 번만 도는
     시점(마운트 시)에 이미 완성된 함수를 넘겨야 한다(나중에 값이 바뀌어도
     다시 반영되지 않는다 — 호출부가 그 전까지 로딩 화면을 보여줘야 함). */
  rowTransform?: (r: ReportRow) => ReportRow
  /* 상단 요약 카드 3개를 탭마다 다른 지표(평균 CPI/CPA/ROAS 등)로 바꿀 때
     쓴다 — totals/prevTotals(이미 계산된 합계, effectiveMetricDefs 전체
     기준이라 MMP 필드도 들어있다)를 받아 그대로 보여줄 카드 3장을 만들어
     돌려준다. 안 주면 기존처럼 metricDefs 의 raw 필드 앞 3개를 자동으로 쓴다. */
  kpiCards?: (totals: Record<string, number>, prevTotals: Record<string, number> | null) => KpiCardSpec[]
  /* "최적화 제안" 배너 — 차원(캠페인/OS 등)별 지출 대비 전환 효율이 나쁜
     항목을 자동으로 찾아 KPI 카드 위에 보여준다. spendKey 는 안 주면 'cost'.
     conversionKey 는 이 탭에서 "핵심 전환"으로 볼 필드(예: ASA installs,
     Google Ads 는 MMP installsApp) — dimList 각 행(차원별 집계, MMP 분배분
     포함)에서 그 값을 읽는다. dimension 이 없는 탭(rCPY 등 일부)은 자동으로
     배너가 안 뜬다. */
  optimization?: { spendKey?: string; conversionKey: string; conversionLabel: string }
  /* "목표 CPI/CPA 대비 달성률" — 목표값은 화면에서 직접 입력/저장하고
     (prefix 별로 백엔드에 저장), 여기서는 "현재 값"을 totals/prevTotals 로
     계산하는 함수만 준다(보통 kpiCards 의 3번째 카드와 같은 계산식). */
  goal?: { label: string; unit: string; currentValue: (totals: Record<string, number>) => number; lowerIsBetter?: boolean }
  /* 예산 페이싱 — 이번 달(달력월) 지출 합계를 어느 필드로 집계할지만 받는다.
     전역 기간 필터와 무관하게 항상 "오늘이 속한 달" 기준으로 rows(필터 전
     전체)에서 직접 계산한다. */
  budget?: { spendKey: string }
  /* 날짜별 메모 — true 면 이 탭에 "메모" 섹션을 보여준다. */
  notes?: boolean
  /* 그룹칩/일별 차트 왼쪽 축(광고비) 계산에 쓸 필드를 바꾼다 — 기본은
     spend/cost 를 그대로 쓰는데, ASA 처럼 매체 자체 지출이 달러라 원화
     환산액(costKRW)을 차트에 쓰고 싶을 때 지정한다. */
  chartSpendKey?: string
}

// MMP 데모/실제 병합 행은 dimension.key 자리에 이 라벨을 채워 넣는다 —
// 캠페인/OS 단위 귀속이 없다는 뜻이라, 필터 칩·드롭다운이나 차원별 표에
// 실제 값인 것처럼 섞여 나오면 안 된다(컴포넌트 바깥에 둬서 데이터 로드
// useEffect 와 표시용 useMemo 양쪽에서 같은 상수를 쓸 수 있게 한다 — 실제
// MMP 채널 매칭이 붙었을 때 원본 CSV 행에 dimension 필드 자체가 없어서
// String(undefined) 가 "undefined" 로 화면에 노출되는 걸 막는 안전망).
const MMP_DEMO_DIM_LABEL = "MMP(에어브릿지) 합계 · 데모"

export function SimpleReport({ config }: { config: SimpleReportConfig }) {
  const {
    prefix, source, title, badge, desc, logo, logoScale, metricDefs, dimension, dimensionUi,
    rowFilter, statusPrefix, emptyText, mmpMerge, extraDimensions, uploadSource, rowTransform,
    kpiCards, optimization, goal, budget, notes, chartSpendKey,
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
  const [groupTableSort, setGroupTableSort] = useState<SortState>({ key: "spend", dir: "desc" })
  // 막대 그래프는 기본으로 "일별 성과"에만 보인다 — 캠페인별/그룹별 성과는
  // 표 위주라 평소엔 접어두고, 필요할 때만 이 토글로 그래프를 만들어 본다.
  const [dimChartVisible, setDimChartVisible] = useState(false)
  const [dimChartKind, setDimChartKind] = useState<ChartKind>("bar-v")
  const [groupChartVisible, setGroupChartVisible] = useState(false)
  const [groupChartKind, setGroupChartKind] = useState<ChartKind>("bar-v")
  const [dailyChartKind, setDailyChartKind] = useState<ChartKind>("bar-v")
  // 캠페인별/일별 성과 표의 MMP 컬럼 전체/핵심 보기 — MMP_FUNNEL_METRIC_DEFS
  // 처럼 17개나 되는 탭에서 표가 너무 길어지는 것을 기본은 막는다.
  const [showAllMetrics, setShowAllMetrics] = useState(false)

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
            // days 를 고정 35 가 아니라 "2026-01~어제"까지의 실제 일수로 줘서
            // 이 탭도 다른 탭들과 같은 전체 기간을 덮는다(업로드 전 미리보기도
            // 공백 없이 보이게).
            return { updatedAt: new Date().toISOString(), rows: fillMissingMetrics(demoAppierInmobiRows(prefix, fullHistoryDates().length), metricDefs) }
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
        // 실제 수집 이력이 2026-01~오늘 전체를 못 덮는 구간은 그 매체 실측
        // 평균 규모의 데모 값으로 채운다 — "실제 데이터가 있으면 항상 우선"
        // 원칙은 그대로, 날짜 커버리지만 넓힌다(아래 MMP 병합의 realDates
        // 계산도 이 확장된 d.rows 를 그대로 보고 따라 넓어진다).
        if (!primaryIsDemo && (d.rows || []).length) {
          const extra = synthesizeMissingDateRows(d.rows, fullHistoryDates(), prefix, dimension?.key)
          if (extra.length) d = { ...d, rows: [...d.rows, ...extra] }
        }
        // MMP 병합은 "있으면 좋은" 보조 기능이다 — 여기서 예상 못 한 모양의
        // 데이터를 만나 뭔가 터지더라도, 이미 정상적으로 받아온 매체 데이터(d)
        // 표시까지 같이 막으면 안 된다. try/catch 로 이 블록만 격리한다(실패 시
        // MMP 열만 없이 정상 진행) — 바깥 catch 로 새면 전체가 emptyText 로
        // 덮여 매체 데이터까지 안 보이는 회귀가 생긴다.
        let mmpRows: ReportRow[] = []
        if (mmpMerge) {
          // 실제 매칭 + 데모 폴백을 하나의 try 로 묶는다 — 예전엔 데모 생성
          // 블록(아래 if (!mmpRows.length))이 이 try 밖에 있었다(MediaReport
          // 는 처음부터 하나로 묶여 있었는데 여기만 갈라져 있었다). 실제
          // 매칭에서는 거의 안 터지지만 데모 생성 쪽(날짜 anchor 계산 등)에서
          // 뭔가 터지면 그 예외가 바깥 .catch 까지 새나가 "MMP 열만 비는"
          // 게 아니라 탭 전체가 emptyText 로 덮이는(매체 데이터까지 안
          // 보이는) 회귀였다 — 바로 위 주석이 약속한 "MMP 열만 비웁니다"가
          // 이 블록에 한해서는 실제로 지켜지지 않고 있었다.
          try {
            const realMatched = (mmp.rows || []).flatMap((r) => {
              const raw = String(r.channel ?? "").toLowerCase()
              const hit = mmpMerge.map.find((e) => e.match.some((m) => m.toLowerCase() === raw))
              if (!hit) return []
              // 채널은 매칭됐는데 퍼널 지표가 전부 0인 행은 "진짜 0건"이
              // 아니라 수집 스크립트(fetch-da-mmp.js/fetch-cpi-mmp.js)가
              // 에어브릿지 CSV 의 실제 헤더 이름을 못 찾아 전부 기본값 0으로
              // 채웠을 가능성이 크다(그 스크립트 자체 주석에 "라이브로 헤더를
              // 확인 못 해 추정 매칭" 이라고 명시돼 있다). 이 상태를 "매칭
              // 안 된 것"과 동일하게 취급해 데모로 대체한다 — 이 앱 전반의
              // 관례(실측 없으면 데모 미리보기)대로, 사실 여부가 불확실한
              // 전부-0 행을 그대로 보여주는 것보다 낫다.
              if (mmpMetricDefs.every((m) => !Number(r[m.key]))) return []
              const o: ReportRow = { ...r, channel: hit.as }
              mmpMetricDefs.forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
              // MMP 퍼널은 원래 캠페인/OS 단위로 진짜 귀속되지 않는다(위
              // distributeMmpAcrossRows 주석 참고) — 그런데 fetch-da-mmp.js/
              // fetch-cpi-mmp.js 는 CSV 에 "Campaign" 컬럼이 있으면(criteo/
              // asa/google-ads/vvc 처럼 dimension.key==="campaign" 인 탭)
              // 그 값을 그대로(비어 있으면 "") row.campaign 에 채워 넣는다.
              // 예전엔 "값이 null 일 때만" 데모 라벨로 덮어써서, 이 실제
              // campaign 필드가 null 이 아닌 값(빈 문자열 포함)으로 이미
              // 채워져 있으면 MMP_DEMO_DIM_LABEL 로 안 바뀌었다 — 그 결과
              // dimList/그룹·일별 차트가 전부 "=== MMP_DEMO_DIM_LABEL" 로만
              // MMP 합계를 찾는데 이 행은 그 라벨이 아니라서 통째로 안 잡혀
              // (mmpScopeTotals 가 null) 캠페인별 표는 MMP 열이 전부 "—",
              // 그룹/일별 차트의 MMP 축은 0 으로 보이는 버그였다(실 연동
              // CSV 가 해당 채널·기간 데이터를 갖고 있을 때만 재현되고, 데모
              // 폴백만 쓰일 땐 데모 쪽이 항상 무조건 덮어써서 안 보였다).
              // 항상 무조건 덮어써서 데모 행과 동일하게 다룬다.
              if (dimension) o[dimension.key] = MMP_DEMO_DIM_LABEL
              return [o]
            })
            const installKey = mmpMetricDefs.some((m) => m.key === "installsApp") ? "installsApp" : "install"
            const demoChannel = mmpMerge.map[0]?.as ?? prefix
            // 데모 날짜 범위를 "오늘 기준 최근 35일"이라는 고정폭 창이 아니라
            // 실제 매체 데이터(primary)에 존재하는 날짜 집합 그대로로 맞춘다.
            // 예전엔 anchorEnd(실제 데이터의 "최신" 날짜 하나) 기준으로 거기서
            // 35일만 역산해 창을 만들었는데, 실제 수집 데이터가 그보다 더
            // 넓은 기간(예: 여러 달치가 누적)에 걸쳐 있으면 그 창 밖으로
            // 벗어난 날짜는 매체 지표는 정상인데 MMP 열만 데모조차 없이
            // 전부 0으로 보이는 버그가 있었다("노출/클릭/전환/비용은 정상인데
            // 특정 달 MMP 열만 전부 0" 반복 리포트의 실제 원인). 실제 날짜
            // 집합을 그대로 넘기면 그 범위 안 어떤 날짜를 봐도 MMP 데모값이
            // 빠짐없이 채워진다(primaryIsDemo — 즉 매체 데이터 자체도 데모라
            // 쓸 실제 날짜가 없는 경우만 기존 "오늘 기준 35일" 창으로 둔다).
            const realDates = primaryIsDemo ? [] : (d.rows || []).map((r) => String(r.date))
            const uniqueRealDates = [...new Set(realDates)].sort()
            let demo = fillMissingMetrics(
              uniqueRealDates.length
                ? demoMmpFunnelRowsForDatesWithChannel(prefix, demoChannel, installKey, uniqueRealDates)
                : demoMmpFunnelRowsWithChannel(prefix, demoChannel, installKey, 35),
              mmpMetricDefs,
            )
            // dimension(캠페인/OS 등) 이 있는 탭은 이 데모 행에 그 값이 없으면
            // 표에 "undefined" 행이 생긴다 — MediaReport 의 MMP 합계 행과
            // 같은 관례로, 특정 캠페인에 귀속시키지 않고 데모임을 밝힌
            // 합계 한 행으로 표시한다.
            if (dimension) {
              demo = demo.map((r) => ({ ...r, [dimension.key]: MMP_DEMO_DIM_LABEL }))
            }
            // 실제 매칭 + 데모를 "날짜 단위"로 합친다 — 예전엔 실제 매칭 행이
            // 전체 기간 중 단 하나라도 있으면 데모 생성 자체를 건너뛰었다
            // ("전부 아니면 전무"). 그런데 실 연동이 이제 막 붙기 시작해서
            // 일부 날짜만 데이터가 있는 경우(리포팅 지연·특정 구간 수집
            // 실패 등), 실 매칭이 커버 못 하는 날짜는 "일별 성과" 표에서
            // 행 자체가 없어 집계가 0으로 찍혔다 — 컬럼이 비거나 undefined
            // 가 아니라 "0"으로 보여서, 데모 폴백이 전혀 안 걸린 것처럼
            // 오인되기 쉬운 형태였다. 이제 실제 데이터가 있는 날짜는 실값을,
            // 없는 날짜는 데모값을 채워 어떤 날짜도 빈 채로 0 처리되지 않게
            // 한다 — 연동이 날짜별로 점진적으로 붙어도 그 즉시 그 날짜만
            // 자동으로 실제 값으로 교체된다.
            const realCoveredDates = new Set(realMatched.map((r) => String(r.date)))
            mmpRows = [...realMatched, ...demo.filter((r) => !realCoveredDates.has(String(r.date)))]
          } catch (e) {
            console.error("MMP 병합/데모 생성 실패 — 매체 데이터는 정상 표시하고 MMP 열만 비웁니다:", e)
            mmpRows = []
          }
        }
        const filteredRows = (d.rows || [])
          .filter((r) => (rowFilter ? rowFilter(r) : true))
          .map((r) => {
            let o: ReportRow = { ...r }
            metricDefs.forEach((m) => { if (o[m.key] == null) o[m.key] = 0 })
            if (rowTransform) o = rowTransform(o)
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

  // (MMP_DEMO_DIM_LABEL 은 컴포넌트 바깥 모듈 스코프에 정의 — 위 참고)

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
          // MMP 합계/데모 행은 특정 캠페인·OS 에 귀속된 게 아니라 "이 탭 전체"의
          // 값이다 — 캠페인 멀티셀렉트로 일부만 골라놓은 상태(화이트리스트
          // 방식)에서 이 행이 선택 목록에 없다는 이유로 걸러지면, 실측 광고
          // 지표는 선택한 캠페인 기준으로 정상 표시되는데 MMP 퍼널 컬럼만
          // 전부 0으로 보이는 버그가 생긴다 — 항상 통과시킨다.
          if (v !== MMP_DEMO_DIM_LABEL) {
            if (isMultiSelect) {
              if (campaignFilters.length && !campaignFilters.includes(v)) return false
            } else if (excluded.has(v)) return false
          }
        }
        return true
      }),
    [rows, start, end, excluded, campaignFilters, isMultiSelect, dimension],
  )

  // "그룹명별 성과" 버튼 목록 전용 — 위 dimValues(캠페인 선택 드롭다운 후보
  // 목록)는 선택 가능한 전체 후보를 보여줘야 해서 일부러 rows(필터 전)
  // 기준이다. 그룹 버튼은 반대로 "지금 선택된 캠페인에 실제로 속한 그룹만"
  // 보여야 하므로 filtered(캠페인 필터 적용 후) 기준으로 따로 뽑는다 —
  // 안 그러면 캠페인을 2개만 골라도 그룹 버튼엔 나머지 캠페인까지 전부
  // 나오는 버그가 생긴다(MediaReport 의 creativeCampaigns 와 동일 패턴).
  const filteredDimValues = useMemo(
    () => (dimension ? [...new Set(filtered.map((r) => String(r[dimension.key])))].filter((v) => v !== MMP_DEMO_DIM_LABEL).sort() : []),
    [filtered, dimension],
  )

  const totals = useMemo(() => aggregateMetrics(filtered, effectiveMetricDefs), [filtered, effectiveMetricDefs])

  // 예산 페이싱용 "이번 달 지출" — 전역 기간 필터(start/end)와 무관하게
  // rows(필터 전 전체)에서 오늘이 속한 달력월만 직접 걸러 계산한다.
  const monthToDateSpend = useMemo(() => {
    if (!budget) return 0
    const now = new Date()
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
    return rows.filter((r) => r.date.startsWith(ym)).reduce((s, r) => s + (Number((r as Record<string, any>)[budget.spendKey]) || 0), 0)
  }, [rows, budget])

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
        // filtered 와 동일한 이유로 MMP 합계/데모 행은 캠페인 화이트리스트에서
        // 항상 예외로 둔다 (위 filtered 주석 참고).
        if (v !== MMP_DEMO_DIM_LABEL) {
          if (isMultiSelect) {
            if (campaignFilters.length && !campaignFilters.includes(v)) return false
          } else if (excluded.has(v)) return false
        }
      }
      return true
    })
    return aggregateMetrics(prevFiltered, effectiveMetricDefs)
  }, [rows, prevPeriod, excluded, campaignFilters, isMultiSelect, dimension, effectiveMetricDefs])

  // 일별 표는 MMP 열까지 포함(날짜 단위 합계는 의미가 있다). 이 컬럼들은
  // 차원별/일별 표에서 공용으로 쓰는데, 지출 계열(항상 첫 번째 raw 지표)
  // 컬럼만 _spike 플래그(아래 dailyList 참고)가 있으면 눈에 띄게 강조한다 —
  // 차원별 표의 행엔 _spike 가 없어 자연히 아무 효과가 없다.
  const spendLikeKey = metricDefs.find((m) => m.raw && (m.key === "cost" || m.key === "spend"))?.key ?? metricDefs[0]?.key
  const metricColumns: Column<Record<string, any>>[] = effectiveMetricDefs.map((m) => ({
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
  // 캠페인별/추가차원/일별 표 헤더에 "광고 지표"/"앱 지표(MMP)" 2단 그룹을
  // 보여준다 — mmpMerge 가 없는 탭은 애초에 metricColumns 가 광고 지표
  // 하나뿐이라 묶을 필요가 없다(undefined 면 SortableTable 이 기존처럼
  // 1단 헤더로 그린다).
  const metricColumnGroups = mmpMerge
    ? [
        { label: "광고 지표", span: metricDefs.length, tone: "primary" as const },
        { label: "앱 지표(MMP)", span: mmpMetricDefs.length, tone: "da" as const },
      ]
    : undefined

  // MMP 컬럼이 많은 탭(DA MMP=17개)은 핵심 10개만 기본으로 보여주고, 적은
  // 탭(CPI MMP=10개)은 애초에 펼칠 게 없어 토글 자체를 안 보여준다.
  const CORE_MMP_COLUMN_COUNT = 10
  const canCollapseMetrics = mmpMetricDefs.length > CORE_MMP_COLUMN_COUNT
  const visibleMmpCount = showAllMetrics || !canCollapseMetrics ? mmpMetricDefs.length : CORE_MMP_COLUMN_COUNT
  const visibleMetricColumns = canCollapseMetrics
    ? metricColumns.slice(0, metricDefs.length + visibleMmpCount)
    : metricColumns
  const visibleMetricColumnGroups = metricColumnGroups && canCollapseMetrics
    ? [metricColumnGroups[0], { ...metricColumnGroups[1], span: visibleMmpCount }]
    : metricColumnGroups
  const metricDepthToggle = canCollapseMetrics ? (
    <MetricDepthToggle
      coreCount={metricDefs.length + CORE_MMP_COLUMN_COUNT}
      totalCount={metricDefs.length + mmpMetricDefs.length}
      showAll={showAllMetrics}
      onChange={setShowAllMetrics}
    />
  ) : null

  // 이 탭의 현재 필터 범위에서 MMP(에어브릿지) 합계 — 차원/추가차원 표 모두
  // 이 값을 spend 비중으로 나눠서 쓴다(distributeMmpAcrossRows, MediaReport
  // 의 캠페인·소재별 표와 동일한 방식). 실제 귀속이 아니라 미리보기용 추정
  // 분배값이다.
  const mmpScopeTotals = useMemo(() => {
    if (!mmpMerge) return null
    const mmpRows = filtered.filter((r) => (dimension ? String(r[dimension.key]) === MMP_DEMO_DIM_LABEL : false))
    if (!mmpRows.length) return null
    return aggregateMetrics(mmpRows, mmpMetricDefs)
  }, [filtered, dimension, mmpMerge, mmpMetricDefs])

  const dimList = useMemo(() => {
    if (!dimension) return []
    const map = new Map<string, ReportRow[]>()
    filtered.forEach((r) => {
      const v = String(r[dimension.key])
      if (v === MMP_DEMO_DIM_LABEL) return
      if (!map.has(v)) map.set(v, [])
      map.get(v)!.push(r)
    })
    let list = Array.from(map.entries()).map(([v, rs]) => ({ [dimension.key]: v, ...aggregateMetrics(rs, metricDefs) }))
    if (mmpScopeTotals) {
      const dist = distributeMmpAcrossRows(
        list.map((r) => ({ key: String(r[dimension.key]), weight: Number((r as Record<string, any>).spend ?? (r as Record<string, any>).cost) || 0 })),
        mmpScopeTotals, mmpMetricDefs.map((m) => m.key), `${prefix}-${dimension.key}`,
      )
      list = list.map((r) => ({ ...r, ...dist[String(r[dimension.key])] }))
    }
    const sorted = sortList(list, dimSort)
    // "합계" 행은 정렬 기준과 무관하게 항상 맨 아래 고정한다 — totals 는
    // 이미 이 탭 전체(필터 적용 후) effectiveMetricDefs 기준으로 계산된
        // KPI 카드와 같은 값이라 그대로 재사용한다.
    if (!dimension || !sorted.length) return sorted
    return [...sorted, { [dimension.key]: "합계", ...totals, _isTotal: true }] as Record<string, any>[]
  }, [filtered, dimension, metricDefs, dimSort, mmpScopeTotals, mmpMetricDefs, prefix, totals])

  // "최적화 제안" 배너용 — dimList(차원별 집계, MMP 분배분 포함)에서 지출/
  // 전환 두 숫자만 뽑는다. dimension 이 없거나 optimization 설정이 없으면
  // 빈 배열 → OptimizationSuggestions 가 알아서 아무것도 안 그린다.
  const optimizationItems: OptimizationItem[] = useMemo(() => {
    if (!optimization || !dimension) return []
    const spendKey = optimization.spendKey ?? "cost"
    return dimList.filter((r) => !(r as Record<string, any>)._isTotal).map((r) => ({
      key: String(r[dimension.key]),
      label: String(r[dimension.key]),
      spend: Number((r as Record<string, any>)[spendKey]) || 0,
      conversions: Number((r as Record<string, any>)[optimization.conversionKey]) || 0,
    }))
  }, [dimList, dimension, optimization])

  const allDates = useMemo(() => [...new Set(filtered.map((r) => r.date))].sort(), [filtered])

  const dailyList = useMemo(() => {
    const list = allDates.map((d) => ({ date: d, ...aggregateMetrics(filtered.filter((r) => r.date === d), effectiveMetricDefs) }))
    // 전일 대비 급등락 하이라이트 — allDates 는 이미 날짜 오름차순이라 i-1 이
    // 바로 전날이다. 사용자가 표를 다른 기준으로 정렬해도(dailySort) 플래그
    // 자체는 날짜 순서 기준으로 미리 계산해둔 값이라 바뀌지 않는다.
    const flagged = spendLikeKey
      ? list.map((row, i) => {
          if (i === 0) return { ...row, _spike: false }
          const prev = Number((list[i - 1] as Record<string, any>)[spendLikeKey]) || 0
          const cur = Number((row as Record<string, any>)[spendLikeKey]) || 0
          const pct = prev > 0 ? (cur - prev) / prev : 0
          return { ...row, _spike: prev > 0 && Math.abs(pct) >= 0.5, _spikePct: pct, _spikePrev: prev }
        })
      : list
    const sorted = sortList(flagged, dailySort)
    if (!sorted.length) return sorted
    // "합계"/"일평균" 두 행을 정렬 기준과 무관하게 맨 아래 고정한다 — 캠페인별
    // 성과 표의 "합계" 행과 같은 관례.
    return [
      ...sorted,
      { date: "합계", ...totals, _isTotal: true },
      { date: "일평균", ...perDayAverage(totals, effectiveMetricDefs, allDates.length), _isAvg: true },
    ]
  }, [filtered, allDates, effectiveMetricDefs, dailySort, spendLikeKey, totals])

  // "그룹명별 성과"(이중축 막대 차트) — MediaReport(Meta/Taboola)와 동일한
  // 패턴을 dimension 이 있는 모든 탭(ASA/Criteo/Google Ads/VVC 의 "캠페인",
  // Appier/Inmobi/RTBH 의 "OS")에 재사용한다. Reward 계열(rCPA/rCPE/rCPY)
  // 은 dimension 이 "network"(제휴사 이름)라 목적 키워드 개념 자체가 안
  // 맞아 스킵한다.
  const showGroupChart = !!dimension && dimension.key !== "network"
  const isCpiMmp = mmpMetricDefs.some((m) => m.key === "installsApp")
  const hasPurchase = mmpMetricDefs.some((m) => m.key === "purchaseAmount")
  // "일별 성과" 차트의 오른쪽 축 — 탭 전체에 하나의 목적 키워드만 적용(날짜별
  // 추이라 그룹을 가리지 않는다). mmpMerge 가 없는 탭(VVC 등)은 MMP 퍼널
  // 지표 자체가 없으니 오른쪽 축을 영구히 0으로 비워두는 대신 항상 실측
  // 가능한 클릭수를 쓴다.
  const objectiveMetric = useMemo(
    () => (mmpMerge
      ? resolveObjectiveMetric("", { installKey: isCpiMmp ? "installsApp" : "install", hasPurchase })
      : { key: "clicks", label: "클릭수", fromClicks: true }),
    [isCpiMmp, hasPurchase, mmpMerge],
  )
  // "그룹명별 성과" 표 — 예전엔 그룹 하나를 고르면 그 그룹의 날짜별 추이를
  // 보여줬는데(일별 성과와 중복되는 느낌이라는 피드백), 이제 캠페인별 성과와
  // 같은 모양으로 그룹별(=이 dimension 의 각 값) 총 지출·목적 전환수를
  // 한 번에 모아 보여준다. 그룹마다 이름에 담긴 키워드(APPLY/INSTALL 등)가
  // 달라 목적 지표 자체가 바뀔 수 있어 metricLabel 컬럼으로 같이 보여준다.
  const groupTotalRows = useMemo(() => {
    if (!showGroupChart || !dimension) return []
    const totalSpendAll = filteredDimValues.reduce((sum, g) => {
      const groupRows = filtered.filter((r) => String(r[dimension.key]) === g)
      return sum + groupRows.reduce((s, r) => s + (chartSpendKey ? Number(r[chartSpendKey]) || 0 : Number(r.spend) || Number(r.cost) || 0), 0)
    }, 0)
    return filteredDimValues.map((g) => {
      const groupRows = filtered.filter((r) => String(r[dimension.key]) === g)
      const spend = groupRows.reduce((s, r) => s + (chartSpendKey ? Number(r[chartSpendKey]) || 0 : Number(r.spend) || Number(r.cost) || 0), 0)
      const metric = mmpMerge
        ? resolveObjectiveMetric(g, { installKey: isCpiMmp ? "installsApp" : "install", hasPurchase })
        : { key: "clicks", label: "클릭수", fromClicks: true }
      let right = 0
      if (metric.fromClicks) {
        right = groupRows.reduce((s, r) => s + (Number(r.clicks) || Number(r.click) || 0), 0)
      } else if (mmpScopeTotals && totalSpendAll > 0) {
        // MMP 퍼널은 그룹 단위 귀속이 안 돼(위 MMP_DEMO_DIM_LABEL 처리 참고)
        // 캠페인별 표(dimList)와 같은 방식 — 탭 전체 MMP 합계를 그룹의
        // 지출 비중만큼 나눠 추정치로 보여준다.
        right = Number(mmpScopeTotals[metric.key] ?? 0) * (spend / totalSpendAll)
      }
      return { group: g, spend, right, metricLabel: metric.label, costPerObjective: right > 0 ? spend / right : null }
    })
  }, [filtered, filteredDimValues, dimension, showGroupChart, isCpiMmp, hasPurchase, mmpMerge, mmpScopeTotals, chartSpendKey])

  const groupChartData = useMemo(() => groupTotalRows.map((r) => ({ date: r.group, spend: r.spend, right: r.right })), [groupTotalRows])

  const groupTableRows = useMemo(() => sortList(groupTotalRows, groupTableSort), [groupTotalRows, groupTableSort])

  // "일별 성과" 섹션의 차트 — 위 그룹칩 차트와 같은 이중축 막대 포맷(왼쪽=광고비,
  // 오른쪽=MMP 지표)으로 보이게, 특정 그룹에 묶지 않고 전체 합계로 뽑는다.
  const dailyChartData = useMemo(() => {
    return allDates.map((date) => {
      const dayRows = filtered.filter((r) => r.date === date)
      const spend = dayRows.reduce((s, r) => s + (chartSpendKey ? Number(r[chartSpendKey]) || 0 : Number(r.spend) || Number(r.cost) || 0), 0)
      let right = 0
      if (objectiveMetric.fromClicks) {
        right = dayRows.reduce((s, r) => s + (Number(r.clicks) || Number(r.click) || 0), 0)
      } else if (dimension) {
        right = dayRows
          .filter((r) => String(r[dimension.key]) === MMP_DEMO_DIM_LABEL)
          .reduce((s, r) => s + Number(r[objectiveMetric.key] ?? 0), 0)
      }
      return { date, spend, right }
    })
  }, [filtered, allDates, dimension, objectiveMetric, chartSpendKey])

  // "{dimension.label}별 성과" 섹션의 그래프 — 날짜가 아니라 캠페인/OS 등
  // dimList 의 각 행(이미 spend 비중으로 나눈 MMP 분배값 포함)을 그대로
  // 막대 하나씩으로 보여준다. 기본으로는 안 보이고(dimChartVisible) 버튼을
  // 눌러야 만들어진다 — 표가 많은 탭에서 그래프까지 항상 펼쳐두면 스크롤이
  // 너무 길어진다는 피드백.
  const dimChartData = useMemo(() => {
    if (!dimension) return []
    return dimList.filter((r) => !(r as Record<string, any>)._isTotal).map((r) => {
      const row = r as Record<string, any>
      const spend = chartSpendKey ? Number(row[chartSpendKey]) || 0 : Number(row.spend) || Number(row.cost) || 0
      const right = objectiveMetric.fromClicks
        ? Number(row.clicks) || Number(row.click) || 0
        : Number(row[objectiveMetric.key] ?? 0)
      return { date: String(row[dimension.key]), spend, right }
    })
  }, [dimList, dimension, objectiveMetric, chartSpendKey])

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
        let list = Array.from(map.entries()).map(([v, rs]) => ({ [ed.key]: v, ...aggregateMetrics(rs, metricDefs) }))
        if (mmpScopeTotals) {
          const dist = distributeMmpAcrossRows(
            list.map((r) => ({ key: String(r[ed.key]), weight: Number((r as Record<string, any>).spend ?? (r as Record<string, any>).cost) || 0 })),
            mmpScopeTotals, mmpMetricDefs.map((m) => m.key), `${prefix}-${ed.key}`,
          )
          list = list.map((r) => ({ ...r, ...dist[String(r[ed.key])] }))
        }
        return { dim: ed, list: sortList(list, sort), sort }
      })
      .filter((x) => x.list.length > 0) // 이 매체 데이터엔 해당 차원이 없으면 섹션 자체를 스킵
  }, [filtered, extraDimensions, metricDefs, extraSorts, mmpScopeTotals, mmpMetricDefs, prefix])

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
              ...(dimension ? [{ name: `${dimension.label}별 성과`, rows: toExportRows(dimList, dimension, effectiveMetricDefs) }] : []),
              ...extraDimLists.map(({ dim, list }) => ({ name: `${dim.label}별 성과`, rows: toExportRows(list, dim, effectiveMetricDefs) })),
              { name: "일별 성과", rows: toExportRows(dailyList, { key: "date", label: "날짜" }, effectiveMetricDefs) },
            ]}
          />
          {uploadSource && <ExcelUploadButton source={uploadSource} />}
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

      {dimension && (
        <CollapsibleSection
          title={`${dimension.label}별 성과`}
          hint={`선택한 기간·${dimension.label} 기준, 헤더 클릭으로 정렬`}
          headerExtra={(
            <div className="flex items-center gap-2">
              {metricDepthToggle}
              {dimChartVisible && <ChartKindPicker value={dimChartKind} onChange={setDimChartKind} />}
              <ChartToggleButton visible={dimChartVisible} onToggle={() => setDimChartVisible((v) => !v)} />
            </div>
          )}
        >
          {dimChartVisible && (
            <Card>
              <ChartByKind kind={dimChartKind} data={dimChartData} rightLabel={objectiveMetric.label} categorical />
            </Card>
          )}
          <Card className="px-0 py-2">
            <SortableTable
              columns={[{ key: dimension.key, label: dimension.label }, ...visibleMetricColumns]}
              columnGroups={visibleMetricColumnGroups}
              rows={dimList}
              sort={dimSort}
              onSort={toggleSort(dimSort, setDimSort)}
              rowKey={(r) => String(r[dimension.key])}
              rowClassName={totalsRowClassName}
            />
          </Card>
        </CollapsibleSection>
      )}

      {showGroupChart && filteredDimValues.length > 0 && (
        <CollapsibleSection
          title="그룹명별 성과"
          hint={`그룹명(${dimension!.label})에 포함된 목적 키워드(APPLY/TRAFFIC/INSTALL/CONVERSION)에 따라 그룹마다 목적 지표가 자동으로 바뀝니다 — 선택한 기간 전체 합계`}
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
                { key: "group", label: dimension!.label },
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

      {extraDimLists.map(({ dim, list, sort }) => (
        <CollapsibleSection key={dim.key} title={`${dim.label}별 성과`} hint={`선택한 기간·${dim.label} 기준, 헤더 클릭으로 정렬`}>
          <Card className="px-0 py-2">
            <SortableTable
              columns={[{ key: dim.key, label: dim.label }, ...metricColumns]}
              columnGroups={metricColumnGroups}
              rows={list}
              sort={sort}
              onSort={toggleSort(sort, (s) => setExtraSorts((prev) => ({ ...prev, [dim.key]: s })))}
              rowKey={(r) => String(r[dim.key])}
            />
          </Card>
        </CollapsibleSection>
      ))}

      <CollapsibleSection
        title="일별 성과"
        hint={dimension ? `선택한 기간·${dimension.label} 기준` : "선택한 기간 기준, 헤더 클릭으로 정렬"}
        headerExtra={(
          <div className="flex items-center gap-2">
            {metricDepthToggle}
            <ChartKindPicker value={dailyChartKind} onChange={setDailyChartKind} allowed={["bar-v", "line", "calendar"]} />
          </div>
        )}
      >
        <Card>
          <ChartByKind kind={dailyChartKind} data={dailyChartData} rightLabel={objectiveMetric.label} />
        </Card>
        <Card className="px-0 py-2">
          <SortableTable
            columns={[{ key: "date", label: "날짜", render: (row) => <DateCell date={String(row.date)} /> }, ...visibleMetricColumns]}
            columnGroups={visibleMetricColumnGroups}
            rows={dailyList}
            sort={dailySort}
            onSort={toggleSort(dailySort, setDailySort)}
            rowKey={(r) => String(r.date)}
            rowClassName={totalsRowClassName}
          />
        </Card>
      </CollapsibleSection>
    </section>
  )
}
