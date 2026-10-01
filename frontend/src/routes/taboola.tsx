import { createFileRoute } from "@tanstack/react-router"
import { MediaReport } from "#/components/MediaReport"
import { STANDARD_METRIC_DEFS } from "#/lib/report"

export const Route = createFileRoute("/taboola")({
  component: () => (
    <MediaReport
      config={{
        prefix: "taboola",
        source: "taboola",
        title: "Taboola",
        logo: "/logos/taboola.png",
        desc: "Taboola Backstage API 실시간 연동 — 노출·클릭·CTR·CPC·지출",
        liveCampaignsKey: null,
        defaultBucket: null,
        metricDefs: STANDARD_METRIC_DEFS,
        // ⚠ MMP_DA 시트의 Channel 값이 실제로 "taboola"인지 확인 못 했다 — 다르면
        // 실 매칭 전까지는 데모 값만 보인다(다른 DA 탭과 동일한 폴백).
        mmpMerge: { channel: "taboola" },
      }}
    />
  ),
})
