// 카드/KPI/빈상태 등 화면 공통 조각
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import {
  BarChart3, ChevronRight, TrendingDown, TrendingUp,
} from "lucide-react"
import { cn } from "#/lib/utils"
import { dateCellParts, fmt, pctChange, type MetricDef } from "#/lib/report"

// KPI 카드 숫자가 바뀔 때(기간 변경, 데이터 로드 완료) 바로 툭 바뀌는 대신
// 짧게 세어 올라가는 느낌을 준다. prefers-reduced-motion 이면 애니메이션 없이
// 바로 최종값을 보여준다(접근성 — 움직임에 민감한 사용자 배려).
function useCountUp(target: number, durationMs = 500): number {
  const [value, setValue] = useState(target)
  const prevRef = useRef(target)
  useEffect(() => {
    const prefersReduced = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    if (prefersReduced || !Number.isFinite(target)) {
      setValue(target)
      prevRef.current = target
      return
    }
    const from = prevRef.current
    const to = target
    if (from === to) return
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - t) * (1 - t) // ease-out
      setValue(from + (to - from) * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
      else prevRef.current = to
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs])
  return value
}

// "그룹별 목적 성과" 표의 "목적 지표" 컬럼 — 그룹마다 이름에 담긴 키워드로
// 자동으로 바뀌는 지표(MMP 설치수/지원수/클릭수 등)라 일반 텍스트보다 값임을
// 바로 알아보게 알약 태그로 보여준다.
export function MetricLabelTag({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-semibold text-primary">
      {label}
    </span>
  )
}

// "일별 성과" 표 날짜 컬럼 — "MM-DD 요일"(토=파랑/일=빨강), "합계"/"일평균"
// 처럼 실제 날짜가 아닌 값은 그대로 보여준다.
// 캠페인별/일별 성과 표의 MMP 컬럼이 많은 탭(DA MMP 는 17개)에서 표가 옆으로
// 너무 길어지는 것을 막는다 — 기본은 핵심 컬럼만, 눌러서 전체로 펼친다.
// MMP 컬럼이 적은 탭(CPI MMP 는 10개뿐)은 애초에 펼칠 게 없어 호출부가
// 아예 이 토글을 안 그린다.
export function MetricDepthToggle({
  coreCount, totalCount, showAll, onChange,
}: {
  coreCount: number
  totalCount: number
  showAll: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 text-[11px]">
      <button
        type="button"
        onClick={() => onChange(false)}
        className={cn("cursor-pointer rounded px-2 py-1 font-semibold", !showAll ? "bg-primary text-white" : "text-ink-faint hover:bg-bg")}
      >
        핵심 지표 {coreCount}개
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        className={cn("cursor-pointer rounded px-2 py-1 font-semibold", showAll ? "bg-primary text-white" : "text-ink-faint hover:bg-bg")}
      >
        전체 지표 {totalCount}개
      </button>
    </div>
  )
}

export function DateCell({ date }: { date: string }) {
  const parts = dateCellParts(date)
  if (!parts) return <>{date}</>
  return (
    <>
      {parts.mmdd}{" "}
      <span className={parts.isSun ? "text-bad" : parts.isSat ? "text-primary" : "text-ink-faint"}>{parts.weekday}</span>
    </>
  )
}

