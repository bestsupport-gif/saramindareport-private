import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { COST_METRIC_DEFS } from "#/lib/report"

const RTBH_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

export const Route = createFileRoute("/rtbhouse")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "rtbh",
        source: "rtbhouse",
        title: "RTBH",
        logo: "/logos/rtbhouse.png",
        desc: "RTB House API 실시간 연동 — AOS/iOS 서브캠페인별 성과",
        metricDefs: RTBH_METRIC_DEFS,
        dimension: { key: "os", label: "OS" },
        dimensionUi: "multiselect",
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 워크플로우 실행 필요)",
      }}
    />
  ),
})
