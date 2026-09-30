// "지금 갱신" 진행 중 화면 중앙에 떠 있는 작은 로딩 배지 — 세 차례 요청을 거쳐
// 지금 모양으로 정리됐다: (1) 배경 오버레이/딤 처리가 표의 sticky/hover 셀과
// 겹쳐 색이 이상하게 보이는 버그가 있어 오버레이 자체를 없앴고, (2) 그 다음
// SVG 점 클러스터로 만들었다가, (3) 디자인 핸드오프(레퍼런스 HTML + README)로
// 받은 정확한 스펙 — <canvas> 기반 46점 구체 애니메이션 — 으로 교체했다.
// 아래 포인트 생성/그리기 로직은 그 핸드오프의 알고리즘을 그대로 포팅한 것이다
// (의존성 없는 Option B). 외부 npm 패키지는 쓰지 않는다.
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

interface OrbPoint {
  x: number
  y: number
  z: number
  ph: number // phase
  sp: number // per-point speed multiplier
}

const ORB_SIZE = 64
const ORB_SCALE = ORB_SIZE / 48 // 지오메트리(반지름 등)는 원래 48px 기준으로 맞춰진 값이라 비례 확대
const N_POINTS = 46

// 구 표면에 46개 점을 고르게(피보나치 격자) 뿌린다 — 위상(ph)·속도(sp)는
// 점마다 달라야 반짝임이 기계적으로 안 보이므로 무작위. 컴포넌트 마운트 시
// 한 번만 생성해서 고정한다(매 프레임은커녕 매 렌더에도 다시 만들면 안 됨).
function generatePoints(): OrbPoint[] {
  const pts: OrbPoint[] = []
  for (let i = 0; i < N_POINTS; i++) {
    const y = 1 - (i / (N_POINTS - 1)) * 2
    const r = Math.sqrt(1 - y * y)
    const th = i * 2.39996
    pts.push({
      x: Math.cos(th) * r,
      y,
      z: Math.sin(th) * r,
      ph: Math.random() * 6.28,
      sp: 0.6 + Math.random() * 0.8,
    })
  }
  return pts
}

function drawOrb(canvas: HTMLCanvasElement, pts: OrbPoint[], now: number, speed: number, dark: boolean) {
  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== ORB_SIZE * dpr) {
    canvas.width = ORB_SIZE * dpr
    canvas.height = ORB_SIZE * dpr
  }
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, ORB_SIZE, ORB_SIZE)

  const t = (now / 1000) * speed
  const a = t * 0.9
  const b = Math.sin(t * 0.5) * 0.5
  const ca = Math.cos(a)
  const sa = Math.sin(a)
  const cb = Math.cos(b)
  const sb = Math.sin(b)

  for (const p of pts) {
    const breathe = 1 + 0.18 * Math.sin(t * 2.2 * p.sp + p.ph)
    const x = p.x * ca - p.z * sa
    let z = p.x * sa + p.z * ca
    let y = p.y
    const y2 = y * cb - z * sb
    z = y * sb + z * cb
    y = y2
    const R = 17 * ORB_SCALE * breathe
    const px = ORB_SIZE / 2 + x * R
    const py = ORB_SIZE / 2 + y * R
    const d = (z + 1) / 2
    const tw = 0.6 + 0.4 * Math.sin(t * 5 * p.sp + p.ph)
    // 가장 밝은 점(카메라 쪽으로 가장 가까운 d=1, 반짝임 최고조 tw=1)은
    // 정확히 불투명 순백(rgba(255,255,255,1))이 되도록 계수를 맞췄다
    // (0.12 + 0.88*1)*1 = 1. 어둡고 멀리 있는 점은 여전히 옅게 반짝인다.
    ctx.fillStyle = dark
      ? `rgba(255,255,255,${(0.12 + 0.88 * d) * tw})`
      : `rgba(40,40,40,${(0.15 + 0.75 * d) * tw})`
    ctx.beginPath()
    ctx.arc(px, py, (0.5 + d * 1.1) * ORB_SCALE, 0, Math.PI * 2)
    ctx.fill()
  }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReduced(mq.matches)
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  return reduced
}

function useWorkingDots(active: boolean, frozen: boolean) {
  const [count, setCount] = useState(frozen ? 3 : 1)
  useEffect(() => {
    if (!active || frozen) return
    setCount(1)
    const id = setInterval(() => setCount((c) => (c % 4) + 1), 400)
    return () => clearInterval(id)
  }, [active, frozen])
  return ".".repeat(count)
}

export function WorkingBadge({ open, speed = 1, dark = true }: { open: boolean; speed?: number; dark?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ptsRef = useRef<OrbPoint[] | null>(null)
  if (!ptsRef.current) ptsRef.current = generatePoints()
  const rafRef = useRef<number | null>(null)
  const reducedMotion = useReducedMotion()
  const dots = useWorkingDots(open, reducedMotion)

  useEffect(() => {
    if (!open) return
    const canvas = canvasRef.current
    const pts = ptsRef.current
    if (!canvas || !pts) return
    if (reducedMotion) {
      // 정적 프레임 한 장만 그리고 rAF 루프는 아예 안 돈다(prefers-reduced-motion).
      drawOrb(canvas, pts, 0, speed, dark)
      return
    }
    const loop = (now: number) => {
      drawOrb(canvas, pts, now, speed, dark)
      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    }
  }, [open, reducedMotion, speed, dark])

  if (!open) return null

  // document.body 에 React Portal 로 직접 렌더링한다 — z-index 값만으로는
  // 못 이기는 경우가 있었다(표의 sticky 헤더 등 일부 요소가 자체 stacking
  // context/컴포지팅 레이어로 승격되면, 조상 트리 안에 있는 한 아무리 큰
  // z-index 를 줘도 그 요소보다 아래로 그려질 수 있다). 포탈로 앱 트리
  // 바깥, body 의 마지막 자식으로 꺼내면 그런 조상 stacking context 자체를
  // 안 타므로 이 문제가 구조적으로 사라진다. z-index 는 그래도 최댓값을
  // 유지한다(body 직속 형제 중에 또 뭔가 큰 값을 쓰더라도 이긴다).
  return createPortal(
    <div
      className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      style={{ zIndex: 2147483647 }}
    >
      <div
        role="status"
        aria-live="polite"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 19,
          padding: "13px 37px 13px 19px",
          borderRadius: 999,
          background: "rgba(29,29,29,0.85)",
          border: "1px solid #262626",
        }}
      >
        <canvas
          ref={canvasRef}
          width={ORB_SIZE}
          height={ORB_SIZE}
          style={{ width: ORB_SIZE, height: ORB_SIZE }}
        />
        <span
          style={{
            fontSize: 24,
            fontWeight: 600,
            color: "#FFFFFF",
            letterSpacing: "-0.01em",
            minWidth: 142,
            display: "inline-block",
          }}
        >
          Working{dots}
        </span>
      </div>
    </div>,
    document.body,
  )
}
