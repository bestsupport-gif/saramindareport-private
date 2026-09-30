// 필터바에 들어가는 공용 "엑셀 다운로드" 버튼 — 클릭 시점에 화면에 보이는
// (선택된 기간·필터가 적용된) 표를 그대로 .xlsx로 내려준다.
import { Download } from "lucide-react"
import { downloadXlsx } from "#/lib/exportXlsx"

export function ExportXlsxButton({
  filename, sheets,
}: {
  filename: string
  sheets: { name: string; rows: Record<string, any>[] }[]
}) {
  return (
    <button
      type="button"
      onClick={() => downloadXlsx(filename, sheets)}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-[7px] font-sans text-[12.5px] font-bold text-ink hover:border-primary dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"
    >
      <Download size={13} strokeWidth={2.25} />
      엑셀 다운로드
    </button>
  )
}
