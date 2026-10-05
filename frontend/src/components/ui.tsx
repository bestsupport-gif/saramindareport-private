// 카드/KPI/빈상태 등 화면 공통 조각
import { useState, type ReactNode } from "react"
import {
  BarChart3, ChevronRight, Eye, MousePointerClick, TrendingDown, TrendingUp, Wallet, Download,
} from "lucide-react"
import { cn } from "#/lib/utils"
import { fmt, pctChange, type MetricDef } from "#/lib/report"

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        // 디자인 개편 — 기본 상태엔 그림자를 아예 없애고(카드가 너무 떠
        // 보인다는 방향), hover 에만 살짝 들리는 그림자를 준다. 평소엔
        // 보더(--color-line)만으로 카드 경계를 표현.
        "rounded-2xl border border-line bg-surface px-5 py-[18px] transition-shadow duration-200 hover:shadow-[0_10px_28px_rgba(19,25,39,.08)]",
        className,
      )}
    >
      {children}
    </div>
  )
}

// 증감율 배지 — "default"/"stat" 두 변형이 공유한다. 예전엔 비교가 안 되는
// 경우(직전 동기간 값이 0 이거나 아예 없음)를 전부 뭉뚱그려 "—" 로만 보여줘서
// "0이었는데 왜 안 보여주지" 피드백이 있었다. 이제 세 경우를 구분한다:
// (1) prevValue 자체가 없음(null/undefined, 비교 기준 없음) → 배지를 아예
//     안 그린다, (2) 직전 0 → 지금 값 있음("신규"로 표시, 전부 새로 생긴 값),
// (3) 직전도 지금도 0(진짜 변화 없음) → 중립 "0%". 색상은 국내 증권 시세
// 관례(상승=빨강, 하락=파랑)를 따른다 — 서구권의 초록/빨강과 반대라 헷갈리기
// 쉬워, 배지에 "직전 동기간 대비" 라벨을 항상 같이 보여준다(title 툴팁만으론
// hover 전엔 안 보여서 불충분하다는 피드백 반영).
function ChangeBadge({ value, prevValue, size = "sm" }: { value: number; prevValue: number | null | undefined; size?: "sm" | "md" }) {
  if (prevValue == null) return null
  const isNew = prevValue === 0 && value > 0
  const change = isNew ? null : pctChange(value, prevValue)
  const up = isNew || (change != null && change > 0)
  const down = !isNew && change != null && change < 0
  const Icon = up ? TrendingUp : down ? TrendingDown : null
  const text = isNew ? "신규" : change == null ? "0%" : `${Math.abs(change).toFixed(1)}%`
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full font-bold",
          size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-[12px]",
          up
            ? "bg-[#FDECEC] text-[#EF4444] dark:bg-[#3A1414] dark:text-[#F87171]"
            : down
              ? "bg-[#EAF2FF] text-[#3B82F6] dark:bg-[#132A4D] dark:text-[#60A5FA]"
              : "bg-bg text-ink-faint dark:bg-[#1C2B4A]",
        )}
        title={isNew ? "직전 동기간에는 값이 없었습니다" : "직전 동기간(선택한 기간과 같은 일수의 바로 이전 구간) 대비"}
      >
        {Icon && <Icon size={size === "sm" ? 11 : 12} strokeWidth={2.75} />}
        {text}
      </span>
      <span className="whitespace-nowrap text-[9.5px] font-medium text-ink-faint">직전 동기간 대비</span>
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

// variant="stat" 카드 배경 — 대시보드 키컬러(이중축 차트의 광고비 막대
// #6C5CE7 인디고/퍼플 계열)에서 뽑은 톤. 카드 3장이 전부 같은 색이면
// 밋밋해서, 같은 색상군 안에서 명도만 다른 그라데이션 3종을 순서대로
// 돌려쓴다.
const STAT_CARD_GRADIENTS = [
  "bg-gradient-to-br from-[#F1EEFC] to-[#E1D9F9] dark:from-[#241F3D] dark:to-[#2C2650]",
  "bg-gradient-to-br from-[#E9E3FB] to-[#D2C5F5] dark:from-[#282152] dark:to-[#332A62]",
  "bg-gradient-to-br from-[#E1D9F9] to-[#C3B2F0] dark:from-[#2C2456] dark:to-[#3B2F72]",
]

