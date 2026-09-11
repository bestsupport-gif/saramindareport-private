import { createFileRoute } from "@tanstack/react-router"
import { SimpleReport, type MultiSourceSpec } from "#/components/SimpleReport"
import { CPI_MMP_METRIC_DEFS, type MetricDef } from "#/lib/report"
import type { ReportRow } from "#/lib/api"

// 매체 지표(설치/클릭/노출/지출)는 새로 안 가져온다 — 이미 정상 동작 중인 ASA/
// Google Ads 탭이 쓰는 소스를 그대로 재사용한다("cpi-integrated" 를 CPI_Raw_Fin
// 시트에서 통째로 새로 읽으려다, 그 시트가 아직 서비스계정 공유가 안 돼 있어서
// 지출/설치/클릭이 전부 0으로 나오던 문제를 이렇게 고쳤다). CPI_Raw_Fin 에서는
// MMP 퍼널 지표만 가져와(fetch-cpi-mmp.js) channel 로 옆에 붙인다.
//
// ASA=달러/Google Ads=원 이라 지출을 하나의 "spend" 필드로 합치면(원+달러가
// 섞여) 의미 없는 합계가 나온다 — spendUSD/spendKRW 두 필드로 나눠서, 각
// 채널 행에서 자기 통화만 값이 들어가고 나머지는 0 이 되게 한다(합산해도 안전).
const SOURCES: MultiSourceSpec[] = [
  {
    source: "asa",
    channel: "ASA",
    normalize: (r: ReportRow): ReportRow => ({
      ...r,
      install: Number(r.installs) || 0,
      click: Number(r.clicks) || 0,
      impression: Number(r.impressions) || 0,
      spendUSD: Number(r.cost) || 0,
      spendKRW: 0,
    }),
  },
  {
    source: "google-ads",
    channel: "Google Ads",
    normalize: (r: ReportRow): ReportRow => ({
      ...r,
      install: Number(r.conversions) || 0,
      click: Number(r.clicks) || 0,
      impression: Number(r.impressions) || 0,
      spendUSD: 0,
      spendKRW: Number(r.cost) || 0,
    }),
  },
]

const CPI_INTEGRATED_METRIC_DEFS: MetricDef[] = [
  { key: "install", label: "설치", unit: "건", color: "#BB240A", raw: true },
  { key: "click", label: "클릭", unit: "건", color: "#0EA5B7", raw: true },
  { key: "impression", label: "노출", unit: "건", color: "#3E9A63", raw: true },
  { key: "spendUSD", label: "지출(ASA)", unit: "달러", color: "#322470", raw: true, decimals: 2 },
  { key: "spendKRW", label: "지출(Google Ads)", unit: "원", color: "#8B5CF6", raw: true },
]

export const Route = createFileRoute("/cpi-integrated")({
  component: () => (
    <SimpleReport
      config={{
        prefix: "cpi-integrated",
        source: SOURCES,
        title: "CPI 통합",
        badge: "CPI",
        desc: "ASA + Google Ads 매체 성과에 MMP(Airbridge) 퍼널 지표를 붙여서 보여줍니다",
        metricDefs: CPI_INTEGRATED_METRIC_DEFS,
        dimension: { key: "channel", label: "채널" },
        dimensionUi: "multiselect",
        // ⚠ CPI_Raw_Fin 시트의 Channel 값이 실제로 이 문자열들인지 확인 못 했다
        // (라이브 시트를 열어보지 못한 채 작업) — 다르면 이 match 배열만 고치면
        // 된다. as 값은 위 SOURCES 의 channel 라벨과 똑같이 맞춰야 채널별 표에서
        // 같은 행으로 합쳐진다("ASA" 매체 행과 "asa" MMP 행이 안 갈라지도록).
        // 그리고 이 스프레드시트는 아직 서비스계정 공유가 안 됐을 수 있다 —
        // 그런 동안은 MMP 열만 비어 보이고 위 매체 지표는 정상 표시된다.
        mmpMerge: {
          map: [
            { match: ["asa", "apple search ads"], as: "ASA" },
            { match: ["google ads", "googleads"], as: "Google Ads" },
          ],
          source: "cpi-mmp",
          metricDefs: CPI_MMP_METRIC_DEFS,
        },
        emptyText: "⚠ 아직 수집된 데이터가 없습니다 (ASA/Google Ads 탭에서 먼저 수집이 필요합니다)",
      }}
    />
  ),
})
