// 날짜별 메모 — "이날 왜 지출/성과가 이랬는지" 맥락을 남겨 광고주 공유 시
// 따로 설명 안 해도 되게 한다. 팀 전체 공유 저장소(백엔드)에 prefix 별로
// 쌓인다. 메인 성과 표(SortableTable)를 건드리지 않고 별도 섹션으로 둬서
// 구현을 단순하게 유지한다 — 날짜 선택 + 메모 작성/목록만 있으면 된다.
import { useEffect, useState } from "react"
import { NotebookPen, Trash2 } from "lucide-react"
import { Card } from "#/components/ui"
import { fetchNotes, saveNote, type DailyNotes as DailyNotesMap } from "#/lib/api"

export function DailyNotes({ prefix }: { prefix: string }) {
  const [notes, setNotes] = useState<DailyNotesMap>({})
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetchNotes(prefix).then(setNotes).catch(() => {})
  }, [prefix])

  const entries = Object.entries(notes).sort((a, b) => (a[0] < b[0] ? 1 : -1))

  const onAdd = async () => {
    if (!text.trim()) return
    setSaving(true)
    try {
      const updated = await saveNote(prefix, date, text)
      setNotes(updated)
      setText("")
    } finally {
      setSaving(false)
    }
  }

  const onDelete = async (d: string) => {
    const updated = await saveNote(prefix, d, "")
    setNotes(updated)
  }

  return (
    <Card className="mb-5">
      <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
        <NotebookPen size={15} strokeWidth={2.5} />
        메모
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date" value={date} onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-line bg-surface px-2.5 py-[6px] font-sans text-[12px] text-ink dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"
        />
        <input
          type="text" value={text} onChange={(e) => setText(e.target.value)}
          placeholder="이날 있었던 일을 적어두세요 (예: 신규 소재 교체)"
          onKeyDown={(e) => { if (e.key === "Enter") onAdd() }}
          className="min-w-[220px] flex-1 rounded-lg border border-line bg-surface px-2.5 py-[6px] font-sans text-[12px] text-ink dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"
        />
        <button
          type="button" onClick={onAdd} disabled={saving || !text.trim()}
          className="cursor-pointer rounded-lg border border-primary bg-primary-tint px-3 py-[6px] font-sans text-[11.5px] font-bold text-primary-dark disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1C2B4A] dark:text-[#8AAEFF]"
        >
          추가
        </button>
      </div>
      {entries.length > 0 && (
        <div className="mt-3 flex flex-col gap-1.5">
          {entries.map(([d, t]) => (
            <div key={d} className="flex items-start gap-2 rounded-lg bg-bg px-3 py-2 text-[12px] dark:bg-[#1C2B4A]">
              <b className="shrink-0 text-ink">{d}</b>
              <span className="flex-1 text-ink-faint">{t}</span>
              <button type="button" onClick={() => onDelete(d)} className="shrink-0 cursor-pointer text-ink-faint hover:text-bad" title="삭제">
                <Trash2 size={13} strokeWidth={2} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
