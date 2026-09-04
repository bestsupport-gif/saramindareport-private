import { useState } from "react"
import { Link, Outlet, createRootRoute } from "@tanstack/react-router"
import { cn } from "#/lib/utils"
import { RefreshButton } from "#/components/RefreshButton"
import { DateRange } from "#/components/filters"
import { GlobalDateRangeProvider, useGlobalDateRange } from "#/lib/globalDateRange"

import "../styles.css"

export const Route = createRootRoute({
  component: RootComponent,
})

const NAV: { group: string; groupBadge?: "CPI" | "DA"; items: { to: string; icon: string; label: string }[] }[] = [
  {
    group: "현황",
    items: [{ to: "/", icon: "▤", label: "Summary" }],
  },
  {
    group: "CPI",
    groupBadge: "CPI",
    items: [
      { to: "/asa", icon: "🍎", label: "ASA (Apple Search Ads)" },
      { to: "/google-ads", icon: "🔍", label: "Google Ads" },
    ],
  },
  {
    group: "DA",
    groupBadge: "DA",
    items: [
      { to: "/meta-store", icon: "📘", label: "Meta(사람인스토어)" },
      { to: "/meta-install", icon: "📘", label: "Meta(Install)" },
      { to: "/criteo", icon: "🎯", label: "Criteo" },
      { to: "/appier", icon: "🎮", label: "Appier" },
      { to: "/inmobi", icon: "📲", label: "Inmobi" },
      { to: "/rtbhouse", icon: "🖥️", label: "RTBH" },
      { to: "/taboola", icon: "📰", label: "Taboola" },
      { to: "/reward", icon: "🎁", label: "Reward" },
      { to: "/youtube-video", icon: "📺", label: "유튜브 동영상 캠페인" },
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
          <div className="text-[16px] font-extrabold leading-tight">사람인 DA·CPI 리포트</div>
          <div className="text-[11px] text-ink-faint">매체별 광고 성과 통합 대시보드</div>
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
                <div className={cn("mx-2 mb-2 mt-4 hidden h-[34px] items-center rounded-[10px] bg-primary px-3.5 text-[12px] font-bold text-white md:flex", collapsed && "md:hidden")}>
                  {g.group}
                </div>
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

      <main className="min-w-0 flex-1 px-5 pb-[60px] pt-[26px] md:px-[34px]">
        <GlobalDateRangeProvider>
          <GlobalDateBar />
          <Outlet />
        </GlobalDateRangeProvider>
      </main>
    </div>
  )
}

// 화면 우상단에 고정된 전역 기간 선택 — 여기서 한 번 설정하면 탭을 옮겨도
// 그대로 유지된다(예전엔 탭마다 따로 골라야 했다).
function GlobalDateBar() {
  const { start, end, setRange } = useGlobalDateRange()
  return (
    <div className="mb-4 flex justify-end">
      <div className="flex items-center gap-2.5 rounded-[14px] border border-line bg-surface px-3.5 py-2 shadow-[0_1px_2px_rgba(15,26,51,.04),0_8px_24px_rgba(15,26,51,.06)] dark:border-[#243352] dark:bg-[#141E33]">
        <span className="text-[11.5px] font-extrabold uppercase tracking-wide text-ink-faint">기간</span>
        <DateRange start={start} end={end} onChange={setRange} />
        {(start || end) && (
          <button
            type="button"
            onClick={() => setRange(null, null)}
            title="전체 기간으로"
            className="cursor-pointer rounded-md px-1.5 py-1 text-[11px] font-bold text-ink-faint hover:bg-bg hover:text-ink-sub dark:hover:bg-[#0C1424]"
          >
            ✕ 전체
          </button>
        )}
      </div>
    </div>
  )
}
