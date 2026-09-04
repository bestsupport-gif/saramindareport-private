// scripts/fetch-appier.js
// Appier — 별도 Apps Script 프로젝트(레포 코드 아님)가 Gmail 로 매일 오는 Appier
// 리포트 메일(xlsx)을 파싱해 쌓는 구글시트에서 channel="appier" 행을 읽어와
// scripts/appier.json 으로 저장한다. 이 스크립트는 시트만 읽는다 — 메일 파싱은
// Apps Script 쪽 책임이다.
//
// 필요 환경변수: GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY
//   (scripts/lib/google-sheets.js 참고 — 서비스 계정을 이 시트에 뷰어로 공유해야 함)
//
// 컬럼 배치는 Apps Script 와 동일(=기존 "DA Report RAW" 탭과 동일하게 맞췄다는 것):
//   B=channel, C=date, D=os, G=cost, H=impression, I=click, J=action
// os 값은 signup_AOS / signup_iOS / install_iOS 라벨을 그대로 쓴다.

const fs = require('fs');
const path = require('path');
const { fetchSheetValuesByGid, parseDateKey } = require('./lib/google-sheets');

const SPREADSHEET_ID = '1_n-fH4uUlnJ5Ru0I0-pkRSiaAqXPq93l6YAOC3l3H_Q';
const SHEET_GID = 1271256496;
const OUTPUT_PATH = path.join(__dirname, 'appier.json');

async function main() {
  const { title, values } = await fetchSheetValuesByGid(SPREADSHEET_ID, SHEET_GID);
  console.log(`시트 "${title}" 행 ${values.length}개 조회`);

  const rows = [];
  values.forEach((row) => {
    const channel = String(row[1] || '').trim().toLowerCase();
    if (channel !== 'appier') return;
    const date = parseDateKey(row[2]);
    const os = String(row[3] || '').trim();
    if (!date || !os) return;
    rows.push({
      date,
      os,
      cost: Number(row[6] || 0),
      impression: Number(row[7] || 0),
      click: Number(row[8] || 0),
      action: Number(row[9] || 0),
    });
  });

  const output = { updatedAt: new Date().toISOString(), rows };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: ${rows.length}행 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