export function Card({
  className, children, style,
}: {
  className?: string
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <div
      style={style}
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
//     안 그린다, (2) 직전 0 → 지금 값 있음 → 빨간 "신규" 배지는 하락처럼
//     읽힌다는 피드백으로 색 없는 회색 텍스트 "이전 기간 데이터 없음"으로
//     대체, (3) 직전도 지금도 0(진짜 변화 없음) → 중립 "0%". 색상은 국내
//     증권 시세 관례(상승=빨강) 대신, 지표마다 "좋은 방향"이 다르다는
//     피드백에 따라 lowerIsBetter 로 좋음/나쁨을 판정해 녹/적으로 칠한다
//     (예: 설치수는 상승이 좋고, CPI 는 하락이 좋다 — 화살표 방향 자체는
//     실제 증감 그대로, 색만 그 지표 기준으로 좋은지 나쁜지를 따른다).
function ChangeBadge({
  value, prevValue, lowerIsBetter = false, size = "sm",
}: {
  value: number
  prevValue: number | null | undefined
  lowerIsBetter?: boolean
  size?: "sm" | "md"
}) {
  if (prevValue == null) return null
  const isNew = prevValue === 0 && value > 0
  if (isNew) {
    return (
      <span className="inline-flex flex-col items-end gap-0.5">
        <span className="whitespace-nowrap text-[11px] font-medium text-ink-faint">이전 기간 데이터 없음</span>
      </span>
    )
  }
  const change = pctChange(value, prevValue)
  const up = change != null && change > 0
  const down = change != null && change < 0
  const good = change == null ? null : lowerIsBetter ? change < 0 : change > 0
  const Icon = up ? TrendingUp : down ? TrendingDown : null
  const text = change == null ? "0%" : `${Math.abs(change).toFixed(1)}%`
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full font-bold",
          size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-[12px]",
          good == null
            ? "bg-bg text-ink-faint dark:bg-[#1C2B4A]"
            : good
              ? "bg-good-bg text-good-text"
              : "bg-[#FDECEC] text-[#DC2626] dark:bg-[#3A1414] dark:text-[#F87171]",
        )}
        title="직전 동기간(선택한 기간과 같은 일수의 바로 이전 구간) 대비"
      >
        {Icon && <Icon size={size === "sm" ? 11 : 12} strokeWidth={2.75} />}
        {text}
      </span>
      <span className="whitespace-nowrap text-[9.5px] font-medium text-ink-faint">직전 동기간 대비</span>
    </span>
  )
}

// variant="stat" 카드 좌상단(실제로는 우상단) 점 색 — 카드마다 다른 색
// 점을 순서대로 돌려쓴다(디자인 시안의 "지출/설치/CPI/지원완료" 4카드가
// 각각 파랑/청록/초록/보라 점이었던 것을 그대로 옮겼다 — 아이콘 사각형
// 대신 작은 점 하나로 더 단정하게).
const STAT_DOT_COLORS = ["#1266FF", "#06B6D4", "#03C75A", "#7A2BE0"]

// 탭마다 다른 3~4개 지표(예: ASA 의 "평균 CPI", Meta 스토어의 "ROAS")를 보여줄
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
  /* true 면 "내려가는 게 좋은" 지표(CPI/CPA 등) — 증감 배지 색이 하락=녹색/
     상승=빨강으로 뒤집힌다. 기본값(false)은 상승=녹색(설치·전환·지출 등
     "많을수록 활동이 활발한" 지표 기준). */
  lowerIsBetter?: boolean
}

// KPI 카드 숫자 — 값이 유효할 때만 세어 올라가고, 없으면("—") 애니메이션
// 없이 그대로 보여준다(존재하지 않는 값을 0에서 세어 올라가듯 보이면 혼란).
function AnimatedValue({ value, format }: { value: number | null | undefined; format: (v: number) => string }) {
  const finite = typeof value === "number" && Number.isFinite(value)
  const animated = useCountUp(finite ? value : 0)
  if (!finite) return <>{format(value as number)}</>
  return <>{format(animated)}</>
}

