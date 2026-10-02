import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { AlertTriangle } from "lucide-react"
import { Card, TopBar } from "#/components/ui"
import { fetchSettings, saveAsaFxRate, saveYoutubeSubscriberFallback } from "#/lib/api"

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
})

function AsaFxRateSetting() {
  const [rate, setRate] = useState("")
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle")

  useEffect(() => {
    fetchSettings()
      .then((s) => {
        if (s.asaFxRate != null) setRate(String(s.asaFxRate))
        setUpdatedAt(s.asaFxRateUpdatedAt)
      })
      .catch(() => {})
  }, [])

  const onSave = async () => {
    const n = Number(rate)
    if (!Number.isFinite(n) || n <= 0) {
      setStatus("error")
      return
    }
    setStatus("saving")
    try {
      const s = await saveAsaFxRate(n)
      setUpdatedAt(s.asaFxRateUpdatedAt)
      setStatus("saved")
    } catch {
      setStatus("error")
    }
  }

  return (
    <Card className="mt-4">
      <div className="text-[13px] font-semibold">ASA 지출 원화 환산 — 최후 수단 폴백 환율</div>
      <div className="mt-1.5 text-[11.5px] leading-relaxed text-ink-faint">
        ASA 탭은 기본적으로 Frankfurter API(api.frankfurter.app, 인증키 불필요)로
        날짜별 USD→KRW 환율을 자동 조회해서 그날그날 다른 환율로 환산합니다(주말·
        공휴일은 직전 영업일 환율로 채움). 여기 입력하는 값은 그 API 호출 자체가
        완전히 실패했을 때만 쓰이는 최후 폴백입니다 — 비워두면 그 경우 1,400원/달러로
        계산해 "지출(원화 환산·추정)"이라고 표시합니다. 평소엔 이 값을 몰라도 됩니다.
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={rate}
          onChange={(e) => { setRate(e.target.value); setStatus("idle") }}
          placeholder="예: 1350.50"
          className="w-[160px] rounded-lg border border-line bg-surface px-2.5 py-[7px] font-sans text-[12.5px] text-ink dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"
        />
        <span className="text-[11.5px] text-ink-faint">원 / 1달러</span>
        <button
          type="button"
          onClick={onSave}
          disabled={status === "saving"}
          className="cursor-pointer rounded-lg border border-primary bg-primary-tint px-3.5 py-[7px] font-sans text-[12.5px] font-bold text-primary-dark disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1C2B4A] dark:text-[#8AAEFF]"
        >
          저장
        </button>
        {status === "saved" && <span className="text-[11.5px] font-semibold text-good">저장됐습니다</span>}
        {status === "error" && <span className="text-bad text-[11.5px] font-semibold">저장 실패 — 값을 확인해주세요</span>}
      </div>
      {updatedAt && (
        <div className="mt-2 text-[11px] text-ink-faint">마지막 저장: {updatedAt}</div>
      )}
    </Card>
  )
}

