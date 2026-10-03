// fetch-meta.js
// Meta Marketing API(Graph API)로 광고(ad) 단위 원본 데이터를 가져와서
// 캠페인명 패턴 기준으로 "사람인스토어(구매전환)" / "Install(설치)" / "기타"로 분류하고,
// 소재(ad) 썸네일 이미지 URL도 같이 가져와서 meta.json으로 저장합니다.
//
// 필요 환경변수: META_ACCESS_TOKEN, META_AD_ACCOUNT_ID (act_ 접두어 포함)

const fs = require('fs');
const path = require('path');

const ACCESS_TOKEN = process.env.META_ACCESS_TOKEN;
const AD_ACCOUNT_ID = process.env.META_AD_ACCOUNT_ID;
const API_VERSION = 'v21.0';
const OUTPUT_PATH = path.join(__dirname, '..', 'backend', 'data', 'meta.json');
const DAYS_BACK = 60;

if (!ACCESS_TOKEN || !AD_ACCOUNT_ID) {
  console.error('META_ACCESS_TOKEN / META_AD_ACCOUNT_ID 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`ACCESS_TOKEN 길이: ${ACCESS_TOKEN.length}자 / AD_ACCOUNT_ID: ${AD_ACCOUNT_ID} (토큰 값은 보안상 출력하지 않습니다)`);

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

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
  if (name.includes('conversion') || name.includes('store') || name.includes('brand') || name.includes('traffic')) return 'store';
  return 'other';
}

// Meta API 호출 한도(rate limit)에 걸렸을 때(코드 4, 17, 32, 613) 잠깐 기다렸다가
// 자동으로 다시 시도합니다. 그래도 안 되면 최종적으로 에러를 던집니다.
const RATE_LIMIT_CODES = [4, 17, 32, 613];
async function fetchJsonWithRetry(url, maxRetries) {
  const retries = maxRetries == null ? 4 : maxRetries;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url);
    const json = await res.json();
    if (json.error) {
      const isRateLimit = RATE_LIMIT_CODES.includes(json.error.code);
      if (isRateLimit && attempt < retries) {
        const waitMs = 15000 * Math.pow(2, attempt); // 15초 → 30초 → 60초 → 120초...
        console.error(`  ⏳ API 요청 한도 도달(코드 ${json.error.code}). ${Math.round(waitMs/1000)}초 대기 후 재시도 (${attempt+1}/${retries})`);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      throw new Error(`Meta API 오류 (${json.error.code}): ${json.error.message}`);
    }
    return json;
  }
}

async function fetchAllPages(url) {
  let all = [];
  let page = 0;
  while (url) {
    page++;
    const json = await fetchJsonWithRetry(url);
    all = all.concat(json.data || []);
    url = (json.paging && json.paging.next) ? json.paging.next : null;
    console.log(`  페이지 ${page}: 누적 ${all.length}건`);
    if (url) await new Promise((r) => setTimeout(r, 800)); // 페이지 사이 살짝 간격
  }
  return all;
}

async function fetchInsights(since, until) {
  const fields = ['campaign_name', 'adset_name', 'ad_name', 'ad_id', 'spend', 'impressions', 'clicks', 'actions', 'date_start'].join(',');
  const url = `https://graph.facebook.com/${API_VERSION}/${AD_ACCOUNT_ID}/insights`
    + `?level=ad&fields=${encodeURIComponent(fields)}`
    + `&time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`
    + `&time_increment=1&limit=500&access_token=${ACCESS_TOKEN}`;
  return fetchAllPages(url);
}

