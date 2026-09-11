// scripts/fetch-cpi-integrated.js
// "CPI 통합" — 별도 Apps Script 가 매체(Media) 성과와 MMP(Airbridge) 퍼널을
// 환율/기간 계산까지 끝내 합쳐 놓는 구글시트의 결과 탭(CPI_Raw_Fin)을 그대로
// 읽기만 한다. Airbridge/환율/Apps Script 로직은 이 레포에서 재구현하지 않는다
// (사람인 쪽에서 이미 계산이 끝난 값을 그대로 보여주면 되는 요구사항).
//
// 필요 환경변수: GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY
//   (scripts/lib/google-sheets.js 참고 — 서비스 계정을 이 스프레드시트에도
//   별도로 뷰어 공유해야 한다 — Appier/Inmobi 시트와는 다른 시트다)
//
// 탭은 gid 가 아니라 이름("CPI_Raw_Fin")으로 찾는다 — Appier 사고(Apps Script에
// 적힌 gid 가 탭 재생성으로 바뀌어 못 찾았던 일) 이후로 이 레포는 gid 를 신뢰하지 않는다.
//
// 헤더가 1행이 아니라 5행부터 시작하고(그 위는 안내 문구), A열은 빈 스페이서라
// 실제 데이터는 B열부터 시작한다 — 행/열 번호를 하드코딩하지 않고, 헤더 문자열을
// 찾아서 그 행을 헤더로 쓰고 각 헤더 텍스트로 열 위치를 알아낸다(시트에 행이
// 하나 더 끼어들어도 안 깨지게).
//
// 행은 "매체 지표 행"(Imps./Click/Install/Spent 만 채워짐)과 "MMP 퍼널 행"
// (Total Opens ~ sign_delete 만 채워짐)이 섞인 UNION 이다 — 같은 행에 둘 다
// 채워지는 경우는 없다는 게 이 시트의 구조. 빈 칸은 0으로 둔다.

const fs = require('fs');
const path = require('path');
const { fetchSheetValuesByTitlePattern, parseDateKey } = require('./lib/google-sheets');

const SPREADSHEET_ID = '1QybrmW7T8oOhl8E_7P-VQNICmF1KTq5B_J3wtndFSAY';
const TAB_NAME_PATTERN = /^CPI_Raw_Fin$/i;
const OUTPUT_PATH = path.join(__dirname, 'cpi-integrated.json');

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
const NUMERIC_FIELDS = new Set([
  'impression', 'click', 'install', 'spend', 'totalOpens', 'uniqueUsers', 'installsApp',
  'login', 'signup', 'applyCompleted', 'resumeReg', 'onboardingCompleted', 'uninstalls', 'signDelete',
]);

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
  for (let i = headerRowIdx + 1; i < values.length; i++) {
    const raw = values[i] || [];
    const date = parseDateKey(raw[colIndex.date]);
    if (!date) continue; // 빈 행/안내 문구 등은 자연히 걸러진다
    const row = { date, channel: norm(raw[colIndex.channel]) };
    if (colIndex.campaign != null) row.campaign = norm(raw[colIndex.campaign]);
    if (colIndex.adGroup != null) row.adGroup = norm(raw[colIndex.adGroup]);
    if (colIndex.term != null) row.term = norm(raw[colIndex.term]);
    NUMERIC_FIELDS.forEach((field) => {
      if (colIndex[field] != null) row[field] = num(raw[colIndex[field]]);
    });
    rows.push(row);
  }
  return rows;
}

async function main() {
  const { allTitles, matchedTitles, results } = await fetchSheetValuesByTitlePattern(SPREADSHEET_ID, TAB_NAME_PATTERN, 'A:V');
  console.log(`전체 탭 ${allTitles.length}개(${allTitles.join(', ')}) 중 "CPI_Raw_Fin" 탭 ${matchedTitles.length}개 일치`);
  if (!matchedTitles.length) {
    throw new Error(`"CPI_Raw_Fin" 탭을 찾지 못했습니다. 실제 탭 이름 목록: ${allTitles.join(', ')}`);
  }

  const rows = results.flatMap(({ values }) => parseSheet(values));

  const output = { updatedAt: new Date().toISOString(), rows };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: ${rows.length}행 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
