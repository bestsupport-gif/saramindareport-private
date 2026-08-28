// scripts/fetch-criteo.js
// Criteo Marketing Solutions API로 사람인 광고주(advertiser_id 89000)의 일별 성과를 가져와서
// scripts/criteo.json으로 저장합니다.
//
// 필요 환경변수: CRITEO_CLIENT_ID, CRITEO_CLIENT_SECRET
// advertiser_id(89000)는 비밀값이 아니라 여기 코드에 직접 넣었습니다.

const fs = require('fs');
const path = require('path');

const CLIENT_ID = process.env.CRITEO_CLIENT_ID;
const CLIENT_SECRET = process.env.CRITEO_CLIENT_SECRET;
const ADVERTISER_ID = '89000';
const API_VERSION = '2026-01';
const OUTPUT_PATH = path.join(__dirname, 'criteo.json');
const DAYS_BACK = 30;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('CRITEO_CLIENT_ID / CRITEO_CLIENT_SECRET 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`CLIENT_ID 길이: ${CLIENT_ID.length}자 / CLIENT_SECRET 길이: ${CLIENT_SECRET.length}자 (값 자체는 보안상 출력하지 않습니다)`);

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

async function getAccessToken() {
  const res = await fetch('https://api.criteo.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Criteo 토큰 발급 실패: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  return json.access_token;
}

async function fetchReport(token, startDate, endDate) {
  const url = `https://api.criteo.com/${API_VERSION}/statistics/report`;
  const body = {
    advertiserIds: ADVERTISER_ID,
    startDate: `${startDate}T00:00:00Z`,
    endDate: `${endDate}T00:00:00Z`,
    dimensions: ['Day', 'CampaignId'],
    metrics: ['Clicks', 'Displays', 'AdvertiserCost'],
    currency: 'KRW',
    timezone: 'Asia/Seoul',
    format: 'json',
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Criteo 리포트 조회 실패: HTTP ${res.status} ${text.slice(0, 500)}`);
  }
  return res.json();
}

async function main() {
  const token = await getAccessToken();
  console.log('Criteo 토큰 발급 완료');

  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - DAYS_BACK);

  const report = await fetchReport(token, ymd(start), ymd(end));
  console.log('Criteo 응답 원본(앞부분):', JSON.stringify(report).slice(0, 800));

  const rawRows = report.Rows || report.rows || report.data || [];
  const rows = rawRows.map((r) => ({
    date: (r.Day || r.day || '').slice(0, 10),
    campaignId: r.CampaignId || r.campaignId || '',
    campaign: r.Campaign || r.campaign || (r.CampaignId ? `캠페인 ${r.CampaignId}` : ''),
    clicks: Number(r.Clicks || r.clicks || 0),
    impressions: Number(r.Displays || r.displays || 0),
    cost: Number(r.AdvertiserCost || r.advertiserCost || r.Cost || r.cost || 0),
  }));

  const output = {
    updatedAt: new Date().toISOString(),
    advertiserId: ADVERTISER_ID,
    rows,
    rawSample: rawRows.slice(0, 3),
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 원본 행 ${rows.length}건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
