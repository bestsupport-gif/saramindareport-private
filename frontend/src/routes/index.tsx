import { createFileRoute } from "@tanstack/react-router"
import { EmptyState, TopBar } from "#/components/ui"

export const Route = createFileRoute("/")({
  component: SummaryPage,
})

function SummaryPage() {
  return (
    <section>
      <TopBar title="Summary" desc="CPI · DA 매체별 광고 성과 개요 (연동 완료 후 표시됩니다)" />
      <EmptyState
        icon="📊"
        title="아직 연동된 데이터가 없습니다"
        desc="각 매체 탭에서 API 연동이 완료되면, 이 화면에 전체 매체 통합 KPI(지출·노출·클릭·전환)와 추이 차트가 표시됩니다."
      />
    </section>
  )
}
