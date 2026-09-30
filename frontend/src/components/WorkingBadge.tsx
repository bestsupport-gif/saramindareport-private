// "지금 갱신" 진행 중 화면 중앙에 떠 있는 작은 로딩 배지. 처음엔 카드+오브
// 애니메이션이 있는 큰 모달이었는데, 두 차례 요청으로 지금 모양으로 정리됐다:
// (1) 오버레이/배경 딤 처리가 표의 sticky/hover 셀과 겹쳐 색이 이상하게 보이는
//     버그가 있어 오버레이 자체를 없앴고,
// (2) 큰 흰 카드 대신 다크 테마의 작은 알약(pill) 배지 — 왼쪽엔 점들이 성긴
//     원형으로 흩뿌려져 반짝이는 클러스터(순수 SVG+CSS), 오른쪽엔 "Working"
//     + 늘었다 줄었다 하는 점(...) 텍스트 — 로 바뀌었다.
// 외부 라이브러리/npm 패키지 없이 전부 이 파일 + styles.css 의 dot-twinkle
// keyframe 만으로 구현했다(설치가 막혀 있던 걸 감안해 아예 의존하지 않게 함).
// RefreshButton 이 사이드바에 한 번만 마운트돼 모든 탭 공통으로 쓰이므로,
// 여기 붙이는 것만으로 갱신 버튼이 있는 모든 탭에 자동 적용된다.
import { useEffect, useState } from "react"

// 점 클러스터 좌표 — 28x28 뷰박스 안에 무작위처럼 보이게 미리 정해둔 위치.
// 매 렌더마다 값이 바뀌면 산만해 보여서 고정 배열로 둔다. delay/dur 를 조금씩
// 달리 줘서 반짝임이 동시에 켜졌다 꺼지지 않고 순차적으로 보이게 한다.
const DOTS = [
  { cx: 14, cy: 4, r: 1.6, delay: 0.0, dur: 1.6 },
  { cx: 19, cy: 5, r: 1.2, delay: 0.3, dur: 1.9 },
  { cx: 9, cy: 6, r: 1.4, delay: 0.6, dur: 1.5 },
  { cx: 23, cy: 9, r: 1.0, delay: 0.9, dur: 1.7 },
  { cx: 5, cy: 10, r: 1.3, delay: 1.2, dur: 1.8 },
  { cx: 14, cy: 9, r: 1.7, delay: 0.15, dur: 1.6 },
  { cx: 20, cy: 13, r: 1.1, delay: 0.45, dur: 2.0 },
  { cx: 8, cy: 14, r: 1.5, delay: 0.75, dur: 1.5 },
  { cx: 14, cy: 14, r: 1.8, delay: 1.05, dur: 1.7 },
  { cx: 24, cy: 16, r: 1.2, delay: 1.35, dur: 1.9 },
  { cx: 4, cy: 17, r: 1.0, delay: 0.2, dur: 1.6 },
  { cx: 18, cy: 19, r: 1.4, delay: 0.5, dur: 1.8 },
  { cx: 10, cy: 20, r: 1.2, delay: 0.85, dur: 1.7 },
  { cx: 14, cy: 23, r: 1.6, delay: 1.15, dur: 1.5 },
  { cx: 20, cy: 24, r: 1.0, delay: 1.4, dur: 1.9 },
  { cx: 7, cy: 24, r: 1.1, delay: 0.65, dur: 1.6 },
]

function useWorkingDots(active: boolean) {
  const [count, setCount] = useState(1)
  useEffect(() => {
    if (!active) return
    setCount(1)
    const id = setInterval(() => setCount((c) => (c % 4) + 1), 450)
    return () => clearInterval(id)
  }, [active])
  return ".".repeat(count)
}

export function WorkingBadge({ open, label = "Working" }: { open: boolean; label?: string }) {
  const dots = useWorkingDots(open)
  if (!open) return null
  return (
    // pointer-events-none — 배경(차트·표)의 클릭·hover 를 전혀 막지 않는다.
    // 배경을 딤 처리하지도 않는다(이전 버전의 오버레이가 표 셀 색상과 겹쳐
    // 이상하게 보이던 버그의 근본 원인이라, 아예 배경 요소 자체를 없앴다).
    <div className="pointer-events-none fixed left-1/2 top-1/2 z-[1000] -translate-x-1/2 -translate-y-1/2">
      <div className="flex items-center gap-2.5 rounded-full bg-[#1a1a1a] py-2.5 pl-2.5 pr-4 shadow-[0_12px_30px_rgba(0,0,0,.4)]">
        <svg width="28" height="28" viewBox="0 0 28 28" className="shrink-0">
          {DOTS.map((d, i) => (
            <circle
              key={i}
              cx={d.cx}
              cy={d.cy}
              r={d.r}
              fill="#f2f2f2"
              style={{
                animation: `dot-twinkle ${d.dur}s ease-in-out ${d.delay}s infinite`,
              }}
            />
          ))}
        </svg>
        <span className="font-sans text-[13px] font-medium text-[#cccccc]">
          {label}
          <span className="inline-block min-w-[3.2ch] text-left">{dots}</span>
        </span>
      </div>
    </div>
  )
}
