import { createFileRoute } from "@tanstack/react-router"
import { Facebook, Gamepad2, Gift, Monitor, Newspaper, Smartphone, Target } from "lucide-react"
import { GroupTotalReport, type GroupMediaSpec } from "#/components/GroupTotalReport"
import type { KpiCardSpec } from "#/components/ui"
import { COST_METRIC_DEFS, STANDARD_METRIC_DEFS } from "#/lib/report"

// reward 는 rowFilter 없이 전체(버즈빌 CPY 포함)를 그대로 합산한다 — Reward 탭과
// "유튜브 동영상 캠페인" 탭이 reward 소스를 network 로 나눠 보여주는 두 조각일 뿐이라,
// 전체를 한 번만 더하면 두 탭의 합과 같다(이중 집계 방지).
// 각 탭(criteo.tsx/appier.tsx 등)이 이미 쓰는 mmpMerge.map, Summary 의
// MEDIA_MMP_CONFIG 와 같은 값 — Taboola/Reward 는 다른 매체(criteo/appier/
// inmobi/rtbhouse)와 똑같이 실제 채널 매칭을 확인 못 한 추정값이다(다르면
// 데모만 보인다). 예전엔 "확인 못 했다"는 이유로 아예 안 붙여서 이 두 매체만
// MMP 열이 "—"로 비어 보였는데, 확인 못 한 건 다른 매체도 마찬가지라 일관성
// 있게 같이 붙인다 — Reward 는 rCPA/rCPE/rCPY 세 네트워크를 합친 소스라
// 셋 다 후보로 넣는다.
const DA_MEDIA: GroupMediaSpec[] = [
  { source: "meta", label: "Meta", icon: Facebook, metricDefs: STANDARD_METRIC_DEFS, mmp: { source: "da-mmp", match: ["buzzscreen"], installKey: "install" } },
  { source: "taboola", label: "Taboola", icon: Newspaper, metricDefs: STANDARD_METRIC_DEFS, mmp: { source: "da-mmp", match: ["taboola"], installKey: "install" } },
  { source: "rtbhouse", label: "RTBH", icon: Monitor, metricDefs: COST_METRIC_DEFS, mmp: { source: "da-mmp", match: ["rtbhouse"], installKey: "install" } },
  {
    source: "reward", label: "Reward(유튜브 포함)", icon: Gift, metricDefs: COST_METRIC_DEFS,
    mmp: { source: "da-mmp", match: ["buzzvil_cpy", "buzzvil_cpa", "buzzvil_cpe", "buzzvil", "reward"], installKey: "install" },
  },
  { source: "criteo", label: "Criteo", icon: Target, metricDefs: COST_METRIC_DEFS, mmp: { source: "da-mmp", match: ["criteo"], installKey: "install" } },
  { source: "appier", label: "Appier", icon: Gamepad2, metricDefs: COST_METRIC_DEFS, mmp: { source: "da-mmp", match: ["appier"], installKey: "install" } },
  { source: "inmobi", label: "Inmobi", icon: Smartphone, metricDefs: COST_METRIC_DEFS, mmp: { source: "da-mmp", match: ["inmobi"], installKey: "install" } },
]

// 상단 KPI 카드 3개: 지출 합계 / 설치수 합계 / 입사지원 합계 — 클릭/노출
// 합계 카드는 안 보여준다(표에는 그대로 남아 있다).
const kpiCards = (totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] => {
  const cpe = totals.totalOpens ? totals.spend / totals.totalOpens : 0
  const prevCpe = prevTotals?.totalOpens ? prevTotals.spend / prevTotals.totalOpens : null
  return [
    { key: "spend", label: "지출 합계", value: totals.spend, unit: "원", prevValue: prevTotals?.spend },
    { key: "install", label: "설치수 합계", value: totals.install, unit: "건", prevValue: prevTotals?.install },
    { key: "applyCompleted", label: "입사지원 합계", value: totals.applyCompleted, unit: "건", prevValue: prevTotals?.applyCompleted },
    { key: "cpe", label: "CPE", value: cpe, unit: "원", prevValue: prevCpe },
  ]
}

export const Route = createFileRoute("/da-total")({
  component: () => (
    <GroupTotalReport
      config={{
        title: "DA 합계",
        badge: "DA",
        media: DA_MEDIA,
        // 전부 원화라 지출을 하나로 합산해도 된다.
        blendSpend: true,
        kpiCards,
      }}
    />
  ),
})
