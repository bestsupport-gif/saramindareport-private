// "그룹명" 단일 선택 버튼 행 — DualAxisGroupedBarChart 와 짝을 이룬다. 기존
// Chips(다중 제외)/CampaignMultiSelect(다중 포함) 와 달리 이건 "지금 차트에
// 보여줄 그룹 하나"를 고르는 라디오 버튼 성격이라 별도 컴포넌트로 뺐다.
import { cn } from "#/lib/utils"

export function GroupSelectButtons({
  groups, selected, onSelect,
}: {
  groups: string[]
  selected: string | null
  onSelect: (group: string) => void
}) {
  if (!groups.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {groups.map((g) => (
        <button
          key={g}
          type="button"
          onClick={() => onSelect(g)}
          className={cn(
            "cursor-pointer rounded-full border px-3 py-1.5 font-sans text-[12px] font-semibold transition-colors",
            g === selected
              ? "border-primary bg-primary text-white"
              : "border-line bg-surface text-ink-sub hover:border-primary-dark hover:text-primary-dark dark:border-[#243352] dark:bg-[#141E33] dark:text-[#9EACC9]",
          )}
        >
          {g}
        </button>
      ))}
    </div>
  )
}
