import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import { SimpleReport } from "#/components/SimpleReport"
import { fetchSettings } from "#/lib/api"
import { CPI_MMP_METRIC_DEFS, type MetricDef } from "#/lib/report"

// 기존 index.html setupCampaignReport('asa') 지표 그대로
const ASA_BASE_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "달러", color: "#322470", raw: true, decimals: 2 },
  { key: "installs", label: "설치", unit: "건", color: "#BB240A", raw: true },
  { key: "clicks", label: "탭(클릭)", unit: "건", color: "#0EA5B7", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#3E9A63", raw: true },
]

// "연동 설정" 페이지에서 아무도 이번 달 환율을 아직 입력하지 않았을 때 쓰는
// 폴백 추정치 — 예전엔 이 경우 원화 환산 열 자체를 안 만들어서 화면이
// "USD 금액만" 보이는 상태로 무기한 방치됐다(설정 페이지를 들어가 직접
// 입력하기 전까진 자동으로 안 고쳐짐). "최후 수단으로라도 반드시 원화로
// 환산해서 보여달라"는 요청에 따라, 설정값이 없을 때도 이 추정 환율로
// 일단 계산해서 보여주고(라벨에 "추정" 표시), 실제 환율을 입력하는 순간
// 그 값으로 자동 교체되게 한다.
const DEFAULT_ASA_FX_RATE = 1400

function AsaPage() {
  // 지출(USD) 원화 환산 — 날짜별로 API를 부르지 않고, "연동 설정"에서 마케터가
  // 직접 입력한 이번 달 고정 환율을 지출 합계에 곱한다. 설정값이 없으면 위
  // DEFAULT_ASA_FX_RATE 폴백을 쓴다(라벨로 "추정"임을 밝힘) — compute 로
  // 두면 raw 필드(cost)가 먼저 합산된 뒤 계산되므로 KPI·캠페인별·일별 표
  // 어느 단위에서도 그 단위의 지출 합계 × 환율이 된다.
  const [fxRate, setFxRate] = useState<number | null>(null)
  useEffect(() => {
    fetchSettings().then((s) => setFxRate(s.asaFxRate)).catch(() => {})
  }, [])
  const metricDefs = useMemo(() => {
    const isFallback = fxRate == null
    const rate = fxRate ?? DEFAULT_ASA_FX_RATE
    // KRW 환산 열을 지출(USD) 바로 옆(2번째 컬럼)에 둔다 — 맨 끝에 붙이면
    // 설치/클릭/노출, 그리고 그 뒤에 이어지는 MMP 컬럼들에 가려 화면
    // 오른쪽으로 많이 스크롤해야 보여서, 실제로는 환산값이 있는데도
    // "전부 달러로만 보인다"고 오인하기 쉬웠다.
    return [
      ASA_BASE_METRIC_DEFS[0],
      {
        key: "costKRW",
        label: isFallback ? "지출(원화 환산·추정)" : "지출(원화 환산)",
        unit: "원", color: "#8B5CF6",
        compute: (o: Record<string, number>) => (o.cost ?? 0) * rate,
      },
      ...ASA_BASE_METRIC_DEFS.slice(1),
    ]
  }, [fxRate])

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
