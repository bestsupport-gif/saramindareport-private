import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import { COST_METRIC_DEFS } from "#/lib/report"

const YT_METRIC_DEFS = COST_METRIC_DEFS.map((m) => (m.key === "action" ? { ...m, label: "전환" } : m))

export const Route = createFileRoute("/youtube-video")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "ytVideo",
        source: "reward",
        title: "rCPY",
        logo: "/logos/youtube.png",
        logoScale: 2 / 3,
        desc: "버즈빌 CPY 캠페인 (사람인_CPY_ALL 계열)",
        metricDefs: YT_METRIC_DEFS,
        // 버즈빌 CPY(유튜브 동영상 구독형) 캠페인만 이 탭에서 다룸
        rowFilter: (r) => r.network === "Buzzvil_CPY",
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다 — 다르면
        // 실 매칭 전까지는 데모 값만 보인다(다른 DA 탭과 동일한 폴백).
        mmpMerge: { map: [{ match: ["buzzvil_cpy", "buzzvil"], as: "buzzvil_cpy" }] },
        statusPrefix: "버즈빌 CPY · ",
        emptyText: "※ 버즈빌 CPY 데이터가 아직 없습니다 (리워드매체 워크플로우 재실행 필요)",
      }}
    />
  ),
})
