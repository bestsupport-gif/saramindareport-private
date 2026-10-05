import { useState } from "react"
import { Link, Outlet, createRootRoute } from "@tanstack/react-router"
import { Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react"
import { cn } from "#/lib/utils"
import { RefreshButton } from "#/components/RefreshButton"
import { OnboardingGuide } from "#/components/OnboardingGuide"
import { GlobalDateRangeProvider } from "#/lib/globalDateRange"

import "../styles.css"

export const Route = createRootRoute({
  component: RootComponent,
})

// 매체 아이콘은 뺐다(요청) — 사이드바는 그룹 라벨(회색 텍스트) + 점 불릿
// 목록으로만 구성한다.
const NAV: { group: string; groupTo?: string; items: { to: string; label: string }[] }[] = [
  {
    group: "현황",
    items: [{ to: "/", label: "Summary" }],
  },
  {
    group: "CPI",
    groupTo: "/cpi-total",
    items: [
      { to: "/asa", label: "ASA (Apple Search Ads)" },
      { to: "/google-ads", label: "Google Ads" },
    ],
  },
  {
    group: "DA",
    groupTo: "/da-total",
    items: [
      { to: "/meta-store", label: "Meta(사람인스토어)" },
      { to: "/meta-install", label: "Meta(Install)" },
      { to: "/criteo", label: "Criteo" },
      { to: "/appier", label: "Appier" },
      { to: "/inmobi", label: "Inmobi" },
      { to: "/rtbhouse", label: "RTBH" },
      { to: "/taboola", label: "Taboola" },
      { to: "/rcpa", label: "rCPA" },
      { to: "/rcpe", label: "rCPE" },
      { to: "/youtube-video", label: "rCPY" },
      { to: "/vvc", label: "VVC" },
    ],
  },
  {
    group: "데이터 관리",
    items: [{ to: "/settings", label: "연동 설정" }],
  },
]

function RootComponent() {
  const [collapsed, setCollapsed] = useState(false)
  const [dark, setDark] = useState(false)

  const toggleDark = () => {
    setDark((v) => {
      document.documentElement.classList.toggle("dark", !v)
      return !v
    })
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside
        className={cn(
          "shrink-0 border-b border-line bg-surface px-3.5 py-[22px] transition-[width] md:sticky md:top-0 md:h-screen md:overflow-y-auto md:border-b-0 md:border-r",
          collapsed ? "md:w-[74px] md:px-2.5" : "md:w-[236px]",
        )}
      >
        {/* 새 로고가 짙은 회색 글자라 다크모드 남색 배경(#141E33)에서 거의 안
            보인다 — 색은 그대로 두고 다크모드에서만 흰 배경 패널을 깔아
            대비를 만든다(라이트모드는 그대로 투명). */}
        <img
          src="/saramin-logo.png"
          alt="Saramin"
          className={cn(
            "mx-auto mb-3 mt-1 block h-[42px] w-auto rounded-lg dark:bg-white dark:px-2 dark:py-1.5",
            collapsed && "md:hidden",
          )}
        />
        <div className={cn("flex flex-col items-center gap-[7px] px-2.5 pb-[18px] text-center", collapsed && "md:hidden")}>
          <div className="text-[15px] font-extrabold leading-tight">
            DA·CPI·MMP
            <br />
            통합 대시보드
          </div>
        </div>
        <div className={cn("flex gap-1.5 px-2.5 pb-3", collapsed && "md:flex-col")}>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title="사이드바 접기"
            className="hidden h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line bg-surface font-sans text-[12px] font-semibold text-ink-sub hover:border-transparent hover:bg-primary-tint hover:text-primary-dark md:flex"
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <><PanelLeftClose size={15} /><span>접기</span></>}
          </button>
          <button
            type="button"
            onClick={toggleDark}
            title="다크모드 전환"
            className="flex h-[34px] flex-1 cursor-pointer items-center justify-center rounded-[10px] border border-line bg-surface font-sans text-[12px] hover:border-transparent hover:bg-primary-tint"
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
        <div className={cn("flex px-2.5 pb-3", collapsed && "md:hidden")}>
          <RefreshButton />
        </div>
        <nav className="flex flex-row gap-0.5 overflow-x-auto md:flex-col md:overflow-visible">
          {NAV.map((g) => (
            <div key={g.group} className="flex flex-row md:flex-col">
              {g.groupTo ? (
                <Link
                  to={g.groupTo}
                  className={cn("hidden px-3 pb-1.5 pt-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint hover:text-primary-dark md:block", collapsed && "md:hidden")}
                >
                  {g.group}
                </Link>
              ) : (
                <div className={cn("hidden px-3 pb-1.5 pt-3.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint md:block", collapsed && "md:hidden")}>
                  {g.group}
                </div>
              )}
              {g.items.map((it) => (
                <Link
                  key={it.to}
                  to={it.to}
                  className={cn(
                    "flex select-none items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-[14px] font-medium text-[#374151] transition-colors duration-150 hover:bg-bg hover:text-primary-dark",
                    // 접었을 때(74px)는 더 이상 아이콘이 없어 보여줄 게 없어지므로
                    // 라벨을 숨기는 대신 작게 줄여서 줄바꿈 허용 — 완전히 비는
                    // 버튼보다는 낫다.
                    collapsed && "md:px-1.5 md:text-center md:text-[10.5px] md:leading-tight",
                  )}
                  activeProps={{ className: "bg-primary-tint font-bold text-primary hover:bg-primary-tint hover:text-primary [&_.nav-dot]:bg-primary" }}
                  activeOptions={{ exact: it.to === "/" }}
                >
                  <span className={cn("nav-dot h-1.5 w-1.5 shrink-0 rounded-full bg-[#D1D5DB]", collapsed && "md:hidden")} aria-hidden />
                  <span className={cn(collapsed && "md:whitespace-normal")}>{it.label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className={cn("mt-[18px] hidden rounded-xl bg-bg p-3 text-[11px] leading-relaxed text-ink-faint md:block", collapsed && "md:hidden")}>
          본 대시보드는 사람인 CPI·DA 광고 리포트를 매체 API와 직접 연동하여 제작됩니다. 사람인 광고주 공유 전용입니다.
          <br />
          <span className="opacity-70">© 2026 Saramin · 무단 복제·재배포 금지</span>
        </div>
      </aside>

      {/* overflow-x-hidden: 안전망 — 어떤 카드/표/문구든 실수로 넓어지면 페이지 전체가
          가로로 스크롤되는 대신 여기서 잘린다("도표가 박스 밖을 침범하면 안 된다"). */}
      <main className="min-w-0 flex-1 overflow-x-hidden px-5 pb-[60px] pt-[26px] md:px-[34px]">
        <GlobalDateRangeProvider>
          <OnboardingGuide />
          <Outlet />
        </GlobalDateRangeProvider>
      </main>
    </div>
  )
}
