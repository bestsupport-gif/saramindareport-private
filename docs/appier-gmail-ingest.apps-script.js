/**
 * ⚠️ 참고용 보관본 — 이 레포에서 실행되지 않는다.
 *
 * 아래 코드는 별도의 독립 Google Apps Script 프로젝트(script.google.com)에서
 * 도는 스크립트다. 매일 오전 7시경 Appier(adcloud-noreply@appier.com)가 보내는
 * 리포트 메일(xlsx 첨부)을 파싱해서, saramindareport 백엔드가 읽는 구글시트의
 * gid=1271256496 탭(channel="appier")에 날짜별로 누적한다.
 *
 * 이 레포의 backend/scripts/fetch-appier.js 는 그 시트를 "읽기만" 한다 —
 * 메일 파싱·시트 쓰기는 전부 이 Apps Script 쪽 책임이다. 설치 방법은 파일
 * 안쪽 헤더 주석을 참고. 여기 저장하는 이유는 순전히 참고/백업용이며,
 * 수정해도 실제 동작하는 Apps Script 프로젝트에는 반영되지 않는다.
 *
 * 시트: https://docs.google.com/spreadsheets/d/1_n-fH4uUlnJ5Ru0I0-pkRSiaAqXPq93l6YAOC3l3H_Q/edit
 * (gid=1271256496 탭)
 */

/**
 * ============================================================
 *  Appier 이메일 리포트 자동 누적 스크립트
 *  대상: adcloud-noreply@appier.com 이 매일 오전 7시경 보내는
 *        "Appier_Media_Report - Saramin_App_Engagement..." /
 *        "Appier_Media_Report - Saramin_AIBID..." xlsx 첨부 메일
 * ============================================================
 *
 * ⚠️ 별도 Apps Script 컨테이너(프로젝트)에서 사용하는 걸 전제로,
 * 이 파일 전역 변수/함수 이름 앞에 전부 APPIER_ / appier 접두어를 붙였습니다.
 *
 * [동작 방식]
 * 1. Gmail에서 발신자 adcloud-noreply@appier.com + 첨부파일 있는 메일 검색
 * 2. 첨부파일명에 "App_Engagement"가 포함된 것 → engagement 리포트
 *    첨부파일명에 "AIBID"가 포함된 것 → aibid 리포트로 각각 가장 최근 것 1개씩 사용
 * 3. xlsx 첨부파일을 Drive API로 임시 구글시트로 변환해서 "Campaign" 탭 읽음
 * 4. Campaign 탭의 OS 컬럼 기준으로 시트 라벨 매핑
 *      - engagement 리포트: OS=Android → signup_AOS / OS=iOS → signup_iOS
 *      - aibid 리포트: OS=iOS → install_iOS (Android 행은 무시하고 로그만 남김)
 * 5. 날짜+os 기준으로 기존 행 있으면 덮어쓰기, 없으면 새 행 추가 (누적)
 * 6. 변환 과정에서 생긴 임시 파일은 처리 후 자동 삭제
 *
 * [설치 방법]
 * 1. script.google.com → 새 프로젝트 (Appier 전용, 다른 스크립트와 분리)
 * 2. 이 코드 전체 붙여넣기
 * 3. 왼쪽 "서비스" (+) → "Drive API" 추가 (버전 v2) - xlsx → 구글시트 변환에 필요
 * 4. appierRunEmailIngest 한 번 수동 실행 → 권한 승인 (Gmail 읽기, Drive, 스프레드시트 접근)
 * 5. 정상 동작 확인되면:
 *    - 시트에 버튼을 원하면: 삽입 → 그리기(도형)로 버튼 모양 만들고
 *      점 세개(⋮) → 스크립트 할당 → appierRunEmailIngest 지정
 *    - 자동 실행도 원하면 appierSetupDailyTrigger 실행 (매일 오전 7시 30분경,
 *      메일 도착 시간보다 조금 뒤로 잡아뒀습니다)
 * ============================================================
 */

// 데이터가 누적될 스프레드시트/탭
var APPIER_SPREADSHEET_ID = '1_n-fH4uUlnJ5Ru0I0-pkRSiaAqXPq93l6YAOC3l3H_Q';
var APPIER_SHEET_GID = 1271256496;

