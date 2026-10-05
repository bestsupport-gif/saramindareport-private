import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import { SimpleReport } from "#/components/SimpleReport"
import { Card, TopBar, type KpiCardSpec } from "#/components/ui"
import { fetchFxRates, type ReportRow } from "#/lib/api"
import { CPI_MMP_METRIC_DEFS, type MetricDef } from "#/lib/report"

// 기존 index.html setupCampaignReport('asa') 지표 그대로
const ASA_BASE_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "달러", color: "#322470", raw: true, decimals: 2 },
  { key: "installs", label: "설치", unit: "건", color: "#BB240A", raw: true },
  { key: "clicks", label: "탭(클릭)", unit: "건", color: "#0EA5B7", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#3E9A63", raw: true },
]

// Frankfurter API 호출 자체가 통째로 실패했고(네트워크 차단 등) "연동 설정"에
// 저장된 폴백 환율도 없을 때 쓰는 최후의 최후 — 백엔드 DEFAULT_ASA_FX_RATE 와
// 같은 값으로 맞춘다.
const DEFAULT_ASA_FX_RATE = 1400

// ASA 데이터가 있을 법한 범위를 넉넉히 잡아 한 번에 조회한다 — 날짜별 환율은
// 선택한 기간과 무관하게 "이 탭에 있는 모든 행"에 필요하므로, 전역 날짜
// 필터가 바뀔 때마다 다시 부를 필요가 없다(한 번 불러오면 백엔드가 디스크에
// 캐싱하므로 다음 방문은 거의 즉시 끝난다).
const FX_RANGE_START = "2025-01-01"

