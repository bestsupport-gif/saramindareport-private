// fetch-rtbhouse.js
// RTB House API로 AOS/iOS 서브캠페인별 일별 성과(노출/클릭/비용/전환)를 가져와서
// rtbhouse.json으로 저장합니다.
// (기존 Google Apps Script의 로직을 그대로 Node.js로 옮긴 것입니다)
//
// 필요 환경변수: RTBHOUSE_ID, RTBHOUSE_PW, RTBHOUSE_HASH, RTBHOUSE_SC_AOS, RTBHOUSE_SC_IOS

const fs = require('fs');
const path = require('path');

const RTBHOUSE_ID = process.env.RTBHOUSE_ID;
const RTBHOUSE_PW = process.env.RTBHOUSE_PW;
const RTBHOUSE_HASH = process.env.RTBHOUSE_HASH;
const RTBHOUSE_SC_AOS = process.env.RTBHOUSE_SC_AOS;
const RTBHOUSE_SC_IOS = process.env.RTBHOUSE_SC_IOS;
const API = 'https://panel.rtbhouse.com/api';
const OUTPUT_PATH = path.join(__dirname, '..', 'backend', 'data', 'rtbhouse.json');
const DAYS_BACK = 30;

if (!RTBHOUSE_ID || !RTBHOUSE_PW || !RTBHOUSE_HASH) {
  console.error('RTBHOUSE_ID / RTBHOUSE_PW / RTBHOUSE_HASH 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`RTBHOUSE_ID 길이: ${RTBHOUSE_ID.length}자 (값 자체는 보안상 출력하지 않습니다)`);

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

function parseCookies(headers) {
  const raw = headers.getSetCookie ? headers.getSetCookie() : [];
  return raw.map((c) => c.split(';')[0].trim()).join('; ');
}

async function login() {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ login: RTBHOUSE_ID, password: RTBHOUSE_PW }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`RTB House 로그인 실패: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  const cookie = parseCookies(res.headers);
  if (!cookie) throw new Error('RTB House 로그인 실패: 쿠키를 받지 못했습니다.');
  return cookie;
}

async function fetchMetric(os, subcampaignId, metricName, dayFrom, dayTo, cookie, countConvention) {
  let url = `${API}/advertisers/${RTBHOUSE_HASH}/rtb-stats?groupBy=day&dayFrom=${dayFrom}&dayTo=${dayTo}`
    + `&subcampaigns=${subcampaignId}&metrics=${metricName}`;
  if (countConvention) url += `&countConvention=${countConvention}`;
  const res = await fetch(url, { headers: { Cookie: cookie, Accept: 'application/json' } });
  if (!res.ok) {
    console.error(`  [RTBHouse][${os}] ${metricName} 조회 실패: HTTP ${res.status}`);
    return {};
  }
  const json = await res.json();
  const map = {};
  (json.data || []).forEach((row) => {
    const dk = String(row.day || '').slice(0, 10);
    if (!dk) return;
    map[dk] = row[metricName] || 0;
  });
  return map;
}

async function fetchOsDaily(os, subcampaignId, dayFrom, dayTo, cookie) {
  const impressions = await fetchMetric(os, subcampaignId, 'impsCount', dayFrom, dayTo, cookie);
  const clicks = await fetchMetric(os, subcampaignId, 'clicksCount', dayFrom, dayTo, cookie);
  const cost = await fetchMetric(os, subcampaignId, 'campaignCost', dayFrom, dayTo, cookie);
  const conversions = await fetchMetric(os, subcampaignId, 'conversionsCount', dayFrom, dayTo, cookie, 'ATTRIBUTED');

  const dates = new Set([
    ...Object.keys(impressions), ...Object.keys(clicks), ...Object.keys(cost), ...Object.keys(conversions),
  ]);
  return Array.from(dates).map((date) => ({
    date,
    os,
    impression: Math.round(impressions[date] || 0),
    click: Math.round(clicks[date] || 0),
    cost: Math.round(cost[date] || 0),
    action: Math.round(conversions[date] || 0),
  }));
}

async function main() {
  const cookie = await login();
  console.log('RTB House 로그인 성공');

  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - DAYS_BACK);
  const dayFrom = ymd(start);
  const dayTo = ymd(end);

  let rows = [];
  if (RTBHOUSE_SC_AOS) {
    const aos = await fetchOsDaily('AOS', RTBHOUSE_SC_AOS, dayFrom, dayTo, cookie);
    rows = rows.concat(aos);
    console.log(`[RTBHouse] AOS ${aos.length}건`);
  }
  if (RTBHOUSE_SC_IOS) {
    const ios = await fetchOsDaily('iOS', RTBHOUSE_SC_IOS, dayFrom, dayTo, cookie);
    rows = rows.concat(ios);
    console.log(`[RTBHouse] iOS ${ios.length}건`);
  }

  const output = {
    updatedAt: new Date().toISOString(),
    rows,
  };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 총 ${rows.length}건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