// 기존 DA Report RAW 탭과 동일한 컬럼 배치
var APPIER_COL_CHANNEL = 2;  // B
var APPIER_COL_DATE    = 3;  // C
var APPIER_COL_OS      = 4;  // D
var APPIER_COL_COST    = 7;  // G
var APPIER_COL_IMP     = 8;  // H
var APPIER_COL_CLICK   = 9;  // I
var APPIER_COL_ACTION  = 10; // J

// Gmail 검색 조건
var APPIER_GMAIL_SENDER = 'adcloud-noreply@appier.com';
var APPIER_GMAIL_SEARCH_WINDOW_DAYS = 5; // 최근 N일 안에서 최신 첨부 탐색

// 첨부파일명 판별 키워드
var APPIER_ENGAGEMENT_NAME_HINT = 'App_Engagement';
var APPIER_AIBID_NAME_HINT = 'AIBID';

// Campaign 탭에서 읽을 헤더 이름들 (컬럼 위치가 바뀌어도 이름으로 찾도록)
var APPIER_HEADERS = {
  date: 'Date',
  campaigns: 'Campaigns',
  os: 'OS',
  impressions: 'Impressions',
  clicks: 'Clicks',
  actions: 'Actions',
  spend: 'Spend',
};

// ------------------------------------------------------------
// 메인 실행 함수 (버튼/메뉴/트리거에 연결)
// ------------------------------------------------------------
function appierRunEmailIngest() {
  var found = appierFindLatestAttachments_();
  if (!found.engagement && !found.aibid) {
    Logger.log('⚠️ 조건에 맞는 Appier 리포트 메일(첨부파일)을 찾지 못했습니다. 발신자/검색 기간을 확인해주세요.');
    return;
  }

  var mergedData = {}; // osLabel -> { dateKey -> {impression, click, action, cost} }

  if (found.engagement) {
    Logger.log('engagement 첨부파일 처리: ' + found.engagement.getName());
    var engData = appierProcessAttachment_(found.engagement, 'engagement');
    appierMergeInto_(mergedData, engData);
  } else {
    Logger.log('⚠️ App_Engagement 첨부파일을 찾지 못했습니다.');
  }

  if (found.aibid) {
    Logger.log('aibid 첨부파일 처리: ' + found.aibid.getName());
    var aibidData = appierProcessAttachment_(found.aibid, 'aibid');
    appierMergeInto_(mergedData, aibidData);
  } else {
    Logger.log('⚠️ AIBID 첨부파일을 찾지 못했습니다.');
  }

  appierAccumulateToSheet_(mergedData);
  Logger.log('✅ Appier 이메일 리포트 누적 완료');
}

// ------------------------------------------------------------
// Gmail에서 최신 engagement / aibid 첨부파일 각각 1개씩 찾기
// ------------------------------------------------------------
// 실제 메일은 "App Engagement (creatives,date)" 형태이며, 한 메일에 (creatives) 버전과
// (date) 버전 2개가 옴 - Campaign/Overall 탭이 있는 (date) 버전만 사용
function appierIsWantedAttachment_(name, kind) {
var n = name.toLowerCase();
if (n.indexOf('(date)') === -1) return false;
if (kind === 'engagement') return n.indexOf('engagement') !== -1;
if (kind === 'aibid') return n.indexOf('aibid') !== -1;
return false;
}

function appierFindLatestAttachments_() {
  var query = 'from:' + APPIER_GMAIL_SENDER + ' has:attachment newer_than:'
    + APPIER_GMAIL_SEARCH_WINDOW_DAYS + 'd';
  var threads = GmailApp.search(query, 0, 20);

  var result = { engagement: null, aibid: null };

  for (var t = 0; t < threads.length; t++) {
    var messages = threads[t].getMessages();
    for (var m = messages.length - 1; m >= 0; m--) {
      var attachments = messages[m].getAttachments();
      for (var a = 0; a < attachments.length; a++) {
        var name = attachments[a].getName();
        if (!result.engagement && appierIsWantedAttachment_(name, 'engagement')) {
          result.engagement = attachments[a].copyBlob();
        }
        if (!result.aibid && appierIsWantedAttachment_(name, 'aibid')) {
          result.aibid = attachments[a].copyBlob();
        }
      }
      if (result.engagement && result.aibid) return result;
    }
  }
  return result;
}

