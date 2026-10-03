// "주간 리포트" 대체재 — 실제 PDF/이미지 렌더링은 헤드리스 브라우저 같은
// 무거운 의존성이 새로 필요해 지금 배포 이미지 범위를 벗어난다. 대신
// "지금 상태"를 숫자로 기록해두는 가벼운 스냅샷 로그를 둔다. 매주 한 번
// "스냅샷 저장"을 눌러두면 그 시점들을 나란히 비교할 수 있다.
import { useEffect, useState } from "react"
import { Camera, Trash2 } from "lucide-react"
import { Card, SectionRow } from "#/components/ui"
import { fetchSnapshots, saveSnapshot, deleteSnapshot, type Snapshot } from "#/lib/api"

export function SnapshotHistory({ currentTotals }: { currentTotals: Record<string, number> }) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetchSnapshots().then(setSnapshots).catch(() => {})
  }, [])

  const onSave = async () => {
    setSaving(true)
    try {
      setSnapshots(await saveSnapshot(currentTotals))
    } finally {
      setSaving(false)
    }
  }

  const onDelete = async (i: number) => {
    setSnapshots(await deleteSnapshot(i))
  }

  return (
    <>
      <SectionRow
        title="스냅샷 히스토리"
        hint="PDF 자동 리포트 대신, 원할 때 '지금 상태'를 저장해두고 시점별로 비교하는 가벼운 기록입니다"
      />
      <Card className="mb-6">
        <button
          type="button" onClick={onSave} disabled={saving}
          className="mb-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary bg-primary-tint px-3.5 py-[7px] font-sans text-[12.5px] font-bold text-primary-dark disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1C2B4A] dark:text-[#8AAEFF]"
        >
          <Camera size={14} strokeWidth={2} />
          지금 스냅샷 저장
        </button>
        {snapshots.length === 0 ? (
          <div className="text-[12px] text-ink-faint">아직 저장된 스냅샷이 없습니다 — 위 버튼으로 지금 상태를 기록해보세요.</div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {[...snapshots].reverse().map((s, ri) => {
              const i = snapshots.length - 1 - ri
              return (
                <div key={s.takenAt} className="flex flex-wrap items-center gap-3 rounded-lg bg-bg px-3 py-2 text-[12px] dark:bg-[#1C2B4A]">
                  <b className="shrink-0 text-ink">{s.takenAt}</b>
                  <span className="text-ink-faint">
                    지출 {Math.round(s.totals.spend || 0).toLocaleString("ko-KR")}원 · 설치 {Math.round(s.totals.install || 0).toLocaleString("ko-KR")}건
                    {s.totals.applyCompleted != null && ` · 지원완료 ${Math.round(s.totals.applyCompleted).toLocaleString("ko-KR")}건`}
                  </span>
                  <button type="button" onClick={() => onDelete(i)} className="ml-auto shrink-0 cursor-pointer text-ink-faint hover:text-bad" title="삭제">
                    <Trash2 size={13} strokeWidth={2} />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </Card>
    </>
  )
}
