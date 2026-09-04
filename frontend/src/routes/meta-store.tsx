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
      }}
    />
  ),
})