// ------------------------------------------------------------
// xlsx 첨부파일 1개 → 임시 구글시트 변환 → Campaign 탭 파싱
// reportType: 'engagement' | 'aibid'
// 반환: { osLabel: { dateKey(yyyyMMdd): {impression, click, action, cost} } }
// ------------------------------------------------------------
function appierProcessAttachment_(blob, reportType) {
  var tempFile = null;
  var tempSpreadsheetId = null;
  try {
    var tempFile = DriveApp.createFile(blob);
    var converted = Drive.Files.copy(
      { title: 'TEMP_' + blob.getName(), mimeType: MimeType.GOOGLE_SHEETS },
      tempFile.getId()
    );
    tempSpreadsheetId = converted.id;

    var ss = SpreadsheetApp.openById(tempSpreadsheetId);
    var sheet = ss.getSheetByName('Campaign');
    if (!sheet) throw new Error('[Appier] "Campaign" 시트를 찾을 수 없습니다 (' + blob.getName() + ')');

    return appierParseCampaignSheet_(sheet, reportType);
  } finally {
    if (tempSpreadsheetId) {
      try { DriveApp.getFileById(tempSpreadsheetId).setTrashed(true); } catch (e) {}
    }
    if (tempFile) {
      try { tempFile.setTrashed(true); } catch (e) {}
    }
  }
}

// ------------------------------------------------------------
// Campaign 탭 파싱: 헤더 행을 이름으로 찾아서 위치 파악 후 데이터 집계
// ------------------------------------------------------------
function appierParseCampaignSheet_(sheet, reportType) {
  var values = sheet.getDataRange().getValues();
  var headerRowIdx = -1;
  var colIdx = {};

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var dateCol = row.indexOf(APPIER_HEADERS.date);
    var campCol = row.indexOf(APPIER_HEADERS.campaigns);
    if (dateCol !== -1 && campCol !== -1) {
      headerRowIdx = i;
      colIdx.date        = dateCol;
      colIdx.campaigns    = campCol;
      colIdx.os           = row.indexOf(APPIER_HEADERS.os);
      colIdx.impressions  = row.indexOf(APPIER_HEADERS.impressions);
      colIdx.clicks       = row.indexOf(APPIER_HEADERS.clicks);
      colIdx.actions      = row.indexOf(APPIER_HEADERS.actions);
      colIdx.spend        = row.indexOf(APPIER_HEADERS.spend);
      break;
    }
  }
  if (headerRowIdx === -1) throw new Error('[Appier] 헤더 행을 찾지 못했습니다 (Date/Campaigns 컬럼 없음)');

  var result = {};

  for (var r = headerRowIdx + 1; r < values.length; r++) {
    var row = values[r];
    var dateVal = row[colIdx.date];
    if (!dateVal || String(dateVal).trim() === 'Total') continue;

    var dateKey = appierNormalizeDateKey_(dateVal);
    if (!dateKey) continue;

    var osRaw = String(row[colIdx.os] || '').trim().toLowerCase();
    var osLabel = appierResolveOsLabel_(reportType, osRaw);
    if (!osLabel) {
      Logger.log('[Appier][' + reportType + '] 매핑되지 않은 OS 값 스킵: ' + osRaw + ' (row ' + (r + 1) + ')');
      continue;
    }

    var impression = Number(row[colIdx.impressions] || 0);
    var click      = Number(row[colIdx.clicks] || 0);
    var action     = Number(row[colIdx.actions] || 0);
    var cost       = Number(row[colIdx.spend] || 0);

    result[osLabel] = result[osLabel] || {};
    var bucket = result[osLabel][dateKey] = result[osLabel][dateKey] ||
      { impression: 0, click: 0, action: 0, cost: 0 };
    bucket.impression += Math.round(impression);
    bucket.click      += Math.round(click);
    bucket.action     += Math.round(action);
    bucket.cost       += Math.round(cost);
  }

  return result;
}

function appierResolveOsLabel_(reportType, osRawLower) {
  if (reportType === 'engagement') {
    if (osRawLower === 'android') return 'signup_AOS';
    if (osRawLower === 'ios') return 'signup_iOS';
    return null;
  }
  if (reportType === 'aibid') {
    if (osRawLower === 'ios') return 'install_iOS';
    return null;
  }
  return null;
}