function fmtCardValue(v: number, decimals = 0) {
  if (v == null || isNaN(v)) return "—"
  return v.toLocaleString("ko-KR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

// prevTotals 를 주면(선택한 기간이 명시적일 때만, GlobalDateRangeControl 의
// "전체 기간" 상태에선 비교 기준이 없어 호출부가 null 을 준다) 카드마다
// "직전 동기간 대비" 증감율 배지를 같이 보여준다. variant="stat" 은 디자인
// 시안대로 흰 카드 + 우상단 색점 + 32px 큰 숫자로 된 개편본 — 전체 탭 상단
// 요약 카드에 공통 적용한다.
//
// cards 를 주면(탭별 커스텀 지표) metricDefs/totals 기반 자동 추출(앞 raw
// 3개)을 건너뛰고 그 사양 그대로 그린다.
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
    ? cards.map((c) => ({ key: c.key, label: c.label, unit: c.unit, decimals: c.decimals, value: c.value, prevValue: c.prevValue, lowerIsBetter: c.lowerIsBetter }))
    : metricDefs.filter((m) => m.raw).slice(0, 3).map((m) => ({
        key: m.key, label: `${m.label} 합계`, unit: m.unit, decimals: m.decimals, value: totals[m.key], prevValue: prevTotals ? prevTotals[m.key] : undefined, lowerIsBetter: false,
      }))
  if (variant === "stat") {
    return (
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {primary.map((m, i) => (
          <Card
            key={m.key}
            className="relative animate-fade-slide-in px-[22px] py-5"
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <span
              className="absolute right-5 top-5 h-2 w-2 rounded-full"
              style={{ background: STAT_DOT_COLORS[i % STAT_DOT_COLORS.length] }}
            />
            <div className="text-[13px] font-medium text-ink-sub">{m.label}</div>
            <div className="mt-1.5 text-[32px] font-bold leading-none tracking-[-0.03em]">
              <AnimatedValue value={m.value} format={(v) => (cards ? fmtCardValue(v, m.decimals) : fmt(v))} />
              <span className="ml-1 text-[15px] font-medium text-ink-faint">{m.unit || ""}</span>
            </div>
            {m.prevValue != null ? (
              <div className="mt-2.5">
                <ChangeBadge value={m.value} prevValue={m.prevValue} lowerIsBetter={m.lowerIsBetter} />
              </div>
            ) : (
              <div className="mt-2.5 h-[13px]" />
            )}
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {primary.map((m, i) => (
        <Card key={m.key} className="animate-fade-slide-in px-[22px] py-5" style={{ animationDelay: `${i * 70}ms` }}>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12.5px] font-medium text-ink-sub">{m.label}</div>
            <ChangeBadge value={m.value} prevValue={m.prevValue} lowerIsBetter={m.lowerIsBetter} />
          </div>
          <div className="mt-2.5 text-[32px] font-bold leading-none tracking-[-0.03em]">
            <AnimatedValue value={m.value} format={(v) => (cards ? fmtCardValue(v, m.decimals) : fmt(v))} />
            <span className="ml-1 text-[15px] font-medium text-ink-faint">{m.unit || ""}</span>
          </div>
        </Card>
      ))}
    </div>
  )
}

export function SectionRow({ title, hint, extra }: { title: string; hint?: string; extra?: ReactNode }) {
  return (
    <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-2.5">
      <h2 className="m-0 flex items-center gap-1 text-[16px] font-bold">
        <ChevronRight size={15} strokeWidth={2.5} className="text-ink-faint" />
        {title}
      </h2>
      <div className="flex items-center gap-2.5">
        {hint && <span className="text-[11.5px] text-ink-faint">{hint}</span>}
        {extra}
      </div>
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
        "inline-flex max-w-full items-center gap-1.5 text-[11.5px] font-semibold",
        ok
          ? "text-good-text"
          : "rounded-full bg-bg px-2.5 py-1 text-ink-faint dark:bg-[#1C2B4A]",
      )}
    >
      {ok && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-good" />}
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
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-1 align-middle text-[11px] font-bold",
                badge === "CPI" ? "bg-primary-tint text-primary" : "bg-da-tint text-da",
              )}
            >
              {badge}
            </span>
          )}
        </h1>
      </div>
      {right}
    </div>
  )
}
