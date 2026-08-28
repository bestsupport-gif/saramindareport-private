// fetch-reward.js
// 리워드 매체 5개(AdisonOfferwall, CookieOven, Greenp, Pincrux, Buzzvil) 데이터를
// 각 매체 API/로그인 로직으로 가져와서 reward.json으로 저장합니다.
// (기존 Google Apps Script의 로직을 그대로 Node.js로 옮긴 것입니다)
//
// 필요 환경변수:
//   ADISON_ACCESS_TOKEN, ADISON_CAMPAIGN_ID
//   GREENP_ID, GREENP_PW, GREENP_ADS_IDX_AOS, GREENP_ADS_IDX_IOS
//   PINCRUX_ID, PINCRUX_PW, PINCRUX_CID_AOS, PINCRUX_CID_IOS
//   BUZZVIL_ID, BUZZVIL_PW

const fs = require('fs');
const path = require('path');

const OUTPUT_PATH = path.join(__dirname, '..', 'backend', 'data', 'reward.json');
const DAYS_BACK = 30;

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

function parseCookies(headers) {
  const raw = headers.getSetCookie ? headers.getSetCookie() : [];
  return raw.map((c) => c.split(';')[0].trim()).join('; ');
}

function mergeCookies(base, newer) {
  if (!newer) return base;
  const map = {};
  (base + '; ' + newer).split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx < 0) return;
    const k = part.substring(0, idx).trim();
    const v = part.substring(idx + 1).trim();
    if (k) map[k] = v;
  });
  return Object.keys(map).map((k) => `${k}=${map[k]}`).join('; ');
}

function getThisMonthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const back = new Date();
  back.setDate(back.getDate() - DAYS_BACK);
  const realStart = back < start ? start : back;
  const end = new Date();
  end.setDate(end.getDate() - 1);
  return { start: ymd(realStart), end: ymd(end) };
}

// ===================================================================
// (1)(2) AdisonOfferwall / CookieOven (같은 방식, report_group만 다름)
// ===================================================================
async function fetchAdisonStyle(label, campaignId, accessToken, reportGroups, platform) {
  const r = getThisMonthRange();
  const groupParams = reportGroups.map((g) => `report_group%5B%5D=${g}`).join('&');
  const url = `https://ao.adison.co/admin/reports?campaign_id=${campaignId}&${groupParams}`
    + `&platform%5B%5D=${platform}&date_unit=day&access_token=${accessToken}`
    + `&is_partner=&parent_ad_id=&start_at=${r.start}&end_at=${r.end}`;
  const res = await fetch(url);
  const html = await res.text();

  const rowRe = /<tr class="text-center align-middle">([\s\S]*?)<\/tr>/g;
  const rows = [];
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const row = m[1];
    const dateM = row.match(/class="s-date"[^>]*>\s*([\d]+)/);
    const impM = row.match(/class="s-impression" data-value="(\d+)"/);
    const clickM = row.match(/class="s-click" data-value="(\d+)"/);
    const actionM = row.match(/class="s-action" data-value="(\d+)"/);
    const costM = row.match(/class="s-total-cost" data-value="(\d+)"/);
    if (!dateM) continue;
    rows.push({
      date: dateM[1],
      network: label,
      os: platform === '1' ? 'AOS' : 'iOS',
      impression: impM ? Number(impM[1]) : 0,
      click: clickM ? Number(clickM[1]) : 0,
      action: actionM ? Number(actionM[1]) : 0,
      cost: costM ? Number(costM[1]) : 0,
    });
  }
  return rows;
}

// ===================================================================
// (3) Greenp
// ===================================================================
async function loginGreenp(id, pw) {
  const loginUrl = 'http://adv.greenp.kr/member/login.html';
  const pageRes = await fetch(loginUrl);
  const initCookie = parseCookies(pageRes.headers);
  const postRes = await fetch('http://adv.greenp.kr/member/adv.act.proc', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: initCookie,
      Referer: loginUrl,
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: new URLSearchParams({ mode: 'LOGIN_ADV', adv_id: id, adv_pw: pw, backurl: '' }),
    redirect: 'manual',
  });
  return mergeCookies(initCookie, parseCookies(postRes.headers));
}

