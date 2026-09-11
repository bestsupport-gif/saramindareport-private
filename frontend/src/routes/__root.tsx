import { useState } from "react"
import { Link, Outlet, createRootRoute } from "@tanstack/react-router"
import { cn } from "#/lib/utils"
import { RefreshButton } from "#/components/RefreshButton"
import { GlobalDateRangeProvider } from "#/lib/globalDateRange"

import "../styles.css"

export const Route = createRootRoute({
  component: RootComponent,
})

const NAV: { group: string; groupBadge?: "CPI" | "DA"; groupTo?: string; items: { to: string; icon: string; label: string }[] }[] = [
  {
    group: "현황",
    items: [{ to: "/", icon: "▤", label: "Summary" }],
  },
  {
    group: "CPI",
    groupBadge: "CPI",
    groupTo: "/cpi-total",
    items: [
      { to: "/asa", icon: "🍎", label: "ASA (Apple Search Ads)" },
      { to: "/google-ads", icon: "🔍", label: "Google Ads" },
      { to: "/cpi-integrated", icon: "📊", label: "CPI 통합" },
    ],
  },
  {
    group: "DA",
    groupBadge: "DA",
    groupTo: "/da-total",
    items: [
      { to: "/meta-store", icon: "📘", label: "Meta(사람인스토어)" },
      { to: "/meta-install", icon: "📘", label: "Meta(Install)" },
      { to: "/criteo", icon: "🎯", label: "Criteo" },
      { to: "/appier", icon: "🎮", label: "Appier" },
      { to: "/inmobi", icon: "📲", label: "Inmobi" },
      { to: "/rtbhouse", icon: "🖥️", label: "RTBH" },
      { to: "/taboola", icon: "📰", label: "Taboola" },
      { to: "/rcpa", icon: "💰", label: "rCPA" },
      { to: "/rcpe", icon: "🎁", label: "rCPE" },
      { to: "/youtube-video", icon: "📺", label: "유튜브 동영상 캠페인" },
      { to: "/vvc", icon: "🔍", label: "VVC" },
    ],
  },
  {
    group: "데이터 관리",
    items: [{ to: "/settings", icon: "⚙", label: "연동 설정" }],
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
          "dark:border-[#243352] dark:bg-[#141E33]",
          collapsed ? "md:w-[74px] md:px-2.5" : "md:w-[236px]",
        )}
      >
        <img
          src="/saramin-logo.png"
          alt="Saramin"
          className={cn("mx-auto mb-3 mt-1 block h-[42px] w-auto", collapsed && "md:hidden")}
        />
        <div className={cn("flex flex-col items-start gap-[7px] px-2.5 pb-[18px]", collapsed && "md:hidden")}>
          <div className="text-[16px] font-extrabold leading-tight">DA·CPI 통합 대시보드</div>
          <div className="text-[11px] text-ink-faint">매체별 광고 성과 리포트</div>
        </div>
        <div className={cn("flex gap-1.5 px-2.5 pb-3", collapsed && "md:flex-col")}>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title="사이드바 접기"
            className="hidden h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line bg-surface font-sans text-[12px] font-semibold text-ink-sub hover:border-transparent hover:bg-primary-tint hover:text-primary-dark md:flex dark:border-[#243352] dark:bg-[#141E33] dark:text-[#9EACC9]"
          >
            ⇤{!collapsed && <span>접기</span>}
          </button>
          <button
            type="button"
            onClick={toggleDark}
            title="다크모드 전환"
            className="flex h-[34px] flex-1 cursor-pointer items-center justify-center rounded-[10px] border border-line bg-surface font-sans text-[12px] hover:border-transparent hover:bg-primary-tint dark:border-[#243352] dark:bg-[#141E33]"
          >
            {dark ? "☀️" : "🌙"}
          </button>
        </div>
        <div className={cn("flex px-2.5 pb-3", collapsed && "md:hidden")}>
          <RefreshButton />
        </div>
        <nav className="flex flex-row gap-0.5 overflow-x-auto md:flex-col md:overflow-visible">
          {NAV.map((g) => (
            <div key={g.group} className="flex flex-row md:flex-col">
              {g.groupBadge ? (
                g.groupTo ? (
                  <Link
                    to={g.groupTo}
                    className={cn("mx-2 mb-2 mt-4 hidden h-[34px] items-center rounded-[10px] bg-primary px-3.5 text-[12px] font-bold text-white hover:brightness-110 md:flex", collapsed && "md:hidden")}
                    activeProps={{ className: "ring-2 ring-white/60" }}
                  >
                    {g.group}
                  </Link>
                ) : (
                  <div className={cn("mx-2 mb-2 mt-4 hidden h-[34px] items-center rounded-[10px] bg-primary px-3.5 text-[12px] font-bold text-white md:flex", collapsed && "md:hidden")}>
                    {g.group}
                  </div>
                )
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
                    "flex select-none items-center gap-2.5 whitespace-nowrap rounded-[10px] px-3 py-2.5 text-[13.5px] font-medium text-[#B4BDCC] hover:text-primary-dark",
                    collapsed && "md:justify-center md:px-0 md:py-3",
                  )}
                  activeProps={{ className: "font-bold text-primary" }}
                  activeOptions={{ exact: it.to === "/" }}
                >
                  <span className="flex w-[17px] shrink-0 items-center justify-center text-[14px]">{it.icon}</span>
                  <span className={cn(collapsed && "md:hidden")}>{it.label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className={cn("mt-[18px] hidden rounded-xl bg-bg p-3 text-[11px] leading-relaxed text-ink-faint md:block dark:bg-[#0C1424]", collapsed && "md:hidden")}>
          본 대시보드는 사람인 CPI·DA 광고 리포트를 매체 API와 직접 연동하여 제작됩니다. 사람인 광고주 공유 전용입니다.
          <br />
          <span className="opacity-70">© 2026 Saramin · 무단 복제·재배포 금지</span>
        </div>
      </aside>

      {/* overflow-x-hidden: 안전망 — 어떤 카드/표/문구든 실수로 넓어지면 페이지 전체가
          가로로 스크롤되는 대신 여기서 잘린다("도표가 박스 밖을 침범하면 안 된다"). */}
      <main className="min-w-0 flex-1 overflow-x-hidden px-5 pb-[60px] pt-[26px] md:px-[34px]">
        <GlobalDateRangeProvider>
          <Outlet />
        </GlobalDateRangeProvider>
      </main>
    </div>
  )
}
