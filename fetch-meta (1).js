// fetch-meta.js
// Meta Marketing API(Graph API)로 캠페인별 지출·노출·클릭·전환 데이터를 가져와서
// 캠페인명 패턴 기준으로 "사람인스토어(구매전환)" / "Install(설치)" / "기타"로 분류해
// meta.json으로 저장합니다.
//
// 필요 환경변수: META_ACCESS_TOKEN, META_AD_ACCOUNT_ID (act_ 접두어 포함)

const fs = require('fs');
const path = require('path');

const ACCESS_TOKEN = process.env.META_ACCESS_TOKEN;
const AD_ACCOUNT_ID = process.env.META_AD_ACCOUNT_ID;
const API_VERSION = 'v21.0';
const OUTPUT_PATH = path.join(__dirname, 'meta.json');
const DAYS_BACK = 60;

if (!ACCESS_TOKEN || !AD_ACCOUNT_ID) {
  console.error('META_ACCESS_TOKEN / META_AD_ACCOUNT_ID 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`ACCESS_TOKEN 길이: ${ACCESS_TOKEN.length}자 / AD_ACCOUNT_ID: ${AD_ACCOUNT_ID} (토큰 값은 보안상 출력하지 않습니다)`);

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

// 전환(구매)으로 인정할 action_type 후보
const CONVERSION_ACTION_TYPES = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'];

function sumActionField(list) {
  if (!list) return 0;
  const hit = list.find((a) => CONVERSION_ACTION_TYPES.includes(a.action_type));
  return hit ? Number(hit.value) : 0;
}

// 캠페인명 패턴으로 사람인스토어(구매전환) / Install / 기타 분류
// 필요시 이 규칙만 조정하면 됩니다.
function classifyCampaign(campaignName) {
  const name = String(campaignName || '').toLowerCase();
  if (name.includes('install')) return 'install';
  if (name.includes('conversion') || name.includes('store') || name.includes('brand')) return 'store';
  return 'other';
}

async function fetchInsights(since, until) {
  const fields = ['campaign_name', 'adset_name', 'ad_name', 'spend', 'impressions', 'clicks', 'actions', 'date_start'].join(',');
  let url = `https://graph.facebook.com/${API_VERSION}/${AD_ACCOUNT_ID}/insights`
    + `?level=ad&fields=${encodeURIComponent(fields)}`
    + `&time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`
    + `&time_increment=1&limit=500&access_token=${ACCESS_TOKEN}`;

  let all = [];
  let page = 0;
  while (url) {
    page++;
    const res = await fetch(url);
    const json = await res.json();
    if (json.error) {
      throw new Error(`Meta API 오류 (${json.error.code}): ${json.error.message}`);
    }
    all = all.concat(json.data || []);
    url = (json.paging && json.paging.next) ? json.paging.next : null;
    console.log(`  페이지 ${page}: 누적 ${all.length}건`);
  }
  return all;
}

async function main() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - DAYS_BACK);

  console.log(`Meta Insights 조회: ${ymd(start)} ~ ${ymd(end)}`);
  const rows = await fetchInsights(ymd(start), ymd(end));
  console.log(`총 ${rows.length}건 조회됨`);

  // 날짜 x 분류(store/install/other) 단위 집계
  const byDateBucket = new Map();
  // 캠페인 단위 집계 (테이블용)
  const byCampaign = new Map();

  rows.forEach((row) => {
    const bucket = classifyCampaign(row.campaign_name);
    const date = row.date_start;
    const spend = Number(row.spend || 0);
    const impressions = Number(row.impressions || 0);
    const clicks = Number(row.clicks || 0);
    const conversions = sumActionField(row.actions);

    const dKey = `${date}|${bucket}`;
    if (!byDateBucket.has(dKey)) byDateBucket.set(dKey, { date, bucket, spend: 0, impressions: 0, clicks: 0, conversions: 0 });
    const d = byDateBucket.get(dKey);
    d.spend += spend; d.impressions += impressions; d.clicks += clicks; d.conversions += conversions;

    const cKey = `${bucket}|${row.campaign_name}`;
    if (!byCampaign.has(cKey)) byCampaign.set(cKey, { bucket, campaign: row.campaign_name, spend: 0, impressions: 0, clicks: 0, conversions: 0 });
    const c = byCampaign.get(cKey);
    c.spend += spend; c.impressions += impressions; c.clicks += clicks; c.conversions += conversions;
  });

  const daily = Array.from(byDateBucket.values()).sort((a, b) => a.date.localeCompare(b.date));
  const campaigns = Array.from(byCampaign.values()).sort((a, b) => b.spend - a.spend);

  const output = {
    updatedAt: new Date().toISOString(),
    daily,
    campaigns: campaigns.slice(0, 150),
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 일별x분류 ${daily.length}건, 캠페인 ${campaigns.length}건 중 상위 150건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
