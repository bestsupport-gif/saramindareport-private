// 캠페인/소재/그룹별 성과에서 "광고비 비중은 높은데 전환 효율(CPI)은 나쁜"
// 항목을 자동으로 찾아 요약 카드 위에 배너로 보여준다.
//
// 기준: 광고비 비중 상위 20% 이내 + CPI 가 "평균"보다 30% 이상 높음.
// 여기서 "평균 CPI"는 항목별 CPI 들을 단순 평균한 값이 아니라 이 탭(현재
// 필터) 전체 지출 합계 ÷ 전체 전환 합계다 — 표본이 작은 항목 하나의 극단값이
// 평균 자체를 왜곡하는 것을 피하기 위함이다. 개선 효과도 같은 방식으로
// 계산한다: 그 항목을 뺀 "나머지 항목들만의" 지출 합계 ÷ 전환 합계.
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
  const totalConv = items.reduce((s, it) => s + (it.conversions || 0), 0)
  // 항목이 1개뿐이면 "상위 20%"라는 비교 자체가 의미 없어 배너를 아예 안 그린다.
  if (items.length < 2 || totalSpend <= 0 || totalConv <= 0) return null

  const avgCpi = totalSpend / totalConv
  const sortedBySpend = [...items].sort((a, b) => b.spend - a.spend)
  const top20Count = Math.max(1, Math.ceil(items.length * 0.2))
  const top20Keys = new Set(sortedBySpend.slice(0, top20Count).map((it) => it.key))

  const flagged = items
    .filter((it) => top20Keys.has(it.key) && it.conversions > 0)
    .map((it) => {
      const cpi = it.spend / it.conversions
      const cpiAboveAvgPct = ((cpi - avgCpi) / avgCpi) * 100
      if (cpiAboveAvgPct < 30) return null
      const restSpend = totalSpend - it.spend
      const restConv = totalConv - it.conversions
      const newAvgCpi = restConv > 0 ? restSpend / restConv : avgCpi
      const improvementPct = avgCpi > 0 ? ((avgCpi - newAvgCpi) / avgCpi) * 100 : 0
      const spendShare = (it.spend / totalSpend) * 100
      return { ...it, cpi, spendShare, cpiAboveAvgPct, newAvgCpi, improvementPct }
    })
    .filter((x): x is NonNullable<typeof x> => x != null)
    .sort((a, b) => b.improvementPct - a.improvementPct)
    .slice(0, 3)

  return (
    <Card className="mb-5 border-[#D9CFF5] bg-gradient-to-br from-[#F5F2FD] to-[#ECE4FA] px-5 py-4 dark:border-[#3B2F62] dark:from-[#211A3A] dark:to-[#271F44]">
      <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-bold text-[#5B3FA8] dark:text-[#C9B8F0]">
        <TrendingDown size={15} strokeWidth={2.5} />
        최적화 제안
      </div>
      {flagged.length === 0 ? (
        <div className="text-[12px] text-ink-faint">현재 비효율적인 항목이 발견되지 않았습니다.</div>
      ) : (
        <div className="flex flex-col gap-2">
          {flagged.map((f) => (
            <div key={f.key} className="text-[12.5px] leading-relaxed text-[#443569] dark:text-[#D8CDF2]">
              <b>{f.label}</b>은(는) 전체 광고비의 <b>{f.spendShare.toFixed(1)}%</b>를 차지하면서 {conversionLabel} 기준 CPI가
              평균보다 <b>{f.cpiAboveAvgPct.toFixed(0)}%</b> 높습니다. 이 항목을 제외하면 평균 CPI가{" "}
              <b>{fmtWon(avgCpi)}원</b> → <b>{fmtWon(f.newAvgCpi)}원</b>으로 개선될 것으로 예상됩니다.
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
