import { createFileRoute } from "@tanstack/react-router"
import { EmptyState, TopBar } from "#/components/ui"

export const Route = createFileRoute("/appier")({
  component: AppierPage,
})

function AppierPage() {
  return (
    <section>
      <TopBar title="Appier" badge="DA" desc="Appier API 연동 예정 (OAuth2 PKCE + 이메일 MFA 인증)" />
      <EmptyState
        icon="🎮"
        title="API 연동 대기 중"
        desc="이미 주신 Appier 로그인/리포트 로직(app_engagement, aibid)을 그대로 재사용할 예정입니다. 로그인 시 이메일 MFA 인증 단계가 있어서, 최초 1회는 수동 인증이 필요할 수 있습니다."
        badge="필요 정보: APPIER_ID · APPIER_PW (또는 세션 토큰)"
      />
    </section>
  )
}
