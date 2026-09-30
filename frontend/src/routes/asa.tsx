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

function AsaPage() {
  // 지출(USD) 원화 환산 — 날짜별로 API를 부르지 않고, "연동 설정"에서 마케터가
  // 직접 입력한 이번 달 고정 환율을 지출 합계에 곱한다. 값이 아직 없으면
  // costKRW 열 자체를 안 만든다(에러 없이 기존 USD-only 표시로 자연스럽게
  // 폴백). compute 로 두면 raw 필드(cost)가 먼저 합산된 뒤 계산되므로 KPI·
  // 캠페인별·일별 표 어느 단위에서도 그 단위의 지출 합계 × 환율이 된다.
  const [fxRate, setFxRate] = useState<number | null>(null)
  useEffect(() => {
    fetchSettings().then((s) => setFxRate(s.asaFxRate)).catch(() => {})
  }, [])
  const metricDefs = useMemo(() => {
    if (fxRate == null) return ASA_BASE_METRIC_DEFS
    return [
      ...ASA_BASE_METRIC_DEFS,
      {
        key: "costKRW", label: "지출(원화 환산)", unit: "원", color: "#8B5CF6",
        compute: (o: Record<string, number>) => (o.cost ?? 0) * fxRate,
      },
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
