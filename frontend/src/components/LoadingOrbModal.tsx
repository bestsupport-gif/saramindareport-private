// "지금 갱신" 진행 중 화면 정중앙에 띄우는 로딩 모달 — 순수 CSS 오브(orb)
// 애니메이션(styles.css 의 .orb-*, 외부 라이브러리 없음). RefreshButton 이
// 사이드바에서 모든 탭에 공통으로 쓰이므로, 여길 한 번 붙이면 갱신 버튼이
// 있는 모든 탭에 자동으로 적용된다(탭마다 따로 붙일 필요 없음).
export function LoadingOrbModal({ open, label = "데이터 갱신 중…" }: { open: boolean; label?: string }) {
  if (!open) return null
  return (
    // 처음엔 어두운 반투명 + backdrop-blur 로 배경을 톤다운시켰는데, 그 blur
    // 가 뒤 콘텐츠(표의 hover/sticky 셀 등 자체 배경색이 있는 요소)와 겹쳐
    // 색이 이상하게 반전/음영져 보이는 합성 버그가 있었다 — 배경은 원래 색
    // 그대로 두고 팝업 카드만 떠 있게, 오버레이 자체를 투명하게 바꿨다(뒤
    // 콘텐츠 클릭/스크롤은 계속 막되 색은 전혀 안 건드림).
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-transparent">
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-surface px-10 py-9 shadow-[0_24px_70px_rgba(15,26,51,.28)] dark:border-[#243352] dark:bg-[#141E33] dark:shadow-[0_24px_70px_rgba(0,0,0,.6)]">
        <div className="orb-wrap">
          <div className="orb-core" />
          <div className="orb-ring orb-ring-1" />
          <div className="orb-ring orb-ring-2" />
          <div className="orb-ring orb-ring-3" />
        </div>
        <div className="flex flex-col items-center gap-1">
          <div className="font-sans text-[13.5px] font-bold text-ink dark:text-[#E9EFFC]">{label}</div>
          <div className="font-sans text-[11px] tracking-wide text-ink-faint">working...</div>
        </div>
      </div>
    </div>
  )
}
