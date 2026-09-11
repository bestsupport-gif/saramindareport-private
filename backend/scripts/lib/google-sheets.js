// scripts/lib/google-sheets.js
// Google 서비스 계정 JWT 인증으로 Sheets API v4 값을 읽어오는 공용 헬퍼.
// Appier/Inmobi 수집 스크립트가 공유해서 쓴다(fetch-asa.js 가 Apple 쪽에 쓰는
// "self-signed JWT → client_credentials" 패턴과 같은 모양이다).
//
// 필요 환경변수: GOOGLE_SHEETS_CLIENT_EMAIL, GOOGLE_SHEETS_PRIVATE_KEY
//   - GCP 서비스 계정을 만들고 Sheets API 를 켠 뒤, 그 계정 이메일을 읽어올
//     스프레드시트에 "뷰어"로 공유해야 한다(서비스 계정도 하나의 구글 계정처럼
//     시트에 초대해야 값이 보인다 — API 키만으로는 비공개 시트를 못 읽는다).
//   - PRIVATE_KEY 는 JSON 키 파일의 private_key 값 그대로. K8s Secret 에 줄바꿈이
//     "\n" 문자로 이스케이프돼 들어오는 경우를 대비해 치환한다.
const jwt = require('jsonwebtoken');

// 요청 하나가 무한정 매달리는 걸 막는다 — 이게 없으면 네트워크가 막혀 있을 때
// fetch() 가 응답 없이 계속 대기하고, 그 결과 "지금 갱신"이 이 매체에서
// 영원히 "수집 중"으로 멈춘 것처럼 보인다(백엔드 전체 타임아웃은 30분이라
// 너무 늦게 끊긴다). 20초면 정상 응답보다 충분히 넉넉하다.
const FETCH_TIMEOUT_MS = 20_000;

// GOOGLE_SHEETS_PRIVATE_KEY 시크릿을 등록할 때 흔히 생기는 형식 문제를 최대한
// 스스로 바로잡는다(우리는 실제 값을 볼 수 없어서 사람이 맞게 고쳤는지 확인할
// 방법이 없다 — 여기서 바로잡히지 않으면 아래에서 알아볼 수 있는 에러를 낸다):
//   1. 서비스 계정 JSON 키 파일 전체를 통째로 붙여넣은 경우 → private_key 필드만 추출
//   2. JSON 문자열 값을 따옴표까지 그대로 복사한 경우 → 앞뒤 따옴표 제거
//   3. K8s/GitHub Secret 에 줄바꿈이 "\n" 두 글자로 이스케이프된 경우 → 실제 줄바꿈으로 치환
function normalizePrivateKey(raw) {
  let key = raw.trim();
  if (key.startsWith('{')) {
    try {
      const parsed = JSON.parse(key);
      if (parsed && typeof parsed.private_key === 'string') key = parsed.private_key.trim();
    } catch { /* JSON 이 아니면 그냥 원문으로 계속 진행 */ }
  }
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1).trim();
  }
  if (key.includes('\\n')) key = key.replace(/\\n/g, '\n');
  return key.trim();
}

// 실제 키 내용(base64 본문)은 절대 담지 않는다 — 길이·마커 유무·줄바꿈 개수 같은
// "모양"만 안전하게 보여준다. /api/ingest-status 는 인증 없이 열리는 엔드포인트라
// 여기서도 값 자체는 한 글자도 노출하면 안 된다.
function _keyShape(key) {
  const firstLine = (key.split('\n')[0] || '').slice(0, 40);
  return `len=${key.length} 줄바꿈=${(key.match(/\n/g) || []).length}개 ` +
    `CR포함=${key.includes('\r')}` +
    `${firstLine ? ` 첫줄="${firstLine}"` : ''}`;
}

