// '지금 갱신' 버튼 — 옛 refresh-widget.js(nginx sub_filter 주입)의 React 이식.
// 마케터가 GitHub Actions 관리 화면에 안 들어가도 수집을 돌릴 수 있게 하는 버튼이다.
import { useEffect, useRef, useState } from "react"
import { RefreshCw } from "lucide-react"
import { cn } from "#/lib/utils"
import { WorkingBadge } from "#/components/WorkingBadge"

const POLL_MS = 5000

type Phase = "idle" | "running" | "failed"

interface SourceState {
  status?: string
  at?: string
}

interface IngestStatus {
  running: boolean
  sources?: Record<string, SourceState>
}

// main.py SCRIPTS 키 — 화면 표시용 한글 라벨. 백엔드가 매체를 늘리면 여기도
// 같이 늘려야 하는데, 없는 키가 와도 그 키 문자열 그대로 보여주니(SOURCE_LABELS[k]
// ?? k) 화면이 깨지진 않는다.
const SOURCE_LABELS: Record<string, string> = {
  appier: "Appier", inmobi: "Inmobi", "cpi-mmp": "CPI MMP(에어브릿지)", "da-mmp": "DA MMP(에어브릿지)",
  meta: "Meta", taboola: "Taboola", rtbhouse: "RTBHouse", reward: "Reward",
  criteo: "Criteo", asa: "ASA", "google-ads": "Google Ads",
}

export function RefreshButton({ className }: { className?: string }) {
  const [phase, setPhase] = useState<Phase>("idle")
  const [label, setLabel] = useState("지금 갱신")
  const [sources, setSources] = useState<Record<string, SourceState>>({})
  const [showDetail, setShowDetail] = useState(false)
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
        setSources(srcs)
        const names = Object.keys(srcs)
        const okCount = names.filter((n) => String(srcs[n].status).startsWith("ok")).length
        if (okCount === 0) {
          setPhase("failed")
          setLabel("갱신 실패 — 다시 시도")
          setShowDetail(true)
          console.error("[갱신] 전 매체 실패:", srcs)
          return
        }
        // 요청 자체는 끝났으니 로딩 모달은 여기서 닫는다(성공/부분성공 공통) —
        // 실제 새로고침은 아래에서 잠깐 뒤에 따로 일어난다.
        setPhase("idle")
        if (okCount < names.length) {
          setLabel(`${okCount}/${names.length} 갱신 · 새로고침`)
          setShowDetail(true)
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
    // 안 돌고 있어도 마지막 회차의 매체별 결과는 항상 읽어둔다 — kubectl 없이
    // "상세 보기"로 바로 원인을 확인할 수 있어야 한다(pod 로그는 마케터가
    // 볼 수 없다).
    fetch("/api/ingest-status", { cache: "no-store" })
      .then((r) => r.json() as Promise<IngestStatus>)
      .then((s) => {
        if (s.running) { poll(); return }
        const srcs = s.sources || {}
        setSources(srcs)
        const names = Object.keys(srcs)
        const okCount = names.filter((n) => String(srcs[n].status).startsWith("ok")).length
        if (names.length > 0 && okCount < names.length) setShowDetail(true)
      })
      .catch(() => {})
    return () => { if (timer.current) clearTimeout(timer.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const disabled = phase === "running"
  const sourceNames = Object.keys(sources)
  return (
    // w-full: 이 루트 div 는 "flex px-2.5 pb-3"(부모, row 방향 flex) 안의 유일한
    // 자식이라 flex-grow 가 없으면 기본적으로 "내용 기준" 너비로만 잡힌다 —
    // 즉 버튼 줄(flex-1)과 그 아래 상세 패널(매체별 결과, 줄바꿈 안 되는 긴
    // 라벨+타임스탬프 한 줄) 중 "그 순간 더 넓은 쪽"이 전체 폭을 정했다.
    // 화살표를 눌러 패널이 열리면 패널의 더 넓은 내용 기준 폭으로 늘어났다가
    // (버튼도 같이 넓어짐), 패널을 닫으면 버튼 줄의 좁은 내용 기준 폭으로
    // 줄어드는(버튼도 같이 좁아짐) 게 "화살표 클릭 전/후 버튼 크기가 달라진다"
    // 버그의 정체였다. w-full 로 폭을 부모(사이드바)가 준 자리에 고정하면
    // 아래 패널이 있든 없든 버튼 줄의 너비가 항상 같다.
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      <WorkingBadge open={phase === "running"} />
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={start}
          disabled={disabled}
          title="매체 API 에서 데이터를 다시 가져옵니다 (몇 분 걸립니다)"
          className={cn(
            "flex h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line bg-surface font-sans text-[12px] font-semibold text-ink-sub hover:border-transparent hover:bg-primary-tint hover:text-primary-dark dark:border-[#243352] dark:bg-[#141E33] dark:text-[#9EACC9]",
            disabled && "cursor-default opacity-50",
            phase === "failed" && "text-bad",
          )}
        >
          <RefreshCw size={13} strokeWidth={2.25} className={phase === "running" ? "animate-spin" : undefined} />
          {label}
        </button>
        {/* 이 토글 버튼을 sourceNames 유무에 따라 아예 안 그리면(이전 구현),
            그게 나타나는 순간 "지금 갱신" 버튼이 flex-1 로 다시 계산되며 폭이
            바뀐다 — 누르기 전/후 버튼 크기가 달라지는 버그였다. sources 가
            없을 때도 자리(공간)는 항상 차지하되 안 보이게(invisible)만 해서
            옆 버튼의 flex-1 폭 계산이 항상 같게 유지되도록 고쳤다. */}
        <button
          type="button"
          onClick={() => setShowDetail((v) => !v)}
          disabled={sourceNames.length === 0}
          title="매체별 마지막 수집 결과 보기"
          className={cn(
            "flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-line bg-surface text-[12px] text-ink-sub hover:border-transparent hover:bg-primary-tint hover:text-primary-dark dark:border-[#243352] dark:bg-[#141E33] dark:text-[#9EACC9]",
            sourceNames.length === 0 && "invisible",
          )}
        >
          {showDetail ? "▲" : "▾"}
        </button>
      </div>
      {showDetail && sourceNames.length > 0 && (
        <div className="flex flex-col gap-1 rounded-[10px] border border-line bg-bg p-2 text-[10.5px] leading-snug dark:border-[#243352] dark:bg-[#0C1424]">
          {sourceNames.map((name) => {
            const st = sources[name]
            const ok = String(st?.status).startsWith("ok")
            return (
              <div key={name} className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span className={cn("inline-block h-[6px] w-[6px] shrink-0 rounded-full", ok ? "bg-good" : "bg-bad")} />
                  <span className="font-semibold text-ink-sub">{SOURCE_LABELS[name] ?? name}</span>
                  {st?.at && <span className="text-ink-faint">{st.at}</span>}
                </div>
                <div className={cn("break-words pl-[13px]", ok ? "text-ink-faint" : "text-bad")}>
                  {st?.status || "(수집 이력 없음)"}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
