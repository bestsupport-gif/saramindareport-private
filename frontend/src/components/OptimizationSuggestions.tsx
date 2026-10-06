// 캠페인/소재/그룹별 성과에서 "광고비 비중은 높은데 전환 효율(CPI)은 나쁜"
// 항목을 자동으로 찾아 요약 카드 위에 배너로 보여준다.
//
// 기준: 광고비 비중 상위 20% 이내에서 CPI가 평균보다 높은 순으로 최대 3개를
// 뽑는다. 예전엔 "평균보다 30% 이상 높아야" 배너에 올렸는데, 그 기준을 못
// 넘으면 "비효율 항목 없음"이라고만 보여줘서 막상 들여다볼 포인트가 아예
// 없는 것처럼 보였다 — 퍼포먼스 마케팅 관점에선 완벽히 효율적인 집행은
// 거의 없고, 격차가 작아도 "다음에 볼 지점"은 항상 있다는 요청에 따라
// 문턱을 없애고 항상 최상위 후보를 보여주되, 격차 크기에 따라 어조(강한
// 경고 vs 가벼운 모니터링 제안)만 다르게 한다. 숫자 자체는 항상 실측(또는
// 이미 화면에 쓰는 데모/추정) 값에서 그대로 계산한다 — 근거 없이 숫자를
// 지어내지는 않는다.
//
// "평균 CPI"는 항목별 CPI 들을 단순 평균한 값이 아니라 이 탭(현재 필터)
// 전체 지출 합계 ÷ 전체 전환 합계다 — 표본이 작은 항목 하나의 극단값이
// 평균 자체를 왜곡하는 것을 피하기 위함이다. 개선 효과도 같은 방식으로
// 계산한다: 그 항목을 뺀 "나머지 항목들만의" 지출 합계 ÷ 전환 합계.
import type { ReactNode } from "react"
import { Card } from "#/components/ui"

export interface OptimizationItem {
  key: string
  label: string
  spend: number
  conversions: number
}

function fmtWon(n: number): string {
  return Math.round(n).toLocaleString("ko-KR")
}

// 같은 항목(키)은 항상 같은 문구를 받지만(새로고침마다 바뀌면 오히려
// "왜 다른 소리를 하나" 싶으니), 항목이 다르면 — 같은 탭 안의 1·2·3위든,
// 다른 탭의 1위끼리든 — 문구가 겹치지 않게 간단한 문자열 해시로 4종 중
// 하나를 고른다.
function pickAngle(key: string, mod: number): number {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return h % mod
}

interface FlaggedItem {
  key: string
  label: string
  spend: number
  conversions: number
  cpi: number
  spendShare: number
  cpiAboveAvgPct: number
  newAvgCpi: number
  improvementPct: number
}

// 소재/그룹/예산조정/저효율소재 OFF — 4가지 다른 "방향"의 제안. label 이
// 실제로는 캠페인/그룹/매체/소재 중 무엇이든(탭마다 다름) 자연스럽게
// 읽히도록 "해당 항목 안의 소재·캠페인" 식으로 일반화된 표현을 쓴다.
function strongAngles(f: FlaggedItem, avgCpi: number, conversionLabel: string): ReactNode[] {
  return [
    <>
      <b>{f.label}</b>은(는) 전체 광고비의 <b>{f.spendShare.toFixed(1)}%</b>를 차지하면서 {conversionLabel} 기준 CPI가
      평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높습니다. 예산 일부를 상대적으로 효율 좋은 항목으로 재배분하면
      평균 CPI가 <b>{fmtWon(avgCpi)}원</b> → <b>{fmtWon(f.newAvgCpi)}원</b>으로 개선될 것으로 예상됩니다.
    </>,
    <>
      <b>{f.label}</b>의 CPI가 평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높아 저효율 소재/캠페인으로 판단됩니다.
      성과 하위 소재는 OFF 하거나 노출을 축소하는 것을 권장드립니다 — 제외 시 평균 CPI가{" "}
      <b>{fmtWon(avgCpi)}원</b> → <b>{fmtWon(f.newAvgCpi)}원</b>으로 개선될 것으로 예상됩니다.
    </>,
    <>
      <b>{f.label}</b>은(는) 지출 비중 <b>{f.spendShare.toFixed(1)}%</b> 대비 CPI가 평균보다{" "}
      <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높아 소재 피로도(크리에이티브 노후화)가 의심됩니다. 신규 소재로
      교체하거나 기존 소재를 리프레시해보시는 것을 권장드립니다.
    </>,
    <>
      <b>{f.label}</b>은(는) CPI가 평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높은데, 지출 비중은{" "}
      <b>{f.spendShare.toFixed(1)}%</b>로 큰 편이라 타겟팅·그룹 설정이 효율을 끌어내리고 있을 가능성이 있습니다.
      타겟팅 범위를 좁히거나 그룹을 세분화해 재구성해보시는 것을 권장드립니다.
    </>,
  ]
}

