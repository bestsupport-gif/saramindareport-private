// fetch-taboola.js
// Taboola Backstage API로 소재(아이템) 단위 리포트를 하루씩 조회해서
// 날짜별로 집계한 결과를 taboola.json으로 저장합니다.
//
// 필요 환경변수: TABOOLA_CLIENT_ID, TABOOLA_CLIENT_SECRET

const fs = require('fs');
const path = require('path');

const CLIENT_ID = process.env.TABOOLA_CLIENT_ID;
const CLIENT_SECRET = process.env.TABOOLA_CLIENT_SECRET;
const ACCOUNT_ID = 'wisebirds-saramin-sc';
const OUTPUT_PATH = path.join(__dirname, 'taboola.json');
const DAYS_BACK = 30; // 하루당 API 호출 1번이라 너무 길게 잡지 않음

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('TABOOLA_CLIENT_ID / TABOOLA_CLIENT_SECRET 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`CLIENT_ID 길이: ${CLIENT_ID.length}자 / CLIENT_SECRET 길이: ${CLIENT_SECRET.length}자 (값 자체는 보안상 출력하지 않습니다)`);

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

async function getAccessToken() {
  const res = await fetch('https://backstage.taboola.com/backstage/oauth/token', {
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
    throw new Error(`Taboola 토큰 발급 실패: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  return json.access_token;
}

async function fetchDayReport(token, dateStr) {
  const url = `https://backstage.taboola.com/backstage/api/1.0/${ACCOUNT_ID}`
    + `/reports/top-campaign-content/dimensions/item_breakdown`
    + `?start_date=${dateStr}&end_date=${dateStr}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    console.error(`  ⚠ ${dateStr} 조회 실패: HTTP ${res.status}`);
    return [];
  }
  const json = await res.json();
  return json.results || [];
}

async function main() {
  const token = await getAccessToken();
  console.log('Taboola 토큰 발급 완료');

  const dates = [];
  const cur = new Date();
  cur.setDate(cur.getDate() - DAYS_BACK);
  const end = new Date();
  while (cur <= end) {
    dates.push(ymd(cur));
    cur.setDate(cur.getDate() + 1);
  }

  const byDate = [];
  const byCampaign = new Map();

  for (const dateStr of dates) {
    const results = await fetchDayReport(token, dateStr);
    let spend = 0, impressions = 0, clicks = 0;
    results.forEach((r) => {
      const s = Number(r.spent || 0);
      const i = Number(r.visible_impressions || 0);
      const c = Number(r.clicks || 0);
      spend += s; impressions += i; clicks += c;

      const key = r.campaign_name || '(알 수 없음)';
      if (!byCampaign.has(key)) byCampaign.set(key, { campaign: key, spend: 0, impressions: 0, clicks: 0 });
      const entry = byCampaign.get(key);
      entry.spend += s; entry.impressions += i; entry.clicks += c;
    });
    byDate.push({ date: dateStr, spend, impressions, clicks });
    console.log(`  ${dateStr}: 소재 ${results.length}개, spend=${spend.toFixed(0)}`);
    await new Promise((r) => setTimeout(r, 300)); // 레이트리밋 방지
  }

  const campaigns = Array.from(byCampaign.values()).sort((a, b) => b.spend - a.spend);

  const output = {
    updatedAt: new Date().toISOString(),
    daily: byDate,
    campaigns: campaigns.slice(0, 100),
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 일별 ${byDate.length}건, 캠페인 ${campaigns.length}건 중 상위 100건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
