// scripts/fetch-asa.js
// Apple Search Ads API로 캠페인 일별 성과를 가져와서 scripts/asa.json으로 저장합니다.
//
// 필요 환경변수: ASA_CLIENT_ID, ASA_KEY_ID, ASA_PRIVATE_KEY
// org_id(1174250)는 비밀값이 아니라 여기 코드에 직접 넣었습니다.
//
// 인증 방식: ES256으로 서명한 JWT를 client_secret으로 사용하는 OAuth2 client_credentials 흐름
// (Apple 공식 문서 기준). team_id는 별도로 안 주셔서 client_id와 동일하다고 가정했습니다 —
// 만약 로그인 실패하면 team_id가 client_id와 다른 값일 가능성이 높으니 확인 부탁드립니다.
//
// 지출(USD) 원화 환산은 이 스크립트 책임이 아니다 — 한국수출입은행 API로 날짜별
// 매매기준율을 자동 조회하는 방식을 시도했었지만(인증키 발급/등록이 번거롭다는
// 이유로) 취소되고, "월 마감 환율(고정값)을 관리자가 직접 입력" 방식으로
// 바뀌었다. 그 고정 환율 값은 /api/settings 에 저장되고, ASA 탭(프론트)이
// 지출(USD) 합계에 곱해서 보여준다 — main.py 참고.

const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

const CLIENT_ID = process.env.ASA_CLIENT_ID;
const KEY_ID = process.env.ASA_KEY_ID;
const PRIVATE_KEY = process.env.ASA_PRIVATE_KEY;
const TEAM_ID = process.env.ASA_TEAM_ID || CLIENT_ID;
const ORG_ID = '1174250';
const OUTPUT_PATH = path.join(__dirname, 'asa.json');
const DAYS_BACK = 30;

if (!CLIENT_ID || !KEY_ID || !PRIVATE_KEY) {
  console.error('ASA_CLIENT_ID / ASA_KEY_ID / ASA_PRIVATE_KEY 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`CLIENT_ID 길이: ${CLIENT_ID.length}자 / KEY_ID 길이: ${KEY_ID.length}자 (값 자체는 보안상 출력하지 않습니다)`);

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

function buildClientSecretJwt() {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    {
      sub: CLIENT_ID,
      aud: 'https://appleid.apple.com',
      iat: now,
      exp: now + 60 * 5,
      iss: TEAM_ID,
    },
    PRIVATE_KEY,
    { algorithm: 'ES256', header: { kid: KEY_ID, alg: 'ES256' } }
  );
}

async function getAccessToken() {
  const clientSecret = buildClientSecretJwt();
  const res = await fetch('https://appleid.apple.com/auth/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: CLIENT_ID,
      client_secret: clientSecret,
      scope: 'searchadsorg',
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`ASA 토큰 발급 실패: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  return json.access_token;
}

async function fetchCampaignReport(token, startDate, endDate) {
  const url = 'https://api.searchads.apple.com/api/v5/reports/campaigns';
  const body = {
    startTime: startDate,
    endTime: endDate,
    granularity: 'DAILY',
    selector: { orderBy: [{ field: 'countryOrRegion', sortOrder: 'ASCENDING' }] },
    groupBy: ['countryOrRegion'],
    timeZone: 'ORTZ',
    returnRowTotals: true,
    returnGrandTotals: true,
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-AP-Context': `orgId=${ORG_ID}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`ASA 캠페인 리포트 조회 실패: HTTP ${res.status} ${text.slice(0, 500)}`);
  }
  return res.json();
}

async function main() {
  const token = await getAccessToken();
  console.log('ASA 토큰 발급 완료');

  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - DAYS_BACK);

  const report = await fetchCampaignReport(token, ymd(start), ymd(end));
  console.log('ASA 응답 원본(앞부분):', JSON.stringify(report).slice(0, 800));

  const reportingDataResults = (report.data && report.data.reportingDataResponse && report.data.reportingDataResponse.row) || [];
  const rows = [];
  reportingDataResults.forEach((campaignRow) => {
    const campaignName = campaignRow.metadata ? campaignRow.metadata.campaignName : '';
    const granularity = campaignRow.granularity || [];
    granularity.forEach((g) => {
      rows.push({
        date: (g.date || '').slice(0, 10),
        campaign: campaignName || '',
        impressions: Number((g.impressions) || 0),
        clicks: Number((g.taps) || 0),
        installs: Number((g.totalInstalls) || 0),
        cost: Number((g.localSpend && g.localSpend.amount) || 0),
      });
    });
  });

  const output = {
    updatedAt: new Date().toISOString(),
    orgId: ORG_ID,
    rows,
    rawSample: JSON.stringify(report).slice(0, 2000),
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 원본 행 ${rows.length}건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