function YoutubeSubscriberFallbackSetting() {
  const [count, setCount] = useState("")
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle")

  useEffect(() => {
    fetchSettings()
      .then((s) => {
        if (s.youtubeSubscriberFallback != null) setCount(String(s.youtubeSubscriberFallback))
        setUpdatedAt(s.youtubeSubscriberFallbackUpdatedAt)
      })
      .catch(() => {})
  }, [])

  const onSave = async () => {
    const n = Number(count)
    if (!Number.isFinite(n) || n <= 0) {
      setStatus("error")
      return
    }
    setStatus("saving")
    try {
      const s = await saveYoutubeSubscriberFallback(Math.round(n))
      setUpdatedAt(s.youtubeSubscriberFallbackUpdatedAt)
      setStatus("saved")
    } catch {
      setStatus("error")
    }
  }

  return (
    <Card className="mt-4">
      <div className="text-[13px] font-semibold">VVC 탭 — 유튜브 구독자 수 폴백 값</div>
      <div className="mt-1.5 text-[11.5px] leading-relaxed text-ink-faint">
        VVC 탭은 기본적으로 YouTube Data API로 "사람인" 채널(@ch_saramin)의 실시간 구독자
        수를 조회합니다(60분 캐싱). 여기 입력하는 값은 YOUTUBE_API_KEY 가 없거나 API 호출이
        실패했을 때만 쓰이는 폴백입니다 — 비워두면 그 경우 12,000(기존 더미값)으로 표시됩니다.
        실제 구독자 수를 알고 계시면 여기 입력해두시면 API 연동 전까지도 실제에 가까운 값이
        보입니다.
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <input
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          value={count}
          onChange={(e) => { setCount(e.target.value); setStatus("idle") }}
          placeholder="예: 48200"
          className="w-[160px] rounded-lg border border-line bg-surface px-2.5 py-[7px] font-sans text-[12.5px] text-ink dark:border-[#243352] dark:bg-[#141E33] dark:text-[#E9EFFC]"
        />
        <span className="text-[11.5px] text-ink-faint">명</span>
        <button
          type="button"
          onClick={onSave}
          disabled={status === "saving"}
          className="cursor-pointer rounded-lg border border-primary bg-primary-tint px-3.5 py-[7px] font-sans text-[12.5px] font-bold text-primary-dark disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1C2B4A] dark:text-[#8AAEFF]"
        >
          저장
        </button>
        {status === "saved" && <span className="text-[11.5px] font-semibold text-good">저장됐습니다</span>}
        {status === "error" && <span className="text-bad text-[11.5px] font-semibold">저장 실패 — 값을 확인해주세요</span>}
      </div>
      {updatedAt && (
        <div className="mt-2 text-[11px] text-ink-faint">마지막 저장: {updatedAt}</div>
      )}
    </Card>
  )
}

function SettingsPage() {
  return (
    <section>
      <TopBar title="연동 설정" desc="각 매체 API 인증 정보 등록 안내" />
      <Card>
        <div className="text-[13px] font-semibold">필요한 인증 정보 목록</div>
        <div className="mt-3 text-[11.5px] leading-loose text-ink-faint">
          <b className="text-ink dark:text-[#E9EFFC]">메타(Facebook)</b> — META_ACCESS_TOKEN, META_AD_ACCOUNT_ID
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">Taboola</b> — TABOOLA_CLIENT_ID, TABOOLA_CLIENT_SECRET
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">ASA</b> — Apple Search Ads API 인증서/키
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">Google Ads</b> — Developer Token, OAuth Client ID/Secret, Refresh Token, Customer ID
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">Criteo</b> — CRITEO_CLIENT_ID, CRITEO_CLIENT_SECRET
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">리워드 5개 매체</b> — 각 매체별 로그인 정보 (Apps Script 스크립트 속성값과 동일)
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">Appier · Inmobi</b> — 시크릿 불필요. 구글시트/
          에어브릿지 자동 연동을 계속 시도했지만 문제가 반복돼, 각 탭 화면의 "엑셀 업로드"
          버튼으로 매체 콘솔에서 내려받은 리포트(.xlsx)를 직접 올리는 방식으로 바꿨다. 업로드한
          값은 서버(PVC)에 저장되어 다음에 다시 들어와도 그대로 보인다 — 다시 올리기 전까진
          마지막 업로드본이 유지된다.
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">CPI·DA MMP(에어브릿지) 퍼널</b> — 기본적으로 시크릿
          불필요. 에어브릿지 쉐어링크는 구글시트 공유 권한과 무관한 공개 CSV 엔드포인트라 백엔드가
          바로 받아온다. 단 DA MMP 의 인모비 필터링 규칙 하나(MMP_INDEX 화이트리스트)만은 여전히
          구글시트를 읽으므로 GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY(구글 서비스
          계정)가 필요하다 — 이 계정을 MMP_INDEX 탭이 있는 스프레드시트에 "뷰어"로 공유해야
          한다. Appier·Inmobi 탭 자체와는 이제 무관하다.
        </div>
        <div className="mt-3.5 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-bad">
          <AlertTriangle size={14} strokeWidth={2} className="mt-[1px] shrink-0" />
          <span>이 값들은 GitHub 저장소의 "Secrets"(암호화 저장)에만 등록해서 사용합니다 — 대시보드 코드나 화면에는 절대 노출되지 않습니다.</span>
        </div>
      </Card>
      <AsaFxRateSetting />
      <YoutubeSubscriberFallbackSetting />
    </section>
  )
}
