// "지금 갱신" 진행 중 화면 정중앙에 띄우는 로딩 모달 — 순수 CSS 오브(orb)
// 애니메이션(styles.css 의 .orb-*, 외부 라이브러리 없음). RefreshButton 이
// 사이드바에서 모든 탭에 공통으로 쓰이므로, 여길 한 번 붙이면 갱신 버튼이
// 있는 모든 탭에 자동으로 적용된다(탭마다 따로 붙일 필요 없음).
export function LoadingOrbModal({ open, label = "데이터 갱신 중…" }: { open: boolean; label?: string }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
      <div className="flex flex-col items-center gap-4 rounded-2xl bg-surface px-10 py-9 shadow-[0_24px_60px_rgba(0,0,0,.35)] dark:bg-[#141E33]">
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
