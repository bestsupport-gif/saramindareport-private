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
      }}
    />
  ),
})
