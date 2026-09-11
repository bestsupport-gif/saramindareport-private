import { createFileRoute } from "@tanstack/react-router"
import { MediaReport } from "#/components/MediaReport"
import { STANDARD_METRIC_DEFS } from "#/lib/report"

export const Route = createFileRoute("/meta-install")({
  component: () => (
    <MediaReport
      config={{
        prefix: "metaInstall",
        source: "meta",
        title: "Meta (Install)",
        logo: "/logos/meta.png",
        logoScale: 2 / 3,
        desc: "앱 설치(install) 캠페인 — 노출·클릭·CTR·CPC·지출",
        liveCampaignsKey: "install",
        defaultBucket: "install",
        metricDefs: STANDARD_METRIC_DEFS,
        // ⚠ meta-store.tsx 와 같은 가정 — 확인 못 했다.
        mmpMerge: { channel: "buzzscreen", objective: "install" },
      }}
    />
  ),
})
