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
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "inmobi"인지 확인 못 했다 — 다르면
        // 이 값만 고치면 된다.
        mmpMerge: { map: [{ match: ["inmobi"], as: "inmobi" }] },
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
