import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { COST_METRIC_DEFS } from "#/lib/report"

const APPIER_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

export const Route = createFileRoute("/appier")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "appier",
        source: "appier",
        title: "Appier",
        badge: "DA",
        logo: "/logos/appier.png",
        desc: "Gmail 리포트(Apps Script 자동 누적) 구글시트 연동 — signup_AOS/iOS·install_iOS 별 성과",
        metricDefs: APPIER_METRIC_DEFS,
        dimension: { key: "os", label: "OS" },
        dimensionUi: "multiselect",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "appier"인지 확인 못 했다 — 다르면
        // 이 값만 고치면 된다.
        mmpMerge: { map: [{ match: ["appier"], as: "appier" }] },
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