// 소재(ad) 썸네일 이미지 URL 조회 (ad_id -> thumbnail_url). thumbnail_width/
// height 파라미터 없이 요청하면 Meta 가 기본(아주 작은, 64x64 수준) 썸네일을
// 내려줘서, 화면에서 호버 미리보기를 크게 띄우면 그 작은 원본을 CSS 로
// 늘리는 꼴이라 화질이 심하게 깨졌다 — 서버 쪽에서 아예 큰 사이즈로 리사이즈
// 해서 받도록 파라미터를 붙인다(CSS 업스케일이 아니라 Meta 가 재생성한
// 고해상도 이미지라 화질이 유지된다).
const THUMBNAIL_SIZE = 720;
async function fetchCreativeImages(adIds) {
  const map = {};
  const uniqueIds = [...new Set(adIds)];
  console.log(`소재 이미지 조회 대상: ${uniqueIds.length}개`);
  // 배치로 나눠서 조회 (한 번에 너무 많이 넣으면 URL 길이 초과)
  const BATCH = 40;
  for (let i = 0; i < uniqueIds.length; i += BATCH) {
    const batch = uniqueIds.slice(i, i + BATCH);
    const url = `https://graph.facebook.com/${API_VERSION}/?ids=${batch.join(',')}`
      + `&fields=${encodeURIComponent(`creative.thumbnail_width(${THUMBNAIL_SIZE}).thumbnail_height(${THUMBNAIL_SIZE}){thumbnail_url}`)}&access_token=${ACCESS_TOKEN}`;
    try {
      const json = await fetchJsonWithRetry(url);
      Object.keys(json).forEach((adId) => {
        const thumb = json[adId] && json[adId].creative && json[adId].creative.thumbnail_url;
        if (thumb) map[adId] = thumb;
      });
    } catch (e) {
      console.error(`  이미지 배치 조회 실패(건너뜀): ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  console.log(`소재 이미지 확보: ${Object.keys(map).length}개`);
  return map;
}

// 인사이트(지출/노출 등 실적)와 별개로, "현재 라이브 중인 캠페인" 목록을 직접 조회합니다.
// 인사이트만 쓰면 최근에 지출/노출이 0인 신규 라이브 캠페인이 목록에서 빠질 수 있어서 따로 확인합니다.
async function fetchLiveCampaigns() {
  const url = `https://graph.facebook.com/${API_VERSION}/${AD_ACCOUNT_ID}/campaigns`
    + `?effective_status=${encodeURIComponent(JSON.stringify(['ACTIVE']))}`
    + `&fields=id,name&limit=200&access_token=${ACCESS_TOKEN}`;
  const list = await fetchAllPages(url);
  return list.map((c) => c.name);
}

async function main() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - DAYS_BACK);

  console.log(`Meta Insights 조회: ${ymd(start)} ~ ${ymd(end)}`);
  const raw = await fetchInsights(ymd(start), ymd(end));
  console.log(`총 ${raw.length}건 조회됨`);

  await new Promise((r) => setTimeout(r, 2000));

  let liveCampaignNames = [];
  try {
    liveCampaignNames = await fetchLiveCampaigns();
    console.log(`현재 라이브 중인 캠페인: ${liveCampaignNames.length}개 -`, liveCampaignNames);
  } catch (e) {
    console.error('라이브 캠페인 목록 조회 실패(인사이트 데이터만으로 계속 진행):', e.message);
  }

  const liveCampaignsByBucket = { store: [], install: [], other: [] };
  liveCampaignNames.forEach((name) => {
    liveCampaignsByBucket[classifyCampaign(name)].push(name);
  });

  const rows = raw.map((r) => ({
    date: r.date_start,
    bucket: classifyCampaign(r.campaign_name),
    campaign: r.campaign_name || '',
    adset: r.adset_name || '',
    ad: r.ad_name || '',
    adId: r.ad_id || '',
    spend: Number(r.spend || 0),
    impressions: Number(r.impressions || 0),
    clicks: Number(r.clicks || 0),
    conversions: sumActionField(r.actions),
  }));

  let creativeImages = {};
  try {
    await new Promise((r) => setTimeout(r, 2000));
    const adIds = rows.map((r) => r.adId).filter(Boolean);
    creativeImages = await fetchCreativeImages(adIds);
  } catch (e) {
    console.error('소재 이미지 조회 중 오류(전체는 계속 진행):', e.message);
  }

  const output = {
    updatedAt: new Date().toISOString(),
    rows,
    creativeImages,
    liveCampaignsByBucket,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 원본 행 ${rows.length}건, 소재 이미지 ${Object.keys(creativeImages).length}건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
