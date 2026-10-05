import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { SimpleReport } from "#/components/SimpleReport"
import type { KpiCardSpec } from "#/components/ui"
import { fetchYoutubeSubscribers } from "#/lib/api"
import { type MetricDef } from "#/lib/report"

// "유튜브 동영상 캠페인" 밑에 배치하는 VVC 탭 — Google Ads 탭(google-ads.tsx)의
// 완전한 복제본이다. 구조/로직은 그대로고 prefix/title/route 경로만 다르다
// (prefix 를 다르게 둔 이유는 저장된 필터(localStorage)가 Google Ads 탭과
// 서로 안 섞이게 하려는 것뿐 — 데이터 소스와 지표 정의는 동일하다).
const VVC_METRIC_DEFS: MetricDef[] = [
  { key: "cost", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "conversions", label: "전환", unit: "건", color: "#3E9A63", raw: true, decimals: 2 },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

function VvcPage() {
  // 요약 카드 3번째 — "사람인" 유튜브 채널(@ch_saramin) 실시간 구독자 수.
  // 행 데이터와 무관한 값이라(날짜/캠페인별로 안 바뀜) rowTransform 같은
  // 마운트 시점 고정이 필요 없다 — 그냥 가져와서 state 에 두면 다음 렌더부터
  // kpiCards 클로저가 최신값을 그대로 보여준다. 아직 못 가져온 동안엔 "—".
  const [subs, setSubs] = useState<{ count: number; isFallback: boolean } | null>(null)
  useEffect(() => {
    fetchYoutubeSubscribers()
      .then((r) => setSubs({ count: r.count, isFallback: r.isFallback }))
      .catch(() => setSubs({ count: 0, isFallback: true }))
  }, [])

  const kpiCards = (totals: Record<string, number>, prevTotals: Record<string, number> | null): KpiCardSpec[] => [
    { key: "cost", label: "지출 합계", value: totals.cost, unit: "원", prevValue: prevTotals?.cost },
    { key: "clicks", label: "클릭 합계", value: totals.clicks, unit: "건", prevValue: prevTotals?.clicks },
    {
      key: "youtubeSubs",
      label: "유튜브 구독자 수",
      value: subs?.count ?? 0,
      unit: "명",
      // 이 값은 실시간 외부 지표라 "직전 동기간" 개념 자체가 없다 — prevValue
      // 생략(undefined)하면 KpiCards 가 증감율 배지를 안 그린다.
    },
    // 이 탭은 mmpMerge 가 없어(Google Ads 전환 지표만 다룸) 다른 탭들의
    // "CPE"(지출÷앱 오픈수) 를 낼 MMP 데이터 자체가 없다 — 대신 이미 집계된
    // 노출 합계를 4번째 카드로 채운다.
    { key: "impressions", label: "노출 합계", value: totals.impressions, unit: "건", prevValue: prevTotals?.impressions },
  ]

  return (
    <SimpleReport
      config={{
        prefix: "vvc",
        source: "google-ads",
        title: "VVC",
        badge: "CPI",
        logo: "/logos/google-ads.webp",
        desc: "Google Ads API 실시간 연동 (사람인SA · 사람인_UAC 합계)",
        metricDefs: VVC_METRIC_DEFS,
        kpiCards,
        optimization: { conversionKey: "conversions", conversionLabel: "전환" },
        budget: { spendKey: "cost" },
        notes: true,
        dimension: { key: "campaign", label: "캠페인" },
        dimensionUi: "multiselect",
        emptyText: "※ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  )
}

export const Route = createFileRoute("/vvc")({
  component: VvcPage,
})
