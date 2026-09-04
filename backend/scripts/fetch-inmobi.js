// scripts/fetch-inmobi.js
// Inmobi — Appier와는 다른 별도 스프레드시트에서 읽는다. 이 시트는 단일 누적
// 탭이 아니라 "연월별로 RAW 탭이 따로 생성"되는 구조라서(예: 2026-01, 2026-02 …),
// 탭 이름이 연월 패턴에 맞는 것들을 전부 찾아 값을 합친다.
//
// 필요 환경변수: GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY
//   (Appier 스크립트와 같은 서비스 계정 재사용 가능 — 이 시트에도 뷰어로 공유 필요)
//
// ⚠ 가정: 각 RAW 탭의 컬럼 배치가 Appier/기존 "DA Report RAW" 탭과 동일하다고
// 가정했다(B=channel, C=date, D=os, G=cost, H=impression, I=click, J=action).
// channel 컬럼에 실제로 값이 있으면 "inmobi"인 행만 쓰고, 전부 비어 있으면
// (탭 전체가 Inmobi 전용이라는 뜻이므로) 채널로 거르지 않는다. 실제 탭 배치가
// 다르면 이 스크립트의 컬럼 인덱스/패턴만 맞게 고치면 된다.
//
// ⚠ 가정: 탭 이름에 연월(YYYYMM 계열)이 포함돼 있다고 가정하고 아래 패턴으로
// 찾는다. 실제 이름 규칙이 다르면(예: "26년1월") TAB_NAME_PATTERN 만 고치면 된다.

const fs = require('fs');
const path = require('path');
const { fetchSheetValuesByTitlePattern, parseDateKey } = require('./lib/google-sheets');

const SPREADSHEET_ID = '1xcIY4QNJWR-Ho1ILFH8K7KwEEBOPvs0i02-NQtke5jY';
const TAB_NAME_PATTERN = /20\d{2}[-._]?(0[1-9]|1[0-2])(?!\d)/; // "2026-01" / "202601" / "2026.01" 등
const OUTPUT_PATH = path.join(__dirname, 'inmobi.json');

function parseTabRows(values) {
  const hasChannelCol = values.some((row) => String(row[1] || '').trim() !== '')
  const rows = [];
  values.forEach((row) => {
    const channel = String(row[1] || '').trim().toLowerCase();
    if (hasChannelCol && channel && !channel.includes('inmobi')) return;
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
  return rows;
}

async function main() {
  const { allTitles, matchedTitles, results } = await fetchSheetValuesByTitlePattern(SPREADSHEET_ID, TAB_NAME_PATTERN);
  console.log(`전체 탭 ${allTitles.length}개 중 연월 패턴 일치 ${matchedTitles.length}개: ${matchedTitles.join(', ') || '(없음)'}`);
  if (!matchedTitles.length) {
    console.log('전체 탭 목록(패턴을 못 찾았을 때 참고):', allTitles.join(', '));
  }

  const rows = results.flatMap((r) => parseTabRows(r.values));

  const output = { updatedAt: new Date().toISOString(), rows };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 탭 ${matchedTitles.length}개에서 ${rows.length}행 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