async function getAccessToken() {
  const email = process.env.GOOGLE_SHEETS_CLIENT_EMAIL;
  const rawKey = process.env.GOOGLE_SHEETS_PRIVATE_KEY;
  if (!email || !rawKey) {
    throw new Error('GOOGLE_SHEETS_CLIENT_EMAIL / GOOGLE_SHEETS_PRIVATE_KEY 환경변수가 필요합니다.');
  }
  const privateKey = normalizePrivateKey(rawKey);
  if (!privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
    throw new Error(
      'GOOGLE_SHEETS_PRIVATE_KEY 형식이 올바르지 않습니다(-----BEGIN PRIVATE KEY----- 로 시작해야 함). ' +
      '서비스 계정 JSON 키 파일의 private_key 필드 값을 그대로(따옴표·JSON 전체 말고 값만) 넣었는지 확인하세요. ' +
      `[${_keyShape(privateKey)}]`
    );
  }
  const now = Math.floor(Date.now() / 1000);
  let assertion;
  try {
    assertion = jwt.sign(
      {
        iss: email,
        scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 60 * 5,
      },
      privateKey,
      { algorithm: 'RS256' }
    );
  } catch (e) {
    throw new Error(`JWT 서명 실패: ${e.message} [${_keyShape(privateKey)}]`);
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch((e) => {
    throw new Error(`Google 토큰 발급 요청 실패(네트워크/타임아웃): ${e.message}`);
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google 토큰 발급 실패: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  return json.access_token;
}

// 스프레드시트 안의 모든 탭(gid, title)을 돌려준다 — 탭 이름 패턴으로 여러 개를
// 골라야 할 때(예: 연월별 RAW 탭) 쓴다.
async function listSheets(spreadsheetId, token) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch((e) => {
    throw new Error(`시트 메타데이터 조회 요청 실패(네트워크/타임아웃): ${e.message}`);
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`시트 메타데이터 조회 실패: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  return (json.sheets || []).map((s) => ({ gid: s.properties.sheetId, title: s.properties.title }));
}

async function resolveSheetTitle(spreadsheetId, gid, token) {
  const sheets = await listSheets(spreadsheetId, token);
  const sheet = sheets.find((s) => String(s.gid) === String(gid));
  if (!sheet) throw new Error(`gid=${gid} 탭을 찾을 수 없습니다 (시트 공유 여부를 확인하세요).`);
  return sheet.title;
}

async function fetchValuesByTitle(spreadsheetId, title, token, colRange = 'A:J') {
  const range = `'${title.replace(/'/g, "''")}'!${colRange}`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch((e) => {
    throw new Error(`시트 값 조회 요청 실패(${title}, 네트워크/타임아웃): ${e.message}`);
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`시트 값 조회 실패(${title}): HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  const json = await res.json();
  return json.values || [];
}

// gid(탭 고유 ID)로 탭 이름을 찾은 뒤 그 탭의 값을 2차원 배열로 돌려준다.
// colRange 는 A1 표기의 컬럼 부분만(기본 A:J) — 행 범위는 지정하지 않아 전체를 읽는다.
async function fetchSheetValuesByGid(spreadsheetId, gid, colRange = 'A:J') {
  const token = await getAccessToken();
  const title = await resolveSheetTitle(spreadsheetId, gid, token);
  const values = await fetchValuesByTitle(spreadsheetId, title, token, colRange);
  return { title, values };
}

// 탭 이름이 titlePattern(정규식)에 맞는 탭을 전부 찾아 각각의 값을 읽어 합친다.
// 연월별로 탭이 나뉘어 쌓이는 시트(예: "2026-01", "2026-02" RAW 탭)를 읽을 때 쓴다.
async function fetchSheetValuesByTitlePattern(spreadsheetId, titlePattern, colRange = 'A:J') {
  const token = await getAccessToken();
  const sheets = await listSheets(spreadsheetId, token);
  const matched = sheets.filter((s) => titlePattern.test(s.title));
  const results = [];
  for (const s of matched) {
    const values = await fetchValuesByTitle(spreadsheetId, s.title, token, colRange);
    results.push({ title: s.title, values });
  }
  return { allTitles: sheets.map((s) => s.title), matchedTitles: matched.map((s) => s.title), results };
}

// "2026-09-04" / "20260904" / 헤더 문자열("Date") 등 섞인 셀 값에서 유효한
// 날짜만 ISO 형식으로 뽑는다. 헤더 행이나 빈 행은 null 을 돌려줘 자연스럽게 걸러진다.
function parseDateKey(v) {
  if (v == null) return null;
  const raw = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const digits = raw.replace(/[-./]/g, '');
  if (/^\d{8}$/.test(digits)) return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
  return null;
}

// gid 힌트를 1순위로 쓰되(사람이 브라우저 주소창에서 본 gid — 대체로 맞다),
// 그 gid 를 가진 탭이 지금은 없으면(탭이 재생성돼 gid 가 바뀐 Appier 사고 패턴)
// 이름 패턴으로 대체 탐색한다. 둘 다 실패하면 전체 탭 목록을 에러에 그대로
// 담아 — 사람이 다음에 바로 고칠 수 있게 한다(gid 를 맹신하지 않으면서도,
// 힌트가 여전히 유효한 흔한 경우엔 이름 패턴보다 더 정확하다).
async function fetchSheetValuesByGidOrTitlePattern(spreadsheetId, gidHint, titlePattern, colRange = 'A:J') {
  const token = await getAccessToken();
  const sheets = await listSheets(spreadsheetId, token);
  const allTitles = sheets.map((s) => s.title);

  let target = gidHint != null ? sheets.find((s) => String(s.gid) === String(gidHint)) : null;
  if (!target) {
    const matched = sheets.filter((s) => titlePattern.test(s.title));
    if (matched.length === 1) {
      target = matched[0];
    } else if (matched.length > 1) {
      throw new Error(
        `이름 패턴(${titlePattern})에 여러 탭이 일치합니다: ${matched.map((s) => s.title).join(', ')} ` +
        `(전체 탭: ${allTitles.join(', ')})`
      );
    }
  }
  if (!target) {
    throw new Error(
      `gid=${gidHint} 도, 이름 패턴(${titlePattern})도 일치하는 탭을 찾지 못했습니다. ` +
      `전체 탭 목록: ${allTitles.join(', ')}`
    );
  }
  const values = await fetchValuesByTitle(spreadsheetId, target.title, token, colRange);
  return { title: target.title, gid: target.gid, allTitles, values };
}

module.exports = {
  fetchSheetValuesByGid, fetchSheetValuesByTitlePattern, fetchSheetValuesByGidOrTitlePattern, parseDateKey,
};
