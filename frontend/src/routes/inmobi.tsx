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
        desc: "매체 리포트 엑셀 업로드 — OS별 성과",
        metricDefs: INMOBI_METRIC_DEFS,
        dimension: { key: "os", label: "OS" },
        dimensionUi: "multiselect",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "inmobi"인지 확인 못 했다 — 다르면
        // 이 값만 고치면 된다.
        mmpMerge: { map: [{ match: ["inmobi"], as: "inmobi" }] },
        // 구글시트 연동(연월별 RAW 탭)을 계속 시도했지만 문제가 반복돼 엑셀
        // 업로드로 대체했다 — 아래 버튼으로 올리면 그 즉시 반영되고, PVC 에
        // 저장돼 새로고침해도 유지된다.
        uploadSource: "inmobi",
        emptyText: "※ 아직 업로드된 데이터가 없습니다 — 위 \"엑셀 업로드\" 버튼으로 리포트를 올려주세요",
      }}
    />
  ),
})
