/**
 * '지금 갱신' 버튼.
 *
 * nginx 가 index.html 응답 끝에 이 파일을 끼워 넣는다(sub_filter). HTML 을 직접
 * 고치지 않는 이유는, 마케터가 파일을 다시 올릴 때 고친 부분이 되돌아가
 * 화면이 깨지기 때문이다. 그래서 여기서는 HTML 구조를 가정하지 않고
 * `id` 가 `StatusPill` 로 끝나는 요소를 찾아 붙인다 — 탭이 늘거나 줄어도 따라간다.
 *
 * 이 버튼이 필요한 이유: 수집이 파드로 옮겨오기 전에는 마케터가 수집을 돌리려면
 * GitHub Actions 관리 화면에 들어가 Run workflow 를 눌러야 했다. 대시보드에서
 * 누를 수 있게 만드는 것이 이관의 목적 중 하나다.
 */
(function () {
  "use strict";

  var POLL_MS = 5000;
  var buttons = [];
  var polling = false;

  function style(btn) {
    btn.style.cssText = [
      "margin-left:10px", "padding:3px 10px", "font-size:11.5px",
      "font-family:inherit", "font-weight:600", "cursor:pointer",
      "border:1px solid currentColor", "border-radius:4px",
      "background:transparent", "color:inherit", "opacity:0.85",
      "vertical-align:middle", "white-space:nowrap",
    ].join(";");
  }

  function setAll(label, disabled) {
    buttons.forEach(function (btn) {
      btn.textContent = label;
      btn.disabled = disabled;
      btn.style.cursor = disabled ? "default" : "pointer";
      btn.style.opacity = disabled ? "0.5" : "0.85";
    });
  }

  function poll() {
    if (polling) return;
    polling = true;
    var tick = function () {
      fetch("/api/ingest-status", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (s) {
          if (s.running) {
            setAll("수집 중…", true);
            setTimeout(tick, POLL_MS);
            return;
          }
          // 매체별 결과를 확인한다. 전부 실패했는데 "갱신됨" 이라고 알리면
          // 마케터가 최신 숫자를 보고 있다고 착각한다 — 이 대시보드가 8월에
          // 19일간 멈춘 것을 아무도 몰랐던 것과 같은 실패 방식이다.
          var srcs = s.sources || {};
          var names = Object.keys(srcs);
          var okCount = names.filter(function (n) {
            return String(srcs[n].status).indexOf("ok") === 0;
          }).length;

          if (okCount === 0) {
            setAll("갱신 실패 — 다시 시도", false);
            console.error("[갱신] 전 매체 실패:", srcs);
            return;
          }
          if (okCount < names.length) {
            // 일부만 성공. 새로고침은 하되 몇 개가 실패했는지 남긴다.
            setAll(okCount + "/" + names.length + " 갱신 · 새로고침", true);
            console.warn("[갱신] 일부 실패:", srcs);
          } else {
            setAll("갱신됨 · 새로고침", true);
          }
          setTimeout(function () { location.reload(); }, 1200);
        })
        .catch(function () {
          polling = false;
          setAll("상태 확인 실패", false);
        });
    };
    tick();
  }

  function start() {
    setAll("수집 중…", true);
    fetch("/api/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function () { poll(); })
      .catch(function (e) {
        setAll("갱신 실패 — 다시 시도", false);
        console.error("[갱신] 실패:", e);
      });
  }

  function attach() {
    var pills = document.querySelectorAll('[id$="StatusPill"]');
    if (!pills.length) return false;
    Array.prototype.forEach.call(pills, function (pill) {
      if (pill.dataset.refreshAttached) return;
      pill.dataset.refreshAttached = "1";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "지금 갱신";
      btn.title = "매체 API 에서 데이터를 다시 가져옵니다 (몇 분 걸립니다)";
      style(btn);
      btn.addEventListener("click", start);
      // 표시줄 '안'이 아니라 '옆'에 붙인다. 화면 코드가 갱신할 때마다
      // statusPill.textContent 로 내용을 통째로 갈아치우기 때문에,
      // 자식으로 넣으면 첫 렌더에서 버튼이 지워진다.
      pill.insertAdjacentElement("afterend", btn);
      buttons.push(btn);
    });
    return true;
  }

  function init() {
    attach();
    // 탭을 처음 열 때 상태 표시줄이 새로 그려지는 화면이라, 한동안 다시 확인한다.
    var tries = 0;
    var retry = setInterval(function () {
      attach();
      if (++tries > 20) clearInterval(retry);
    }, 1000);

    // 이미 수집이 돌고 있으면(정기 수집 시각과 겹친 경우) 그 상태를 보여준다.
    fetch("/api/ingest-status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (s) { if (s.running) poll(); })
      .catch(function () {});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
