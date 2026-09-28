// scripts/fetch-da-mmp.js
// DA 매체(Meta/Criteo/Appier/Inmobi/RTBH) 탭에 얹는 MMP(에어브릿지) 퍼널 지표.
// 예전엔 구글시트(Appier 시트 안의 "최종 RAW" 탭)를 읽었는데, 애초에 에어브릿지
// 쉐어링크는 구글시트 공유 권한과 무관한 "그냥 공개 CSV 엔드포인트"라(Apps
// Script 도 인증 없이 바로 받는다) 구글시트를 거칠 필요가 없었다 — 그래서 이제
// 두 에어브릿지 CSV(MMP_사람인스토어/MMP_DA)를 백엔드가 직접 받아 합친다.
//
// 예외: MMP_DA 쪽 필터링 규칙 중 "인모비 인덱스 매칭"만은 그 화이트리스트
// 자체가 구글시트(MMP_INDEX 탭)에만 있어서, 이 하나만 구글시트를 계속 읽는다
// (GOOGLE_SHEETS_CLIENT_EMAIL/PRIVATE_KEY 여전히 필요 — Appier 시트와 같은
// 스프레드시트의 다른 탭이라 이미 공유돼 있을 가능성이 높다). 나머지 두
// 필터 규칙(버즈스크린 제외, Term 2502 제외)은 코드로 재구현했다.
//
// ⚠ CSV 의 정확한 헤더 이름·MMP_INDEX 탭의 정확한 콘캣 형식은 라이브로 확인
// 못 했다 — 예전에 봤던 계산된 탭(RAW/MMP_DA/MMP_사람인스토어) 헤더 이름으로
// 최선 추정해 매칭한다. 다르면 실행 로그를 보고 후보 배열만 고치면 된다.

const fs = require('fs');
const path = require('path');
const { fetchAirbridgeCsv, findField } = require('./lib/airbridge');
const { fetchSheetValuesByTitlePattern } = require('./lib/google-sheets');

const MMP_STORE_URL = 'https://report.airbridge.io/v2/e24569e44e0547c580fc76f2ed1345.csv?language=ko';
const MMP_DA_URL = 'https://report.airbridge.io/v2/73be897f2c374136bd0ef41befe3b4.csv?language=ko';
const OUTPUT_PATH = path.join(__dirname, 'da-mmp.json');
const DAYS_BACK = 35;

// Appier 시트와 같은 스프레드시트 — MMP_INDEX 탭이 그 안에 있다고 가정.
const INDEX_SPREADSHEET_ID = '1_n-fH4uUlnJ5Ru0I0-pkRSiaAqXPq93l6YAOC3l3H_Q';
const INDEX_TAB_PATTERN = /MMP_INDEX/i;

const TEXT_CANDIDATES = {
  date: ['Event Date', 'date', 'Date'],
  channel: ['Channel', 'Media Source', 'channel'],
  campaign: ['Campaign', 'campaign'],
  adGroup: ['Ad Group', 'ad group', 'adgroup'],
  term: ['Term', 'term', 'Keyword'],
};
// DA MMP(16지표) — MMP_FUNNEL_METRIC_DEFS(프론트) 필드명과 1:1.
const DA_METRIC_CANDIDATES = {
  totalOpens: ['Total Opens(App+Web)', 'Total Opens'],
  uniqueUsers: ['Unique 유저 수(App)', 'Unique Users(App)'],
  install: ['Install(+SKAN)', 'Install'],
  login: ['로그인(App+Web)', 'Login(App+Web)'],
  signup: ['회원가입(+SKAN)', 'Signup(+SKAN)'],
  applyCompleted: ['apply_completed(App+Web)', 'apply_completed'],
  resumeReg: ['resume_reg유저 수(+SKAN)', 'resume_reg(+SKAN)', 'resume_reg'],
  onboardingCompleted: ['onboarding_completed(App+Web)', 'onboarding_completed'],
  uninstalls: ['Uninstalls(App)', 'Uninstalls'],
  signDelete: ['sign_delete 유저 수(App)', 'sign_delete'],
  skanDedupInstall: ['SKAN dedup Install'],
  skanResumeReg: ['SKAN 이력서등록'],
  skanEasyProfile: ['SKAN 간편프로필'],
  fortuneCounselTry: ['fortune_counsel_try(App+Web)', 'fortune_counsel_try'],
  purchaseCompleted: ['구매 완료(App+Web)', '구매완료(App+Web)'],
  purchaseAmount: ['구매액(App+Web)'],
};
// MMP_사람인스토어(3지표) — Store_Product_View 는 DA 쪽에 없는 신규 필드.
const STORE_METRIC_CANDIDATES = {
  storeProductView: ['Store_Product_View', 'Store Product View'],
  purchaseCompleted: ['구매 완료', '구매완료'],
  purchaseAmount: ['구매액'],
};
const ALL_METRIC_FIELDS = [...new Set([...Object.keys(DA_METRIC_CANDIDATES), ...Object.keys(STORE_METRIC_CANDIDATES)])];

