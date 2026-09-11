import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport } from "#/components/SimpleReport"
import type { MetricDef } from "#/lib/report"

// CPI_Raw_Fin 구글시트를 그대로 읽는다 — 매체 지표(Imps./Click/Install/Spent)
// 행과 MMP 퍼널 지표(Total Opens~sign_delete) 행이 섞여 있고 같은 행에 둘 다
// 채워지진 않는다(fetch-cpi-integrated.js 참고). raw 지표를 전부 합산하는 방식은
// 두 종류 행이 섞여 있어도 그대로 맞는다 — 없는 값은 0으로 채워져 있어서다.
const CPI_INTEGRATED_METRIC_DEFS: MetricDef[] = [
  { key: "spend", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "install", label: "설치(매체)", unit: "건", color: "#BB240A", raw: true },
  { key: "click", label: "클릭", unit: "건", color: "#0EA5B7", raw: true },
  { key: "impression", label: "노출", unit: "건", color: "#3E9A63", raw: true },
  { key: "totalOpens", label: "Total Opens(App)", unit: "건", color: "#E4609B", raw: true },
  { key: "uniqueUsers", label: "Unique 유저 수(App)", unit: "건", color: "#8B5CF6", raw: true },
  { key: "installsApp", label: "Installs(App)", unit: "건", color: "#F59E0B", raw: true },
  { key: "login", label: "로그인(App)", unit: "건", color: "#10B981", raw: true },
  { key: "signup", label: "회원가입(App)", unit: "건", color: "#3B82F6", raw: true },
  { key: "applyCompleted", label: "지원완료(App)", unit: "건", color: "#EC4899", raw: true },
  { key: "resumeReg", label: "이력서등록(App)", unit: "건", color: "#14B8A6", raw: true },
  { key: "onboardingCompleted", label: "온보딩완료(App+Web)", unit: "건", color: "#6366F1", raw: true },
  { key: "uninstalls", label: "삭제(App)", unit: "건", color: "#EF4444", raw: true },
  { key: "signDelete", label: "회원탈퇴(App)", unit: "건", color: "#64748B", raw: true },
]

export const Route = createFileRoute("/cpi-integrated")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "cpi-integrated",
        source: "cpi-integrated",
        title: "CPI 통합",
        badge: "CPI",
        desc: "CPI_Raw_Fin 구글시트 연동 — 매체 성과 + MMP(Airbridge) 퍼널 통합",
        metricDefs: CPI_INTEGRATED_METRIC_DEFS,
        dimension: { key: "channel", label: "채널" },
        dimensionUi: "multiselect",
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (Secrets 등록 및 수집 실행 필요)",
      }}
    />
  ),
})
