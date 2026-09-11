// 화면에 보이는 표(현재 선택된 기간·필터가 적용된 데이터)를 엑셀(.xlsx)로
// 내려받는 공용 유틸. xlsx(SheetJS community edition, npm 버전 0.18.5 고정)를
// 쓴다 — 이 패키지에 알려진 취약점(프로토타입 오염/ReDoS)이 있지만 전부
// "외부 xlsx 파일을 읽을 때" 경로에서만 발생한다. 여기서는 우리가 만든 JS
// 객체를 새 워크북으로 쓰기만 하고(XLSX.read 를 쓰지 않음) 절대 외부 파일을
// 파싱하지 않으므로 해당 취약점의 공격 표면에 들어가지 않는다.
import * as XLSX from "xlsx"
import type { MetricDef } from "#/lib/report"

// 내부 필드명(예: "impression")이 아니라 화면에 쓰는 한글 라벨(예: "노출")을
// 엑셀 헤더로 써야 마케터가 바로 알아볼 수 있다.
export function toExportRows(
  rows: Record<string, any>[],
  firstColumn: { key: string; label: string },
  metricDefs: MetricDef[],
): Record<string, any>[] {
  return rows.map((r) => {
    const o: Record<string, any> = { [firstColumn.label]: r[firstColumn.key] ?? "" }
    metricDefs.forEach((m) => { o[m.label] = r[m.key] ?? 0 })
    return o
  })
}

export function downloadXlsx(filename: string, sheets: { name: string; rows: Record<string, any>[] }[]) {
  const wb = XLSX.utils.book_new()
  sheets.forEach(({ name, rows }) => {
    const ws = XLSX.utils.json_to_sheet(rows)
    // 엑셀 시트명은 31자 제한 + 일부 특수문자 금지라 안전하게 자르기만 한다.
    XLSX.utils.book_append_sheet(wb, ws, name.replace(/[:\\/?*[\]]/g, "").slice(0, 31))
  })
  XLSX.writeFile(wb, filename)
}