function ymd(d) {
  return d.toISOString().slice(0, 10);
}
function num(v) {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}
function parseDateLoose(v) {
  const raw = String(v ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const digits = raw.replace(/[-./]/g, '');
  if (/^\d{8}$/.test(digits)) return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
  return null;
}

function resolveColumns(header, candidateMap) {
  const col = {};
  Object.entries(candidateMap).forEach(([field, candidates]) => {
    col[field] = findField(header, candidates);
  });
  return col;
}

async function parseCsvSource(shareUrl, metricCandidates, from, to, label) {
  const { header, records } = await fetchAirbridgeCsv(shareUrl, from, to);
  console.log(`[${label}] 헤더(${header.length}개): ${header.join(' | ')}`);
  console.log(`[${label}] 원본 행 ${records.length}개`);
  const textCol = resolveColumns(header, TEXT_CANDIDATES);
  const metricCol = resolveColumns(header, metricCandidates);
  if (!textCol.date || !textCol.channel) {
    throw new Error(`[${label}] 필수 컬럼(Event Date/Channel)을 못 찾았습니다. 실제 헤더: ${header.join(' | ')}`);
  }
  const rows = [];
  let droppedByDate = 0;
  records.forEach((rec) => {
    const date = parseDateLoose(rec[textCol.date]);
    if (!date) { droppedByDate++; return; }
    const row = { date, channel: String(rec[textCol.channel] ?? '').trim() };
    if (textCol.campaign) row.campaign = String(rec[textCol.campaign] ?? '').trim();
    if (textCol.adGroup) row.adGroup = String(rec[textCol.adGroup] ?? '').trim();
    if (textCol.term) row.term = String(rec[textCol.term] ?? '').trim();
    ALL_METRIC_FIELDS.forEach((f) => { row[f] = 0; });
    Object.entries(metricCol).forEach(([field, colName]) => {
      if (colName) row[field] = num(rec[colName]);
    });
    rows.push(row);
  });
  if (droppedByDate > 0) {
    console.log(`[${label}] 날짜 파싱 실패로 제외된 행: ${droppedByDate}개 (컬럼 "${textCol.date}" 값 형식이 예상과 다를 수 있음)`);
  }
  return rows;
}

// MMP_INDEX!I7:I100 — inmobi 화이트리스트(channel+campaign+term 이어붙인 값).
// 이 탭이 없거나 못 읽으면(공유 안 됨 등) "필터 불가"로 보고 인모비 텀 매칭
// 행은 전부 제외한다(화이트리스트 없이 무분별하게 다 통과시키는 것보다 안전).
async function fetchInmobiIndexSet() {
  try {
    const { matchedTitles, results, allTitles } = await fetchSheetValuesByTitlePattern(
      INDEX_SPREADSHEET_ID, INDEX_TAB_PATTERN, 'A:I',
    );
    if (!matchedTitles.length) {
      console.log(`[MMP_INDEX] 탭을 못 찾음(전체 탭: ${allTitles.join(', ')}) — 인모비 term 매칭 행은 전부 제외`);
      return null;
    }
    const values = results[0].values;
    // I 열 = 인덱스 8(0-based), 7행부터(인덱스 6) — 안내 문구/헤더가 그 위에 있다고 가정.
    const set = new Set();
    for (let i = 6; i < values.length; i++) {
      const v = String((values[i] || [])[8] ?? '').trim();
      if (v) set.add(v);
    }
    console.log(`[MMP_INDEX] 화이트리스트 ${set.size}개 로드`);
    return set;
  } catch (e) {
    console.error(`[MMP_INDEX] 조회 실패 — 인모비 term 매칭 행은 전부 제외: ${e.message}`);
    return null;
  }
}

// MMP_DA 전용 3개 필터 규칙.
function applyDaFilters(rows, inmobiIndexSet) {
  let excludedBuzz = 0;
  let excludedTerm = 0;
  let excludedInmobi = 0;
  const kept = rows.filter((r) => {
    if (r.channel.toLowerCase() === 'buzzscreen' && r.campaign === 'signup_AOS') {
      excludedBuzz++; return false;
    }
    if (r.term && r.term.includes('2502')) {
      excludedTerm++; return false;
    }
    if (r.channel.toLowerCase() === 'inmobi' && r.term) {
      const key = `${r.channel}${r.campaign}${r.term}`;
      const ok = inmobiIndexSet ? inmobiIndexSet.has(key) : false;
      if (!ok) { excludedInmobi++; return false; }
    }
    return true;
  });
  console.log(`[MMP_DA 필터] 버즈스크린/signup_AOS 제외 ${excludedBuzz}건, Term 2502 포함 제외 ${excludedTerm}건, 인모비 미매칭 제외 ${excludedInmobi}건`);
  return kept;
}

async function main() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - DAYS_BACK);
  const from = ymd(start);
  const to = ymd(end);

  const storeRows = await parseCsvSource(MMP_STORE_URL, STORE_METRIC_CANDIDATES, from, to, 'MMP_사람인스토어');
  let daRows = await parseCsvSource(MMP_DA_URL, DA_METRIC_CANDIDATES, from, to, 'MMP_DA');

  const needsInmobiFilter = daRows.some((r) => r.channel.toLowerCase() === 'inmobi' && r.term);
  const inmobiIndexSet = needsInmobiFilter ? await fetchInmobiIndexSet() : new Set();
  daRows = applyDaFilters(daRows, inmobiIndexSet);

  const rows = [...storeRows, ...daRows];
  const channels = [...new Set(rows.map((r) => r.channel))].sort();
  console.log(`channel 값 목록: ${channels.join(', ') || '(없음)'}`);

  const output = { updatedAt: new Date().toISOString(), rows };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 총 ${rows.length}행 저장(스토어 ${storeRows.length} + DA ${daRows.length}) (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