function AsaPage() {
  // 지출(USD) 원화 환산 — Frankfurter API(ECB 기준, 인증키 불필요)로 날짜별
  // USD→KRW 환율을 백엔드에서 조회해온다(캐싱·주말 보간·완전 실패 시 고정
  // 폴백은 백엔드 /api/fx-rates 가 전담). 날짜마다 환율이 달라서 집계 후
  // compute 로 곱하는 방식(이전 월-고정 환율 때의 방식)은 더 이상 못 쓴다 —
  // 캠페인별/일별 등 여러 행이 합쳐진 뒤에는 그 합계가 어느 날짜들로
  // 이루어졌는지 알 수 없어 "그 날짜들의 올바른 환율"을 거꾸로 알아낼 수
  // 없기 때문이다. 그래서 집계 전, 원본 행 하나하나에 그 행의 날짜 환율로
  // 이미 계산된 costKRW 를 raw 필드로 끼워 넣는다(SimpleReport 의
  // rowTransform) — 그러면 어느 단위로 합쳐도(KPI 합계/캠페인별/일별) 그냥
  // costKRW 끼리 더하기만 하면 된다.
  const [fx, setFx] = useState<{ rates: Record<string, number>; isFallback: boolean; fallbackRate: number } | null>(null)
  useEffect(() => {
    const end = new Date().toISOString().slice(0, 10)
    fetchFxRates(FX_RANGE_START, end)
      .then((r) => setFx({ rates: r.rates, isFallback: r.isFallback, fallbackRate: r.fallbackRate }))
      .catch(() => setFx({ rates: {}, isFallback: true, fallbackRate: DEFAULT_ASA_FX_RATE }))
  }, [])

  const metricDefs = useMemo(() => {
    const isFallback = !!fx?.isFallback
    // KRW 환산 열을 지출(USD) 바로 옆(2번째 컬럼)에 둔다 — 맨 끝에 붙이면
    // 설치/클릭/노출, 그리고 그 뒤에 이어지는 MMP 컬럼들에 가려 화면
    // 오른쪽으로 많이 스크롤해야 보여서, 실제로는 환산값이 있는데도
    // "전부 달러로만 보인다"고 오인하기 쉬웠다. raw: true — rowTransform 이
    // 이미 원본 행마다 계산해 둔 값이라, compute 처럼 집계 후 다시 계산하면
    // (서로 다른 날짜 환율이 섞인) 틀린 값이 나온다.
    return [
      ASA_BASE_METRIC_DEFS[0],
      {
        key: "costKRW",
        label: isFallback ? "지출(원화 환산·추정)" : "지출(원화 환산)",
        unit: "원", color: "#8B5CF6", raw: true,
      },
      ...ASA_BASE_METRIC_DEFS.slice(1),
    ]
  }, [fx])

  // 환율을 아직 못 불러온 상태에서 SimpleReport 를 먼저 마운트하면, 그 안의
  // 데이터 로딩 effect 는 마운트 시점 한 번만 돌기 때문에(라우트 설정은
  // 상수로 취급) rowTransform 이 빈 rates 를 영구히 들고 가 버린다. 그래서
  // 환율이 준비되기 전까지는 SimpleReport 자체를 그리지 않는다.
  if (!fx) {
    return (
      <section>
        <TopBar title="ASA (Apple Search Ads)" badge="CPI" desc="Apple Search Ads API 실시간 연동" logo="/logos/asa.png" />
        <Card>
          <div className="py-10 text-center text-[12.5px] text-ink-faint">환율 정보를 불러오는 중...</div>
        </Card>
      </section>
    )
  }

  const rowTransform = (r: ReportRow): ReportRow => {
    const rate = fx.rates[String(r.date)] ?? fx.fallbackRate
    return { ...r, costKRW: (Number(r.cost) || 0) * rate }
  }

  // 요약 카드 3개: 지출 합계 / 설치 합계 / 평균 CPI — 전부 원화 환산 기준으로
  // 치환한다(기존엔 달러 기준이었고 표에만 원화 환산 열이 있었는데, 카드/
  // 일별 광고비 차트도 원화로 보는 게 더 직관적이라는 요청에 따라 바꿨다).
  const kpiCards = (totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] => {
    const cpiKRW = totals.installs ? totals.costKRW / totals.installs : 0
    const prevCpiKRW = prevTotals?.installs ? prevTotals.costKRW / prevTotals.installs : null
    const cpe = totals.totalOpens ? totals.costKRW / totals.totalOpens : 0
    const prevCpe = prevTotals?.totalOpens ? prevTotals.costKRW / prevTotals.totalOpens : null
    return [
      { key: "costKRW", label: "지출 합계", value: totals.costKRW, unit: "원", prevValue: prevTotals?.costKRW },
      { key: "installs", label: "설치 합계", value: totals.installs, unit: "건", prevValue: prevTotals?.installs },
      { key: "cpiKRW", label: "평균 CPI", value: cpiKRW, unit: "원", prevValue: prevCpiKRW },
      { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
    ]
  }

  return (
    <SimpleReport
      config={{
        prefix: "asa",
        source: "asa",
        title: "ASA (Apple Search Ads)",
        badge: "CPI",
        logo: "/logos/asa.png",
        desc: "Apple Search Ads API 실시간 연동",
        metricDefs,
        rowTransform,
        kpiCards,
        chartSpendKey: "costKRW",
        optimization: { conversionKey: "installs", conversionLabel: "설치" },
        goal: { label: "CPI", unit: "원", currentValue: (t) => (t.installs ? t.costKRW / t.installs : 0) },
        budget: { spendKey: "costKRW" },
        notes: true,
        dimension: { key: "campaign", label: "캠페인" },
        dimensionUi: "multiselect",
        // ⚠ CPI_Raw_Fin 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다.
        mmpMerge: {
          map: [{ match: ["asa", "apple search ads"], as: "asa" }],
          source: "cpi-mmp",
          metricDefs: CPI_MMP_METRIC_DEFS,
        },
        // 그룹/키워드는 매체 자체 수집엔 없고 MMP 병합 데이터(cpi-mmp)에만
        // 있다 — 그 값이 있는 행이 없으면 섹션 자체가 자동으로 안 나온다.
        extraDimensions: [
          { key: "adGroup", label: "그룹" },
          { key: "term", label: "키워드" },
        ],
        emptyText: "※ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  )
}

export const Route = createFileRoute("/asa")({
  component: AsaPage,
})
