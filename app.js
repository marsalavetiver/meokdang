/* 먹어도 댕? — 1차 MVP. 서버 없이 이 기기에만 아이 정보를 저장하는 정적 웹앱. */
(function () {
  "use strict";

  var DATA = window.MEOKDANG_DATA;
  var FOODS = DATA.foods;
  var BY_NAME = {};
  var BY_ID = {};
  FOODS.forEach(function (f) { BY_NAME[f.name] = f; BY_ID[f.id] = f; });

  // 정보 정정·음식 추가 요청은 이메일로 받는다.
  var CONTACT_EMAIL = (window.MEOKDANG_TERMS && window.MEOKDANG_TERMS.contact) || "zrrdrrzrr@gmail.com";
  function mailto(subject) { return "mailto:" + CONTACT_EMAIL + "?subject=" + encodeURIComponent("[먹어도 댕?] " + subject); }
  // 앱인토스 번들(dist)에서만 ait-bridge.js가 window.__AIT__를 만든다.
  var IN_TOSS = !!(window.__AIT__ && window.__AIT__.openURL);
  if (IN_TOSS) document.documentElement.classList.add("in-toss");
  // 토스 콘솔 지표용 익명 이벤트. 토스 안에서만 보내고, 이름·몸무게 같은 아이 정보는 보내지 않는다.
  function track(name, params) {
    if (!IN_TOSS || !window.__AIT__.log) return;
    try { window.__AIT__.log({ log_name: name, log_type: "event", params: params || {} }).catch(function () {}); } catch (e) {}
  }
  var VET_SEARCH_URL = "https://map.naver.com/p/search/" + encodeURIComponent("24시 동물병원");

  var VERDICT = {
    ok:    { label: "괜찮아요",          lead: "간식으로 좋아요" },
    cond:  { label: "주의가 필요해요",  lead: "주의가 필요해요" },
    warn:  { label: "주지 마세요",       lead: "주지 마세요" },
    no:    { label: "절대 안 돼요",      lead: "조금만 먹어도 위험해요" },
    mixed: { label: "부위·조리별로 달라요",  lead: "" }
  };
  var RANK = { no: 0, warn: 1, mixed: 2, cond: 3, ok: 4 };
  var CATEGORY = { veg: "채소", fruit: "과일", meat: "고기·내장", sea: "해산물", dairy: "달걀·유제품", grain: "밥·빵", etc: "간식·기타" };
  var CONDITIONS = {
    kidney:   { label: "신장", subject: "신장이 약한", reason: "인·단백질·나트륨을 줄여야 해서" },
    pancreas: { label: "췌장", subject: "췌장이 약한", reason: "기름진 음식 한 번으로도 다시 아플 수 있어서" },
    thyroid:  { label: "갑상선", subject: "갑상선이 약한", reason: "요오드가 많은 음식은 피하는 게 좋아서" }
  };
  var BANDS = {
    s: { label: "소형견", range: "10kg 미만" },
    m: { label: "중형견", range: "10~25kg" },
    l: { label: "대형견", range: "25kg 이상" }
  };
  var SOURCES = {
    "AKC-과채": "https://www.akc.org/expert-advice/nutrition/fruits-vegetables-dogs-can-and-cant-eat/",
    "AKC-음식": "https://www.akc.org/expert-advice/nutrition/human-foods-dogs-can-and-cant-eat/",
    "AKC-고구마": "https://www.akc.org/expert-advice/advice/can-my-dog/can-dogs-eat-sweet-potatoes/",
    "AKC-감자": "https://www.akc.org/expert-advice/nutrition/can-dogs-eat-potatoes/",
    "AKC-쌀": "https://www.akc.org/expert-advice/advice/can-dogs-eat-rice/",
    "AKC-오트밀": "https://www.akc.org/expert-advice/nutrition/natural-foods/can-dogs-eat-oatmeal/",
    "AKC-두부": "https://www.akc.org/expert-advice/nutrition/can-dogs-eat-tofu/",
    "AKC-해조류": "https://www.akc.org/expert-advice/nutrition/can-dogs-eat-seaweed/",
    "AKC-키위": "https://www.akc.org/expert-advice/advice/can-dogs-eat-kiwi/",
    "ASPCA": "https://www.aspca.org/pet-care/aspca-poison-control/people-foods-avoid-feeding-your-pets",
    "PPH": "https://www.petpoisonhelpline.com/covid-19/kids-health-and-safety-risks-to-pets",
    "Kinship-감": "https://kinship.com/dog-nutrition/can-dogs-eat-persimmons",
    "Kinship-간": "https://www.kinship.com/uk/dog-health/can-dogs-eat-liver-vitamin-a-toxicity",
    "코메디닷컴": "https://kormedi.com/1405525/",
    "KFSI 웹진": "https://www.kfsi.or.kr/contents/webzine/201712/sub04-01.html",
    "Hepper-굴": "https://www.hepper.com/can-dogs-eat-oysters/",
    "Chewy-해산물": "https://www.chewy.com/education/dog/food-and-nutrition/can-dogs-eat-seafood",
    "AKC-소금": "https://www.akc.org/expert-advice/nutrition/hazardous-cookout-food/",
    "Hepper-매운 음식": "https://articles.hepper.com/can-dogs-eat-spicy-food/",
    "Hill's-매운 음식": "https://www.hillspet.ca/en-ca/dog-care/nutrition-feeding/can-dogs-eat-spicy-food"
  };

  /* ---------- 저장 (이 기기에만) ---------- */
  var KEY = "meokdang.profile.v1";
  var memProfile = null;
  var confirmedThisVisit = false;

  function loadProfile() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* 저장소를 못 쓰는 환경 */ }
    return memProfile;
  }
  function saveProfile(p) {
    memProfile = p;
    try { window.localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* 무시 */ }
  }
  function clearProfile() {
    memProfile = null;
    try { window.localStorage.removeItem(KEY); } catch (e) { /* 무시 */ }
  }
  function activeProfile() { return confirmedThisVisit ? loadProfile() : null; }

  function bandOf(p) {
    if (!p) return null;
    if (p.weight) return p.weight < 10 ? "s" : p.weight < 25 ? "m" : "l";
    return p.size || null;
  }
  function dogName(p) { return (p && p.name) ? p.name : "아이"; }
  function josa(word, a, b) {
    var c = word.charCodeAt(word.length - 1);
    if (c < 0xac00 || c > 0xd7a3) return word + b;
    return word + ((c - 0xac00) % 28 ? a : b);
  }
  function profileSummary(p) {
    var bits = [];
    if (p.weight) bits.push(p.weight + "kg");
    else if (p.size) bits.push(BANDS[p.size].label);
    var cs = (p.conditions || []).map(function (c) { return CONDITIONS[c].label; });
    if (p.otherCondition) cs.push(p.otherCondition);
    if (cs.length) bits.push(cs.join("·") + " 주의");
    return bits.join(" · ");
  }

  /* ---------- 판정 ---------- */
  // 아이의 질환을 반영한 판정. 질환견이 피할 음식이면 '주지 마세요'로 낮춘다.
  function personalize(food, state, p) {
    var hit = (p && p.conditions || []).filter(function (c) { return food.flags.indexOf(c) >= 0; });
    var v = state.verdict;
    if (hit.length && (v === "ok" || v === "cond")) return { verdict: "warn", by: hit };
    return { verdict: v, by: hit };
  }
  function foodVerdict(food, p) {
    var vs = food.states.map(function (s) { return personalize(food, s, p).verdict; });
    var uniq = vs.filter(function (v, i) { return vs.indexOf(v) === i; });
    return uniq.length === 1 ? uniq[0] : "mixed";
  }
  function bestState(food, p) {
    // 보호자가 줄 수 있는 상태를 먼저 보여준다(가장 안전한 판정 순).
    var sorted = food.states.slice().sort(function (a, b) {
      return RANK[personalize(food, b, p).verdict] - RANK[personalize(food, a, p).verdict];
    });
    return sorted[0];
  }
  // 홈 미리보기에 쓰는 다정한 한 줄 (말투 가이드 기준). 없으면 데이터 문구를 쓴다.
  var SUMMARY = {
    "포도": "한두 알만 먹어도 신장이 크게 아플 수 있어요. 샤인머스캣과 건포도도 똑같아요.",
    "고구마": "푹 찐 고구마는 줘도 괜찮아요. 생고구마는 소화가 어려워 주지 마세요.",
    "닭가슴살": "껍질·뼈를 빼고 소금 없이 삶은 살코기는 줘도 괜찮아요. 생으로는 주지 마세요.",
    "황태": "양념 없는 황태채만, 찬물에 불려 짠기를 빼고 주세요.",
    "수박": "씨와 껍질만 빼면 줘도 괜찮아요. 여름 수분 간식으로 좋아요.",
    "김": "아무것도 바르지 않은 맨김만 조금 괜찮아요. 조미김은 짜서 주지 마세요.",
    "사과": "씨와 심만 빼면 줘도 괜찮아요.",
    "달걀": "완전히 익힌 달걀은 줘도 괜찮아요. 날달걀은 주지 마세요.",
    "바나나": "괜찮지만 당이 높아서 가끔만 조금 주세요.",
    "우유": "대부분의 아이가 우유를 잘 소화하지 못해 설사할 수 있어요.",
    "양파": "익혀도, 가루나 국물이어도 위험해요. 증상이 늦게 나타날 수 있어요.",
    "치즈": "짜지 않은 저지방 치즈를 아주 조금만 괜찮아요. 슬라이스 치즈는 짜요.",
    "귤": "껍질과 씨를 빼고 과육만 조금 주세요.",
    "떡": "끈적여서 목이나 장에 걸릴 수 있어요. 조금이라도 주지 마세요.",
    "블루베리": "씻어서 그대로 줘도 괜찮아요. 작은 아이는 반으로 잘라 주세요.",
    "초콜릿": "진할수록 더 위험하고, 화이트 초콜릿도 안 돼요.",
    "감": "껍질·씨·꼭지를 뺀 생감 과육만 조금 괜찮아요. 곶감은 당이 높아요.",
    "배": "씨와 심만 빼면 줘도 괜찮아요.",
    "단호박": "껍질과 씨를 빼고 푹 찌면 줘도 괜찮아요. 생으로는 주지 마세요."
  };

  function shortReason(food, p) {
    var hit = (p && p.conditions || []).filter(function (c) { return food.flags.indexOf(c) >= 0; });
    if (hit.length && foodVerdict(food, p) !== "no") return CONDITIONS[hit[0]].subject + " " + josa(dogName(p), "이에게는", "에게는") + " 주지 마세요. " + CONDITIONS[hit[0]].reason + " 주지 않는 게 안전해요.";
    if (SUMMARY[food.name]) return SUMMARY[food.name];
    var s = bestState(food, p);
    var v = foodVerdict(food, p);
    if (v === "mixed") {
      var good = food.states.filter(function (x) { var pv = personalize(food, x, p).verdict; return pv === "ok" || pv === "cond"; });
      if (good.length) return good.map(function (x) { return x.state; }).join(", ") + "만 괜찮아요";
    }
    return s.caution || s.prep || VERDICT[v].lead;
  }

  /* ---------- 검색 ---------- */
  function norm(s) { return String(s || "").toLowerCase().replace(/[\s·()\/,]/g, ""); }
  function search(q) {
    var n = norm(q);
    if (!n) return [];
    var scored = [];
    FOODS.forEach(function (f) {
      var name = norm(f.name);
      var score = -1;
      if (name === n) score = 100;
      else if (f.aliases.some(function (a) { return norm(a) === n; })) score = 90;
      else if (name.indexOf(n) === 0) score = 80;
      else if (name.indexOf(n) >= 0) score = 70;
      else if (f.aliases.some(function (a) { return norm(a).indexOf(n) >= 0; })) score = 60;
      else if (n.length >= 2 && f.states.some(function (s) { return norm(s.state).indexOf(n) >= 0; })) score = 40;
      if (score >= 0) scored.push({ f: f, score: score });
    });
    scored.sort(function (a, b) { return b.score - a.score || a.f.name.length - b.f.name.length; });
    return scored.map(function (x) { return x.f; });
  }

  /* ---------- 그리기 도우미 ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // 문장마다 줄을 바꿔 읽기 쉽게 한다
  function lines(text) {
    return esc(text).split(/(?<=[.!?,])\s+(?=\S)/).map(function (t) { return t.replace(/,$/, ""); }).join("<br>");
  }
  function badge(v, text) { return '<span class="badge ' + v + '">' + esc(text || VERDICT[v].label) + "</span>"; }
  function chev() { return '<svg class="chev" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
  function celine(cls) { return '<img class="celine ' + (cls || "") + '" src="assets/celine.png" alt="" width="218" height="280">'; }
  function dogSVG(cls) {
    return '<svg class="' + (cls || "") + '" viewBox="0 0 120 120" aria-hidden="true">' +
      '<circle cx="60" cy="64" r="52" fill="#fff1e6"/>' +
      '<path d="M26 44c-6-14 2-28 14-28 8 0 12 7 12 15l-1 24c-12 2-21-2-25-11z" fill="#c2410c"/>' +
      '<path d="M94 44c6-14-2-28-14-28-8 0-12 7-12 15l1 24c12 2 21-2 25-11z" fill="#c2410c"/>' +
      '<ellipse cx="60" cy="66" rx="31" ry="30" fill="#ff6b00"/>' +
      '<ellipse cx="60" cy="80" rx="19" ry="15" fill="#fff"/>' +
      '<circle cx="48" cy="60" r="4" fill="#191f28"/><circle cx="72" cy="60" r="4" fill="#191f28"/>' +
      '<circle cx="49.3" cy="58.6" r="1.3" fill="#fff"/><circle cx="73.3" cy="58.6" r="1.3" fill="#fff"/>' +
      '<ellipse cx="60" cy="72" rx="6" ry="4.4" fill="#191f28"/>' +
      '<path d="M60 76v5m0 0c-2 3-6 3-8 1m8-1c2 3 6 3 8 1" fill="none" stroke="#191f28" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M56 85c0 6 8 6 8 0" fill="#f2777a"/>' +
      '</svg>';
  }
  function pawSVG() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="#ff6b00"><ellipse cx="12" cy="15.5" rx="5" ry="4.2"/><circle cx="6" cy="10" r="2.2"/><circle cx="18" cy="10" r="2.2"/><circle cx="9.3" cy="6.3" r="2.1"/><circle cx="14.7" cy="6.3" r="2.1"/></g></svg>';
  }
  function searchIcon() { return '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="6" fill="none" stroke="#6b7684" stroke-width="2"/><path d="m13.5 13.5 4 4" stroke="#6b7684" stroke-width="2" stroke-linecap="round"/></svg>'; }
  function backIcon() { return '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" fill="none" stroke="#191f28" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }

  function urgentLink() {
    return '<a class="ate-row" href="#/ate"><b>먹으면 안 되는 음식을 먹었을 때</b>' + chev() + "</a>";
  }

  function header(opts) {
    opts = opts || {};
    var p = activeProfile();
    // 토스 안에서는 토스 상단 바가 로고·뒤로가기를 맡으므로 프로필 칩만 남긴다.
    var left = opts.back && !IN_TOSS
      ? '<button class="icon-btn" data-act="back" aria-label="뒤로">' + backIcon() + "</button>"
      : "";
    var logo = IN_TOSS ? "" : '<a class="logo" href="#/home" aria-label="먹어도 댕? 홈">먹어도 댕?</a>';
    var chip = p
      ? '<button class="profile-chip" data-act="profile" aria-label="아이 정보 바꾸기: ' + esc(dogName(p)) + '"><img class="face" src="assets/celine-face.png" alt="">' + esc(dogName(p)) + (p.weight ? " · " + p.weight + "kg" : "") + "</button>"
      : '<button class="profile-chip empty" data-act="profile">아이 정보 넣기</button>';
    document.getElementById("top").innerHTML = opts.hidden ? "" : left + logo + '<span class="spacer"></span>' + chip;
  }

  function render(html, opts) {
    header(opts);
    var view = document.getElementById("view");
    view.innerHTML = html;
    window.scrollTo(0, 0);
    if (opts && opts.title) document.title = opts.title + " · 먹어도 댕?";
    else document.title = "먹어도 댕? · 우리 아이 기준 음식 판정";
  }

  /* ---------- 화면: 시작 ---------- */
  var draft = null;

  function viewStart(mode) {
    var saved = loadProfile();
    if (mode !== "edit" && mode !== "new" && saved) return viewWelcomeBack(saved);
    draft = mode === "edit" && saved
      ? { name: saved.name || "", weight: saved.weight || "", size: saved.size || null, conditions: (saved.conditions || []).slice(), unknown: !saved.weight && !!saved.size, other: !!saved.otherCondition, otherText: saved.otherCondition || "" }
      : { name: "", weight: "", size: null, conditions: [], unknown: false, other: false, otherText: "" };
    drawStartForm(mode === "edit");
  }

  function drawStartForm(editing) {
    var d = draft;
    var weightField = d.unknown
      ? '<div class="size-row" role="group" aria-label="아이 크기">' +
        ["s", "m", "l"].map(function (k) {
          return '<button type="button" class="chip" data-size="' + k + '" aria-pressed="' + (d.size === k) + '">' + BANDS[k].label + "<small>" + BANDS[k].range + "</small></button>";
        }).join("") + "</div>" +
        '<button type="button" class="toggle-link" data-act="weight-known">몸무게로 입력</button>'
      : '<label class="input"><input id="f-weight" inputmode="decimal" autocomplete="off" placeholder="예: 4.2" value="' + esc(d.weight) + '" aria-label="몸무게"><span class="unit">kg</span></label>' +
        '<button type="button" class="toggle-link" data-act="weight-unknown">크기로 선택</button>';
    var condChips = ["kidney", "pancreas", "thyroid"].map(function (c) {
      return '<button type="button" class="chip" data-cond="' + c + '" aria-pressed="' + (d.conditions.indexOf(c) >= 0) + '">' + CONDITIONS[c].label + "</button>";
    }).join("") + '<button type="button" class="chip" data-cond="other" aria-pressed="' + !!d.other + '" aria-controls="other-wrap">기타</button>';
    // '기타'를 고르면 질환 이름을 직접 적는다. 판정에는 아직 반영하지 않고, 요청 수를 보고 지원 질환을 늘린다.
    var otherField = '<div class="other-wrap" id="other-wrap"' + (d.other ? "" : " hidden") + '>' +
      '<label class="input"><input id="f-other" maxlength="20" autocomplete="off" placeholder="질환 이름 (예: 심장, 관절)" value="' + esc(d.otherText) + '" aria-label="기타 질환 이름"></label>' +
      '<p class="hint">아직 판정에 반영하지 않아요. 요청이 많은 질환부터 순서대로 지원할 예정이에요.</p></div>';

    render(
      '<section class="start-hero hero-center">' +
        celine("mark") +
        '<h1 class="st5 b">' + (editing ? "아이 정보 수정" : "아이 정보 입력") + "</h1>" +
        '<p class="t6 muted">입력한 몸무게로 하루 최대량을 계산해요.<br>정보는 이 기기에만 저장돼요.</p>' +
      "</section>" + urgentLink() +
      '<form id="start-form" novalidate>' +
        '<div class="field"><label class="label" for="f-name">아이 이름 <span class="req" aria-hidden="true">*</span><span class="sr-only">(필수)</span></label>' +
          '<div class="input"><input id="f-name" maxlength="10" autocomplete="off" placeholder="예: 메리" value="' + esc(d.name) + '"></div></div>' +
        '<div class="field"><span class="label">몸무게 <span class="req" aria-hidden="true">*</span><span class="sr-only">(필수)</span></span>' + weightField + "</div>" +
        '<div class="field"><span class="label">건강 상태 <span class="opt">(선택)</span></span><span class="hint">해당하는 항목을 모두 골라 주세요. 고른 항목은 더 엄격한 기준으로 판정해요.</span>' +
          '<div class="chips" role="group" aria-label="건강 상태">' + condChips + "</div>" + otherField + "</div>" +
        '<div class="actions">' +
          '<button class="btn btn-primary" type="submit" id="start-go">' + (editing ? "저장하기" : "시작하기") + "</button>" +
          (editing
            ? '<button class="btn btn-ghost" type="button" data-act="forget">이 기기에서 정보 지우기</button>'
            : '<button class="btn btn-ghost" type="button" data-act="browse">입력 없이 둘러보기</button>') +
        "</div>" +
        (editing ? "" : '<p class="consent">시작하면 <a href="#/terms">이용약관</a>과 <a href="#/privacy">개인정보 처리 안내</a>에 동의한 것으로 간주해요.</p>') +
      "</form>",
      { hidden: !editing, back: editing, title: "시작" }
    );
    validateStart();
  }

  function readWeight() {
    var el = document.getElementById("f-weight");
    if (!el) return null;
    var v = parseFloat(String(el.value).replace(",", "."));
    return v > 0 && v < 100 ? Math.round(v * 10) / 10 : null;
  }
  function validateStart() {
    var btn = document.getElementById("start-go");
    if (!btn) return;
    var nameEl = document.getElementById("f-name");
    var hasName = !!(nameEl && nameEl.value.trim());
    var ok = hasName && (draft.unknown ? !!draft.size : !!readWeight());
    btn.disabled = !ok;
  }

  function viewWelcomeBack(p) {
    render(
      '<section class="start-hero hero-center">' + celine("mark") +
        '<h1 class="st5 b">저장된 아이 정보</h1>' +
        '<p class="t6 muted">아래 정보를 기준으로 판정해요.</p>' +
      "</section>" +
      '<div class="card saved" style="margin-top:24px"><div class="avatar"><img src="assets/celine-face.png" alt=""></div>' +
        "<dl><dt>" + esc(dogName(p)) + "</dt><dd>" + esc(profileSummary(p)) + "</dd></dl></div>" +
      '<p class="t7 muted" style="margin:12px 4px 0">몸무게가 바뀌었다면 정보를 수정해 주세요. 하루 최대량이 달라져요.</p>' +
      '<div class="actions">' +
        '<button class="btn btn-primary" data-act="confirm">이 정보로 시작하기</button>' +
        '<button class="btn btn-secondary" data-act="edit">정보 수정</button>' +
        '<button class="btn btn-ghost" data-act="new">다른 아이 입력</button>' +
      "</div>",
      { hidden: true, title: "시작" }
    );
  }

  /* ---------- 셀린이 표정 ---------- */
  // 표정 그림이 생기면 파일 이름만 바꾼다. null이면 셀린이 대신 금지 아이콘을 쓴다.
  var MOOD = { ok: "assets/celine-ok.png", cond: "assets/celine-cond.png", warn: "assets/celine-warn.png", mixed: "assets/celine-cond.png", no: "assets/celine-no.png", ate: "assets/celine-warn.png" };
  function stageArt(v) {
    if (MOOD[v]) return '<img class="stage-art mood-' + v + '" src="' + MOOD[v] + '" alt="">';
    return '<span class="stop-icon" aria-hidden="true"><svg width="64" height="64" viewBox="0 0 72 72" fill="none"><circle cx="36" cy="36" r="24" stroke="#fff" stroke-width="7"/><path d="M19 19 53 53" stroke="#fff" stroke-width="7" stroke-linecap="round"/></svg></span>';
  }
  function labelFor(food, state, p) {
    var pv = personalize(food, state, p);
    return VERDICT[pv.verdict].label;
  }

  /* ---------- 화면: 홈 ---------- */
  var selectedChip = null;

  function viewHome() {
    var p = activeProfile();
    var who = p ? esc(josa(dogName(p), "이에게", "에게")) : "우리 아이에게";
    var tiles = DATA.popular.slice(0, 9).map(function (n) {
      var f = BY_NAME[n];
      var v = foodVerdict(f, p);
      var label = v === "mixed" ? VERDICT.mixed.label : labelFor(f, bestState(f, p), p);
      return '<button class="tile t-' + v + '" data-chip="' + f.id + '" aria-pressed="' + (selectedChip === f.id) + '"><b>' + esc(n) + "</b><span>" + esc(label) + "</span></button>";
    }).join("");
    var season = DATA.season.items.map(function (n) {
      var f = BY_NAME[n];
      var v = foodVerdict(f, p);
      var label = v === "mixed" ? VERDICT.mixed.label : labelFor(f, bestState(f, p), p);
      return '<a class="g-row link" href="#/food/' + f.id + '"><span class="g-name">' + esc(n) + '</span><span class="g-val v-' + v + '">' + esc(label) + "</span>" + chev() + "</a>";
    }).join("");

    render(
      '<section class="hero-center">' + celine("hero-celine") +
        '<h1 class="st5 b">' + who + " 줘도 되는지<br>바로 확인해요</h1></section>" +
      '<form class="search pill-search" id="search-form" role="search">' +
        '<label class="input">' + searchIcon() + '<input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="음식 이름 검색 (예: 황태)" aria-label="음식 검색"></label>' +
      "</form>" + urgentLink() +
      '<section class="section"><h2 class="section-title">많이 물어본 음식</h2>' +
        '<div class="tiles" role="group" aria-label="많이 물어본 음식">' + tiles + "</div>" +
        '<div class="preview" id="preview" aria-live="polite">' + previewHTML(selectedChip) + "</div>" +
      "</section>" +
      '<section class="section"><h2 class="section-title">' + esc(DATA.season.title) + "</h2>" +
        '<div class="group">' + season + "</div></section>",
      { title: "홈" }
    );
  }

  function previewHTML(id) {
    if (!id) return '<p class="t7 muted" style="margin:2px 2px 0">음식을 누르면 판정이 여기에 표시돼요.</p>';
    var f = BY_ID[id];
    var p = activeProfile();
    var v = foodVerdict(f, p);
    return '<a class="card preview-card" href="#/food/' + f.id + '">' +
      '<div class="row"><span class="name">' + esc(f.name) + "</span>" + badge(v, v === "mixed" ? null : labelFor(f, bestState(f, p), p)) + "</div>" +
      "<p>" + lines(shortReason(f, p)) + "</p>" +
      '<span class="more">자세히 보기 ›</span></a>';
  }

  /* ---------- 화면: 검색 결과 ---------- */
  function viewSearch(q) {
    var p = activeProfile();
    var list = search(q);
    track("search", { query: String(q || "").slice(0, 20), results: list.length });
    var body;
    if (!list.length) {
      body = '<div class="empty-state">' + celine("mark") +
        '<h2 class="t5 b" style="margin:12px 0 0">아직 등록되지 않은 음식이에요</h2>' +
        "<p>추가를 요청하면 확인 후 등록해요.<br>급한 경우 수의사에게 먼저 문의해 주세요.</p>" +
        '<a class="btn btn-secondary" href="' + mailto("음식 추가 요청: " + q) + '" target="_blank" rel="noopener">추가 요청하기</a>' +
        urgentLink() + "</div>";
    } else {
      body = '<p class="t7 muted" style="margin:12px 4px 8px">' + '검색 결과 ' + list.length + "개</p>" +
        '<div class="group">' + list.map(function (f) {
          var v = foodVerdict(f, p);
          return '<a class="g-row link tall" href="#/food/' + f.id + '"><span class="g-name">' + esc(f.name) +
            '<small>' + esc(f.states.map(function (s) { return s.state; }).join(" · ")) + "</small></span>" +
            badge(v, v === "mixed" ? null : labelFor(f, bestState(f, p), p)) + chev() + "</a>";
        }).join("") + "</div>";
    }
    render(
      '<form class="search pill-search" id="search-form" role="search" style="margin-top:8px">' +
        '<label class="input">' + searchIcon() + '<input id="q" type="search" enterkeyhint="search" autocomplete="off" value="' + esc(q) + '" aria-label="음식 검색"></label></form>' +
      body,
      { back: true, title: "‘" + q + "’ 검색" }
    );
  }

  /* ---------- 화면: 판정 카드 ---------- */
  function row(k, v) { return '<div class="g-row kv"><span class="g-k">' + k + '</span><span class="g-big">' + v + "</span></div>"; }
  function textRow(k, t) { return '<div class="g-row text"><div><small>' + k + "</small>" + t + "</div></div>"; }

  function detailRows(food, state, p, pv) {
    var v = pv.verdict, out = "";
    var downgraded = pv.verdict !== state.verdict;
    // 질환으로 '주지 마세요'가 된 음식은 건강한 아이용 급여 방법도 보여 주지 않는다(보수적 기준).
    if (downgraded) return out;
    if (v === "ok" || v === "cond") {
      var a = state.amount, band = bandOf(p);
      if (a && a.s && band) {
        out += row(esc(josa(dogName(p), "이", "")) + " 하루 최대<small>" + esc(p.weight ? p.weight + "kg" : BANDS[band].label) + " 기준" + (a.note ? " · " + esc(a.note) : "") + "</small>", esc(a[band]));
      } else if (a && a.s) {
        ["s", "m", "l"].forEach(function (k) { out += row(BANDS[k].label + " 하루 최대<small>" + BANDS[k].range + "</small>", esc(a[k])); });
      } else if (a) {
        out += row("하루 최대", esc(a.raw));
      }
      if (state.prep) out += textRow("이렇게 주세요", esc(state.prep));
      out += textRow("처음 줄 때", "절반만 주고 다음 날 변 상태를 확인해 주세요.<br>이상이 있으면 바로 중단해 주세요.");
    }
    // '주지 마세요'는 줄 방법을 보여 주지 않는다(보수적 기준).
    return out;
  }

  // 판정 바로 아래에 보여 줄 근거 한 줄: 이 상태의 출처 + 검토일 (정보 전달 화면이라 위에 둔다)
  function sourceLine(food, state) {
    var srcs = (state.sources && state.sources.length) ? state.sources.slice() : [];
    if (!srcs.length) food.states.forEach(function (st) { st.sources.forEach(function (x) { if (srcs.indexOf(x) < 0) srcs.push(x); }); });
    var items = srcs.map(function (src) {
      var key = src.replace(/\s*\(.*\)$/, "").trim();
      if (key === "확인 필요") return "국내 자료 확인 중";
      var url = SOURCES[key];
      return url ? '<a href="' + url + '" target="_blank" rel="noopener">' + esc(src) + "</a>" : esc(src);
    });
    return '<p class="src-line"><b>근거</b> ' + items.join(", ") + '<span class="dot" aria-hidden="true">·</span>' + esc((state.reviewedAt || DATA.reviewedAt).replace(/-/g, ".")) + " 검토</p>";
  }

  function viewFood(id, si) {
    var food = BY_ID[id];
    if (!food) return viewNotFound();
    var p = activeProfile();
    var hits = (p && p.conditions || []).filter(function (c) { return food.flags.indexOf(c) >= 0; });
    var order = food.states.slice().sort(function (a, b) {
      return RANK[personalize(food, b, p).verdict] - RANK[personalize(food, a, p).verdict];
    });
    var state = (si != null && food.states[si]) ? food.states[si] : order[0];
    var tv = personalize(food, state, p).verdict;
    track("verdict_view", { food: food.id, state: state.state, verdict: tv, downgraded: tv !== state.verdict, has_profile: !!p });
    var pv = personalize(food, state, p);
    var v = pv.verdict;
    var downgraded = pv.verdict !== state.verdict;
    var title = downgraded ? josa(dogName(p), "이에게는", "에게는") + " 주지 마세요" : VERDICT[v].label;
    var why;
    if (downgraded) {
      var c = CONDITIONS[pv.by[0]];
      why = c.subject.replace("약한", "약하면") + " " + c.reason + " 주지 않는 게 안전해요.";
    } else {
      why = (SUMMARY[food.name] && state === order[0] && v !== "cond") ? SUMMARY[food.name] : (state.caution || "");
      if (v === "no") why = (why ? why.replace(/\.?$/, ".") + " " : "") + "아이가 닿지 않는 곳에 보관해 주세요.";
    }

    var html = '<h1 class="sr-only">' + esc(food.name) + "</h1>" +
      '<section class="stage ' + v + '"><span class="stage-food">' + esc(food.name) + " · " + esc(state.state) + "</span>" + stageArt(v) + "</section>" +
      '<div class="verdict-text"><p class="v-title ' + v + '">' + esc(title) + "</p>" +
      (why ? '<p class="v-sub">' + lines(why) + "</p>" : "") + sourceLine(food, state) + "</div>";

    if (hits.length) {
      html += '<div class="notice"><b>수의사 안내 우선</b>' +
        esc(hits.map(function (x) { return CONDITIONS[x].label; }).join(", ")) +
        " 질환이 있다면 다니는 병원의 식단 안내를 먼저 따라 주세요.</div>";
    }

    var rows = detailRows(food, state, p, pv);
    if (rows) html += '<div class="group">' + rows + "</div>";

    if (food.states.length > 1) {
      html += '<h2 class="section-title small">다른 부위·조리</h2><div class="group">' +
        food.states.map(function (s, i) {
          if (s === state) return "";
          var spv = personalize(food, s, p);
          return '<a class="g-row link" href="#/food/' + food.id + "/" + i + '"><span class="g-name">' + esc(s.state) + "</span>" + badge(spv.verdict, labelFor(food, s, p)) + chev() + "</a>";
        }).join("") + "</div>";
    }

    if (!p) {
      html += '<a class="profile-cta" href="#/start/new"><img class="face" src="assets/celine-face.png" alt="" width="36" height="36">' +
        "<div><b>몸무게별 하루 최대량</b><span>아이 정보를 입력하면 몸무게에 맞는 양을 보여 줘요.</span></div>" +
        '<span class="go">입력하기</span></a>';
    }

    html += v === "no"
      ? '<a class="btn btn-danger pill-btn" href="#/ate/' + food.id + '">먹었을 때 대처법</a>'
      : '<a class="btn btn-primary pill-btn" href="#/home">다른 음식 검색</a>';

    html += '<p class="ev">' +
      "자료가 서로 다르면 더 보수적인 기준을 적용했어요.<br>양은 넘지 않아야 할 하루 최대치예요.<br>" +
      '<a class="report" href="' + mailto("정보 확인 요청: " + food.name + " · " + state.state) + '" target="_blank" rel="noopener">정보 오류 신고 ›</a></p>';

    render(html, { back: true, title: food.name });
  }

  /* ---------- 화면: 먹었을 때 대처 ---------- */
  function viewAte(id) {
    var food = id ? BY_ID[id] : null;
    track("ate_view", { food: food ? food.id : "" });
    render(
      '<section class="stage no">' + (food ? '<span class="stage-food">' + esc(food.name) + "</span>" : "") + stageArt("ate") + "</section>" +
      '<div class="verdict-text"><h1 class="v-title ink">먹었을 때 대처법</h1>' +
        '<p class="v-sub">증상이 없어도 <b>바로 동물병원에 연락해 주세요.</b><br>증상이 늦게 나타나는 음식이 많아요.</p></div>' +
      '<a class="btn btn-danger pill-btn" href="' + VET_SEARCH_URL + '" target="_blank" rel="noopener">가까운 24시 동물병원 찾기</a>' +
      '<h2 class="section-title small">병원에 알릴 내용</h2>' +
      '<div class="group memo">' +
        ["먹은 음식 (포장지가 있으면 함께 준비)", "먹은 양", "먹은 시각", "아이 몸무게"].map(function (t, i) {
          return '<label class="g-row"><input type="checkbox" id="m' + i + '"> ' + esc(t) + "</label>";
        }).join("") + "</div>" +
      '<h2 class="section-title small">병원 안내 전 금지 사항</h2>' +
      '<div class="group">' +
        ["억지로 토하게 하기 (소금물, 손가락 넣기)", "우유나 다른 음식 먹이기", "사람이 먹는 약 먹이기"].map(function (t) {
          return '<div class="g-row"><span class="g-name normal">' + esc(t) + "</span></div>";
        }).join("") + "</div>" +
      '<p class="ev">이 화면은 아이 상태를 판단하지 않아요.<br>상태 판단은 수의사에게 받아 주세요.</p>',
      { back: true, title: "먹었을 때" }
    );
  }

  function viewNotFound() {
    render('<div class="empty-state">' + celine("mark") + '<h1 class="t5 b">페이지를 찾지 못했어요</h1><p>주소가 바뀌었을 수 있어요.</p><a class="btn btn-primary" href="#/home">홈으로 가기</a></div>', { title: "없는 페이지" });
  }

  /* ---------- 화면: 이용약관 · 개인정보 처리 안내 ---------- */
  function viewDoc(kind) {
    var T = window.MEOKDANG_TERMS, doc = T && T[kind];
    if (!doc) return viewNotFound();
    var other = kind === "terms" ? ["privacy", "개인정보 처리 안내"] : ["terms", "이용약관"];
    var body = doc.sections.map(function (sec) {
      return '<section class="doc-sec"><h2>' + esc(sec[0]) + "</h2><p>" + sec[1].replace(/\{version\}/g, esc(T.version)) + "</p></section>";
    }).join("");
    render(
      '<article class="doc"><h1>' + esc(doc.title) + '</h1><p class="doc-date">시행일 ' + esc(T.version) + "</p>" +
      '<div class="doc-body">' + body + "</div>" +
      '<div class="doc-contact"><b>운영자</b><span>' + esc(T.operator || "") + '</span><b style="margin-top:8px">문의 이메일</b><span>' + esc(T.contact) + '</span><a class="report" href="' + mailto(doc.title + " 문의") + '" target="_blank" rel="noopener">메일 보내기 ›</a></div>' +
      '<a class="doc-other" href="#/' + other[0] + '">' + other[1] + " 보기 ›</a></article>",
      { back: true, title: doc.title }
    );
  }

  /* ---------- 라우팅 ---------- */
  function route() {
    var h = location.hash.replace(/^#/, "") || "/";
    var parts = h.split("?")[0].split("/").filter(Boolean);
    var query = "";
    try { query = decodeURIComponent((h.split("?")[1] || "").replace(/^q=/, "")); } catch (err) { query = ""; }
    var top = parts[0] || "";

    if (top === "ate") return viewAte(parts[1]);
    if (top === "terms" || top === "privacy") return viewDoc(top);
    if (top === "start") return viewStart(parts[1]);
    // 첫 방문: 시작 화면. 저장된 정보가 있으면 '저장된 아이 정보'로 확인.
    if (!top || (!confirmedThisVisit && !sessionBrowse() && (top === "home"))) return viewStart();
    if (top === "home") return viewHome();
    if (top === "search") return viewSearch(query);
    if (top === "food") return viewFood(parts[1], parts[2] != null ? parseInt(parts[2], 10) : null);
    return viewNotFound();
  }
  var browsing = false;
  function sessionBrowse() { return browsing; }

  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  /* ---------- 이벤트 ---------- */
  var toastTimer;
  function toast(msg) {
    var t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.remove(); }, 2200);
  }

  document.addEventListener("click", function (e) {
    // 토스 안에서는 새 창 링크(지도, 신고)를 토스의 외부 브라우저로 연다.
    var ext = IN_TOSS && e.target.closest('a[target="_blank"]');
    if (ext) { e.preventDefault(); window.__AIT__.openURL(ext.href).catch(function () { location.href = ext.href; }); return; }
    var el = e.target.closest("[data-act],[data-chip],[data-size],[data-cond]");
    if (!el) return;
    if (el.dataset.chip) {
      selectedChip = selectedChip === el.dataset.chip ? null : el.dataset.chip;
      document.querySelectorAll("[data-chip]").forEach(function (c) { c.setAttribute("aria-pressed", String(c.dataset.chip === selectedChip)); });
      document.getElementById("preview").innerHTML = previewHTML(selectedChip);
      return;
    }
    if (el.dataset.size) {
      draft.size = el.dataset.size;
      document.querySelectorAll("[data-size]").forEach(function (c) { c.setAttribute("aria-pressed", String(c.dataset.size === draft.size)); });
      validateStart();
      return;
    }
    if (el.dataset.cond) {
      var c = el.dataset.cond;
      if (c === "other") {
        draft.other = !draft.other;
        var wrap = document.getElementById("other-wrap");
        if (wrap) { wrap.hidden = !draft.other; if (draft.other) document.getElementById("f-other").focus(); }
      } else {
        var i = draft.conditions.indexOf(c);
        if (i >= 0) draft.conditions.splice(i, 1); else draft.conditions.push(c);
      }
      document.querySelectorAll("[data-cond]").forEach(function (b) {
        var on = b.dataset.cond === "other" ? draft.other : draft.conditions.indexOf(b.dataset.cond) >= 0;
        b.setAttribute("aria-pressed", String(on));
      });
      return;
    }
    var act = el.dataset.act;
    if (act === "back") {
      if (history.length > 1) history.back(); else go("#/home");
    } else if (act === "profile") {
      go(!loadProfile() ? "#/start/new" : confirmedThisVisit ? "#/start/edit" : "#/start");
    } else if (act === "weight-unknown" || act === "weight-known") {
      draft.name = document.getElementById("f-name").value;
      if (act === "weight-unknown") { draft.weight = (document.getElementById("f-weight") || {}).value || ""; draft.unknown = true; }
      else draft.unknown = false;
      drawStartForm(location.hash.indexOf("edit") >= 0);
    } else if (act === "browse") {
      browsing = true; confirmedThisVisit = false; go("#/home");
    } else if (act === "confirm") {
      confirmedThisVisit = true; go("#/home");
    } else if (act === "edit") {
      confirmedThisVisit = true; go("#/start/edit");
    } else if (act === "new") {
      go("#/start/new");
    } else if (act === "forget") {
      clearProfile(); confirmedThisVisit = false; browsing = true; toast("이 기기에서 아이 정보를 지웠어요"); go("#/home");
    }
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "f-weight" || e.target.id === "f-name") validateStart();
  });

  document.addEventListener("submit", function (e) {
    e.preventDefault();
    if (e.target.id === "search-form") {
      var q = document.getElementById("q").value.trim();
      if (!q) return;
      go("#/search?q=" + encodeURIComponent(q));
      return;
    }
    if (e.target.id === "start-form") {
      var name = document.getElementById("f-name").value.trim().slice(0, 10);
      if (!name) { document.getElementById("f-name").focus(); return; }
      var p = { name: name || "", conditions: draft.conditions.slice(), savedAt: new Date().toISOString() };
      if (draft.unknown) { if (!draft.size) return; p.size = draft.size; }
      else { var w = readWeight(); if (!w) return; p.weight = w; }
      var otherEl = document.getElementById("f-other");
      var otherText = draft.other && otherEl ? otherEl.value.trim().slice(0, 20) : "";
      if (otherText) p.otherCondition = otherText;
      saveProfile(p);
      track("profile_saved", { conditions: p.conditions.length, by_size: !!p.size, other_condition: otherText });
      confirmedThisVisit = true;
      browsing = false;
      toast(dogName(p) + " 정보를 저장했어요");
      go("#/home");
    }
  });

  // 토스 '주요 기능' 바로가기: intoss://meokdang?page=search 처럼 들어오면 해당 화면으로 보낸다.
  // 경로로 들어오는 경우(/search, /ate …)도 같이 받는다.
  (function deepLink() {
    if (location.hash && location.hash !== "#" && location.hash !== "#/") return;
    var params = new URLSearchParams(location.search);
    var page = params.get("page") || location.pathname.split("/").filter(Boolean).pop() || "";
    var map = { search: "#/home", home: "#/home", ate: "#/ate", profile: "#/start/edit", terms: "#/terms", privacy: "#/privacy" };
    if (page === "search" && params.get("q")) { location.replace("#/search?q=" + encodeURIComponent(params.get("q"))); return; }
    if (map[page]) location.replace(map[page]);
  })();
  window.addEventListener("hashchange", route);
  route();
})();