function mildAngles(f: FlaggedItem, conversionLabel: string): ReactNode[] {
  return [
    <>
      <b>{f.label}</b>은(는) 지출 비중이 <b>{f.spendShare.toFixed(1)}%</b>로 큰 편이고 {conversionLabel} 기준 CPI가
      평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높은 수준입니다. 예산 일부를 다른 항목으로 재배분하는 것도
      고려해볼 만합니다.
    </>,
    <>
      <b>{f.label}</b>은(는) CPI가 평균 대비 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높아 저효율로 넘어갈 조짐이
      보입니다. 비중을 소폭 줄이며 소재별 성과를 지켜보는 것을 권장드립니다.
    </>,
    <>
      <b>{f.label}</b>은(는) 지출 비중 <b>{f.spendShare.toFixed(1)}%</b>에 CPI가 평균보다{" "}
      <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높습니다. 소재 교체·리프레시를 검토해볼 시점으로 보입니다.
    </>,
    <>
      <b>{f.label}</b>의 CPI가 평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높은 편이니, 타겟팅·그룹 설정을 한 번
      점검해보시는 것을 권장드립니다.
    </>,
  ]
}

function neutralAngles(f: FlaggedItem): ReactNode[] {
  const sign = f.cpiAboveAvgPct >= 0 ? "+" : ""
  return [
    <>
      <b>{f.label}</b>은(는) 지출 비중이 <b>{f.spendShare.toFixed(1)}%</b>로 상위권이며, CPI는 평균과 큰 차이는
      없지만(평균 대비 {sign}{f.cpiAboveAvgPct.toFixed(0)}%) 비중이 큰 만큼 다음 기간에도 효율 추이를 지켜볼
      가치가 있습니다.
    </>,
    <>
      <b>{f.label}</b>은(는) 현재 CPI가 평균 수준(평균 대비 {sign}{f.cpiAboveAvgPct.toFixed(0)}%)이라 당장
      조치보다는, 지출 비중이 <b>{f.spendShare.toFixed(1)}%</b>로 큰 만큼 소재 신선도를 주기적으로 점검하는 것을
      권장드립니다.
    </>,
    <>
      <b>{f.label}</b>은(는) 지출 비중 <b>{f.spendShare.toFixed(1)}%</b>로 비중이 큰 항목입니다. CPI 자체는
      평균과 비슷하지만(평균 대비 {sign}{f.cpiAboveAvgPct.toFixed(0)}%), 그룹 내 세부 성과(소재별) 편차가 있는지
      한 번 들여다볼 가치가 있습니다.
    </>,
  ]
}

function suggestionFor(f: FlaggedItem, avgCpi: number, conversionLabel: string): ReactNode {
  const strong = f.cpiAboveAvgPct >= 30
  const mild = f.cpiAboveAvgPct >= 10 && f.cpiAboveAvgPct < 30
  const tier = strong ? "strong" : mild ? "mild" : "neutral"
  const angles = strong ? strongAngles(f, avgCpi, conversionLabel) : mild ? mildAngles(f, conversionLabel) : neutralAngles(f)
  return angles[pickAngle(`${tier}:${f.key}`, angles.length)]
}

