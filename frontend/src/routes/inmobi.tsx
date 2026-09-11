import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { COST_METRIC_DEFS } from "#/lib/report"

const INMOBI_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

export const Route = createFileRoute("/inmobi")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "inmobi",
        source: "inmobi",
        title: "Inmobi",
        badge: "DA",
        logo: "/logos/inmobi.png",
        desc: "구글시트(매일 아침 자동 누적) 연동 — OS별 성과",
        metricDefs: INMOBI_METRIC_DEFS,
        dimension: { key: "os", label: "OS" },
        dimensionUi: "multiselect",
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
