// scripts/fetch-google-ads.js
// Google Ads API로 캠페인 일별 성과를 가져와서 scripts/google-ads.json으로 저장합니다.
//
// 필요 환경변수: GOOGLE_ADS_DEVELOPER_TOKEN, GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET,
//              GOOGLE_ADS_REFRESH_TOKEN, GOOGLE_ADS_LOGIN_CUSTOMER_ID
//
// 참고: 별도의 "조회 대상 계정 ID(Customer ID)"를 안 주셔서, GOOGLE_ADS_LOGIN_CUSTOMER_ID를
// login-customer-id 헤더와 조회 대상 계정 ID 양쪽에 동일하게 사용했습니다.
// 만약 MCC(대행사 상위 계정) 밑에 실제 사람인 계정이 별도로 있다면, 그 계정의 Customer ID를
// 알려주시면 바로 분리해드릴게요.

const fs = require('fs');
const path = require('path');

const DEVELOPER_TOKEN = process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
const CLIENT_ID = process.env.GOOGLE_ADS_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_ADS_CLIENT_SECRET;
const REFRESH_TOKEN = process.env.GOOGLE_ADS_REFRESH_TOKEN;
const LOGIN_CUSTOMER_ID = (process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || '').replace(/-/g, '');
const API_VERSION = 'v25';
const OUTPUT_PATH = path.join(__dirname, 'google-ads.json');

if (!DEVELOPER_TOKEN || !CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN || !LOGIN_CUSTOMER_ID) {
  console.error('GOOGLE_ADS_DEVELOPER_TOKEN / GOOGLE_ADS_CLIENT_ID / GOOGLE_ADS_CLIENT_SECRET / GOOGLE_ADS_REFRESH_TOKEN / GOOGLE_ADS_LOGIN_CUSTOMER_ID 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`CLIENT_ID 길이: ${CLIENT_ID.length}자 / LOGIN_CUSTOMER_ID: ${LOGIN_CUSTOMER_ID} (토큰 값은 보안상 출력하지 않습니다)`);

async function getAccessToken() {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: REFRESH_TOKEN,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google OAuth 토큰 발급 실패: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  return json.access_token;
}

async function fetchCampaignDaily(token) {
  const query = `
    SELECT campaign.name, segments.date, metrics.clicks, metrics.impressions,
           metrics.cost_micros, metrics.conversions
    FROM campaign
    WHERE segments.date DURING LAST_30_DAYS
      AND campaign.status != 'REMOVED'
  `.replace(/\s+/g, ' ').trim();

  const url = `https://googleads.googleapis.com/${API_VERSION}/customers/${LOGIN_CUSTOMER_ID}/googleAds:searchStream`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'developer-token': DEVELOPER_TOKEN,
      'login-customer-id': LOGIN_CUSTOMER_ID,
    },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Ads 리포트 조회 실패: HTTP ${res.status} ${text.slice(0, 500)}`);
  }
  return res.json();
}

async function main() {
  const token = await getAccessToken();
  console.log('Google Ads 토큰 발급 완료');

  const chunks = await fetchCampaignDaily(token);
  console.log('Google Ads 응답 원본(앞부분):', JSON.stringify(chunks).slice(0, 800));

  const chunkArray = Array.isArray(chunks) ? chunks : [chunks];
  const rawResults = chunkArray.flatMap((c) => c.results || []);

  const rows = rawResults.map((r) => ({
    date: r.segments ? r.segments.date : '',
    campaign: r.campaign ? r.campaign.name : '',
    clicks: Number((r.metrics && r.metrics.clicks) || 0),
    impressions: Number((r.metrics && r.metrics.impressions) || 0),
    cost: Number((r.metrics && r.metrics.costMicros) || 0) / 1000000,
    conversions: Number((r.metrics && r.metrics.conversions) || 0),
  }));

  const output = {
    updatedAt: new Date().toISOString(),
    customerId: LOGIN_CUSTOMER_ID,
    rows,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 원본 행 ${rows.length}건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