// 탭마다 다른 3개 지표(예: ASA 의 "평균 CPI", Meta 스토어의 "ROAS")를 보여줄
// 때 쓰는 커스텀 카드 한 장의 사양 — metricDefs 의 raw 필드 합계 그대로가
// 아니라, 호출부가 이미 계산해 둔 임의의 값(비율·평균 등)을 그대로 꽂는다.
// label 에 이미 "합계"/"평균" 등 단위어를 포함해서 넘긴다(KpiCards 가 자동으로
// "OOO 합계"를 붙이지 않는다 — ROAS/CPI 같은 비율 지표는 "합계"가 안 맞다).
export interface KpiCardSpec {
  key: string
  label: string
  value: number
  unit?: string
  decimals?: number
  /* 직전 동기간 값 — 주면 증감율 배지가 같이 뜬다. undefined/null 이면 배지 생략. */
  prevValue?: number | null
}

function fmtCardValue(v: number, decimals = 0) {
  if (v == null || isNaN(v)) return "—"
  return v.toLocaleString("ko-KR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

// prevTotals 를 주면(선택한 기간이 명시적일 때만, GlobalDateRangeControl 의
// "전체 기간" 상태에선 비교 기준이 없어 호출부가 null 을 준다) 카드마다
// "직전 동기간 대비" 증감율 배지를 같이 보여준다. variant="stat" 은 브랜드
// 키컬러 그라데이션 배경 + 좌상단 파스텔 아이콘 사각형 + 하단 증감율 pill
// 로 된 디자인 개편본 — 전체 탭 상단 요약 카드에 공통 적용한다.
//
// cards 를 주면(탭별 커스텀 지표) metricDefs/totals 기반 자동 추출(앞 raw
// 3개)을 건너뛰고 그 사양 그대로 그린다 — 디자인(카드 모양/그라데이션/
// 아이콘 배지/증감율 pill)은 완전히 동일하게 유지된다.
export function KpiCards({
  metricDefs, totals, prevTotals, variant = "default", cards,
}: {
  metricDefs: MetricDef[]
  totals: Record<string, number>
  prevTotals?: Record<string, number> | null
  variant?: "default" | "stat"
  cards?: KpiCardSpec[]
}) {
  const primary = cards
    ? cards.map((c) => ({ key: c.key, label: c.label, unit: c.unit, decimals: c.decimals, value: c.value, prevValue: c.prevValue }))
    : metricDefs.filter((m) => m.raw).slice(0, 3).map((m) => ({
        key: m.key, label: `${m.label} 합계`, unit: m.unit, decimals: m.decimals, value: totals[m.key], prevValue: prevTotals ? prevTotals[m.key] : undefined,
      }))
  if (variant === "stat") {
    return (
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {primary.map((m, i) => {
          const { icon: Icon, iconCls, bgCls } = statIconFor(m.key)
          return (
            <div
              key={m.key}
              className={cn(
                "rounded-[20px] px-[22px] py-5 shadow-[0_1px_2px_rgba(15,26,51,.03)]",
                STAT_CARD_GRADIENTS[i % STAT_CARD_GRADIENTS.length],
              )}
            >
              <div className={cn("flex h-11 w-11 items-center justify-center rounded-2xl", bgCls)}>
                <Icon size={22} strokeWidth={2.25} className={iconCls} />
              </div>
              <div className="mt-3.5 text-[26px] font-bold tracking-tight text-[#28224A] dark:text-[#F3EEFC]">
                {cards ? fmtCardValue(m.value, m.decimals) : fmt(m.value)}
                <span className="ml-0.5 text-[13px] font-medium text-ink-faint">{m.unit || ""}</span>
              </div>
              <div className="mt-1 text-[12.5px] font-medium text-[#5B5480] dark:text-[#C3B8E8]">{m.label}</div>
              {m.prevValue != null && (
                <div className="mt-3">
                  <ChangeBadge value={m.value} prevValue={m.prevValue} size="md" />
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
        return (
          <Card key={m.key} className="px-[22px] py-5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12.5px] font-medium text-ink-sub">{m.label}</div>
              <ChangeBadge value={m.value} prevValue={m.prevValue} />
            </div>
            <div className="mt-2.5 text-[26px] font-bold tracking-tight">
              {cards ? fmtCardValue(m.value, m.decimals) : fmt(m.value)}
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
      <h2 className="m-0 flex items-center gap-1 text-[16px] font-bold">
        <ChevronRight size={15} strokeWidth={2.5} className="text-ink-faint" />
        {title}
      </h2>
      {hint && <span className="text-[11.5px] text-ink-faint">{hint}</span>}
    </div>
  )
}

// 섹션 제목의 화살표가 예전엔 장식일 뿐이었다(클릭해도 안 접힘) — 실제로 접고
// 펼 수 있게 만든 버전. 한 탭에 채널별/일별/소재별/그룹별/키워드별 성과가
// 계속 늘어나면서 다 펼쳐두면 스크롤이 너무 길어져 꼭 필요해졌다.
export function CollapsibleSection({
  title, hint, defaultOpen = true, headerExtra, children,
}: {
  title: string
  hint?: string
  defaultOpen?: boolean
  // 접기/펼치기 버튼(제목+화살표) 옆, 같은 줄 오른쪽에 두는 추가 컨트롤 —
  // "그래프 만들기" 버튼 등. <button> 안에 또 <button> 을 넣을 수 없어서(HTML
  // 무효+클릭 충돌) 제목 버튼과 분리된 형제 요소로 둔다.
  headerExtra?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div>
      <div className="mb-3 mt-6 flex w-full flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="cursor-pointer border-0 bg-transparent p-0 text-left"
        >
          <h2 className="m-0 flex items-center gap-1 text-[16px] font-bold">
            <ChevronRight size={15} strokeWidth={2.5} className={cn("text-ink-faint transition-transform", open && "rotate-90")} />
            {title}
          </h2>
        </button>
        <div className="flex flex-wrap items-center gap-2.5">
          {hint && <span className="text-[11.5px] text-ink-faint">{hint}</span>}
          {headerExtra}
        </div>
      </div>
      {open && <div className="flex flex-col gap-4">{children}</div>}
    </div>
  )
}

// CollapsibleSection 의 headerExtra 로 쓰는 "그래프 만들기" 토글 버튼 — 막대
// 그래프가 기본으로 "일별 성과"에만 보이고, 캠페인별/그룹별 성과처럼 표 위주인
// 섹션은 필요할 때만 이 버튼으로 그래프를 만들어 보게 한다(항상 펼쳐두면
// 표가 많은 탭에서 스크롤이 너무 길어진다).
export function ChartToggleButton({ visible, onToggle }: { visible: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-surface px-2 py-[3px] text-[11px] font-bold text-ink-sub hover:border-primary hover:text-primary-dark dark:text-[#AEBBD6]"
    >
      <BarChart3 size={11} strokeWidth={2.5} />
      {visible ? "그래프 숨기기" : "그래프 만들기"}
    </button>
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
        <div className="mb-1.5 text-[14px] font-extrabold text-ink-sub">{title}</div>
        <div className="max-w-[420px] text-[12.5px] leading-relaxed">{desc}</div>
        {badge && (
          <div className="mt-3.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2.5 py-1 text-[11px] font-bold text-ink-sub dark:bg-[#1C2B4A]">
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
        {/* 탭마다 페이지 제목을 h1 으로 — 예전엔 전체 앱에 h1/h2 가 하나도
            없이 h3(SectionRow/CollapsibleSection)만 반복돼서, 스크린리더의
            "헤딩으로 탐색" 기능으로는 지금 어느 탭(ASA? 메타?)에 있는지 알
            방법이 없었다. */}
        <h1 className="m-0 flex items-center gap-2.5 text-[26px] font-bold tracking-tight">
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
        </h1>
      </div>
      {right}
    </div>
  )
}
