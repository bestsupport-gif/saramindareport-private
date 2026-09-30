// 카드/KPI/빈상태 등 화면 공통 조각
import { useState, type ReactNode } from "react"
import {
  BarChart3, Eye, MousePointerClick, TrendingDown, TrendingUp, Wallet, Download,
} from "lucide-react"
import { cn } from "#/lib/utils"
import { fmt, pctChange, type MetricDef } from "#/lib/report"

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-[20px] border border-line bg-surface px-5 py-[18px] shadow-[0_1px_2px_rgba(15,26,51,.04),0_8px_24px_rgba(15,26,51,.06)]",
        "dark:border-[#243352] dark:bg-[#141E33]",
        className,
      )}
    >
      {children}
    </div>
  )
}

// 증감율 배지 — "default"/"stat" 두 변형이 공유한다. change==null 은 비교
//불가(직전 동기간 값이 0/없음, 0으로 나누기 방지) 상태.
function ChangeBadge({ change, size = "sm" }: { change: number | null; size?: "sm" | "md" }) {
  const up = change != null && change > 0
  const down = change != null && change < 0
  const Icon = up ? TrendingUp : down ? TrendingDown : null
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full font-bold",
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-[12px]",
        change == null
          ? "bg-bg text-ink-faint dark:bg-[#1C2B4A]"
          : up
            ? "bg-[#E7F7EE] text-good dark:bg-[#12321F] dark:text-[#4ADE80]"
            : down
              ? "bg-[#FDECEC] text-bad dark:bg-[#3A1414] dark:text-[#F87171]"
              : "bg-bg text-ink-faint dark:bg-[#1C2B4A]",
      )}
      title="직전 동기간(선택한 기간과 같은 일수의 바로 이전 구간) 대비"
    >
      {Icon && <Icon size={size === "sm" ? 11 : 12} strokeWidth={2.75} />}
      {change == null ? "—" : `${Math.abs(change).toFixed(1)}%`}
    </span>
  )
}

// metric.key 로 어울리는 아이콘/파스텔 색을 고른다 — 매체마다 metricDefs 가
// 달라(spend vs cost, clicks vs click 등) 키 후보를 여럿 매칭한다. 못 찾으면
// 중립 회색 기본 아이콘으로 폴백.
const STAT_ICON_MAP: { keys: string[]; icon: typeof Wallet; iconCls: string; bgCls: string }[] = [
  { keys: ["spend", "cost"], icon: Wallet, iconCls: "text-[#7C5CFA] dark:text-[#C4B5FD]", bgCls: "bg-[#EDE7FB] dark:bg-[#2E2A4D]" },
  { keys: ["clicks", "click"], icon: MousePointerClick, iconCls: "text-[#E07A2C] dark:text-[#FDBA74]", bgCls: "bg-[#FFE8D1] dark:bg-[#3A2A1A]" },
  { keys: ["impressions", "impression"], icon: Eye, iconCls: "text-[#2F80D6] dark:text-[#93C5FD]", bgCls: "bg-[#DCEEFF] dark:bg-[#1A2E4D]" },
  { keys: ["installs", "install", "installsApp"], icon: Download, iconCls: "text-[#2E9E5B] dark:text-[#86EFAC]", bgCls: "bg-[#DCF6E3] dark:bg-[#173A26]" },
]
function statIconFor(key: string) {
  return STAT_ICON_MAP.find((e) => e.keys.includes(key)) ?? { icon: BarChart3, iconCls: "text-[#D6488B] dark:text-[#F9A8D4]", bgCls: "bg-[#FDE2ED] dark:bg-[#3A1F2C]" }
}

