// scripts/fetch-cpi-mmp.js (구 fetch-cpi-integrated.js)
// "CPI 통합" 탭의 MMP(에어브릿지) 퍼널 지표만 담당한다. 매체 지표(지출/노출/
// 클릭/설치)는 이미 정상 동작 중인 ASA/Google Ads 탭 데이터를 그대로 재사용하고
// (그쪽에서 다시 안 가져온다 — CPI_Raw_Fin 시트가 아직 서비스 계정 공유가 안 돼
// 있어서 media 지표까지 이 시트에서 읽으려 하면 전부 0으로 나오는 문제가 있었다),
// 여기서는 MMP 퍼널 지표 행만 골라 채널별로 붙여 쓸 수 있게 저장한다.
// fetch-da-mmp.js 와 같은 원칙 — Airbridge 호출/환율/Apps Script 로직은
// 재구현하지 않고 이미 계산된 결과만 읽는다.
//
// 필요 환경변수: GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY
//   (scripts/lib/google-sheets.js 참고 — 서비스 계정을 이 스프레드시트에도
//   별도로 뷰어 공유해야 한다 — Appier/Inmobi 시트와는 다른 시트다. 공유가
//   안 되어 있으면 이 스크립트만 실패하고 ASA/Google Ads 탭의 매체 지표는
//   영향받지 않는다 — MMP 열만 비어 보인다)
//
// 탭은 gid 가 아니라 이름("CPI_Raw_Fin")으로 찾는다 — Appier 사고(Apps Script에
// 적힌 gid 가 탭 재생성으로 바뀌어 못 찾았던 일) 이후로 이 레포는 gid 를 신뢰하지 않는다.
//
// 헤더가 1행이 아니라 5행부터 시작하고(그 위는 안내 문구), A열은 빈 스페이서라
// 실제 데이터는 B열부터 시작한다 — 행/열 번호를 하드코딩하지 않고, 헤더 문자열을
// 찾아서 그 행을 헤더로 쓰고 각 헤더 텍스트로 열 위치를 알아낸다.
//
// 행은 "매체 지표 행"(Imps./Click/Install/Spent 만 채워짐)과 "MMP 퍼널 행"
// (Total Opens ~ sign_delete 만 채워짐)이 섞인 UNION 이다 — 매체 지표 행은
// ASA/Google Ads 탭이 이미 갖고 있으므로 버리고, MMP 퍼널 행만 저장한다.

const fs = require('fs');
const path = require('path');
const { fetchSheetValuesByTitlePattern, parseDateKey } = require('./lib/google-sheets');

const SPREADSHEET_ID = '1QybrmW7T8oOhl8E_7P-VQNICmF1KTq5B_J3wtndFSAY';
const TAB_NAME_PATTERN = /^CPI_Raw_Fin$/i;
const OUTPUT_PATH = path.join(__dirname, 'cpi-mmp.json');

// 헤더 텍스트(시트에 보이는 그대로) → 산출 JSON 필드명. Month/Week 는 Event Date
// 로 충분히 대체되므로 읽지 않는다.
const HEADER_MAP = {
  'Event Date': 'date',
  'Channel': 'channel',
  'Campaign': 'campaign',
  'Ad Group': 'adGroup',
  'Term': 'term',
  'Imps.': 'impression',
  'Click': 'click',
  'Install': 'install',
  'Spent': 'spend',
  'Total Opens(App)': 'totalOpens',
  'Unique 유저 수(App)': 'uniqueUsers',
  'Installs(App)': 'installsApp',
  '로그인(App)': 'login',
  '회원가입(App)': 'signup',
  'apply_completed(App)': 'applyCompleted',
  'resume_reg(App)': 'resumeReg',
  'onboarding_completed(App+Web)': 'onboardingCompleted',
  'Uninstalls(App)': 'uninstalls',
  'sign_delete 유저 수(App)': 'signDelete',
};
const TEXT_FIELDS = ['channel', 'campaign', 'adGroup', 'term'];
const MEDIA_NUMERIC_FIELDS = ['impression', 'click', 'install', 'spend'];
const MMP_NUMERIC_FIELDS = [
  'totalOpens', 'uniqueUsers', 'installsApp', 'login', 'signup', 'applyCompleted',
  'resumeReg', 'onboardingCompleted', 'uninstalls', 'signDelete',
];

