// scripts/fetch-da-mmp.js
// DA 매체(Meta/Criteo/Appier/Inmobi/RTBH) 탭에 MMP(에어브릿지) 퍼널 지표를 얹어
// 보여주기 위한 소스. Appier 시트와 같은 스프레드시트 안에 있는 "최종 RAW" 탭 —
// 별도 Apps Script 프로젝트(MMP.gs)가 에어브릿지 쉐어링크 2개(MMP_사람인스토어,
// MMP_DA)를 매일 받아 적재하고, 거기에 기존 매체 성과("Media All")까지 합쳐
// 만드는 탭이다. 에어브릿지 호출·환율·중복 제거 필터링(버즈스크린/인모비 등)은
// 전부 Apps Script 쪽 책임이라 여기서는 재구현하지 않고 결과만 읽는다.
//
// 필요 환경변수: GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY
//   (Appier/Inmobi/CPI 통합과 같은 서비스 계정 — 이 스프레드시트는 Appier 작업
//   때 이미 공유되어 있어야 한다)
//
// ⚠ 이 탭의 정확한 이름을 몰라서(요청 시점에 실시간으로 시트를 열어볼 수 없었다)
// gid 힌트(319222265, Appier 작업 때 얼핏 본 값)를 1순위로 쓰고, 없으면 이름에
// "raw"가 들어간 탭을 찾는다 — 실제로는 gid 도 이름도 다를 수 있어 실패하면
// /api/ingest-status 에 전체 탭 목록이 그대로 찍힌다(Appier gid 불일치 사고와
// 같은 실패 모드를 같은 방식으로 진단 가능하게 해둔 것).
//
// ⚠ 이 탭은 "매체 지표가 채워진 행"과 "MMP 퍼널 지표가 채워진 행"이 섞인 UNION
// 이다(같은 행에 둘 다 채워지진 않음). Meta/Criteo/Appier/Inmobi/RTBH 는 이미
// 각자의 API/시트에서 매체 지표(Imps/Click/Action/Spent)를 수집하고 있으므로,
// 여기서는 그 매체 지표 행은 버리고 MMP 퍼널 지표 행만 골라 저장한다 — 안 그러면
// 프론트에서 두 소스를 합칠 때 노출/클릭/지출이 이중 집계된다.
//
// ⚠ Channel 값이 각 탭의 소스 채널명과 정확히 같은 문자열인지 확인 못 했다
// (예: Meta 는 "meta"가 아니라 "buzzscreen"으로 적재될 수 있다는 힌트가 있었다 —
// 요청 본문의 제외 규칙 설명 "channel=buzzscreen이면서 campaign=signup_AOS" 참고).
// frontend 라우트의 mmpMerge.channel 값이 실제와 다르면 그 채널만 골라 고치면 된다.

const fs = require('fs');
const path = require('path');
const { fetchSheetValuesByGidOrTitlePattern, parseDateKey } = require('./lib/google-sheets');

const SPREADSHEET_ID = '1_n-fH4uUlnJ5Ru0I0-pkRSiaAqXPq93l6YAOC3l3H_Q';
const GID_HINT = 319222265;
const TAB_NAME_PATTERN = /raw/i;
const OUTPUT_PATH = path.join(__dirname, 'da-mmp.json');

const HEADER_MAP = {
  'Date': 'date',
  'Channel': 'channel',
  'Media': 'media',
  'DA': 'da',
  'Objective': 'objective',
  'OS': 'os',
  'Campaign': 'campaign',
  'Creative': 'creative',
  'Imps.': 'impression',
  'Click': 'click',
  'Action': 'action',
  'Spent': 'spend',
  'Total Opens(App+Web)': 'totalOpens',
  'Unique 유저 수(App)': 'uniqueUsers',
  'Install(+SKAN)': 'install',
  '로그인(App+Web)': 'login',
  '회원가입(+SKAN)': 'signup',
  'apply_completed(App+Web)': 'applyCompleted',
  'resume_reg유저 수(+SKAN)': 'resumeReg',
  'onboarding_completed(App+Web)': 'onboardingCompleted',
  'Uninstalls(App)': 'uninstalls',
  'sign_delete 유저 수(App)': 'signDelete',
  'SKAN dedup Install': 'skanDedupInstall',
  'SKAN 이력서등록': 'skanResumeReg',
  'SKAN 간편프로필': 'skanEasyProfile',
  'fortune_counsel_try(App+Web)': 'fortuneCounselTry',
  '구매 완료(App+Web)': 'purchaseCompleted',
  '구매액(App+Web)': 'purchaseAmount',
};
const TEXT_FIELDS = ['channel', 'media', 'da', 'objective', 'os', 'campaign', 'creative'];
const MEDIA_NUMERIC_FIELDS = ['impression', 'click', 'action', 'spend'];
const MMP_NUMERIC_FIELDS = [
  'totalOpens', 'uniqueUsers', 'install', 'login', 'signup', 'applyCompleted', 'resumeReg',
  'onboardingCompleted', 'uninstalls', 'signDelete', 'skanDedupInstall', 'skanResumeReg',
  'skanEasyProfile', 'fortuneCounselTry', 'purchaseCompleted', 'purchaseAmount',
];

function norm(cell) {
  return String(cell ?? '').trim();
}
function num(cell) {
  const n = Number(String(cell ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

// "Channel"·"Spent" 헤더가 같이 있는 첫 행을 헤더 행으로 본다. 행 번호를
// 하드코딩하지 않는다(이 시트는 헤더 위에 안내문이 몇 줄 더 있을 수 있다는
// 요청 설명 — Month/Week 등 열 수도 CPI_Raw_Fin 과 다를 수 있어 텍스트로 찾는다).
function findHeaderRow(values) {
  for (let i = 0; i < values.length; i++) {
    const cells = (values[i] || []).map(norm);
    if (cells.includes('Channel') && cells.includes('Spent')) return i;
  }
  return -1;
}

function parseSheet(values) {
  const headerRowIdx = findHeaderRow(values);
  if (headerRowIdx < 0) {
    throw new Error('헤더 행("Channel"/"Spent")을 찾지 못했습니다 — 시트 구조가 예상과 다를 수 있습니다.');
  }
  const headerRow = values[headerRowIdx].map(norm);
  const colIndex = {};
  headerRow.forEach((label, j) => {
    const field = HEADER_MAP[label];
    if (field) colIndex[field] = j;
  });
  if (colIndex.date == null || colIndex.channel == null) {
    throw new Error('필수 헤더(Date/Channel) 열을 찾지 못했습니다.');
  }

  const rows = [];
  let mediaRowSkipped = 0;
  for (let i = headerRowIdx + 1; i < values.length; i++) {
    const raw = values[i] || [];
    const date = parseDateKey(raw[colIndex.date]);
    if (!date) continue;

    // 매체 지표 열이 하나라도 비어있지 않으면 "매체 지표 행"이다 — 각 매체
    // 탭이 이미 자기 API/시트로 이 값을 따로 수집하고 있으므로 여기서는
        // MMP 퍼널 지표 행만 쓰고 매체 지표 행은 버린다(이중 집계 방지).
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
  const { title, allTitles, values } = await fetchSheetValuesByGidOrTitlePattern(
    SPREADSHEET_ID, GID_HINT, TAB_NAME_PATTERN, 'A:AZ',
  );
  console.log(`탭 "${title}" 사용 (전체 탭 ${allTitles.length}개: ${allTitles.join(', ')})`);

  const { rows, mediaRowSkipped } = parseSheet(values);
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