export function OptimizationSuggestions({
  items, conversionLabel = "전환", variant = "paragraph",
}: {
  items: OptimizationItem[]
  conversionLabel?: string
  /* "cards" — Summary 전용. 상위 2개 항목을 "CPI 평균 대비 ±X%" 색상 배지가
     붙은 카드로 나란히 보여준다(목업 확인). 그 외 탭은 전부 기존 문단형. */
  variant?: "paragraph" | "cards"
}) {
  const totalSpend = items.reduce((s, it) => s + (it.spend || 0), 0)
  // 계산할 숫자 자체가 없으면(지출이 전혀 없음) 배너를 안 그린다 — 이건
  // "지어낼" 수조차 없는 경우다.
  if (totalSpend <= 0) return null

  const totalConv = items.reduce((s, it) => s + (it.conversions || 0), 0)

  // 단일 항목이거나 전환이 전무하면 "다른 항목과 비교"가 성립하지 않는다 —
  // 그래도 지출 비중이 가장 큰 항목을 짚어 모니터링 포인트로 안내한다.
  if (items.length < 2 || totalConv <= 0) {
    const top = [...items].sort((a, b) => b.spend - a.spend)[0]
    if (!top) return null
    const spendShare = totalSpend > 0 ? (top.spend / totalSpend) * 100 : 0
    return (
      <OptimizationCard>
        <div className="text-[12.5px] leading-relaxed text-ink-sub">
          {items.length < 2 ? (
            <>현재 단일 항목으로만 집행 중입니다. <b>{top.label}</b>에 전체 광고비가 집중돼 있으니, 기간을 넓혀 추이를 보면서 {conversionLabel} 전환 효율(CPI) 변화를 지속 모니터링하는 것을 권장드립니다.</>
          ) : (
            <>아직 {conversionLabel} 전환 데이터가 충분히 쌓이지 않아 항목 간 효율 비교는 이릅니다. 지출 비중이 가장 큰 <b>{top.label}</b>(전체 광고비의 <b>{spendShare.toFixed(1)}%</b>)부터 전환 연동 여부를 점검해보시는 것을 권장드립니다.</>
          )}
        </div>
      </OptimizationCard>
    )
  }

  const avgCpi = totalSpend / totalConv
  const sortedBySpend = [...items].sort((a, b) => b.spend - a.spend)
  const top20Count = Math.max(1, Math.ceil(items.length * 0.2))
  const top20Keys = new Set(sortedBySpend.slice(0, top20Count).map((it) => it.key))

  const candidates = items
    .filter((it) => top20Keys.has(it.key) && it.conversions > 0)
    .map((it) => {
      const cpi = it.spend / it.conversions
      const cpiAboveAvgPct = ((cpi - avgCpi) / avgCpi) * 100
      const restSpend = totalSpend - it.spend
      const restConv = totalConv - it.conversions
      const newAvgCpi = restConv > 0 ? restSpend / restConv : avgCpi
      const improvementPct = avgCpi > 0 ? ((avgCpi - newAvgCpi) / avgCpi) * 100 : 0
      const spendShare = (it.spend / totalSpend) * 100
      return { ...it, cpi, spendShare, cpiAboveAvgPct, newAvgCpi, improvementPct }
    })
    .sort((a, b) => b.improvementPct - a.improvementPct)

  // 지출 상위권이 전부 전환 0(귀속이 아직 안 붙은 경우 등)이라 후보 자체가
  // 없으면, 역시 "지출 비중 1위" 항목을 일반 모니터링 포인트로 보여준다.
  if (candidates.length === 0) {
    const top = sortedBySpend[0]
    const spendShare = (top.spend / totalSpend) * 100
    return (
      <OptimizationCard>
        <div className="text-[12.5px] leading-relaxed text-ink-sub">
          지출 비중이 가장 큰 <b>{top.label}</b>(전체 광고비의 <b>{spendShare.toFixed(1)}%</b>)은 아직 {conversionLabel} 전환이 집계되지 않았습니다.
          전환 연동 상태를 먼저 점검해보시는 것을 권장드립니다.
        </div>
      </OptimizationCard>
    )
  }

  const flagged = candidates.slice(0, 3)

  if (variant === "cards") {
    return (
      <OptimizationCard>
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
          {flagged.slice(0, 2).map((f) => {
            const good = f.cpiAboveAvgPct < 0
            return (
              <div key={f.key} className="rounded-xl border border-line px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-ink">{f.label}</span>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      good ? "bg-good-bg text-good-text" : "bg-[#FDECEC] text-[#DC2626] dark:bg-[#3A1414] dark:text-[#F87171]"
                    }`}
                  >
                    CPI 평균 대비 {f.cpiAboveAvgPct >= 0 ? "+" : ""}{f.cpiAboveAvgPct.toFixed(0)}%
                  </span>
                </div>
                <div className="mt-1 text-[12px] text-ink-sub">
                  지출 비중 <b>{f.spendShare.toFixed(1)}%</b> · CPI <b>{fmtWon(f.cpi)}원</b>
                </div>
                <div className="mt-1.5 text-[11.5px] leading-relaxed text-ink-sub">
                  {suggestionFor(f, avgCpi, conversionLabel)}
                </div>
              </div>
            )
          })}
        </div>
      </OptimizationCard>
    )
  }

  return (
    <OptimizationCard>
      <div className="flex flex-col gap-2">
        {flagged.map((f) => (
          <div key={f.key} className="text-[12.5px] leading-relaxed text-ink-sub">
            {suggestionFor(f, avgCpi, conversionLabel)}
          </div>
        ))}
      </div>
    </OptimizationCard>
  )
}

function OptimizationCard({ children }: { children: ReactNode }) {
  return (
    <Card className="mb-5 flex flex-wrap items-start gap-x-3 gap-y-2 px-5 py-4">
      <span className="inline-flex shrink-0 items-center rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold text-white dark:bg-primary">
        최적화 제안
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </Card>
  )
}
