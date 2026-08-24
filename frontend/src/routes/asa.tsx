import { createFileRoute } from "@tanstack/react-router"
import { EmptyState, TopBar } from "#/components/ui"

export const Route = createFileRoute("/asa")({
  component: AsaPage,
})

function AsaPage() {
  return (
    <section>
      <TopBar title="ASA (Apple Search Ads)" badge="CPI" desc="Apple Search Ads API 연동 예정" />
      <EmptyState
        icon="🍎"
        title="API 연동 대기 중"
        desc="Apple Search Ads API(OAuth2, Client ID/Key 발급 필요)로 캠페인별 지출·노출·탭·전환 데이터를 가져올 예정입니다. MMP(에어브릿지) 데이터는 이 탭 안에서 피벗으로 매칭해서 같이 보여드릴 예정입니다."
        badge="필요 정보: ASA API 인증서 · Client ID · Org ID"
      />
    </section>
  )
}
