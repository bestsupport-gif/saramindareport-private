import { createFileRoute } from "@tanstack/react-router"
import { MediaReport } from "#/components/MediaReport"
import { STANDARD_METRIC_DEFS } from "#/lib/report"

export const Route = createFileRoute("/meta-store")({
  component: () => (
    <MediaReport
      config={{
        prefix: "metaStore",
        source: "meta",
        title: "Meta (사람인스토어)",
        logo: "/logos/meta.png",
        logoScale: 2 / 3,
        desc: "사람인스토어 전환 캠페인 — 노출·클릭·CTR·CPC·지출",
        liveCampaignsKey: "store",
        defaultBucket: "store",
        metricDefs: STANDARD_METRIC_DEFS,
        // ⚠ MMP_DA 시트에서 Meta 의 Channel 값이 "meta"가 아니라 "buzzscreen"으로
        // 적재된다는 힌트가 있었다(요청 원문의 제외 규칙 설명 참고) — 확인 못 했다.
        // objective 로 스토어/Install 버킷을 가른다(정확한 문자열도 가정).
        mmpMerge: { channel: "buzzscreen", objective: "store" },
      }}
    />
  ),
})
