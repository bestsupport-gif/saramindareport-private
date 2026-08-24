import { createFileRoute } from "@tanstack/react-router"
import { EmptyState, TopBar } from "#/components/ui"

export const Route = createFileRoute("/inmobi")({
  component: InmobiPage,
})

function InmobiPage() {
  return (
    <section>
      <TopBar title="Inmobi" badge="DA" desc="Inmobi 채널 데이터 연동 예정" />
      <EmptyState
        icon="📲"
        title="연동 정보 확인 필요"
        desc="Inmobi는 MMP_DA 매칭 테이블에서 특별 처리되는 채널로 확인됐어요(term 값 기준 검증 로직 있음). Inmobi 자체 API로 직접 붙일지, MMP_DA 데이터에서 channel=inmobi로 필터링해서 보여줄지 확인이 필요합니다."
        badge="확인 필요: Inmobi 전용 API 계정 여부"
      />
    </section>
  )
}
