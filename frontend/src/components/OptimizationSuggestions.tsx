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
import { TrendingDown } from "lucide-react"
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

export function OptimizationSuggestions({
  items, conversionLabel = "전환",
}: {
  items: OptimizationItem[]
  conversionLabel?: string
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
        <div className="text-[12.5px] leading-relaxed text-[#443569] dark:text-[#D8CDF2]">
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
        <div className="text-[12.5px] leading-relaxed text-[#443569] dark:text-[#D8CDF2]">
          지출 비중이 가장 큰 <b>{top.label}</b>(전체 광고비의 <b>{spendShare.toFixed(1)}%</b>)은 아직 {conversionLabel} 전환이 집계되지 않았습니다.
          전환 연동 상태를 먼저 점검해보시는 것을 권장드립니다.
        </div>
      </OptimizationCard>
    )
  }

  const flagged = candidates.slice(0, 3)

  return (
    <OptimizationCard>
      <div className="flex flex-col gap-2">
        {flagged.map((f) => {
          // 어조만 격차 크기에 비례해서 다르게 — 숫자는 전부 그대로.
          const strong = f.cpiAboveAvgPct >= 30
          const mild = f.cpiAboveAvgPct >= 10 && f.cpiAboveAvgPct < 30
          return (
            <div key={f.key} className="text-[12.5px] leading-relaxed text-[#443569] dark:text-[#D8CDF2]">
              {strong && (
                <>
                  <b>{f.label}</b>은(는) 전체 광고비의 <b>{f.spendShare.toFixed(1)}%</b>를 차지하면서 {conversionLabel} 기준 CPI가
                  평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높습니다. 이 항목을 제외하면 평균 CPI가{" "}
                  <b>{fmtWon(avgCpi)}원</b> → <b>{fmtWon(f.newAvgCpi)}원</b>으로 개선될 것으로 예상됩니다.
                </>
              )}
              {mild && (
                <>
                  <b>{f.label}</b>은(는) 지출 비중이 <b>{f.spendShare.toFixed(1)}%</b>로 큰 편이고 {conversionLabel} 기준 CPI가
                  평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높은 수준입니다. 예산 배분 전 한 번 더 확인해보시는 것을 권장드립니다.
                </>
              )}
              {!strong && !mild && (
                <>
                  <b>{f.label}</b>은(는) 지출 비중이 <b>{f.spendShare.toFixed(1)}%</b>로 상위권이며, CPI는 평균과 큰 차이는
                  없지만(평균 대비 {f.cpiAboveAvgPct >= 0 ? "+" : ""}
                  {f.cpiAboveAvgPct.toFixed(0)}%) 비중이 큰 만큼 다음 기간에도 효율 추이를 지켜볼 가치가 있습니다.
                </>
              )}
            </div>
          )
        })}
      </div>
    </OptimizationCard>
  )
}

function OptimizationCard({ children }: { children: ReactNode }) {
  return (
    <Card className="mb-5 border-[#D9CFF5] bg-gradient-to-br from-[#F5F2FD] to-[#ECE4FA] px-5 py-4 dark:border-[#3B2F62] dark:from-[#211A3A] dark:to-[#271F44]">
      <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-bold text-[#5B3FA8] dark:text-[#C9B8F0]">
        <TrendingDown size={15} strokeWidth={2.5} />
        최적화 제안
      </div>
      {children}
    </Card>
  )
}
