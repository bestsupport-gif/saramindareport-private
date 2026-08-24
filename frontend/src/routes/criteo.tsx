import { createFileRoute } from "@tanstack/react-router"
import { EmptyState, TopBar } from "#/components/ui"

export const Route = createFileRoute("/criteo")({
  component: CriteoPage,
})

function CriteoPage() {
  return (
    <section>
      <TopBar title="Criteo" badge="DA" desc="사람인-DA Report RAW 시트의 Criteo 데이터 연동 예정" />
      <EmptyState
        icon="🎯"
        title="스프레드시트 연동 대기 중"
        desc='Criteo는 별도 API 자동화 스크립트가 없어서, 이미 값이 쌓여있는 "사람인-DA Report RAW" 시트의 Criteo 데이터를 읽어오는 방식으로 연동할 예정입니다.'
      />
    </section>
  )
}
