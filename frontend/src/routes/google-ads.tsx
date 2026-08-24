import { createFileRoute } from "@tanstack/react-router"
import { EmptyState, TopBar } from "#/components/ui"

export const Route = createFileRoute("/google-ads")({
  component: GoogleAdsPage,
})

function GoogleAdsPage() {
  return (
    <section>
      <TopBar title="Google Ads" badge="CPI" desc="Google Ads API 연동 예정" />
      <EmptyState
        icon="🔍"
        title="API 연동 대기 중"
        desc="Google Ads API(OAuth2 Refresh Token + Developer Token 필요)로 캠페인별 비용·노출·클릭·전환 데이터를 가져올 예정입니다. MMP(에어브릿지) 데이터는 이 탭 안에서 피벗으로 매칭해서 같이 보여드릴 예정입니다."
        badge="필요 정보: Developer Token · Client ID/Secret · Refresh Token · Customer ID"
      />
    </section>
  )
}