// prevTotals 를 주면(선택한 기간이 명시적일 때만, GlobalDateRangeControl 의
// "전체 기간" 상태에선 비교 기준이 없어 호출부가 null 을 준다) 카드마다
// "직전 동기간 대비" 증감율 배지를 같이 보여준다. variant="stat" 은 크림톤
// 배경 + 좌상단 파스텔 아이콘 사각형 + 하단 증감율 pill 로 된 디자인
// 개편본(Summary 페이지 참고 스크린샷 스펙) — 다른 탭은 기존 "default" 그대로.
export function KpiCards({
  metricDefs, totals, prevTotals, variant = "default",
}: {
  metricDefs: MetricDef[]
  totals: Record<string, number>
  prevTotals?: Record<string, number> | null
  variant?: "default" | "stat"
}) {
  const primary = metricDefs.filter((m) => m.raw).slice(0, 3)

  if (variant === "stat") {
    return (
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {primary.map((m) => {
          const change = prevTotals ? pctChange(totals[m.key], prevTotals[m.key]) : null
          const { icon: Icon, iconCls, bgCls } = statIconFor(m.key)
          return (
            <div
              key={m.key}
              className="rounded-[20px] bg-[#F5F1E8] px-[22px] py-5 shadow-[0_1px_2px_rgba(15,26,51,.03)] dark:bg-[#221D17]"
            >
              <div className={cn("flex h-11 w-11 items-center justify-center rounded-2xl", bgCls)}>
                <Icon size={22} strokeWidth={2.25} className={iconCls} />
              </div>
              <div className="mt-3.5 text-[26px] font-bold tracking-tight text-[#1F2430] dark:text-[#F3EEE3]">
                {fmt(totals[m.key])}
                <span className="ml-0.5 text-[13px] font-medium text-ink-faint">{m.unit || ""}</span>
              </div>
              <div className="mt-1 text-[12.5px] font-medium text-ink-sub dark:text-[#B8AE9C]">{m.label} 합계</div>
              {prevTotals && (
                <div className="mt-3">
                  <ChangeBadge change={change} size="md" />
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {primary.map((m) => {
        const change = prevTotals ? pctChange(totals[m.key], prevTotals[m.key]) : null
        return (
          <Card key={m.key} className="px-[22px] py-5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12.5px] font-medium text-ink-sub dark:text-[#9EACC9]">{m.label} 합계</div>
              {prevTotals && <ChangeBadge change={change} />}
            </div>
            <div className="mt-2.5 text-[26px] font-bold tracking-tight">
              {fmt(totals[m.key])}
              <span className="ml-0.5 text-[13px] font-medium text-ink-faint">{m.unit || ""}</span>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

export function SectionRow({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-2.5">
      <h3 className="m-0 text-[15px] font-bold">▶ {title}</h3>
      {hint && <span className="text-[11.5px] text-ink-faint">{hint}</span>}
    </div>
  )
}

// 섹션 제목의 "▶"가 예전엔 장식일 뿐이었다(클릭해도 안 접힘) — 실제로 접고
// 펼 수 있게 만든 버전. 한 탭에 채널별/일별/소재별/그룹별/키워드별 성과가
// 계속 늘어나면서 다 펼쳐두면 스크롤이 너무 길어져 꼭 필요해졌다.
export function CollapsibleSection({
  title, hint, defaultOpen = true, children,
}: {
  title: string
  hint?: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="mb-3 mt-6 flex w-full cursor-pointer flex-wrap items-center justify-between gap-2.5 border-0 bg-transparent p-0 text-left"
      >
        <h3 className="m-0 flex items-center gap-1.5 text-[15px] font-bold">
          <span className={cn("inline-block text-[12px] transition-transform", open && "rotate-90")}>▶</span>
          {title}
        </h3>
        {hint && <span className="text-[11.5px] text-ink-faint">{hint}</span>}
      </button>
      {open && <div className="flex flex-col gap-4">{children}</div>}
    </div>
  )
}

export function StatusPill({ ok, children }: { ok?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        // 좁은 화면에서 긴 상태 문구(예: "...·라이브 캠페인 N개 확인됨")가 화면 밖으로
        // 넘쳐 페이지 전체에 가로 스크롤을 만들던 문제 — 한 줄 강제를 풀고 최대 너비를
        // 줘서 필요하면 줄바꿈되게 한다.
        "inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold",
        ok ? "bg-[#E7F7EE] text-good dark:bg-[#12321F] dark:text-[#4ADE80]" : "bg-bg text-ink-faint dark:bg-[#1C2B4A]",
      )}
    >
      {children}
    </span>
  )
}

export function EmptyState({ icon, title, desc, badge }: { icon: string; title: string; desc: string; badge?: string }) {
  return (
    <Card>
      <div className="flex flex-col items-center justify-center px-6 py-14 text-center text-ink-faint">
        <div className="mb-3.5 text-[32px] opacity-50">{icon}</div>
        <div className="mb-1.5 text-[14px] font-extrabold text-ink-sub dark:text-[#9EACC9]">{title}</div>
        <div className="max-w-[420px] text-[12.5px] leading-relaxed">{desc}</div>
        {badge && (
          <div className="mt-3.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2.5 py-1 text-[11px] font-bold text-ink-sub dark:border-[#243352] dark:bg-[#1C2B4A] dark:text-[#9EACC9]">
              {badge}
            </span>
          </div>
        )}
      </div>
    </Card>
  )
}

export function TopBar({
  title, badge, right, logo, logoScale = 1,
}: {
  title: string
  badge?: "CPI" | "DA"
  /* 더 이상 화면에 표시하지 않는다(연동 방식 안내 문구 제거 요청) — 라우트 설정에
     남아 있어도 되지만, 여기서 렌더링만 안 한다. */
  desc: string
  right?: ReactNode
  /* 매체 브랜드 로고 이미지 경로. 있으면 제목 텍스트 대신 로고를 보여준다. */
  logo?: string
  /* 로고별 체감 크기 보정(기본 30px 기준 배율). 일부 로고(Criteo/Meta/YouTube)는
     같은 높이로 맞춰도 다른 로고보다 커 보인다는 피드백으로 추가. */
  logoScale?: number
}) {
  return (
    <div className="mb-[22px] flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5 text-[22px] font-bold tracking-tight">
          {logo ? (
            <img
              src={logo}
              alt={title}
              className="w-auto max-w-[160px] object-contain"
              style={{ height: 30 * logoScale }}
            />
          ) : (
            title
          )}
          {badge && (
            <span className="inline-flex items-center rounded-full bg-primary px-2.5 py-1 align-middle text-[11px] font-bold text-white">
              {badge}
            </span>
          )}
        </div>
      </div>
      {right}
    </div>
  )
}
