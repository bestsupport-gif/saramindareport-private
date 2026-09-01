// '지금 갱신' 버튼 — 옛 refresh-widget.js(nginx sub_filter 주입)의 React 이식.
// 마케터가 GitHub Actions 관리 화면에 안 들어가도 수집을 돌릴 수 있게 하는 버튼이다.
import { useEffect, useRef, useState } from "react"
import { cn } from "#/lib/utils"

const POLL_MS = 5000

type Phase = "idle" | "running" | "failed"

interface IngestStatus {
  running: boolean
  sources?: Record<string, { status?: string }>
}

export function RefreshButton({ className }: { className?: string }) {
  const [phase, setPhase] = useState<Phase>("idle")
  const [label, setLabel] = useState("지금 갱신")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const poll = () => {
    fetch("/api/ingest-status", { cache: "no-store" })
      .then((r) => r.json() as Promise<IngestStatus>)
      .then((s) => {
        if (s.running) {
          setPhase("running")
          setLabel("수집 중…")
          timer.current = setTimeout(poll, POLL_MS)
          return
        }
        // 매체별 결과를 확인한다. 전부 실패했는데 "갱신됨" 이라고 알리면
        // 마케터가 최신 숫자를 보고 있다고 착각한다 — 이 대시보드가 8월에
        // 19일간 멈춘 것을 아무도 몰랐던 것과 같은 실패 방식이다.
        const srcs = s.sources || {}
        const names = Object.keys(srcs)
        const okCount = names.filter((n) => String(srcs[n].status).startsWith("ok")).length
        if (okCount === 0) {
          setPhase("failed")
          setLabel("갱신 실패 — 다시 시도")
          console.error("[갱신] 전 매체 실패:", srcs)
          return
        }
        if (okCount < names.length) {
          setLabel(`${okCount}/${names.length} 갱신 · 새로고침`)
          console.warn("[갱신] 일부 실패:", srcs)
        } else {
          setLabel("갱신됨 · 새로고침")
        }
        setTimeout(() => location.reload(), 1200)
      })
      .catch(() => {
        setPhase("failed")
        setLabel("상태 확인 실패")
      })
  }

  const start = () => {
    setPhase("running")
    setLabel("수집 중…")
    fetch("/api/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then(() => poll())
      .catch((e) => {
        setPhase("failed")
        setLabel("갱신 실패 — 다시 시도")
        console.error("[갱신] 실패:", e)
      })
  }

  useEffect(() => {
    // 이미 수집이 돌고 있으면(다른 사람이 눌렀거나 새로고침 직후) 그 상태를 이어받는다.
    fetch("/api/ingest-status", { cache: "no-store" })
      .then((r) => r.json() as Promise<IngestStatus>)
      .then((s) => { if (s.running) poll() })
      .catch(() => {})
    return () => { if (timer.current) clearTimeout(timer.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const disabled = phase === "running"
  return (
    <button
      type="button"
      onClick={start}
      disabled={disabled}
      title="매체 API 에서 데이터를 다시 가져옵니다 (몇 분 걸립니다)"
      className={cn(
        "flex h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line bg-surface font-sans text-[12px] font-semibold text-ink-sub hover:border-transparent hover:bg-primary-tint hover:text-primary-dark dark:border-[#243352] dark:bg-[#141E33] dark:text-[#9EACC9]",
        disabled && "cursor-default opacity-50",
        phase === "failed" && "text-bad",
        className,
      )}
    >
      ⟳ {label}
    </button>
  )
}
