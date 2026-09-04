// scripts/fetch-inmobi.js
// Inmobi — 매일 아침 별도 프로세스가 채워 넣는 구글시트 inmobi 탭에서 값을 읽어와
// scripts/inmobi.json 으로 저장한다. Appier 와 같은 스프레드시트, 다른 탭(gid)이라
// scripts/lib/google-sheets.js 헬퍼와 GOOGLE_SHEETS_* 인증을 그대로 재사용한다.
//
// 필요 환경변수: GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY
//   (Appier 스크립트와 같은 서비스 계정 재사용 가능 — 이 시트에도 뷰어로 공유 필요)
//
// ⚠ 가정: inmobi 탭 전체가 Inmobi 전용이라 channel 값으로 따로 거르지 않고,
// 같은 스프레드시트의 "DA Report RAW"/Appier 탭과 동일한 컬럼 배치라고 가정했다
// (B=channel, C=date, D=os, G=cost, H=impression, I=click, J=action). 실제 탭
// 배치가 다르면(예: os 대신 캠페인 컬럼) 이 스크립트의 컬럼 인덱스만 맞게 고치면
// 나머지(main.py 배선·프론트 라우트)는 그대로 쓸 수 있다.

const fs = require('fs');
const path = require('path');
const { fetchSheetValuesByGid, parseDateKey } = require('./lib/google-sheets');

const SPREADSHEET_ID = '1_n-fH4uUlnJ5Ru0I0-pkRSiaAqXPq93l6YAOC3l3H_Q';
const SHEET_GID = 1806997677;
const OUTPUT_PATH = path.join(__dirname, 'inmobi.json');

async function main() {
  const { title, values } = await fetchSheetValuesByGid(SPREADSHEET_ID, SHEET_GID);
  console.log(`시트 "${title}" 행 ${values.length}개 조회`);

  const rows = [];
  values.forEach((row) => {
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