function norm(cell) {
  return String(cell ?? '').trim();
}

function num(cell) {
  const n = Number(String(cell ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

// 헤더 행을 찾는다: "Event Date"·"Channel" 헤더가 같은 행에 둘 다 있는 첫 행.
function findHeaderRow(values) {
  for (let i = 0; i < values.length; i++) {
    const row = values[i] || [];
    const cells = row.map(norm);
    if (cells.includes('Event Date') && cells.includes('Channel')) return i;
  }
  return -1;
}

function parseSheet(values) {
  const headerRowIdx = findHeaderRow(values);
  if (headerRowIdx < 0) {
    throw new Error('헤더 행("Event Date"/"Channel")을 찾지 못했습니다 — 시트 구조가 바뀌었을 수 있습니다.');
  }
  const headerRow = values[headerRowIdx].map(norm);
  const colIndex = {};
  headerRow.forEach((label, j) => {
    const field = HEADER_MAP[label];
    if (field) colIndex[field] = j;
  });
  if (colIndex.date == null || colIndex.channel == null) {
    throw new Error('필수 헤더(Event Date/Channel) 열을 찾지 못했습니다.');
  }

  const rows = [];
  let mediaRowSkipped = 0;
  for (let i = headerRowIdx + 1; i < values.length; i++) {
    const raw = values[i] || [];
    const date = parseDateKey(raw[colIndex.date]);
    if (!date) continue; // 빈 행/안내 문구 등은 자연히 걸러진다

    // 매체 지표 열이 하나라도 비어있지 않으면 "매체 지표 행"이다 — ASA/Google
    // Ads 탭이 이미 이 값을 갖고 있으므로 버린다(이중 집계 방지, 그리고 이
    // 시트가 media 지표의 출처가 되지 않게 한다).
    const isMediaRow = MEDIA_NUMERIC_FIELDS.some((f) => colIndex[f] != null && norm(raw[colIndex[f]]) !== '');
    if (isMediaRow) { mediaRowSkipped++; continue; }

    const row = { date };
    TEXT_FIELDS.forEach((f) => { if (colIndex[f] != null) row[f] = norm(raw[colIndex[f]]); });
    MMP_NUMERIC_FIELDS.forEach((f) => { if (colIndex[f] != null) row[f] = num(raw[colIndex[f]]); });
    rows.push(row);
  }
  return { rows, mediaRowSkipped };
}

async function main() {
  const { allTitles, matchedTitles, results } = await fetchSheetValuesByTitlePattern(SPREADSHEET_ID, TAB_NAME_PATTERN, 'A:V');
  console.log(`전체 탭 ${allTitles.length}개(${allTitles.join(', ')}) 중 "CPI_Raw_Fin" 탭 ${matchedTitles.length}개 일치`);
  if (!matchedTitles.length) {
    throw new Error(`"CPI_Raw_Fin" 탭을 찾지 못했습니다. 실제 탭 이름 목록: ${allTitles.join(', ')}`);
  }

  const parsed = results.map(({ values }) => parseSheet(values));
  const rows = parsed.flatMap((p) => p.rows);
  const mediaRowSkipped = parsed.reduce((s, p) => s + p.mediaRowSkipped, 0);
  console.log(`MMP 퍼널 행 ${rows.length}개, 매체 지표 행(제외) ${mediaRowSkipped}개`);

  const channels = [...new Set(rows.map((r) => r.channel))].sort();
  console.log(`channel 값 목록: ${channels.join(', ') || '(없음)'}`);

  const output = { updatedAt: new Date().toISOString(), rows };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: ${rows.length}행 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
