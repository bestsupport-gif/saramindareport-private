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
// 실제로 지표를 조회할 광고 계정. MCC(관리자 계정)에는 지표를 요청할 수 없다
// — 400 queryError: REQUESTED_METRICS_FOR_MANAGER 로 실패한다. 하위 계정을
// 각각 조회해 합쳐야 한다. 사람인은 사람인SA·사람인_UAC(WB) 두 계정을 쓴다.
const CUSTOMER_IDS = (process.env.GOOGLE_ADS_CUSTOMER_IDS || '')
  .split(',').map((v) => v.replace(/[^0-9]/g, '')).filter(Boolean);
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

async function fetchCampaignDaily(token, customerId) {
  const query = `
    SELECT campaign.name, segments.date, metrics.clicks, metrics.impressions,
           metrics.cost_micros, metrics.conversions
    FROM campaign
    WHERE segments.date DURING LAST_30_DAYS
      AND campaign.status != 'REMOVED'
  `.replace(/\s+/g, ' ').trim();

  const url = `https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}/googleAds:searchStream`;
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

  if (!CUSTOMER_IDS.length) {
    console.error('GOOGLE_ADS_CUSTOMER_IDS 환경변수가 필요합니다 '
      + '(쉼표로 구분한 광고 계정 ID. MCC 는 여기에 넣으면 안 됩니다).');
    process.exit(1);
  }

  // 계정별로 따로 조회해 합친다. MCC 하나로 몰아서 물으면 400
  // REQUESTED_METRICS_FOR_MANAGER 로 실패한다.
  const chunks = [];
  for (const cid of CUSTOMER_IDS) {
    const part = await fetchCampaignDaily(token, cid);
    const n = part.reduce((a, b) => a + (b.results || []).length, 0);
    console.log(`Google Ads ${cid}: ${n}행`);
    chunks.push(...part);
  }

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
