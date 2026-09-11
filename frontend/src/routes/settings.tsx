import { createFileRoute } from "@tanstack/react-router"
import { Card, TopBar } from "#/components/ui"

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
})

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
          <b className="text-ink dark:text-[#E9EFFC]">ASA 지출 원화 환산</b> — EXIM_AUTHKEY (한국수출입은행
          Open API 인증키, koreaexim.go.kr 에서 무료 발급). 없으면 ASA 수집 자체는 정상 진행되고
          "지출(원화 환산)" 열만 비어 보인다.
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">Google Ads</b> — Developer Token, OAuth Client ID/Secret, Refresh Token, Customer ID
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">Criteo</b> — CRITEO_CLIENT_ID, CRITEO_CLIENT_SECRET
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">리워드 5개 매체</b> — 각 매체별 로그인 정보 (Apps Script 스크립트 속성값과 동일)
          <br />
          <b className="text-ink dark:text-[#E9EFFC]">Appier · Inmobi · DA MMP 퍼널 · CPI MMP 퍼널</b> — GOOGLE_SHEETS_CLIENT_EMAIL,
          GOOGLE_SHEETS_PRIVATE_KEY (구글 서비스 계정). 계정 키는 공용이지만, 이 계정을
          <b> 3개 스프레드시트 각각에</b> "뷰어"로 공유해야 한다 — Appier 시트(DA MMP 퍼널도
          같은 시트의 다른 탭이라 추가 공유 불필요), Inmobi 시트, 그리고 CPI MMP 퍼널이 읽는
          CPI_Raw_Fin 시트는 서로 다른 스프레드시트다. (CPI 통합 탭의 매체 지표 자체는
          ASA/Google Ads 시크릿만 있으면 되고, CPI_Raw_Fin 공유가 안 돼 있어도 정상 표시된다
          — MMP 퍼널 열만 비어 보인다.)
        </div>
        <div className="mt-3.5 text-[11.5px] leading-relaxed text-bad">
          ⚠️ 이 값들은 GitHub 저장소의 "Secrets"(암호화 저장)에만 등록해서 사용합니다 — 대시보드 코드나 화면에는 절대 노출되지 않습니다.
        </div>
      </Card>
    </section>
  )
}