async function fetchGreenpDaily(os, adsIdx, sessionCookie) {
  const r = getThisMonthRange();
  const url = `http://adv.greenp.kr/report/rpt_day.html?page_row=999&s_date=${r.start}&e_date=${r.end}&ads_idx%5B%5D=${adsIdx}`;
  const res = await fetch(url, { headers: { Cookie: sessionCookie } });
  const html = await res.text();
  if (html.includes('member/login')) throw new Error('Greenp 로그인 실패(세션 만료 또는 계정정보 오류)');

  const rows = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowM;
  while ((rowM = rowRe.exec(html)) !== null) {
    const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    const cells = [];
    let cellM;
    while ((cellM = cellRe.exec(rowM[1])) !== null) {
      cells.push(cellM[1].replace(/<[^>]+>/g, '').replace(/,/g, '').trim());
    }
    if (cells.length < 5) continue;
    const dateStr = cells[0].replace(/[^\d-]/g, '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
    rows.push({
      date: dateStr,
      network: 'Greenp',
      os,
      click: parseInt(cells[1].replace(/[^0-9]/g, ''), 10) || 0,
      action: parseInt(cells[2].replace(/[^0-9]/g, ''), 10) || 0,
      cost: parseInt(cells[4].replace(/[^0-9]/g, ''), 10) || 0,
      impression: 0,
    });
  }
  return rows;
}

// ===================================================================
// (4) Pincrux
// ===================================================================
async function loginPincrux(id, pw) {
  const base = 'http://developer.pincrux.com';
  const pageRes = await fetch(`${base}/login.html`);
  const initCookie = parseCookies(pageRes.headers);
  const postRes = await fetch(`${base}/proc/login.pin`, {
    method: 'POST',
    headers: {
      Cookie: initCookie,
      Referer: `${base}/login.html`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: `uid=${encodeURIComponent(id)}&upw=${encodeURIComponent(pw)}`,
    redirect: 'manual',
  });
  const result = (await postRes.text()).trim();
  if (result !== '00') throw new Error(`Pincrux 로그인 실패: ${result}`);
  return mergeCookies(initCookie, parseCookies(postRes.headers));
}

async function fetchPincruxDaily(os, campaignId, sessionCookie) {
  const base = 'http://developer.pincrux.com';
  const r = getThisMonthRange();
  const payload = `appkey=${campaignId}&start_date=${r.start}&end_date=${r.end}&table_content=&excel_file_name=`;
  const res = await fetch(`${base}/form/report_app.pin`, {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
      Referer: `${base}/campaign_day.html`,
      'X-Requested-With': 'XMLHttpRequest',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: payload,
  });
  const html = await res.text();

  const rows = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowM;
  while ((rowM = rowRe.exec(html)) !== null) {
    const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    const cells = [];
    let cellM;
    while ((cellM = cellRe.exec(rowM[1])) !== null) {
      cells.push(cellM[1].replace(/<[^>]+>/g, '').replace(/,/g, '').trim());
    }
    if (cells.length < 3) continue;
    const dateStr = cells[0].replace(/[^\d-]/g, '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
    rows.push({
      date: dateStr,
      network: 'Pincrux',
      os,
      click: parseInt(cells[1].replace(/[^0-9]/g, ''), 10) || 0,
      action: parseInt(cells[2].replace(/[^0-9]/g, ''), 10) || 0,
      impression: 0,
      cost: 0,
    });
  }
  return rows;
}

// ===================================================================
// (5) Buzzvil
// ===================================================================
async function loginBuzzvil(id, pw) {
  const dash = 'https://dashboard.buzzvil.com';
  const api = 'https://dash-api-gateway.eks.buzzvil.com';
  const pageRes = await fetch(`${dash}/login`);
  const initCookie = parseCookies(pageRes.headers);

  const attempts = [
    { ct: 'application/json', body: JSON.stringify({ email: id, password: pw }) },
    { ct: 'application/json', body: JSON.stringify({ username: id, password: pw }) },
    { ct: 'application/x-www-form-urlencoded', body: `email=${encodeURIComponent(id)}&password=${encodeURIComponent(pw)}` },
  ];
  for (const a of attempts) {
    const res = await fetch(`${api}/user/login`, {
      method: 'POST',
      headers: { 'Content-Type': a.ct, Accept: 'application/json', Cookie: initCookie, Origin: dash, Referer: `${dash}/` },
      body: a.body,
    });
    if (res.ok) {
      const cookie = mergeCookies(initCookie, parseCookies(res.headers));
      if (cookie.includes('connect.sid')) return cookie;
    }
  }
  throw new Error('Buzzvil 로그인 실패');
}

async function fetchBuzzvilDaily(cookie) {
  const api = 'https://dash-api-gateway.eks.buzzvil.com';
  const dash = 'https://dashboard.buzzvil.com';
  const listUrl = `${api}/ba/ads?page_size=100&item_type__in=A&report=1&accessible_item_only=true&organization_id__in=1&objective=`;
  const listRes = await fetch(listUrl, { headers: { Cookie: cookie, Accept: 'application/json', Origin: dash, Referer: `${dash}/` } });
  if (!listRes.ok) throw new Error('Buzzvil 광고 목록 조회 실패');
  const listJson = await listRes.json();
  const ads = listJson.results || listJson.data || listJson || [];

  const rows = [];
  for (const ad of ads) {
    const adId = ad.id;
    if (!adId) continue;
    try {
      const repRes = await fetch(`${api}/ba/ads/${adId}/reports?group_by=day`, {
        headers: { Cookie: cookie, Accept: 'application/json', Origin: dash, Referer: `${dash}/` },
      });
      if (!repRes.ok) continue;
      const repJson = await repRes.json();
      const reportRows = repJson.report || repJson.reports || [];
      reportRows.forEach((row) => {
        if (!row.date) return;
        const nameForMatch = `${ad.item_name || ''} ${ad.name || ''}`;
        const isCpy = /cpy/i.test(nameForMatch);
        rows.push({
          date: String(row.date).slice(0, 10),
          network: isCpy ? 'Buzzvil_CPY' : 'Buzzvil',
          os: ad.item_name || '',
          cost: Number(row.cost || 0),
          click: Number(row.click || 0),
          action: Number(row.conversion || 0),
          impression: 0,
        });
      });
    } catch (e) {
      console.error(`  Buzzvil adId=${adId} 조회 실패:`, e.message);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return rows;
}

// ===================================================================
async function main() {
  const allRows = [];

  const adisonToken = process.env.ADISON_ACCESS_TOKEN;
  const adisonCampaignId = process.env.ADISON_CAMPAIGN_ID;
  if (adisonToken && adisonCampaignId) {
    try {
      const aos = await fetchAdisonStyle('AdisonOfferwall', adisonCampaignId, adisonToken, ['3', '6'], '1');
      const ios = await fetchAdisonStyle('AdisonOfferwall', adisonCampaignId, adisonToken, ['3', '6'], '2');
      allRows.push(...aos, ...ios);
      console.log(`[AdisonOfferwall] AOS ${aos.length}건, iOS ${ios.length}건`);

      const cAos = await fetchAdisonStyle('CookieOven', adisonCampaignId, adisonToken, ['1', '2'], '1');
      const cIos = await fetchAdisonStyle('CookieOven', adisonCampaignId, adisonToken, ['1', '2'], '2');
      allRows.push(...cAos, ...cIos);
      console.log(`[CookieOven] AOS ${cAos.length}건, iOS ${cIos.length}건`);
    } catch (e) {
      console.error('[Adison/CookieOven] 실패:', e.message);
    }
  } else {
    console.log('[Adison/CookieOven] ADISON_ACCESS_TOKEN / ADISON_CAMPAIGN_ID 없어서 건너뜀');
  }

  if (process.env.GREENP_ID && process.env.GREENP_PW) {
    try {
      const cookie = await loginGreenp(process.env.GREENP_ID, process.env.GREENP_PW);
      console.log('[Greenp] 로그인 성공');
      if (process.env.GREENP_ADS_IDX_AOS) {
        const rows = await fetchGreenpDaily('AOS', process.env.GREENP_ADS_IDX_AOS, cookie);
        allRows.push(...rows);
        console.log(`[Greenp] AOS ${rows.length}건`);
      }
      if (process.env.GREENP_ADS_IDX_IOS) {
        const rows = await fetchGreenpDaily('iOS', process.env.GREENP_ADS_IDX_IOS, cookie);
        allRows.push(...rows);
        console.log(`[Greenp] iOS ${rows.length}건`);
      }
    } catch (e) {
      console.error('[Greenp] 실패:', e.message);
    }
  } else {
    console.log('[Greenp] GREENP_ID / GREENP_PW 없어서 건너뜀');
  }

  if (process.env.PINCRUX_ID && process.env.PINCRUX_PW) {
    try {
      const cookie = await loginPincrux(process.env.PINCRUX_ID, process.env.PINCRUX_PW);
      console.log('[Pincrux] 로그인 성공');
      if (process.env.PINCRUX_CID_AOS) {
        const rows = await fetchPincruxDaily('AOS', process.env.PINCRUX_CID_AOS, cookie);
        allRows.push(...rows);
        console.log(`[Pincrux] AOS ${rows.length}건`);
      }
      if (process.env.PINCRUX_CID_IOS) {
        const rows = await fetchPincruxDaily('iOS', process.env.PINCRUX_CID_IOS, cookie);
        allRows.push(...rows);
        console.log(`[Pincrux] iOS ${rows.length}건`);
      }
    } catch (e) {
      console.error('[Pincrux] 실패:', e.message);
    }
  } else {
    console.log('[Pincrux] PINCRUX_ID / PINCRUX_PW 없어서 건너뜀');
  }

  if (process.env.BUZZVIL_ID && process.env.BUZZVIL_PW) {
    try {
      const cookie = await loginBuzzvil(process.env.BUZZVIL_ID, process.env.BUZZVIL_PW);
      console.log('[Buzzvil] 로그인 성공');
      const rows = await fetchBuzzvilDaily(cookie);
      allRows.push(...rows);
      console.log(`[Buzzvil] ${rows.length}건`);
    } catch (e) {
      console.error('[Buzzvil] 실패:', e.message);
    }
  } else {
    console.log('[Buzzvil] BUZZVIL_ID / BUZZVIL_PW 없어서 건너뜀');
  }

  const output = {
    updatedAt: new Date().toISOString(),
    rows: allRows,
  };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`완료: 총 ${allRows.length}건 저장 (${OUTPUT_PATH})`);
}

main().catch((e) => {
  console.error('실행 중 오류:', e);
  process.exit(1);
});
