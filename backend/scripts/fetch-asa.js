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
// 지출(USD) 원화 환산: 한국수출입은행 Open API(exchangeJSON, data=AP01)로 그날
// 매매기준율(서울외국환중개 kftc_bkpr 우선, 없으면 deal_bas_r)을 받아 costKRW
// 필드로 붙인다. EXIM_AUTHKEY 환경변수가 필요하고(무료 발급: koreaexim.go.kr),
// 없으면 이 환산만 건너뛴다(ASA 수집 자체는 그대로 된다). 주말/공휴일이라 그날
// 데이터가 없으면 최대 10일 전까지 소급 조회한다. API 호출은 캐시(날짜 →
// 환율)에 없는 날짜만 하고, 캐시는 DATA_DIR(PVC, 있으면)에 저장해 재배포 후에도
// 남는다 — 매번 다시 부르지 않는다.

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

const EXIM_AUTHKEY = process.env.EXIM_AUTHKEY;
const FX_CACHE_PATH = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'fx-rate-cache.json')
  : path.join(__dirname, 'fx-rate-cache.json');
const FX_LOOKBACK_DAYS = 10;

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

function loadFxCache() {
  try {
    return JSON.parse(fs.readFileSync(FX_CACHE_PATH, 'utf-8'));
  } catch {
    return {};
  }
}

function saveFxCache(cache) {
  try {
    fs.writeFileSync(FX_CACHE_PATH, JSON.stringify(cache, null, 2), 'utf-8');
  } catch (e) {
    console.error(`환율 캐시 저장 실패(계속 진행): ${e.message}`);
  }
}

// "2026-09-01" -> "20260901" (Eximbank API 는 하이픈 없는 날짜를 받는다)
function toCompactDate(dateStr) {
  return dateStr.replace(/-/g, '');
}

async function fetchEximRateForDate(dateStr) {
  const url = 'https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON'
    + `?authkey=${EXIM_AUTHKEY}&searchdate=${toCompactDate(dateStr)}&data=AP01`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) }).catch((e) => {
    throw new Error(`한국수출입은행 환율 API 요청 실패(네트워크/타임아웃): ${e.message}`);
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`한국수출입은행 환율 API 실패: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  if (!Array.isArray(json)) return null; // 인증키 오류 등은 배열이 아닌 응답을 준다
  const usd = json.find((r) => r.cur_unit === 'USD');
  if (!usd) return null; // 주말/공휴일 등으로 그날 고시 데이터가 없음
  const raw = usd.kftc_bkpr || usd.deal_bas_r;
  const rate = Number(String(raw || '').replace(/,/g, ''));
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

// 날짜 하나의 매매기준율을 구한다 — 캐시 우선, 없으면 API, 그날 고시가 없으면
// (주말/공휴일) 하루씩 앞으로 가며 최대 10일 전까지 소급한다.
async function resolveRate(dateStr, cache) {
  if (cache[dateStr] != null) return cache[dateStr];
  const base = new Date(`${dateStr}T00:00:00Z`);
  for (let back = 0; back <= FX_LOOKBACK_DAYS; back++) {
    const tryDate = ymd(new Date(base.getTime() - back * 86400000));
    if (cache[tryDate] != null) {
      cache[dateStr] = cache[tryDate];
      return cache[tryDate];
    }
    const rate = await fetchEximRateForDate(tryDate);
    if (rate != null) {
      cache[tryDate] = rate;
      cache[dateStr] = rate;
      return rate;
    }
  }
  return null;
}

if (!CLIENT_ID || !KEY_ID || !PRIVATE_KEY) {
  console.error('ASA_CLIENT_ID / ASA_KEY_ID / ASA_PRIVATE_KEY 환경변수가 필요합니다.');
  process.exit(1);
}
console.log(`CLIENT_ID 길이: ${CLIENT_ID.length}자 / KEY_ID 길이: ${KEY_ID.length}자 (값 자체는 보안상 출력하지 않습니다)`);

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

  if (!EXIM_AUTHKEY) {
    console.log('EXIM_AUTHKEY 없음 — 지출 원화 환산(costKRW) 건너뜀 (ASA 수집 자체는 정상 진행)');
  } else {
    const cache = loadFxCache();
    const uniqueDates = [...new Set(rows.map((r) => r.date))].filter(Boolean);
    console.log(`환율 조회 대상 날짜 ${uniqueDates.length}개(캐시에 없는 날짜만 API 호출)`);
    const rateByDate = {};
    for (const d of uniqueDates) {
      try {
        rateByDate[d] = await resolveRate(d, cache);
      } catch (e) {
        console.error(`  ⚠ ${d} 환율 조회 실패(이 날짜만 원화 환산 생략): ${e.message}`);
        rateByDate[d] = null;
      }
    }
    saveFxCache(cache);
    let converted = 0;
    rows.forEach((r) => {
      const rate = rateByDate[r.date];
      if (rate != null) {
        r.costKRW = Math.round(r.cost * rate);
        converted++;
      }
    });
    console.log(`환율 환산 완료: ${converted}/${rows.length}행 (환율 없는 날짜는 costKRW 비움)`);
  }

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
