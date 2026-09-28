// scripts/lib/airbridge.js
// 에어브릿지 쉐어링크는 구글 서비스 계정 공유와 무관한 "그냥 공개 CSV
// 엔드포인트" 다 — Apps Script 쪽도 UrlFetchApp.fetch(url + '&from=...&to=...
// &rowNo=20000') 로 인증 없이 바로 받는다. 지금까지 "구글시트 서비스계정
// 공유가 안 돼서 MMP 가 안 나온다"고 본 진단이 틀렸었다 — 구글시트(MMP/
// MMP_DA/MMP_사람인스토어 탭)를 거치지 않고 이 CSV 를 백엔드가 직접 받아서
// 쓴다.
//
// ⚠ CSV 의 정확한 헤더 이름은 라이브로 확인할 방법이 없어(이 세션은 이
// 엔드포인트에 접근할 수 없다) 예전에 봤던 계산된 시트(CPI_Raw_Fin/DA RAW
// 탭)의 헤더 이름을 최선으로 추정해 매칭한다. 실제 CSV 헤더가 다르면
// 아래 findField() 가 후보 목록에서 못 찾고, 그 경우 전체 헤더 목록을
// stdout(=SAFE_TO_SHOW_OUTPUT 이면 /api/ingest-status)에 남기니 그걸 보고
// candidates 배열만 고치면 된다.

const FETCH_TIMEOUT_MS = 30_000;

// 필드 앞에 붙는 이스케이프용 홑따옴표(엑셀이 숫자로 오인하지 않게 붙이는
// 관행) 제거.
function stripLeadingQuote(s) {
  return s.startsWith("'") ? s.slice(1) : s;
}

// 아주 단순한 CSV 파서 — 따옴표로 감싼 필드 안의 콤마/개행/이스케이프된
// 따옴표("")까지 처리한다. 의존성 없이 직접 구현(레포에 csv 파서가 없음).
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\r') {
      // skip
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

// header 후보 이름 목록 중 실제 헤더에 있는 첫 번째를 찾는다(트림+대소문자
// 무시). 못 찾으면 null.
function findField(header, candidates) {
  const normalized = header.map((h) => h.trim().toLowerCase());
  for (const c of candidates) {
    const idx = normalized.indexOf(c.trim().toLowerCase());
    if (idx >= 0) return header[idx];
  }
  return null;
}

// url 에 from/to/rowNo 를 붙여 CSV 를 받아 { header, records } 로 돌려준다.
// records 는 원본 헤더 문자열을 키로 쓰는 평범한 객체 배열(각 값은 앞 홑따옴표
// 제거·트림까지 끝난 상태) — 호출자가 findField() 로 실제 컬럼명을 찾아 쓴다.
async function fetchAirbridgeCsv(shareUrl, from, to) {
  const sep = shareUrl.includes('?') ? '&' : '?';
  const url = `${shareUrl}${sep}from=${from}&to=${to}&rowNo=20000`;
  console.log(`[에어브릿지] 요청: ${url}`);
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).catch((e) => {
    throw new Error(`에어브릿지 CSV 요청 실패(네트워크/타임아웃): ${e.message}`);
  });
  const text = await res.text();
  // 상태코드는 성공/실패 관계없이 항상 찍는다 — 실패 시엔 아래에서 throw 로
  // 다시 한번 표면화되지만, main.py 의 SAFE_TO_SHOW_OUTPUT 경로가 stdout 전체를
  // 파드 로그로 흘려보내므로 200 인데 본문이 예상과 다른 경우(HTML 에러 페이지,
  // 빈 CSV 등)도 여기서 바로 눈에 보여야 한다.
  console.log(`[에어브릿지] 응답 HTTP ${res.status}, 본문 ${text.length}자, 첫 200자: ${JSON.stringify(text.slice(0, 200))}`);
  if (!res.ok) {
    throw new Error(`에어브릿지 CSV 실패: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  const rows = parseCsv(text);
  if (!rows.length) return { header: [], records: [] };
  const header = rows[0].map((h) => stripLeadingQuote(h.trim()));
  const records = rows.slice(1).map((r) => {
    const o = {};
    header.forEach((h, i) => { o[h] = stripLeadingQuote(String(r[i] ?? '').trim()); });
    return o;
  });
  return { header, records };
}

module.exports = { fetchAirbridgeCsv, findField, parseCsv, stripLeadingQuote };
