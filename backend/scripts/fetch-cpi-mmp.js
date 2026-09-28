// scripts/fetch-cpi-mmp.js
// "CPI 통합"(ASA/Google Ads) 탭의 MMP(에어브릿지) 퍼널 지표. 예전엔 구글시트
// (CPI_Raw_Fin, Apps Script 가 미리 계산해 둔 탭)를 읽었는데, 그 시트가 아직
// 서비스계정 공유가 안 돼 있어서 계속 비어 있었다 — 그런데 애초에 에어브릿지
// 쉐어링크는 구글시트 공유 권한과 무관한 "그냥 공개 CSV 엔드포인트"라(Apps
// Script 도 인증 없이 바로 받는다), 구글시트를 거칠 필요가 아예 없었다.
// 그래서 이 스크립트는 이제 구글시트를 전혀 안 거치고 에어브릿지 CSV 를
// 직접 받아 파싱한다 — GOOGLE_SHEETS_* 시크릿이 필요 없다.
//
// ⚠ CSV 의 정확한 헤더 이름은 라이브로 확인 못 했다(이 세션은 이 URL 에
// 접근할 수 없음) — CPI_Raw_Fin 탭에서 봤던 헤더 이름으로 최선 추정해
// 매칭한다. 다르면 실행 로그(전체 헤더 목록을 찍음)를 보고 CANDIDATES 만
// 고치면 된다.

const fs = require('fs');
const path = require('path');
const { fetchAirbridgeCsv, findField } = require('./lib/airbridge');

const SHARE_URL = 'https://report.airbridge.io/v2/64991f835fdf4c3f9bdc72cc0f97ee.csv?language=ko';
const OUTPUT_PATH = path.join(__dirname, 'cpi-mmp.json');
const DAYS_BACK = 35;

// 산출 필드명 → 후보 헤더 이름들(우선순위 순). CPI_Raw_Fin 탭 헤더를 1순위로,
// 에어브릿지가 흔히 쓰는 이름들을 폴백으로 넣었다.
const FIELD_CANDIDATES = {
  date: ['Event Date', 'date', 'Date'],
  channel: ['Channel', 'Media Source', 'channel'],
  campaign: ['Campaign', 'campaign'],
  adGroup: ['Ad Group', 'ad group', 'adgroup'],
  term: ['Term', 'term', 'Keyword', 'keyword'],
  totalOpens: ['Total Opens(App)', 'Total Opens'],
  uniqueUsers: ['Unique 유저 수(App)', 'Unique Users(App)', 'Unique Users'],
  installsApp: ['Installs(App)', 'Install(App)', 'Installs'],
  login: ['로그인(App)', 'Sign In(App)', 'Login(App)'],
  signup: ['회원가입(App)', 'Sign Up(App)', 'Signup(App)'],
  applyCompleted: ['apply_completed(App)', 'apply_completed'],
  resumeReg: ['resume_reg(App)', 'resume_reg'],
  onboardingCompleted: ['onboarding_completed(App+Web)', 'onboarding_completed'],
  uninstalls: ['Uninstalls(App)', 'Uninstall(App)', 'Uninstalls'],
  signDelete: ['sign_delete 유저 수(App)', 'sign_delete(App)', 'sign_delete'],
};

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

async function main() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - DAYS_BACK);

  const { header, records } = await fetchAirbridgeCsv(SHARE_URL, ymd(start), ymd(end));
  console.log(`CPI MMP CSV 헤더(${header.length}개): ${header.join(' | ')}`);
  console.log(`원본 행 ${records.length}개`);

  const col = {};
  Object.entries(FIELD_CANDIDATES).forEach(([field, candidates]) => {
    col[field] = findField(header, candidates);
  });
  const missingRequired = ['date', 'channel'].filter((f) => !col[f]);
  if (missingRequired.length) {
    throw new Error(
      `필수 컬럼을 못 찾았습니다(${missingRequired.join(', ')}). 실제 헤더: ${header.join(' | ')}`
    );
  }
  const missingOptional = Object.keys(FIELD_CANDIDATES).filter((f) => !col[f] && !missingRequired.includes(f));
  if (missingOptional.length) {
    console.log(`매칭 못 한 선택 컬럼(0으로 채움): ${missingOptional.join(', ')}`);
  }

  const rows = [];
  let droppedByDate = 0;
  records.forEach((rec) => {
    const date = parseDateLoose(rec[col.date]);
    if (!date) { droppedByDate++; return; }
    const row = {
      date,
      channel: String(rec[col.channel] ?? '').trim(),
      campaign: col.campaign ? String(rec[col.campaign] ?? '').trim() : '',
      adGroup: col.adGroup ? String(rec[col.adGroup] ?? '').trim() : '',
      term: col.term ? String(rec[col.term] ?? '').trim() : '',
    };
    ['totalOpens', 'uniqueUsers', 'installsApp', 'login', 'signup', 'applyCompleted',
      'resumeReg', 'onboardingCompleted', 'uninstalls', 'signDelete'].forEach((f) => {
      row[f] = col[f] ? num(rec[col[f]]) : 0;
    });
    rows.push(row);
  });

  if (droppedByDate > 0) {
    console.log(`날짜 파싱 실패로 제외된 행: ${droppedByDate}개 (컬럼 "${col.date}" 값 형식이 예상과 다를 수 있음)`);
  }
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
