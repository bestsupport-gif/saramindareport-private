// 필터바에 들어가는 "엑셀 업로드" 버튼 — Appier/Inmobi 전용. 매체 콘솔에서
// 내려받은 리포트(.xlsx)를 올리면 백엔드가 파싱해 이 탭 데이터로 저장하고,
// 이후 새로고침해도 그 값이 계속 보인다(구글시트/에어브릿지 자동 연동을
// 대체한다 — settings.tsx 안내 참고).
import { useRef, useState, type ChangeEvent } from "react"
import { Upload } from "lucide-react"
import { uploadReport, type UploadableSource } from "#/lib/api"
import { cn } from "#/lib/utils"

export function ExcelUploadButton({ source }: { source: UploadableSource }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [phase, setPhase] = useState<"idle" | "uploading" | "error">("idle")
  const [label, setLabel] = useState("엑셀 업로드")
  const [errorDetail, setErrorDetail] = useState<string | null>(null)

  const pick = () => inputRef.current?.click()

  const onChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = "" // 같은 파일을 다시 골라도 change 가 뜨도록 비운다
    if (!file) return
    setPhase("uploading")
    setLabel("업로드 중…")
    setErrorDetail(null)
    try {
      const res = await uploadReport(source, file)
      setLabel(`${res.rows}행 반영 · 새로고침`)
      setTimeout(() => location.reload(), 900)
    } catch (err) {
      setPhase("error")
      setLabel("업로드 실패 — 다시 시도")
      setErrorDetail(err instanceof Error ? err.message : String(err))
      console.error("[엑셀 업로드] 실패:", err)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={onChange} />
        <button
          type="button"
          onClick={pick}
          disabled={phase === "uploading"}
          title="매체 콘솔에서 내려받은 리포트 엑셀(.xlsx)을 올리면 이 탭 데이터로 반영됩니다"
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-[7px] font-sans text-[12.5px] font-bold text-ink hover:border-primary dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]",
            phase === "uploading" && "cursor-default opacity-50",
            phase === "error" && "border-bad text-bad",
          )}
        >
          <Upload size={13} strokeWidth={2.25} />
          {label}
        </button>
      </div>
      {errorDetail && (
        <div className="max-w-[520px] break-words rounded-lg border border-bad/30 bg-bad/5 px-2.5 py-1.5 text-[11px] leading-snug text-bad">
          {errorDetail}
        </div>
      )}
    </div>
  )
}
