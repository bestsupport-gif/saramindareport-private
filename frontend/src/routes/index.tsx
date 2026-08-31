import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { TopBar, Card, KpiCards, SectionRow, StatusPill } from "#/components/ui"
import { aggregateMetrics, fmt, type MetricDef } from "#/lib/report"

export const Route = createFileRoute("/")({
  component: SummaryPage,
})

// Summary 전용: 매체마다 필드명이 달라서(spend vs cost 등) 공통 필드로 정규화한 뒤 합산합니다.
interface NormalizedRow {
  spend: number
  clicks: number
  impressions: number
}

const SUMMARY_METRIC_DEFS: MetricDef[] = [
  { key: "spend", label: "지출", unit: "원", color: "#322470", raw: true },
  { key: "clicks", label: "클릭", unit: "건", color: "#BB240A", raw: true },
  { key: "impressions", label: "노출", unit: "건", color: "#0EA5B7", raw: true },
]

// 대시보드에 실제로 연결된 매체 소스 목록 (백엔드 /api/reports/{source} 기준)
const MEDIA_SOURCES: { source: string; label: string }[] = [
  { source: "meta", label: "Meta" },
  { source: "taboola", label: "Taboola" },
  { source: "rtbhouse", label: "RTBH" },
  { source: "reward", label: "Reward" },
  { source: "criteo", label: "Criteo" },
  { source: "asa", label: "ASA" },
  { source: "google-ads", label: "Google Ads" },
]

function normalizeRow(row: Record<string, any>): NormalizedRow {
  return {
    spend: Number(row.spend ?? row.cost ?? 0),
    clicks: Number(row.clicks ?? row.click ?? 0),
    impressions: Number(row.impressions ?? row.impression ?? 0),
  }
}

async function fetchAnySource(source: string) {
  // fetchReport 타입이 일부 소스만 허용하고 있어서, Summary 는 백엔드를 직접 호출합니다.
  const res = await fetch(`/api/reports/${source}`, { cache: "no-store" })
  if (!res.ok) throw new Error(`failed to fetch ${source}`)
  return res.json() as Promise<{ updatedAt?: string; rows?: Record<string, any>[] }>
}

function SummaryPage() {
  const [loading, setLoading] = useState(true)
  const [perMedia, setPerMedia] = useState<{ label: string; totals: Record<string, number>; ok: boolean }[]>([])
  const [grandTotals, setGrandTotals] = useState<Record<string, number>>({})
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const results = await Promise.allSettled(MEDIA_SOURCES.map((m) => fetchAnySource(m.source)))
      if (cancelled) return

      const allNormalizedRows: NormalizedRow[] = []
      const perMediaResult: { label: string; totals: Record<string, number>; ok: boolean }[] = []
      let latestUpdatedAt: string | null = null

      results.forEach((result, idx) => {
        const label = MEDIA_SOURCES[idx].label
        if (result.status === "fulfilled") {
          const data = result.value
          const rows = (data.rows || []).map(normalizeRow)
          allNormalizedRows.push(...rows)
          const totals = aggregateMetrics(rows, SUMMARY_METRIC_DEFS)
          perMediaResult.push({ label, totals, ok: true })
          if (data.updatedAt && (!latestUpdatedAt || data.updatedAt > latestUpdatedAt)) {
            latestUpdatedAt = data.updatedAt
          }
        } else {
          perMediaResult.push({ label, totals: {}, ok: false })
        }
      })

      setPerMedia(perMediaResult)
      setGrandTotals(aggregateMetrics(allNormalizedRows, SUMMARY_METRIC_DEFS))
      setUpdatedAt(latestUpdatedAt)
      setLoading(false)
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  const connectedCount = perMedia.filter((m) => m.ok).length

  return (
    <section>
      <TopBar
        title="Summary"
        desc="CPI · DA 매체별 광고 성과 개요"
        right={
          <StatusPill ok={!loading && connectedCount > 0}>
            {loading ? "데이터 불러오는 중..." : `연동된 매체 ${connectedCount}/${MEDIA_SOURCES.length}개${updatedAt ? ` · 최신 갱신 ${new Date(updatedAt).toLocaleString("ko-KR")}` : ""}`}
          </StatusPill>
        }
      />

      <KpiCards metricDefs={SUMMARY_METRIC_DEFS} totals={grandTotals} />

      <SectionRow title="▶ 매체별 요약" hint="현재 연동 완료된 매체 기준 (전체 기간 누적)" />
      <Card>
        <table className="data-table">
          <thead>
            <tr>
              <th>매체</th>
              <th>지출</th>
              <th>클릭</th>
              <th>노출</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody>
            {perMedia.map((m) => (
              <tr key={m.label}>
                <td>{m.label}</td>
                <td>{m.ok ? fmt(m.totals.spend) : "—"}</td>
                <td>{m.ok ? fmt(m.totals.clicks) : "—"}</td>
                <td>{m.ok ? fmt(m.totals.impressions) : "—"}</td>
                <td>{m.ok ? "✅ 연동됨" : "⚠ 데이터 없음"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  )
}