function appierNormalizeDateKey_(value) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, 'Asia/Seoul', 'yyyyMMdd');
  }
  var s = String(value || '').trim().replace(/[-./]/g, '');
  return /^\d{8}$/.test(s) ? s : null;
}

function appierMergeInto_(target, source) {
  Object.keys(source).forEach(function(osLabel) {
    target[osLabel] = target[osLabel] || {};
    Object.keys(source[osLabel]).forEach(function(dateKey) {
      target[osLabel][dateKey] = source[osLabel][dateKey];
    });
  });
}

// ------------------------------------------------------------
// 시트 반영: 날짜+os 기준으로 기존 행 있으면 덮어쓰기, 없으면 새 행 추가
// ------------------------------------------------------------
function appierBuildRowMap_(sheet) {
  var map = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return map;
  var values = sheet.getRange(1, 1, lastRow, APPIER_COL_OS).getValues();
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var channel = String(row[APPIER_COL_CHANNEL - 1] || '').trim().toLowerCase();
    if (channel !== 'appier') continue;
    var dateKey = appierNormalizeDateKey_(row[APPIER_COL_DATE - 1]);
    var os = String(row[APPIER_COL_OS - 1] || '').trim().toLowerCase();
    if (!dateKey || !os) continue;
    map[dateKey + '|' + os] = i + 1;
  }
  return map;
}

function appierAccumulateToSheet_(mergedData) {
  var ss = SpreadsheetApp.openById(APPIER_SPREADSHEET_ID);
  var sheets = ss.getSheets();
  var sheet = null;
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === APPIER_SHEET_GID) { sheet = sheets[i]; break; }
  }
  if (!sheet) throw new Error('[Appier] gid(' + APPIER_SHEET_GID + ') 시트를 찾을 수 없습니다.');

  var rowMap = appierBuildRowMap_(sheet);

  Object.keys(mergedData).forEach(function(osLabel) {
    var dateMap = mergedData[osLabel];
    var updated = 0, appended = 0;

    Object.keys(dateMap).sort().forEach(function(dateKey) {
      var d = dateMap[dateKey];
      var lookupKey = dateKey + '|' + osLabel.toLowerCase();
      var r = rowMap[lookupKey];

      if (!r) {
        var dateStr = dateKey.substring(0, 4) + '-' + dateKey.substring(4, 6) + '-' + dateKey.substring(6, 8);
        sheet.appendRow(['', 'appier', dateStr, osLabel, '', '', '', '', '', '']);
        r = sheet.getLastRow();
        rowMap[lookupKey] = r;
        appended++;
      } else {
        updated++;
      }

      sheet.getRange(r, APPIER_COL_COST).setValue(d.cost);
      sheet.getRange(r, APPIER_COL_IMP).setValue(d.impression);
      sheet.getRange(r, APPIER_COL_CLICK).setValue(d.click);
      sheet.getRange(r, APPIER_COL_ACTION).setValue(d.action);
      sheet.getRange(r, APPIER_COL_COST).setNumberFormat('#,##0');
      sheet.getRange(r, APPIER_COL_IMP).setNumberFormat('#,##0');
      sheet.getRange(r, APPIER_COL_CLICK).setNumberFormat('#,##0');
      sheet.getRange(r, APPIER_COL_ACTION).setNumberFormat('#,##0');
    });

    Logger.log('[Appier] ' + osLabel + ' 기존행 업데이트: ' + updated + '행, 신규 추가: ' + appended + '행');
  });
}

function appierSetupDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'appierRunEmailIngest') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('appierRunEmailIngest')
    .timeBased().atHour(7).nearMinute(30).everyDays(1).inTimezone('Asia/Seoul').create();
  Logger.log('매일 오전 7시 30분경 Appier 이메일 리포트 자동 누적 트리거 설정 완료');
}

function appierRemoveDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'appierRunEmailIngest') ScriptApp.deleteTrigger(t);
  });
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Appier 리포트')
    .addItem('메일에서 최신 리포트 누적', 'appierRunEmailIngest')
    .addToUi();
}
