// fetch-taboola.js
// Taboola Backstage API로 소재(아이템) 단위 원본 데이터를 하루씩 조회하고,
// 캠페인별 소재 목록 API에서 썸네일 이미지(thumbnail_url)까지 가져와서
// taboola.json으로 저장합니다. (일별/캠페인별/소재별 필터링은 대시보드에서 처리)
//
// 필요 환경변수: TABOOLA_CLIENT_ID, TABOOLA_CLIENT_SECRET

const fs = require('fs');
const path = require('path');

const CLIENT_ID = process.env.TABOOLA_CLIENT_ID;
const CLIENT_SECRET = process.env.TABOOLA_CLIENT_SECRET;
const ACCOUNT_ID = 'wisebirds-saramin-sc';
const OUTPUT_PATH = path.join(__dirname, '..', 'backend', 'data', 'taboola.json');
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

// 계정의 전체 캠페인 목록(id, name) 조회
async function fetchCampaignList(token) {
  const url = `https://backstage.taboola.com/backstage/api/1.0/${ACCOUNT_ID}/campaigns/`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    console.error(`  ⚠ 캠페인 목록 조회 실패: HTTP ${res.status}`);
    return [];
  }
  const json = await res.json();
  return json.results || [];
}

// 특정 캠페인의 소재(아이템) 목록 — id/title/thumbnail_url 포함
async function fetchCampaignItems(token, campaignId) {
  const url = `https://backstage.taboola.com/backstage/api/1.0/${ACCOUNT_ID}/campaigns/${campaignId}/items/`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    console.error(`  ⚠ 캠페인(${campaignId}) 소재 목록 조회 실패: HTTP ${res.status}`);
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

  const rows = [];
  for (const dateStr of dates) {
    const results = await fetchDayReport(token, dateStr);
    results.forEach((r) => {
      rows.push({
        date: dateStr,
        campaign: r.campaign_name || '',
        ad: r.ad_name || '',
        adId: r.ad_name || '', // 소재 이미지 매칭용 — 소재명 자체를 키로 사용
        spend: Number(r.spent || 0),
        impressions: Number(r.visible_impressions || 0),
        clicks: Number(r.clicks || 0),
      });
    });
    console.log(`  ${dateStr}: 소재 ${results.length}개`);
    await new Promise((r) => setTimeout(r, 300)); // 레이트리밋 방지
  }

  // 소재 썸네일 이미지 수집: 캠페인 목록 → 각 캠페인의 소재(아이템) 목록에서 thumbnail_url 확보
  // 소재명(title) 기준으로 매칭합니다 (리포트 쪽에 소재 id가 없어서 이름으로 연결).
  // 리포트 API 의 ad_name 과 소재 목록 API 의 title 표기가 앞뒤 공백만 다른
  // 경우가 있어(관찰됨) 저장 전에 trim 한다 — 프론트(MediaReport)에서도
  // 정확히 일치하는 키가 없으면 트림+소문자로 한 번 더 찾는 폴백이 있다.
  let creativeImages = {};
  try {
    const campaigns = await fetchCampaignList(token);
    console.log(`캠페인 ${campaigns.length}개 조회됨, 소재 이미지 확인 중...`);
    for (const c of campaigns) {
      const items = await fetchCampaignItems(token, c.id);
      items.forEach((item) => {
        const title = String(item.title || '').trim();
        if (title && item.thumbnail_url) {
          creativeImages[title] = item.thumbnail_url;
        }
      });
      await new Promise((r) => setTimeout(r, 200));
    }
    console.log(`소재 이미지 확보: ${Object.keys(creativeImages).length}개`);
  } catch (e) {
    console.error('소재 이미지 조회 중 오류(전체는 계속 진행):', e.message);
  }

  // 진단용: 리포트에 등장하는 소재명 중 실제로 이미지가 매칭되는 비율을 로그로
  // 남긴다 — "이미지 미리보기가 안 보인다" 는 리포트가 캠페인/소재 API 권한
  // 문제인지, 이름 표기 불일치인지 pod 로그로 구분할 수 있게 하려는 목적.
  {
    const adNames = [...new Set(rows.map((r) => String(r.ad || '').trim()).filter(Boolean))];
    const matched = adNames.filter((name) => creativeImages[name] != null).length;
    console.log(`소재 이미지 매칭: 리포트 소재명 ${adNames.length}개 중 ${matched}개 일치`);
    if (adNames.length && matched === 0) {
      console.log('  일치 0건 — 샘플 비교:',
        JSON.stringify({ 리포트_소재명_샘플: adNames.slice(0, 3), 이미지_API_제목_샘플: Object.keys(creativeImages).slice(0, 3) }));
    }
  }

  const output = {
    updatedAt: new Date().toISOString(),
    rows,
    creativeImages,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 원본 행 ${rows.length}건, 소재 이미지 ${Object.keys(creativeImages).length}건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
