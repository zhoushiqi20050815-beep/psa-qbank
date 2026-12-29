(() => {
  "use strict";

  const BANK = window.QUESTION_BANK;
  if (!BANK) {
    const dv = document.getElementById("dashboardView");
    if (dv) {
      dv.innerHTML =
        '<div class="bento-card empty-state"><h3>未能加载题库数据</h3><p>请确认同目录下存在 <code>data/question_bank.js</code>。</p></div>';
    }
    return;
  }

  const STORAGE_KEY = "psa_qbank_state_v1";
  const THEME_KEY = "psa_qbank_theme_v1";
  const DAY_MS = 86400000;

  const MR = window.MathRender || {
    esc: (s) =>
      String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;"),
    renderText: (s) => String(s == null ? "" : s),
  };
  const esc = MR.esc;
  const renderText = (s, isFillStem = false) => MR.renderText(s, isFillStem);

  const ALL_QUESTIONS = [
    ...BANK.single_choice,
    ...BANK.multiple_choice,
    ...BANK.fill_blank,
    ...BANK.essay_big,
  ];
  const BY_ID = new Map(ALL_QUESTIONS.map((q) => [q.id, q]));
  const CHAPTERS = (BANK.meta && BANK.meta.chapters) || [];

  function makeEmptyState() {
    return {
      answers: {},
      bookmarks: {},
      shuffled: false,
      lastId: null,
      notes: {},
      meta: {},
      examHistory: [],
      memorize: { levels: {}, submode: "mask", blind: false, shuffleOptions: true, scope: "choices", chapter: "all", roundIdx: 0 },
    };
  }

  function loadState() {
    const empty = makeEmptyState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return empty;
      const p = JSON.parse(raw);
      return {
        answers: p.answers && typeof p.answers === "object" ? p.answers : {},
        bookmarks: p.bookmarks && typeof p.bookmarks === "object" ? p.bookmarks : {},
        shuffled: Boolean(p.shuffled),
        lastId: p.lastId || null,
        notes: p.notes && typeof p.notes === "object" ? p.notes : {},
        meta: p.meta && typeof p.meta === "object" ? p.meta : {},
        examHistory: Array.isArray(p.examHistory) ? p.examHistory : [],
        memorize: p.memorize && typeof p.memorize === "object" ? p.memorize : empty.memorize,
      };
    } catch {
      return empty;
    }
  }

  let state = loadState();
  let view = "dashboard"; // dashboard | study | exam
  let mode = "practice";  // practice | review | wrong | bookmark
  let category = "all";
  let chapterFilter = "all";
  let sourceFilter = "all";
  let deckFilter = "all";
  let statusFilter = "all";
  let tagFilter = "";
  let filteredList = [];
  let currentIndex = 0;
  let draftMulti = new Set();
  let draftBlanks = [];
  let noteExpandedId = null;
  let noteSaveTimer = null;
  let shuffleSeed = 1;
  let toastTimer = null;
  let spItems = [];
  let spActiveIdx = 0;

  // Formula Studio state
  let fmTab = "formulas"; // formulas | calc
  let fmChapter = "all";
  let fmQuery = "";
  let activeCalc = "perUnit";
  const calcState = {
    perUnit: { type: "gen", SB: 100, UB: 10, SN: 30, UN: 10.5, xPct: 27, x1: 0.4, length: 100, IN: 1.5 },
    lineFlow: { P: 21.53, Q: 38.14, R: 10, X: 20, U: 121 },
    tapSelect: {
      mode: "down", R: 9.88, X: 21.825,
      Pmax: 4.8, Qmax: 3.6, Pmin: 2.4, Qmin: 1.8,
      U1max: 36, U1min: 36, U2max: 10.25, U2min: 10.75, UN1: 35, UN2: 11,
    },
    econDispatch: {
      Ptotal: 700,
      units: [
        { b: 0.3, c: 0.0007, Pmin: 100, Pmax: 200 },
        { b: 0.3, c: 0.0004, Pmin: 120, Pmax: 250 },
        { b: 0.3, c: 0.00045, Pmin: 150, Pmax: 300 },
      ],
    },
    freqControl: { KGA: 800, KDA: 50, KGB: 700, KDB: 40, dPDA: 100, dPDB: 50, dPG0A: 0, dPG0B: 0 },
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    brandHome: $("brandHome"),
    navWrongCount: $("navWrongCount"),
    navBookCount: $("navBookCount"),
    mobWrongBadge: $("mobWrongBadge"),
    btnOpenFormula: $("btnOpenFormula"),
    btnOpenSearch: $("btnOpenSearch"),
    btnTheme: $("btnTheme"),
    iconSun: $("iconSun"),
    iconMoon: $("iconMoon"),
    btnMenu: $("btnMenu"),
    popoverMenu: $("popoverMenu"),
    btnPrint: $("btnPrint"),
    btnExport: $("btnExport"),
    btnImport: $("btnImport"),
    btnReset: $("btnReset"),
    importFile: $("importFile"),
    readingProgressBar: $("readingProgressBar"),
    dashboardView: $("dashboardView"),
    studyView: $("studyView"),
    memorizeView: $("memorizeView"),
    examView: $("examView"),
    filterBar: $("filterBar"),
    btnToggleFilters: $("btnToggleFilters"),
    filterActiveCount: $("filterActiveCount"),
    catSelect: $("catSelect"),
    chapterSelect: $("chapterSelect"),
    sourceSelect: $("sourceSelect"),
    deckSelect: $("deckSelect"),
    statusSelect: $("statusSelect"),
    btnShuffle: $("btnShuffle"),
    btnOpenSheet: $("btnOpenSheet"),
    sheetChipCount: $("sheetChipCount"),
    filterBanner: $("filterBanner"),
    questionCard: $("questionCard"),
    btnPrev: $("btnPrev"),
    btnNext: $("btnNext"),
    pagerCounter: $("pagerCounter"),
    btnToggleAnalysis: $("btnToggleAnalysis"),
    drawerBackdrop: $("drawerBackdrop"),
    sheetDrawer: $("sheetDrawer"),
    btnCloseSheet: $("btnCloseSheet"),
    drawerSummary: $("drawerSummary"),
    answerSheet: $("answerSheet"),
    searchModal: $("searchModal"),
    spotlightInput: $("spotlightInput"),
    spotlightResults: $("spotlightResults"),
    formulaModal: $("formulaModal"),
    btnCloseFormula: $("btnCloseFormula"),
    fmPaneFormulas: $("fmPaneFormulas"),
    fmPaneCalc: $("fmPaneCalc"),
    formulaSearch: $("formulaSearch"),
    formulaChapterPills: $("formulaChapterPills"),
    formulaGrid: $("formulaGrid"),
    calcTabs: $("calcTabs"),
    calcPanel: $("calcPanel"),
    printModal: $("printModal"),
    btnClosePrint: $("btnClosePrint"),
    prCountCurrent: $("prCountCurrent"),
    prCountWrong: $("prCountWrong"),
    prCountBook: $("prCountBook"),
    prCountEssays: $("prCountEssays"),
    printIncludeAnalysis: $("printIncludeAnalysis"),
    printPreviewMeta: $("printPreviewMeta"),
    btnDoPrint: $("btnDoPrint"),
    printArea: $("printArea"),
    lightbox: $("lightbox"),
    lightboxImg: $("lightboxImg"),
    lightboxCap: $("lightboxCap"),
    lightboxClose: $("lightboxClose"),
    toast: $("toast"),
  };

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2200);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    els.iconSun.classList.toggle("hidden", isDark);
    els.iconMoon.classList.toggle("hidden", !isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", isDark ? "#10100f" : "#f4f3ee");
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch {}
    applyTheme(saved === "dark" ? "dark" : "light");
  }

  function normalizeFill(str) {
    let s = String(str || "")
      .trim()
      .toLowerCase()
      .replace(/[\s，。、；：（）()°度]/g, "")
      .replace(/－/g, "-");
    if (s === "n-1校验") s = "n-1";
    return s;
  }

  /* Spaced repetition metadata */
  function ensureMeta(qid) {
    if (!state.meta[qid] || typeof state.meta[qid] !== "object") {
      state.meta[qid] = { attempts: 0, wrongCount: 0, streak: 0, lastAt: 0, nextReviewAt: null };
    }
    return state.meta[qid];
  }

  function recordAttemptMeta(qid, correct) {
    const now = Date.now();
    const m = ensureMeta(qid);
    m.attempts = (m.attempts || 0) + 1;
    m.lastAt = now;
    if (correct === false) {
      m.wrongCount = (m.wrongCount || 0) + 1;
      m.streak = 0;
      m.nextReviewAt = now + DAY_MS;
    } else if (correct === true) {
      if ((m.wrongCount || 0) > 0) {
        m.streak = (m.streak || 0) + 1;
        const days = m.streak === 1 ? 3 : m.streak === 2 ? 7 : 14;
        m.nextReviewAt = now + days * DAY_MS;
      } else {
        m.nextReviewAt = null;
      }
    }
  }

  function isDueReview(q) {
    const m = state.meta[q.id];
    return Boolean(m && m.nextReviewAt && Date.now() >= m.nextReviewAt);
  }

  function isFrequentWrong(q) {
    const m = state.meta[q.id];
    return Boolean(m && (m.wrongCount || 0) >= 2);
  }

  function matchesSourceFilter(q, key) {
    if (key === "all") return true;
    if (key === "同步训练" || key === "课堂测试" || key === "习题课") {
      return (q.source_groups || []).includes(key);
    }
    return [q.source, ...(q.also_in || [])].some((s) => s.includes(key));
  }

  function matchesDeckFilter(q, deckTitle) {
    if (deckTitle === "all") return true;
    if (q.source === deckTitle) return true;
    return (q.also_in || []).some((s) => s.startsWith(deckTitle));
  }

  function matchesStatus(q, st) {
    const rec = state.answers[q.id];
    const book = Boolean(state.bookmarks[q.id]);
    if (st === "all") return true;
    if (st === "unanswered") return !rec || rec.correct === null || rec.correct === undefined;
    if (st === "wrong") return rec && rec.correct === false;
    if (st === "correct") return rec && rec.correct === true;
    if (st === "bookmarked") return book;
    if (st === "frequent_wrong") return isFrequentWrong(q);
    if (st === "due_review") return isDueReview(q);
    return true;
  }

  function seededShuffle(arr, seed) {
    const a = arr.slice();
    let s = seed >>> 0;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function isAnswered(q) {
    const r = state.answers[q.id];
    return r && r.correct !== null && r.correct !== undefined;
  }

  function getGlobalStats() {
    let answered = 0;
    let correct = 0;
    let wrong = 0;
    let dueReview = 0;
    let freqWrong = 0;
    for (const q of ALL_QUESTIONS) {
      if (isDueReview(q)) dueReview++;
      if (isFrequentWrong(q)) freqWrong++;
      const r = state.answers[q.id];
      if (!r || r.correct === null || r.correct === undefined) continue;
      answered++;
      if (r.correct) correct++;
      else wrong++;
    }
    const bookmarked = Object.keys(state.bookmarks).filter((id) => state.bookmarks[id] && BY_ID.has(id)).length;
    const acc = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    const pct = ALL_QUESTIONS.length > 0 ? Math.round((answered / ALL_QUESTIONS.length) * 100) : 0;
    const latestExam = Array.isArray(state.examHistory) && state.examHistory.length ? state.examHistory[0] : null;
    return { total: ALL_QUESTIONS.length, answered, correct, wrong, bookmarked, acc, pct, dueReview, freqWrong, latestExam };
  }

  function updateFilterActiveBadge() {
    if (!els.filterActiveCount) return;
    let n = 0;
    if (category !== "all") n++;
    if (chapterFilter !== "all") n++;
    if (sourceFilter !== "all") n++;
    if (deckFilter !== "all") n++;
    if (statusFilter !== "all") n++;
    if (tagFilter) n++;
    els.filterActiveCount.textContent = String(n);
    els.filterActiveCount.classList.toggle("hidden", n === 0);
  }

  function updateGlobalNav() {
    const st = getGlobalStats();
    els.navWrongCount.textContent = String(st.wrong);
    els.navWrongCount.classList.toggle("has-items", st.wrong > 0);
    els.navBookCount.textContent = String(st.bookmarked);

    if (els.mobWrongBadge) {
      els.mobWrongBadge.textContent = String(st.wrong);
      els.mobWrongBadge.classList.toggle("hidden", st.wrong === 0);
    }

    const activeNav =
      view === "dashboard" ? "dashboard" : view === "exam" ? "exam" : view === "memorize" ? "review" : mode;
    document.querySelectorAll(".mode-tab, .mob-tab").forEach((btn) => {
      const active = btn.getAttribute("data-nav") === activeNav;
      btn.classList.toggle("active", active);
      if (btn.classList.contains("mode-tab")) btn.setAttribute("aria-selected", String(active));
    });

    updateFilterActiveBadge();

    if (view === "dashboard") {
      els.readingProgressBar.style.width = `${st.pct}%`;
    } else if (view === "study" && filteredList.length > 0) {
      els.readingProgressBar.style.width = `${((currentIndex + 1) / filteredList.length) * 100}%`;
    } else if (view === "exam" || view === "memorize") {
      els.readingProgressBar.style.width = "100%";
    } else {
      els.readingProgressBar.style.width = "0%";
    }
  }

  function populateChapterDropdown() {
    const frag = document.createDocumentFragment();
    const def = document.createElement("option");
    def.value = "all";
    def.textContent = "全部章节";
    frag.appendChild(def);
    for (const c of CHAPTERS) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `第 ${c.num} 章 · ${c.short_title} (${c.count})`;
      frag.appendChild(opt);
    }
    els.chapterSelect.innerHTML = "";
    els.chapterSelect.appendChild(frag);
  }

  function populateDeckDropdown() {
    const sources = (BANK.meta && BANK.meta.sources) || [];
    const seen = new Set();
    const frag = document.createDocumentFragment();
    const def = document.createElement("option");
    def.value = "all";
    def.textContent = "全部课件";
    frag.appendChild(def);
    for (const s of sources) {
      if (s.is_duplicate_deck || seen.has(s.title)) continue;
      seen.add(s.title);
      const opt = document.createElement("option");
      opt.value = s.title;
      opt.textContent = s.title;
      frag.appendChild(opt);
    }
    els.deckSelect.innerHTML = "";
    els.deckSelect.appendChild(frag);
  }

  /* ==========================================================================
     Clean Option Analysis Badges (Handles Inverse / Negative Questions)
     ========================================================================== */
  function isInverseQuestion(q) {
    const oa = (q.analysis && q.analysis.option_analysis) || {};
    const rightSet = new Set(q.answer_list || []);
    for (const o of q.options || []) {
      const raw = String(oa[o.key] || "").trim();
      if (!raw) continue;
      const isRight = rightSet.has(o.key);
      if (isRight && /^(?:错误|不正确|应选)/.test(raw)) return true;
      if (!isRight && /^(?:正确|不选)/.test(raw)) return true;
    }
    return false;
  }

  function cleanOptionAnalysisText(txt, isRight, isInverse) {
    let s = String(txt || "").trim();
    const badge = isInverse ? (isRight ? "应选" : "不选") : (isRight ? "正确" : "错误");

    // Strip redundant / contradicting boilerplate prefixes
    s = s.replace(
      /^(?:正确（非本题应选错误项）|正确表述（不选）|不正确表述（应选）|错误（本题应选）|错误（符合题意）|正确（与题库标准答案一致）|正确（按官方答案）|错误（非本题选定答案）|应选（错误）|不选（正确）)[。！：:\s]*/,
      ""
    );
    // Preserve informative parenthetical notes (e.g. 排序错误, 属于调整手段, 不完整)
    s = s.replace(/^(?:应选|不选|正确|错误)（([^）]+)）[。！：:\s]*/, "$1：");
    // Strip plain leading verdict words
    s = s.replace(/^(?:应选|不选|正确|错误)[。！：:\s]+/, "");
    return { badge, text: s };
  }

  /* ==========================================================================
     View Switching
     ========================================================================== */
  function showDashboard() {
    view = "dashboard";
    els.studyView.classList.add("hidden");
    els.memorizeView.classList.add("hidden");
    els.examView.classList.add("hidden");
    els.dashboardView.classList.remove("hidden");
    renderDashboard();
    updateGlobalNav();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function showMemorize(opts = {}) {
    view = "memorize";
    els.dashboardView.classList.add("hidden");
    els.studyView.classList.add("hidden");
    els.examView.classList.add("hidden");
    els.memorizeView.classList.remove("hidden");
    if (window.MemorizeStudio && typeof window.MemorizeStudio.show === "function") {
      window.MemorizeStudio.show(opts);
    }
    updateGlobalNav();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function showExam() {
    view = "exam";
    els.dashboardView.classList.add("hidden");
    els.studyView.classList.add("hidden");
    els.memorizeView.classList.add("hidden");
    els.examView.classList.remove("hidden");
    if (window.ExamStudio && typeof window.ExamStudio.show === "function") {
      window.ExamStudio.show();
    } else {
      els.examView.innerHTML = '<div class="bento-card empty-state"><h3>模考模块未加载</h3><p>请确认存在 <code>js/exam.js</code>。</p></div>';
    }
    updateGlobalNav();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openStudy(opts = {}) {
    view = "study";
    if (opts.mode) mode = opts.mode;
    if (opts.category !== undefined) category = opts.category;
    if (opts.chapter !== undefined) chapterFilter = opts.chapter;
    if (opts.source !== undefined) sourceFilter = opts.source;
    if (opts.deck !== undefined) deckFilter = opts.deck;
    if (opts.status !== undefined) statusFilter = opts.status;
    if (opts.tag !== undefined) tagFilter = opts.tag;

    els.catSelect.value = category;
    els.chapterSelect.value = chapterFilter;
    els.sourceSelect.value = sourceFilter;
    els.deckSelect.value = deckFilter;
    els.statusSelect.value = statusFilter;
    els.btnShuffle.classList.toggle("active", state.shuffled);

    els.dashboardView.classList.add("hidden");
    els.memorizeView.classList.add("hidden");
    els.examView.classList.add("hidden");
    els.studyView.classList.remove("hidden");
    draftMulti.clear();
    draftBlanks = [];
    computeFilteredList(opts.preserveId || null);
    renderFilterBanner();
    renderCurrentQuestion();
    updateGlobalNav();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* ==========================================================================
     Dashboard (Bento Grid)
     ========================================================================== */
  function countSubset(pred) {
    const list = ALL_QUESTIONS.filter(pred);
    let done = 0;
    let right = 0;
    let wrong = 0;
    for (const q of list) {
      const r = state.answers[q.id];
      if (!r || r.correct === null || r.correct === undefined) continue;
      done++;
      if (r.correct === true) right++;
      else if (r.correct === false) wrong++;
    }
    return { total: list.length, done, right, wrong };
  }

  function renderDashboard() {
    const st = getGlobalStats();
    const r = 62;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - st.pct / 100);

    const cats = [
      {
        key: "single_choice", cls: "sc", title: "单选题", sub: "含逐项 A–D 解析",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></svg>`,
        data: countSubset((q) => q.category === "single_choice"),
      },
      {
        key: "multiple_choice", cls: "mc", title: "多选题", sub: "支持漏选/误选提示",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>`,
        data: countSubset((q) => q.category === "multiple_choice"),
      },
      {
        key: "fill_blank", cls: "fb", title: "填空题", sub: "容错核对与人工复核",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 18h16M7 13l5-9 5 9M9 10h6"/></svg>`,
        data: countSubset((q) => q.category === "fill_blank"),
      },
      {
        key: "essay_big", cls: "bg", title: "大题", sub: "全部 32 题分步精讲",
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14v16H5z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>`,
        data: countSubset((q) => q.category === "essay_big"),
      },
    ];

    const ct1 = countSubset((q) => [q.source, ...(q.also_in || [])].some((x) => x.includes("课堂测试（1）")));
    const ct2 = countSubset((q) => [q.source, ...(q.also_in || [])].some((x) => x.includes("课堂测试（2）")));
    const exk = countSubset((q) => (q.source_groups || []).includes("习题课"));

    // 9-chapter mastery grid (3x3)
    const chTiles = CHAPTERS.map((c) => {
      const s = countSubset((q) => q.chapter_id === c.id);
      const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
      const acc = s.done > 0 ? Math.round((s.right / s.done) * 100) : null;
      const isWeak = acc !== null && acc < 70;
      return `
        <div class="chapter-tile${isWeak ? " weak" : ""}" data-open-ch="${esc(c.id)}" role="button" tabindex="0">
          <div class="ch-tile-top">
            <span class="ch-num-pill">CH ${String(c.num).padStart(2, "0")}</span>
            <div class="ch-tile-badges">
              ${acc !== null
                ? `<span class="ch-acc-chip${isWeak ? " low" : " ok"}">${isWeak ? "薄弱 " : ""}${acc}%</span>`
                : `<span class="ch-acc-chip na">未测</span>`}
              ${s.wrong > 0
                ? `<button class="ch-wrong-btn" data-ch-wrong="${esc(c.id)}" type="button" title="专练本章错题">错题 ${s.wrong}</button>`
                : ""}
            </div>
          </div>
          <div class="ch-tile-title">${esc(c.short_title)}</div>
          <div class="ch-tile-sub">${esc(c.title)}</div>
          <div class="ch-tile-prog">
            <div class="bar-track"><div class="bar-fill ${isWeak ? "fb" : "sc"}" style="width:${pct}%"></div></div>
            <span class="ch-prog-text">${s.done} / ${s.total}</span>
          </div>
        </div>`;
    }).join("");

    // 30-lecture sync matrix
    const lecCells = [];
    for (let i = 1; i <= 30; i++) {
      const prefix = `同步训练（${i}）`;
      const s = countSubset((q) => q.source.startsWith(prefix));
      let cls = "lec-cell";
      if (s.total > 0 && s.done === s.total) cls += " done";
      else if (s.done > 0) cls += " partial";
      lecCells.push(`
        <button class="${cls}" data-lec="${i}" type="button" title="${prefix}：已完成 ${s.done}/${s.total}">
          <span class="lec-num">${String(i).padStart(2, "0")}</span>
          <span class="lec-cnt">${s.done}/${s.total}</span>
        </button>`);
    }

    const lastQ = state.lastId ? BY_ID.get(state.lastId) : null;
    const continueLabel = lastQ ? `继续练习 · ${lastQ.id}` : "开始刷题";
    const latestExamText = st.latestExam
      ? `${st.latestExam.score ?? 0}/${st.latestExam.totalMax ?? 0} 分`
      : "未模考";

    els.dashboardView.innerHTML = `
      <div class="bento-grid">
        <section class="bento-card hero-card">
          <div class="hero-top-row">
            <div class="hero-copy">
              <div class="hero-eyebrow"><span class="hero-dot"></span>2026 秋 · 刘健辰 · 34 个课件<span class="desktop-only-inline"> · 离线版</span></div>
              <h1 class="hero-title">电力系统分析<br>精校题库工作室</h1>
              <p class="hero-desc">325 题 100% 精校解析（含全部 32 道计算与简答大题分步推导），配套九大章节图谱、限时模考与公式计算工作室。</p>
            </div>
            <div class="ring-wrap" aria-label="总体完成度 ${st.pct}%">
              <svg class="ring-svg" viewBox="0 0 152 152">
                <circle class="ring-track" cx="76" cy="76" r="${r}"></circle>
                <circle class="ring-fill" cx="76" cy="76" r="${r}" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
              </svg>
              <div class="ring-center">
                <span class="ring-pct">${st.pct}%</span>
                <span class="ring-sub">${st.answered} / ${st.total}</span>
              </div>
            </div>
          </div>
          <div class="hero-actions">
            <button id="dashContinue" class="cta-btn primary" type="button">
              ${esc(continueLabel)}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
            </button>
            <button id="dashReview" class="cta-btn" type="button">背题模式</button>
            <button id="dashExamHero" class="cta-btn" type="button">模拟考试</button>
          </div>
        </section>

        <section class="bento-card insights-card">
          <div class="insights-head">
            <span class="card-kicker">学习概览</span>
            <span class="accuracy-chip">正确率 ${st.answered > 0 ? st.acc + "%" : "--"}</span>
          </div>
          <div class="mini-stats-row">
            <button id="dashWrong" class="mini-stat" type="button">
              <span class="mini-stat-num err">${st.wrong}</span>
              <span class="mini-stat-lbl">待复习错题</span>
            </button>
            <button id="dashBookmark" class="mini-stat" type="button">
              <span class="mini-stat-num warm">${st.bookmarked}</span>
              <span class="mini-stat-lbl">收藏题目</span>
            </button>
            <button id="dashMastered" class="mini-stat" type="button">
              <span class="mini-stat-num ok">${st.correct}</span>
              <span class="mini-stat-lbl">已掌握</span>
            </button>
          </div>
          <div class="coverage-chips">
            <button id="dashDueChip" class="insight-chip${st.dueReview > 0 ? " warn" : ""}" type="button">
              今日待复习 <strong>${st.dueReview}</strong>
            </button>
            <button id="dashFreqChip" class="insight-chip${st.freqWrong > 0 ? " err" : ""}" type="button">
              高频错题 <strong>${st.freqWrong}</strong>
            </button>
            <button id="dashExamChip" class="insight-chip brand" type="button">
              最近模考 <strong>${esc(latestExamText)}</strong>
            </button>
          </div>
        </section>

        <button id="scOpenExam" class="bento-card interactive shortcut-card" type="button">
          <span class="shortcut-icon exam">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>
          </span>
          <div class="shortcut-body">
            <div class="shortcut-title">模拟考试工作室</div>
            <div class="shortcut-sub">期末全真卷 · 课堂测试 · 薄弱诊断</div>
          </div>
          <span class="topic-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span>
        </button>

        <button id="scOpenFormula" class="bento-card interactive shortcut-card" type="button">
          <span class="shortcut-icon formula">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 4H6l6 8-6 8h12"/></svg>
          </span>
          <div class="shortcut-body">
            <div class="shortcut-title">公式速查与计算器</div>
            <div class="shortcut-sub">39 条高频公式 + 5 大电分工程计算器</div>
          </div>
          <span class="topic-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span>
        </button>

        <a class="bento-card interactive shortcut-card shortcut-link" href="lab.html">
          <span class="shortcut-icon lab">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5.5 9.2A1.5 1.5 0 0 0 5.8 20.5h12.4a1.5 1.5 0 0 0 1.3-2.3L14 9V3"/><path d="M7.5 15h9"/></svg>
          </span>
          <div class="shortcut-body">
            <div class="shortcut-title">可视化交互实验台</div>
            <div class="shortcut-sub">动态潮流 · 功角等面积 · 对称分量演示</div>
          </div>
          <span class="topic-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span>
        </a>

        <section class="bento-card chapter-map-card">
          <div class="matrix-head">
            <h2 class="matrix-title">九大章节知识图谱</h2>
            <span class="drawer-sub">按教材 9 章聚合 · 正确率低于 70% 自动标记薄弱</span>
          </div>
          <div class="chapter-grid">${chTiles}</div>
        </section>

        ${cats
          .map((c) => {
            const pct = c.data.total ? Math.round((c.data.done / c.data.total) * 100) : 0;
            return `
              <button class="bento-card interactive cat-bento" data-open-cat="${c.key}" type="button">
                <div class="cat-bento-top">
                  <span class="cat-icon ${c.cls}">${c.icon}</span>
                  <span class="cat-badge-count">${c.data.done} / ${c.data.total}</span>
                </div>
                <div>
                  <div class="cat-bento-title">${c.title}</div>
                  <div class="cat-bento-sub">${c.sub}</div>
                </div>
                <div class="bar-track"><div class="bar-fill ${c.cls}" style="width:${pct}%"></div></div>
              </button>`;
          })
          .join("")}

        <button class="bento-card interactive topic-card" data-open-src="课堂测试（1）" type="button">
          <div>
            <span class="topic-tag">考前专练</span>
            <div class="topic-title">课堂测试（1）</div>
            <div class="topic-meta">共 ${ct1.total} 题 · 已完成 ${ct1.done} 题</div>
          </div>
          <span class="topic-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span>
        </button>

        <button class="bento-card interactive topic-card" data-open-src="课堂测试（2）" type="button">
          <div>
            <span class="topic-tag">考前专练</span>
            <div class="topic-title">课堂测试（2）</div>
            <div class="topic-meta">共 ${ct2.total} 题 · 已完成 ${ct2.done} 题</div>
          </div>
          <span class="topic-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span>
        </button>

        <button class="bento-card interactive topic-card" data-open-src="习题课" type="button">
          <div>
            <span class="topic-tag">推导精讲</span>
            <div class="topic-title">习题课（2026-1）</div>
            <div class="topic-meta">共 ${exk.total} 道大题 · 附完整解答页</div>
          </div>
          <span class="topic-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span>
        </button>

        <section class="bento-card matrix-card">
          <div class="matrix-head">
            <h2 class="matrix-title">同步训练 30 讲进度矩阵</h2>
            <div class="matrix-legend">
              <span class="legend-item"><span class="legend-swatch"></span>未开始</span>
              <span class="legend-item"><span class="legend-swatch partial"></span>进行中</span>
              <span class="legend-item"><span class="legend-swatch done"></span>已完成</span>
            </div>
          </div>
          <div class="lecture-matrix">${lecCells.join("")}</div>
        </section>
      </div>
    `;

    const resetStudyFilters = { category: "all", chapter: "all", source: "all", deck: "all", status: "all", tag: "" };

    $("dashContinue").addEventListener("click", () => {
      openStudy({ mode: "practice", ...resetStudyFilters, preserveId: state.lastId });
    });
    $("dashReview").addEventListener("click", () => {
      showMemorize();
    });
    $("dashExamHero").addEventListener("click", showExam);
    $("scOpenExam").addEventListener("click", showExam);
    $("scOpenFormula").addEventListener("click", () => openFormulaModal("formulas"));

    $("dashWrong").addEventListener("click", () => {
      openStudy({ mode: "wrong", ...resetStudyFilters });
    });
    $("dashBookmark").addEventListener("click", () => {
      openStudy({ mode: "bookmark", ...resetStudyFilters });
    });
    $("dashMastered").addEventListener("click", () => {
      openStudy({ mode: "practice", ...resetStudyFilters, status: "correct" });
    });
    $("dashDueChip").addEventListener("click", () => {
      openStudy({ mode: "practice", ...resetStudyFilters, status: "due_review" });
    });
    $("dashFreqChip").addEventListener("click", () => {
      openStudy({ mode: "practice", ...resetStudyFilters, status: "frequent_wrong" });
    });
    $("dashExamChip").addEventListener("click", showExam);

    els.dashboardView.querySelectorAll("[data-ch-wrong]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openStudy({ mode: "wrong", ...resetStudyFilters, chapter: btn.getAttribute("data-ch-wrong") });
      });
    });

    els.dashboardView.querySelectorAll("[data-open-ch]").forEach((tile) => {
      const go = () => openStudy({ mode: "practice", ...resetStudyFilters, chapter: tile.getAttribute("data-open-ch") });
      tile.addEventListener("click", go);
      tile.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
      });
    });

    els.dashboardView.querySelectorAll("[data-open-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openStudy({ mode: "practice", ...resetStudyFilters, category: btn.getAttribute("data-open-cat") });
      });
    });

    els.dashboardView.querySelectorAll("[data-open-src]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openStudy({ mode: "practice", ...resetStudyFilters, source: btn.getAttribute("data-open-src") });
      });
    });

    els.dashboardView.querySelectorAll("[data-lec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const n = btn.getAttribute("data-lec");
        const matchDeck = ((BANK.meta && BANK.meta.sources) || []).find(
          (s) => !s.is_duplicate_deck && s.title.startsWith(`同步训练（${n}）`)
        );
        if (matchDeck) {
          openStudy({ mode: "practice", ...resetStudyFilters, deck: matchDeck.title });
        }
      });
    });
  }

  /* ==========================================================================
     Study Workspace
     ========================================================================== */
  function computeFilteredList(preserveId = null) {
    let list = ALL_QUESTIONS.filter((q) => {
      if (mode === "wrong") {
        const rec = state.answers[q.id];
        if (!rec || rec.correct !== false) return false;
      }
      if (mode === "bookmark" && !state.bookmarks[q.id]) return false;
      if (category !== "all" && q.category !== category) return false;
      if (chapterFilter !== "all" && q.chapter_id !== chapterFilter) return false;
      if (tagFilter && !(q.tags || []).includes(tagFilter)) return false;
      if (!matchesSourceFilter(q, sourceFilter)) return false;
      if (!matchesDeckFilter(q, deckFilter)) return false;
      if (!matchesStatus(q, statusFilter)) return false;
      return true;
    });
    if (state.shuffled) list = seededShuffle(list, shuffleSeed);
    filteredList = list;
    if (preserveId) {
      const idx = filteredList.findIndex((q) => q.id === preserveId);
      currentIndex = idx >= 0 ? idx : 0;
    } else if (currentIndex >= filteredList.length) {
      currentIndex = Math.max(0, filteredList.length - 1);
    }
  }

  function renderFilterBanner() {
    const active = [];
    if (mode === "wrong") active.push("错题本");
    if (mode === "bookmark") active.push("收藏夹");
    if (chapterFilter !== "all") {
      const ch = CHAPTERS.find((c) => c.id === chapterFilter);
      active.push(`章节：${ch ? ch.short_title : chapterFilter}`);
    }
    if (tagFilter) active.push(`考点：${tagFilter}`);
    if (sourceFilter !== "all") active.push(`来源：${sourceFilter}`);
    if (deckFilter !== "all") active.push(`课件：${deckFilter}`);
    if (statusFilter !== "all") {
      const m = {
        unanswered: "未做",
        wrong: "做错",
        correct: "做对",
        bookmarked: "已收藏",
        frequent_wrong: "高频错题 (≥2次)",
        due_review: "今日待复习",
      };
      active.push(`状态：${m[statusFilter] || statusFilter}`);
    }
    if (!active.length) {
      els.filterBanner.classList.add("hidden");
      return;
    }
    els.filterBanner.classList.remove("hidden");
    els.filterBanner.innerHTML = `
      <span>当前筛选：${esc(active.join(" · "))}（共 ${filteredList.length} 题）</span>
      <button id="btnClearFilters" type="button">清除筛选</button>
    `;
    const clr = $("btnClearFilters");
    if (clr) {
      clr.addEventListener("click", () => {
        openStudy({
          mode: mode === "wrong" || mode === "bookmark" ? "practice" : mode,
          category: "all",
          chapter: "all",
          source: "all",
          deck: "all",
          status: "all",
          tag: "",
        });
      });
    }
  }

  function renderAnswerSheet() {
    const done = filteredList.filter(isAnswered).length;
    els.sheetChipCount.textContent = `${done}/${filteredList.length}`;
    els.drawerSummary.textContent = `已完成 ${done} / ${filteredList.length}`;
    if (!filteredList.length) {
      els.answerSheet.innerHTML = "";
      return;
    }
    els.answerSheet.innerHTML = filteredList
      .map((q, i) => {
        const rec = state.answers[q.id];
        const cls = ["sheet-cell"];
        if (rec && rec.correct === true) cls.push("correct");
        else if (rec && rec.correct === false) cls.push("wrong");
        if (i === currentIndex) cls.push("current");
        if (state.bookmarks[q.id]) cls.push("bookmarked");
        return `<button class="${cls.join(" ")}" data-idx="${i}" type="button" title="${esc(q.id)} · ${esc(q.source)}">${i + 1}</button>`;
      })
      .join("");
    const cur = els.answerSheet.querySelector(".sheet-cell.current");
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }

  function isAnswerVisible(q) {
    if (mode === "review") return true;
    const rec = state.answers[q.id];
    return Boolean(rec && rec.revealed);
  }

  function renderAnalysisPanel(q) {
    const rec = state.answers[q.id];
    const ana = q.analysis || {};
    const rightSet = new Set(q.answer_list || []);
    const inverse = isInverseQuestion(q);

    let verdictHtml = "";
    if (rec && rec.correct === true) {
      verdictHtml = `<span class="verdict-badge ok">${q.category === "essay_big" ? "已掌握" : "回答正确"}</span>`;
    } else if (rec && rec.correct === false) {
      verdictHtml = `<span class="verdict-badge err">${q.category === "essay_big" ? "已加入错题本" : "回答有误"}</span>`;
    }

    let ansDisplay = "";
    if (q.answer_missing) {
      ansDisplay = `<span class="ans-value text-mode">原课件未配置答案</span>`;
    } else if (q.category === "single_choice" || q.category === "multiple_choice") {
      ansDisplay = `<span class="ans-value">${esc(q.answer)}</span>`;
    } else if (q.category === "fill_blank") {
      const formatted = (q.answer_list || []).map((a, idx) => `${idx + 1}. ${a}`).join("　/　");
      ansDisplay = `<span class="ans-value text-mode">${renderText(formatted)}</span>`;
    } else {
      ansDisplay = `<span class="ans-value text-mode">参考答案如下</span>`;
    }

    const parts = [];
    if (q.category === "essay_big") {
      if (q.answer_missing) {
        parts.push(`<div class="missing-note">原雨课堂课件中老师未配置本题官方参考答案，下方为补充参考要点。</div>`);
      } else if (q.answer) {
        parts.push(`<div><div class="sub-block-title">参考答案</div><div class="essay-answer-text">${renderText(q.answer)}</div></div>`);
      }
      const solImgSet = new Set();
      (q.solution_slides || []).forEach((ss) => (ss.images || []).forEach((im) => solImgSet.add(im)));
      const uniqueAnsImgs = (q.answer_images || []).filter((im) => !solImgSet.has(im));
      if (uniqueAnsImgs.length) {
        const imgs = uniqueAnsImgs
          .map((im, i) => `<img class="paper-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 参考答案图 ${i + 1}" alt="参考答案图">`)
          .join("");
        parts.push(`<div><div class="sub-block-title">答案与推导原图</div><div class="img-group">${imgs}</div></div>`);
      }
    }

    if (ana.summary) {
      const label = q.id === "BG-027" ? "参考要点（补充）" : "核心解析";
      parts.push(`<div><div class="sub-block-title">${label}</div><div class="summary-text">${renderText(ana.summary)}</div></div>`);
    }

    if (Array.isArray(ana.steps) && ana.steps.length) {
      const stepItems = ana.steps
        .map(
          (st, idx) => `
          <div class="analysis-step">
            <span class="step-num">${idx + 1}</span>
            <div class="step-body">${renderText(st)}</div>
          </div>`
        )
        .join("");
      parts.push(`<div><div class="sub-block-title">分步推导 / 解题要点</div><div class="analysis-steps">${stepItems}</div></div>`);
    }

    if (Array.isArray(ana.pitfalls) && ana.pitfalls.length) {
      const pfItems = ana.pitfalls.map((pf) => `<li>${renderText(pf)}</li>`).join("");
      parts.push(`
        <div class="pitfalls-box">
          <div class="pitfalls-title">考场易错点</div>
          <ul class="pitfalls-list">${pfItems}</ul>
        </div>`);
    }

    if ((q.category === "single_choice" || q.category === "multiple_choice") && ana.option_analysis) {
      const items = (q.options || [])
        .map((o) => {
          const rawTxt = ana.option_analysis[o.key];
          if (!rawTxt) return "";
          const isRight = rightSet.has(o.key);
          const { badge, text } = cleanOptionAnalysisText(rawTxt, isRight, inverse);
          return `
            <div class="opt-analysis-item ${isRight ? "is-right" : "is-wrong"}">
              <span class="oa-badge">${esc(o.key)}</span>
              <div><span class="oa-verdict">${esc(badge)}</span>${renderText(text)}</div>
            </div>`;
        })
        .join("");
      if (items) {
        parts.push(`<div><div class="sub-block-title">逐项解析</div><div class="opt-analysis-list">${items}</div></div>`);
      }
    }

    if (q.category === "fill_blank" && ana.blank_analysis && ana.blank_analysis.length) {
      const items = ana.blank_analysis
        .map((txt, idx) => `
          <div class="opt-analysis-item is-right">
            <span class="oa-badge">${idx + 1}</span>
            <div>${renderText(txt)}</div>
          </div>`)
        .join("");
      parts.push(`<div><div class="sub-block-title">分空解析</div><div class="opt-analysis-list">${items}</div></div>`);
    }

    if (q.explanation) {
      parts.push(`<div><div class="sub-block-title">原课件备注 / 解析</div><div class="orig-exp-box">${renderText(q.explanation)}</div></div>`);
    }
    if (q.explanation_images && q.explanation_images.length) {
      const imgs = q.explanation_images
        .map((im, i) => `<img class="paper-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 原课件解析图 ${i + 1}" alt="原课件解析图">`)
        .join("");
      parts.push(`<div><div class="sub-block-title">原课件解析图</div><div class="img-group">${imgs}</div></div>`);
    }

    if (q.solution_slides && q.solution_slides.length) {
      const items = q.solution_slides
        .map((ss) => {
          const imgs = (ss.images || [])
            .map((im) => `<img class="paper-img zoomable" src="${esc(im)}" data-cap="${esc(ss.source)} 第 ${ss.slide_index} 页" alt="解答页">`)
            .join("");
          return `
            <div class="sol-slide-item">
              <div class="sol-slide-title">${esc(ss.source)} · 第 ${ss.slide_index} 页</div>
              ${ss.text ? `<div class="sol-slide-text">${renderText(ss.text)}</div>` : ""}
              ${imgs ? `<div class="img-group">${imgs}</div>` : ""}
            </div>`;
        })
        .join("");
      parts.push(`<div><div class="sub-block-title">完整解答页（${q.solution_slides.length} 页）</div><div class="sol-slides">${items}</div></div>`);
    }

    return `
      <section class="analysis-box" aria-label="答案与解析">
        <div class="analysis-head">
          <div class="ans-pill-group">
            <span class="ans-label">正确答案</span>
            ${ansDisplay}
          </div>
          ${verdictHtml}
        </div>
        <div class="analysis-body">${parts.join("")}</div>
      </section>`;
  }

  function renderCurrentQuestion() {
    const hasItems = filteredList.length > 0;
    els.btnPrev.disabled = !hasItems || currentIndex <= 0;
    els.btnNext.disabled = !hasItems || currentIndex >= filteredList.length - 1;
    els.pagerCounter.textContent = hasItems ? `${currentIndex + 1} / ${filteredList.length}` : "0 / 0";
    els.btnToggleAnalysis.disabled = !hasItems;

    if (!hasItems) {
      const msg =
        mode === "wrong"
          ? "暂无错题记录。刷题时答错、模考同步或手动加入的题目会汇总在这里。"
          : mode === "bookmark"
            ? "还没有收藏题目。点击右上角「收藏」或按 B 键即可加入。"
            : statusFilter === "due_review"
              ? "今日暂无到期复习的错题，干得漂亮！"
              : statusFilter === "frequent_wrong"
                ? "目前没有累计错 2 次及以上的高频错题。"
                : "当前筛选条件下没有匹配题目，请调整题型、章节、来源或状态。";
      els.questionCard.innerHTML = `<div class="empty-state"><h3>列表为空</h3><p>${msg}</p></div>`;
      els.btnToggleAnalysis.textContent = "查看解析";
      renderAnswerSheet();
      updateGlobalNav();
      return;
    }

    const q = filteredList[currentIndex];
    state.lastId = q.id;
    const rec = state.answers[q.id];
    const bookmarked = Boolean(state.bookmarks[q.id]);
    const revealed = isAnswerVisible(q);
    const noteText = state.notes[q.id] || "";
    const hasNote = Boolean(noteText.trim());
    const noteOpen = noteExpandedId === q.id;
    els.btnToggleAnalysis.textContent = mode === "review" ? "背题模式" : revealed ? "收起解析" : "查看解析";

    const alsoBadges = (q.also_in || [])
      .slice(0, 2)
      .map((s) => `<span class="also-tag">${esc(s)}</span>`)
      .join("");
    const extraAlso = (q.also_in || []).length > 2 ? `<span class="also-tag">+${q.also_in.length - 2} 处</span>` : "";

    const tagPills = (q.tags || [])
      .map(
        (t) => `<button class="q-tag-pill${tagFilter === t ? " active" : ""}" data-tag="${esc(t)}" type="button" title="筛选考点：${esc(t)}"># ${esc(t)}</button>`
      )
      .join("");

    let stemImgsHtml = "";
    const forceSlideInline = !(q.stem || "").trim();
    if (forceSlideInline && q.slide_image) {
      stemImgsHtml = `
        <div class="img-group">
          <div class="slide-inline-note">本题含纯图内容，已直接展示原课件页（点击可放大）：</div>
          <img class="paper-img zoomable" src="${esc(q.slide_image)}" data-cap="${esc(q.id)} · ${esc(q.source)} 第 ${q.slide_index} 页" alt="题目原图">
        </div>`;
    } else if (q.stem_images && q.stem_images.length) {
      stemImgsHtml = `<div class="img-group">${q.stem_images
        .map((im, i) => `<img class="paper-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 题图 ${i + 1}" alt="题图">`)
        .join("")}</div>`;
    }

    let bodyHtml = "";
    const rightSet = new Set(q.answer_list || []);
    if (q.category === "single_choice" || q.category === "multiple_choice") {
      const submittedChoice = rec && rec.correct !== null && rec.correct !== undefined ? rec.choice : null;
      const chosenSet = new Set(Array.isArray(submittedChoice) ? submittedChoice : submittedChoice ? [submittedChoice] : []);
      const isGraded = submittedChoice !== null;
      const showTruth = isGraded || mode === "review";

      const rows = (q.options || [])
        .map((o) => {
          const cls = ["opt-row"];
          let stateLabel = "";
          if (showTruth) {
            cls.push("disabled");
            if (isGraded) {
              if (chosenSet.has(o.key) && rightSet.has(o.key)) { cls.push("correct"); stateLabel = "正确"; }
              else if (chosenSet.has(o.key) && !rightSet.has(o.key)) { cls.push("wrong"); stateLabel = "误选"; }
              else if (!chosenSet.has(o.key) && rightSet.has(o.key)) {
                cls.push(q.category === "multiple_choice" ? "missed" : "correct");
                stateLabel = q.category === "multiple_choice" ? "漏选" : "正确答案";
              }
            } else if (rightSet.has(o.key)) {
              cls.push("correct");
              stateLabel = "正确答案";
            }
          } else if (q.category === "multiple_choice" && draftMulti.has(o.key)) {
            cls.push("selected");
          }

          const imgs = (o.images || [])
            .map((im) => `<img class="opt-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 选项 ${esc(o.key)}" alt="选项 ${esc(o.key)}">`)
            .join("");

          return `
            <div class="${cls.join(" ")}" data-opt="${esc(o.key)}" role="button" tabindex="0">
              <span class="opt-key">${esc(o.key)}</span>
              <div class="opt-body">
                ${o.text ? `<span>${renderText(o.text)}</span>` : ""}
                ${imgs}
              </div>
              ${stateLabel ? `<span class="opt-state">${stateLabel}</span>` : ""}
            </div>`;
        })
        .join("");

      bodyHtml += `<div class="opt-list">${rows}</div>`;
      if (mode !== "review") {
        const acts = [];
        if (q.category === "multiple_choice" && !isGraded) {
          acts.push(`<button id="btnSubmitMulti" class="btn primary" type="button">提交答案</button>`);
        }
        if (isGraded) acts.push(`<button id="btnRedo" class="btn" type="button">重做本题</button>`);
        if (acts.length) bodyHtml += `<div class="action-bar">${acts.join("")}</div>`;
      }
    } else if (q.category === "fill_blank") {
      const n = (q.answer_list || []).length;
      const isGraded = rec && rec.correct !== null && rec.correct !== undefined;
      if (mode !== "review") {
        const fields = Array.from({ length: n }, (_, i) => {
          const val = isGraded && Array.isArray(rec.choice) ? rec.choice[i] || "" : draftBlanks[i] || "";
          let cls = "blank-input";
          if (isGraded) {
            if (rec.manualOverride) cls += " ok";
            else cls += normalizeFill(val) === normalizeFill(q.answer_list[i]) ? " ok" : " err";
          }
          return `
            <div class="blank-field">
              <label for="blank_${i}">填空 ${i + 1}</label>
              <input id="blank_${i}" class="${cls}" data-blank="${i}" type="text" value="${esc(val)}" ${isGraded ? "disabled" : ""} placeholder="输入答案…">
            </div>`;
        }).join("");
        bodyHtml += `<div class="blank-inputs">${fields}</div>`;
        const acts = [];
        if (isGraded) {
          acts.push(`<button id="btnRedo" class="btn" type="button">重做本题</button>`);
          if (rec.correct === false) {
            acts.push(`<button id="btnManualCorrect" class="btn ok-btn" type="button">我答对了（人工标为正确）</button>`);
          }
        } else {
          acts.push(`<button id="btnSubmitBlank" class="btn primary" type="button">提交核对</button>`);
        }
        bodyHtml += `<div class="action-bar">${acts.join("")}</div>`;
      }
    } else if (q.category === "essay_big") {
      const mastered = rec && rec.correct === true;
      const inWrong = rec && rec.correct === false;
      bodyHtml += `<div class="action-bar">
        ${mode !== "review" ? `<button id="btnEssayReveal" class="btn primary" type="button">${revealed ? "收起参考答案" : "展开参考答案与解答页"}</button>` : ""}
        <button id="btnMarkOk" class="btn ok-btn${mastered ? " active" : ""}" type="button">${mastered ? "已标记掌握" : "标记已掌握"}</button>
        <button id="btnMarkWrong" class="btn err-btn${inWrong ? " active" : ""}" type="button">${inWrong ? "已在错题本" : "加入错题本"}</button>
      </div>`;
    }

    const slideBtn = q.slide_image
      ? `<button id="btnShowSlide" class="mini-btn" type="button" title="查看原课件幻灯片">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-6 6-2-2-5 5"/></svg>
           原课件页
         </button>`
      : "";

    const notePanelHtml = noteOpen
      ? `
        <div class="note-panel">
          <div class="note-panel-head">
            <span>个人学习笔记 · ${esc(q.id)}</span>
            <span id="noteStatus" class="note-status">${hasNote ? "已保存" : "输入后自动保存"}</span>
          </div>
          <textarea id="noteTextarea" rows="3" placeholder="记录解题窍门、容易混淆的概念、公式记忆口诀…">${esc(noteText)}</textarea>
        </div>`
      : "";

    const metaRec = state.meta[q.id];
    const wrongBadge =
      metaRec && metaRec.wrongCount >= 2
        ? `<span class="also-tag err-tag">累计错 ${metaRec.wrongCount} 次</span>`
        : "";

    els.questionCard.innerHTML = `
      <div class="q-meta">
        <div class="meta-left">
          <span class="q-id">${esc(q.id)}</span>
          <span class="q-type-tag">${esc(q.category_label)}</span>
          ${q.chapter_title ? `<button class="q-chapter-pill" data-ch-pill="${esc(q.chapter_id)}" type="button">${esc(q.chapter_title)}</button>` : ""}
          <span class="q-source">${esc(q.source)} · 第 ${q.slide_index} 页</span>
          ${alsoBadges}${extraAlso}${wrongBadge}
        </div>
        <div class="meta-actions">
          ${slideBtn}
          <button id="btnNote" class="mini-btn${noteOpen ? " active" : ""}" type="button" title="记录个人笔记">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            笔记${hasNote ? '<span class="note-dot" aria-label="已有笔记"></span>' : ""}
          </button>
          <button id="btnBookmark" class="mini-btn${bookmarked ? " active" : ""}" type="button" title="收藏本题 (B)">
            <svg viewBox="0 0 24 24" fill="${bookmarked ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
            ${bookmarked ? "已收藏" : "收藏"}
          </button>
        </div>
      </div>
      ${tagPills ? `<div class="q-tags-row">${tagPills}</div>` : ""}
      ${notePanelHtml}
      ${q.stem ? `<div class="q-stem">${renderText(q.stem, q.category === "fill_blank")}</div>` : ""}
      ${stemImgsHtml}
      ${bodyHtml}
      ${revealed ? renderAnalysisPanel(q) : ""}
    `;

    // Re-trigger smooth card fade only on question changes
    els.questionCard.style.animation = "none";
    void els.questionCard.offsetWidth;
    els.questionCard.style.animation = "";

    bindCardEvents(q);
    renderAnswerSheet();
    updateGlobalNav();
  }

  function bindCardEvents(q) {
    const bm = $("btnBookmark");
    if (bm) bm.addEventListener("click", () => toggleBookmark(q));

    const sb = $("btnShowSlide");
    if (sb) sb.addEventListener("click", () => openLightbox(q.slide_image, `${q.id} · ${q.source} 第 ${q.slide_index} 页`));

    const bn = $("btnNote");
    if (bn) {
      bn.addEventListener("click", () => {
        noteExpandedId = noteExpandedId === q.id ? null : q.id;
        renderCurrentQuestion();
        if (noteExpandedId === q.id) {
          const ta = $("noteTextarea");
          if (ta) ta.focus();
        }
      });
    }

    const ta = $("noteTextarea");
    if (ta) {
      ta.addEventListener("input", () => {
        const status = $("noteStatus");
        if (status) status.textContent = "保存中…";
        clearTimeout(noteSaveTimer);
        noteSaveTimer = setTimeout(() => {
          const val = ta.value;
          if (val.trim()) state.notes[q.id] = val;
          else delete state.notes[q.id];
          saveState();
          if (status) status.textContent = val.trim() ? "已自动保存" : "已清空";
          const noteBtn = $("btnNote");
          if (noteBtn) {
            const existingDot = noteBtn.querySelector(".note-dot");
            if (val.trim() && !existingDot) {
              const dot = document.createElement("span");
              dot.className = "note-dot";
              noteBtn.appendChild(dot);
            } else if (!val.trim() && existingDot) {
              existingDot.remove();
            }
          }
        }, 250);
      });
    }

    els.questionCard.querySelectorAll(".q-tag-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const t = pill.getAttribute("data-tag");
        tagFilter = tagFilter === t ? "" : t;
        currentIndex = 0;
        computeFilteredList();
        renderFilterBanner();
        renderCurrentQuestion();
      });
    });

    els.questionCard.querySelectorAll(".q-chapter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const ch = pill.getAttribute("data-ch-pill");
        chapterFilter = chapterFilter === ch ? "all" : ch;
        els.chapterSelect.value = chapterFilter;
        currentIndex = 0;
        computeFilteredList();
        renderFilterBanner();
        renderCurrentQuestion();
      });
    });

    els.questionCard.querySelectorAll(".zoomable").forEach((img) => {
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        openLightbox(img.getAttribute("src"), img.getAttribute("data-cap") || "");
      });
    });

    const rec = state.answers[q.id];
    const isGraded = rec && rec.correct !== null && rec.correct !== undefined;

    if ((q.category === "single_choice" || q.category === "multiple_choice") && !isGraded && mode !== "review") {
      els.questionCard.querySelectorAll(".opt-row").forEach((row) => {
        row.addEventListener("click", () => {
          const key = row.getAttribute("data-opt");
          if (q.category === "single_choice") {
            submitSingle(q, key);
          } else {
            if (draftMulti.has(key)) draftMulti.delete(key);
            else draftMulti.add(key);
            row.classList.toggle("selected", draftMulti.has(key));
          }
        });
      });
    }

    const btnSM = $("btnSubmitMulti");
    if (btnSM) btnSM.addEventListener("click", () => submitMulti(q));

    const btnRedo = $("btnRedo");
    if (btnRedo) {
      btnRedo.addEventListener("click", () => {
        delete state.answers[q.id];
        draftMulti.clear();
        draftBlanks = [];
        saveState();
        renderCurrentQuestion();
      });
    }

    const btnMC = $("btnManualCorrect");
    if (btnMC) {
      btnMC.addEventListener("click", () => {
        const prev = state.answers[q.id] || {};
        state.answers[q.id] = { ...prev, correct: true, revealed: true, manualOverride: true };
        const m = ensureMeta(q.id);
        if ((m.wrongCount || 0) > 0) m.wrongCount -= 1;
        m.nextReviewAt = m.wrongCount > 0 ? Date.now() + 3 * DAY_MS : null;
        saveState();
        renderCurrentQuestion();
        showToast("已人工标记为正确");
      });
    }

    els.questionCard.querySelectorAll(".blank-input").forEach((inp) => {
      inp.addEventListener("input", () => { draftBlanks[Number(inp.getAttribute("data-blank"))] = inp.value; });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); submitBlank(q); }
      });
    });

    const btnSB = $("btnSubmitBlank");
    if (btnSB) btnSB.addEventListener("click", () => submitBlank(q));

    const btnER = $("btnEssayReveal");
    if (btnER) btnER.addEventListener("click", () => toggleAnalysis(q));

    const btnOk = $("btnMarkOk");
    if (btnOk) {
      btnOk.addEventListener("click", () => {
        state.answers[q.id] = { ...(state.answers[q.id] || {}), correct: true, revealed: true };
        recordAttemptMeta(q.id, true);
        saveState();
        renderCurrentQuestion();
        showToast("已标记掌握");
      });
    }

    const btnW = $("btnMarkWrong");
    if (btnW) {
      btnW.addEventListener("click", () => {
        state.answers[q.id] = { ...(state.answers[q.id] || {}), correct: false, revealed: true };
        recordAttemptMeta(q.id, false);
        saveState();
        renderCurrentQuestion();
        showToast("已加入错题本（明日提醒复习）");
      });
    }
  }

  function submitSingle(q, key) {
    const ok = key === q.answer;
    state.answers[q.id] = { choice: key, correct: ok, revealed: true };
    recordAttemptMeta(q.id, ok);
    saveState();
    renderCurrentQuestion();
  }

  function submitMulti(q) {
    if (!draftMulti.size) { showToast("请先至少选择一个选项"); return; }
    const chosen = Array.from(draftMulti).sort();
    const expected = Array.from(new Set(q.answer_list || [])).sort();
    const ok = chosen.join("") === expected.join("");
    state.answers[q.id] = { choice: chosen, correct: ok, revealed: true };
    recordAttemptMeta(q.id, ok);
    draftMulti.clear();
    saveState();
    renderCurrentQuestion();
  }

  function submitBlank(q) {
    const n = (q.answer_list || []).length;
    const vals = Array.from({ length: n }, (_, i) => {
      const inp = $(`blank_${i}`);
      return inp ? inp.value : draftBlanks[i] || "";
    });
    const correct = q.answer_list.every((ans, i) => normalizeFill(vals[i]) === normalizeFill(ans));
    state.answers[q.id] = { choice: vals, correct, revealed: true, manualOverride: false };
    recordAttemptMeta(q.id, correct);
    saveState();
    renderCurrentQuestion();
  }

  function toggleAnalysis(q) {
    if (!q || mode === "review") return;
    const prev = state.answers[q.id] || { choice: null, correct: null, revealed: false };
    state.answers[q.id] = { ...prev, revealed: !prev.revealed };
    saveState();
    renderCurrentQuestion();
  }

  function toggleBookmark(q) {
    if (!q) return;
    if (state.bookmarks[q.id]) { delete state.bookmarks[q.id]; showToast("已取消收藏"); }
    else { state.bookmarks[q.id] = true; showToast("已收藏本题"); }
    saveState();
    if (mode === "bookmark") computeFilteredList();
    renderCurrentQuestion();
  }

  function goTo(idx) {
    if (idx < 0 || idx >= filteredList.length) return;
    currentIndex = idx;
    draftMulti.clear();
    draftBlanks = [];
    renderCurrentQuestion();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==========================================================================
     Slide-Over Sheet Drawer
     ========================================================================== */
  function openSheet() {
    els.sheetDrawer.classList.add("open");
    els.drawerBackdrop.classList.remove("hidden");
  }
  function closeSheet() {
    els.sheetDrawer.classList.remove("open");
    els.drawerBackdrop.classList.add("hidden");
  }

  /* ==========================================================================
     Spotlight Search Modal (includes personal notes & tags)
     ========================================================================== */
  function renderSpotlightResults(kw) {
    const q = (kw || "").trim().toLowerCase();
    const matches = ALL_QUESTIONS.filter((item) => {
      if (!q) return true;
      const hay = [
        item.id,
        item.source,
        item.chapter_title || "",
        (item.tags || []).join(" "),
        item.stem,
        item.answer,
        item.explanation,
        state.notes[item.id] || "",
        (item.also_in || []).join(" "),
        (item.options || []).map((o) => o.text).join(" "),
        item.analysis && item.analysis.summary ? item.analysis.summary : "",
      ].join(" ").toLowerCase();
      return hay.includes(q);
    }).slice(0, 30);

    spItems = matches;
    spActiveIdx = 0;
    if (!matches.length) {
      els.spotlightResults.innerHTML = `<div class="sp-empty">未找到与“${esc(kw)}”相关的题目或笔记</div>`;
      return;
    }
    els.spotlightResults.innerHTML = matches
      .map((item, i) => {
        const noteHit = q && state.notes[item.id] && state.notes[item.id].toLowerCase().includes(q);
        return `
        <button class="sp-item${i === 0 ? " active" : ""}" data-sp-idx="${i}" type="button">
          <div class="sp-item-top">
            <span class="sp-id">${esc(item.id)}</span>
            <span>${esc(item.category_label)}</span>
            <span>·</span>
            <span>${esc(item.source)} p.${item.slide_index}</span>
            ${noteHit ? `<span class="also-tag">笔记命中</span>` : ""}
          </div>
          <div class="sp-stem">${esc((item.stem || "（图题）").replace(/\n/g, " "))}</div>
        </button>`;
      })
      .join("");
  }

  function openSpotlight() {
    els.searchModal.classList.remove("hidden");
    els.spotlightInput.value = "";
    renderSpotlightResults("");
    setTimeout(() => els.spotlightInput.focus(), 20);
  }
  function closeSpotlight() {
    els.searchModal.classList.add("hidden");
  }
  function pickSpotlight(idx) {
    const item = spItems[idx];
    if (!item) return;
    closeSpotlight();
    openStudy({
      mode: mode === "wrong" || mode === "bookmark" ? "practice" : mode,
      category: "all",
      chapter: "all",
      source: "all",
      deck: "all",
      status: "all",
      tag: "",
      preserveId: item.id,
    });
  }

  /* ==========================================================================
     Formula Studio Modal (Formulas + 5 Engineering Calculators)
     ========================================================================== */
  function openFormulaModal(tab = "formulas") {
    fmTab = tab;
    els.formulaModal.classList.remove("hidden");
    switchFormulaTab(tab);
  }

  function closeFormulaModal() {
    els.formulaModal.classList.add("hidden");
  }

  function switchFormulaTab(tab) {
    fmTab = tab;
    els.formulaModal.querySelectorAll(".fm-tab").forEach((b) => {
      const act = b.getAttribute("data-fm-tab") === tab;
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", String(act));
    });
    els.fmPaneFormulas.classList.toggle("hidden", tab !== "formulas");
    els.fmPaneCalc.classList.toggle("hidden", tab !== "calc");
    if (tab === "formulas") {
      renderFormulaPills();
      renderFormulaGrid();
    } else {
      renderCalcTabs();
      renderCalcPanel();
    }
  }

  function renderFormulaPills() {
    const formulas = window.PSA_FORMULAS || [];
    const pills = [
      `<button class="fm-pill${fmChapter === "all" ? " active" : ""}" data-fm-ch="all" type="button">全部 (${formulas.length})</button>`,
      ...CHAPTERS.map((c) => {
        const cnt = formulas.filter((f) => f.chapterId === c.id).length;
        return `<button class="fm-pill${fmChapter === c.id ? " active" : ""}" data-fm-ch="${esc(c.id)}" type="button">${c.num} · ${esc(c.short_title)} (${cnt})</button>`;
      }),
    ];
    els.formulaChapterPills.innerHTML = pills.join("");
    els.formulaChapterPills.querySelectorAll("[data-fm-ch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        fmChapter = btn.getAttribute("data-fm-ch");
        renderFormulaPills();
        renderFormulaGrid();
      });
    });
  }

  function renderFormulaGrid() {
    const formulas = window.PSA_FORMULAS || [];
    const kw = fmQuery.trim().toLowerCase();
    const list = formulas.filter((f) => {
      if (fmChapter !== "all" && f.chapterId !== fmChapter) return false;
      if (!kw) return true;
      const hay = [f.id, f.title, f.formula, f.meaning, f.pitfall, (f.relatedTags || []).join(" ")].join(" ").toLowerCase();
      return hay.includes(kw);
    });

    if (!list.length) {
      els.formulaGrid.innerHTML = `<div class="sp-empty">未找到匹配公式</div>`;
      return;
    }

    els.formulaGrid.innerHTML = list
      .map((f) => {
        const ch = CHAPTERS.find((c) => c.id === f.chapterId);
        const firstTag = (f.relatedTags || [])[0] || "";
        const tagsHtml = (f.relatedTags || [])
          .map((t) => `<span class="fm-tag"># ${esc(t)}</span>`)
          .join("");
        return `
          <div class="formula-card">
            <div class="fm-card-head">
              <div>
                <span class="q-id">${esc(f.id)}</span>
                ${ch ? `<span class="q-type-tag">第 ${ch.num} 章 · ${esc(ch.short_title)}</span>` : ""}
              </div>
              <button class="mini-btn" data-fm-jump-ch="${esc(f.chapterId)}" data-fm-jump-tag="${esc(firstTag)}" type="button">刷关联真题 →</button>
            </div>
            <h3 class="fm-card-title">${esc(f.title)}</h3>
            <div class="fm-math-box">${renderText(f.formula)}</div>
            <div class="fm-meaning">${renderText(f.meaning)}</div>
            ${f.pitfall ? `<div class="fm-pitfall"><strong>易错：</strong>${renderText(f.pitfall)}</div>` : ""}
            ${tagsHtml ? `<div class="fm-card-tags">${tagsHtml}</div>` : ""}
          </div>`;
      })
      .join("");

    els.formulaGrid.querySelectorAll("[data-fm-jump-ch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ch = btn.getAttribute("data-fm-jump-ch");
        const tag = btn.getAttribute("data-fm-jump-tag") || "";
        const hasTaggedInCh = tag && ALL_QUESTIONS.some((q) => q.chapter_id === ch && (q.tags || []).includes(tag));
        const hasTaggedAny = tag && ALL_QUESTIONS.some((q) => (q.tags || []).includes(tag));
        closeFormulaModal();
        openStudy({
          mode: "practice",
          category: "all",
          chapter: hasTaggedInCh ? ch : hasTaggedAny ? "all" : ch,
          source: "all",
          deck: "all",
          status: "all",
          tag: hasTaggedInCh || hasTaggedAny ? tag : "",
        });
      });
    });
  }

  const CALC_DEFS = [
    { key: "perUnit", label: "标幺值换算" },
    { key: "lineFlow", label: "线路压降 / 损耗" },
    { key: "tapSelect", label: "变压器分接头" },
    { key: "econDispatch", label: "经济分配等微增率" },
    { key: "freqControl", label: "两区互联调频" },
  ];

  function renderCalcTabs() {
    els.calcTabs.innerHTML = CALC_DEFS.map(
      (d) => `<button class="fm-pill${activeCalc === d.key ? " active" : ""}" data-calc-tab="${d.key}" type="button">${esc(d.label)}</button>`
    ).join("");
    els.calcTabs.querySelectorAll("[data-calc-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCalc = btn.getAttribute("data-calc-tab");
        renderCalcTabs();
        renderCalcPanel();
      });
    });
  }

  function renderCalcResult() {
    const outEl = $("calcResultBox");
    if (!outEl || !window.PSA_CALC) return;
    try {
      if (activeCalc === "perUnit") {
        const res = window.PSA_CALC.perUnit(calcState.perUnit);
        outEl.innerHTML = `
          <div class="calc-res-grid">
            <div class="calc-res-item"><span class="calc-res-lbl">电抗标幺值 X*</span><span class="calc-res-val brand">${res.Xpu.toFixed(4)}</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">本级有名值 X</span><span class="calc-res-val">${res.Xohm.toFixed(4)} Ω</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">基准阻抗 ZB</span><span class="calc-res-val">${res.ZB.toFixed(4)} Ω</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">基准电流 IB</span><span class="calc-res-val">${res.IB.toFixed(2)} A</span></div>
          </div>
          <div class="calc-formula-trace">${esc(res.formula)}</div>`;
      } else if (activeCalc === "lineFlow") {
        const res = window.PSA_CALC.lineFlow(calcState.lineFlow);
        outEl.innerHTML = `
          <div class="calc-res-grid">
            <div class="calc-res-item"><span class="calc-res-lbl">压降纵分量 ΔU</span><span class="calc-res-val brand">${res.dU.toFixed(4)} kV</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">压降横分量 δU</span><span class="calc-res-val">${res.deltaU.toFixed(4)} kV</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">末端电压 U2</span><span class="calc-res-val">${res.U2.toFixed(3)} kV</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">电压损耗率</span><span class="calc-res-val">${res.lossPct.toFixed(2)}%</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">有功损耗 ΔP</span><span class="calc-res-val">${res.dP.toFixed(3)} MW</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">无功损耗 ΔQ</span><span class="calc-res-val">${res.dQ.toFixed(3)} Mvar</span></div>
          </div>
          <div class="calc-formula-trace">首端需供电功率：S₁ = (${res.Psend.toFixed(3)} + j${res.Qsend.toFixed(3)}) MVA</div>`;
      } else if (activeCalc === "tapSelect") {
        const res = window.PSA_CALC.tapSelect(calcState.tapSelect);
        const isDown = res.mode === "down";
        const statusMsg = isDown
          ? res.feasible
            ? `<span class="verdict-badge ok">存在交集：[${res.Utmin.toFixed(3)}, ${res.Utmax.toFixed(3)}] kV，建议取均值 ${res.UtAvg.toFixed(3)} kV 附近档位</span>`
            : `<span class="verdict-badge err">无固定分接头交集（Utmin &gt; Utmax），需采用有载调压（OLTC）或无功补偿</span>`
          : `<span class="verdict-badge ok">升压变建议取值参考均值：${res.UtAvg.toFixed(3)} kV 附近分接头</span>`;
        outEl.innerHTML = `
          <div class="calc-res-grid">
            <div class="calc-res-item"><span class="calc-res-lbl">最大负荷损耗 ΔUmax</span><span class="calc-res-val">${res.dUmax.toFixed(4)} kV</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">最小负荷损耗 ΔUmin</span><span class="calc-res-val">${res.dUmin.toFixed(4)} kV</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">${isDown ? "分接头上限 Utmax" : "最大负荷 Utmax"}</span><span class="calc-res-val brand">${res.Utmax.toFixed(3)} kV</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">${isDown ? "分接头下限 Utmin" : "最小负荷 Utmin"}</span><span class="calc-res-val brand">${res.Utmin.toFixed(3)} kV</span></div>
          </div>
          <div class="calc-status-line">${statusMsg}</div>`;
      } else if (activeCalc === "econDispatch") {
        const res = window.PSA_CALC.econDispatch(calcState.econDispatch);
        const traceHtml = res.trace
          .map(
            (t) =>
              `<div class="calc-trace-row">第 ${t.iter} 轮：λ = <strong>${t.lambda.toFixed(4)}</strong> → P = [${t.P.map((x) => x.toFixed(2)).join(", ")}] MW${
                t.violated.length
                  ? `（越限锁定：${t.violated.map((v) => `G${v.i + 1}=${v.val}`).join(", ")}）`
                  : "（全部满足上下限约束）"
              }</div>`
          )
          .join("");
        outEl.innerHTML = `
          <div class="calc-res-grid">
            <div class="calc-res-item"><span class="calc-res-lbl">最终微增率 λ</span><span class="calc-res-val brand">${res.lambda.toFixed(4)}</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">机组 G1${res.clamped[0] ? " (锁定)" : ""}</span><span class="calc-res-val">${res.P[0].toFixed(2)} MW</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">机组 G2${res.clamped[1] ? " (锁定)" : ""}</span><span class="calc-res-val">${res.P[1].toFixed(2)} MW</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">机组 G3${res.clamped[2] ? " (锁定)" : ""}</span><span class="calc-res-val">${res.P[2].toFixed(2)} MW</span></div>
          </div>
          <div class="calc-status-line">${
            res.feasible
              ? `<span class="verdict-badge ok">功率平衡校验通过：ΣP = ${res.sumP.toFixed(2)} MW</span>`
              : `<span class="verdict-badge err">超出机组总出力范围：ΣP = ${res.sumP.toFixed(2)} MW</span>`
          }</div>
          <div class="calc-formula-trace">${traceHtml}</div>`;
      } else if (activeCalc === "freqControl") {
        const res = window.PSA_CALC.freqControl(calcState.freqControl);
        outEl.innerHTML = `
          <div class="calc-res-grid">
            <div class="calc-res-item"><span class="calc-res-lbl">频率偏差 Δf</span><span class="calc-res-val brand">${res.df.toFixed(5)} Hz</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">联络线 ΔPAB</span><span class="calc-res-val brand">${res.dPAB.toFixed(3)} MW</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">A 区等效 KA</span><span class="calc-res-val">${res.KA.toFixed(1)} MW/Hz</span></div>
            <div class="calc-res-item"><span class="calc-res-lbl">B 区等效 KB</span><span class="calc-res-val">${res.KB.toFixed(1)} MW/Hz</span></div>
          </div>
          <div class="calc-status-line"><span class="verdict-badge ok">${esc(res.dir)}</span></div>`;
      }
    } catch (err) {
      outEl.innerHTML = `<div class="missing-note">${esc(err.message || String(err))}</div>`;
    }
  }

  function renderCalcPanel() {
    let html = "";
    if (activeCalc === "perUnit") {
      const s = calcState.perUnit;
      html = `
        <div class="calc-preset-row">
          <span class="calc-preset-lbl">真题算例预设：</span>
          <button class="mini-btn" data-preset-pu="bg16_gen" type="button">BG-016 发电机</button>
          <button class="mini-btn" data-preset-pu="bg16_line" type="button">BG-016 线路</button>
          <button class="mini-btn" data-preset-pu="bg16_reactor" type="button">BG-016 电抗器</button>
        </div>
        <div class="calc-grid">
          <label>元件类型
            <select data-c="type">
              <option value="gen"${s.type === "gen" ? " selected" : ""}>发电机</option>
              <option value="trans"${s.type === "trans" ? " selected" : ""}>变压器</option>
              <option value="line"${s.type === "line" ? " selected" : ""}>架空线路</option>
              <option value="reactor"${s.type === "reactor" ? " selected" : ""}>限流电抗器</option>
            </select>
          </label>
          <label>基准功率 SB (MVA)<input type="number" step="any" data-c="SB" value="${s.SB}"></label>
          <label>所在级基准电压 UB (kV)<input type="number" step="any" data-c="UB" value="${s.UB}"></label>
          ${s.type === "gen" || s.type === "trans"
            ? `<label>额定容量 SN (MVA)<input type="number" step="any" data-c="SN" value="${s.SN}"></label>
               <label>额定电压 UN (kV)<input type="number" step="any" data-c="UN" value="${s.UN}"></label>
               <label>${s.type === "gen" ? "电抗百分数 xG%" : "短路电压 Us%"}<input type="number" step="any" data-c="xPct" value="${s.xPct}"></label>`
            : s.type === "line"
              ? `<label>单位电抗 x1 (Ω/km)<input type="number" step="any" data-c="x1" value="${s.x1}"></label>
                 <label>线路长度 l (km)<input type="number" step="any" data-c="length" value="${s.length}"></label>`
              : `<label>额定电压 UN (kV)<input type="number" step="any" data-c="UN" value="${s.UN}"></label>
                 <label>额定电流 IN (kA)<input type="number" step="any" data-c="IN" value="${s.IN}"></label>
                 <label>电抗百分数 xR%<input type="number" step="any" data-c="xPct" value="${s.xPct}"></label>`
          }
        </div>`;
    } else if (activeCalc === "lineFlow") {
      const s = calcState.lineFlow;
      html = `
        <div class="calc-preset-row">
          <span class="calc-preset-lbl">真题算例预设：</span>
          <button class="mini-btn" data-preset-lf="bg21_ab" type="button">BG-021 AB段</button>
          <button class="mini-btn" data-preset-lf="bg21_bc" type="button">BG-021 BC段</button>
        </div>
        <div class="calc-grid">
          <label>有功功率 P (MW)<input type="number" step="any" data-c="P" value="${s.P}"></label>
          <label>无功功率 Q (Mvar)<input type="number" step="any" data-c="Q" value="${s.Q}"></label>
          <label>支路电阻 R (Ω)<input type="number" step="any" data-c="R" value="${s.R}"></label>
          <label>支路电抗 X (Ω)<input type="number" step="any" data-c="X" value="${s.X}"></label>
          <label>计算点电压 U (kV)<input type="number" step="any" data-c="U" value="${s.U}"></label>
        </div>`;
    } else if (activeCalc === "tapSelect") {
      const s = calcState.tapSelect;
      const isDown = s.mode === "down";
      html = `
        <div class="calc-preset-row">
          <span class="calc-preset-lbl">真题算例预设：</span>
          <button class="mini-btn" data-preset-tap="bg30" type="button">BG-030 降压变（无交集）</button>
          <button class="mini-btn" data-preset-tap="bg31" type="button">BG-031 升压变</button>
        </div>
        <div class="calc-grid">
          <label>变压器类型
            <select data-c="mode">
              <option value="down"${isDown ? " selected" : ""}>降压变压器</option>
              <option value="up"${!isDown ? " selected" : ""}>升压变压器</option>
            </select>
          </label>
          <label>总电阻 R (Ω)<input type="number" step="any" data-c="R" value="${s.R}"></label>
          <label>总电抗 X (Ω)<input type="number" step="any" data-c="X" value="${s.X}"></label>
          <label>高峰有功 Pmax (MW)<input type="number" step="any" data-c="Pmax" value="${s.Pmax}"></label>
          <label>高峰无功 Qmax (Mvar)<input type="number" step="any" data-c="Qmax" value="${s.Qmax}"></label>
          <label>低谷有功 Pmin (MW)<input type="number" step="any" data-c="Pmin" value="${s.Pmin}"></label>
          <label>低谷无功 Qmin (Mvar)<input type="number" step="any" data-c="Qmin" value="${s.Qmin}"></label>
          <label>${isDown ? "高压母线高峰 U1max (kV)" : "目标高压高峰 U1max (kV)"}<input type="number" step="any" data-c="U1max" value="${s.U1max}"></label>
          <label>${isDown ? "高压母线低谷 U1min (kV)" : "目标高压低谷 U1min (kV)"}<input type="number" step="any" data-c="U1min" value="${s.U1min}"></label>
          <label>${isDown ? "低压母线高峰目标 U2max (kV)" : "发电机高峰电压 UGmax (kV)"}<input type="number" step="any" data-c="U2max" value="${s.U2max}"></label>
          <label>${isDown ? "低压母线低谷目标 U2min (kV)" : "发电机低谷电压 UGmin (kV)"}<input type="number" step="any" data-c="U2min" value="${s.U2min}"></label>
          <label>${isDown ? "高压额定电压 UN1 (kV)" : "高压绕组额定 UN1 (kV)"}<input type="number" step="any" data-c="UN1" value="${s.UN1}"></label>
          <label>${isDown ? "低压绕组额定 UN2 (kV，10kV网填11)" : "发电机额定电压 UNG (kV)"}<input type="number" step="any" data-c="UN2" value="${s.UN2}"></label>
        </div>`;
    } else if (activeCalc === "econDispatch") {
      const s = calcState.econDispatch;
      html = `
        <div class="calc-preset-row">
          <span class="calc-preset-lbl">真题算例预设：</span>
          <button class="mini-btn" data-preset-ed="bg28" type="button">BG-028 三机组越限重算</button>
          <label class="calc-inline-lbl">总负荷 Ptotal (MW) <input type="number" step="any" data-ed-total value="${s.Ptotal}"></label>
        </div>
        <div class="calc-unit-table">
          ${s.units
            .map(
              (u, i) => `
            <div class="calc-unit-row">
              <span class="q-id">G${i + 1}</span>
              <label>b${i + 1}<input type="number" step="any" data-ed-u="${i}" data-ed-k="b" value="${u.b}"></label>
              <label>c${i + 1} (P²项)<input type="number" step="any" data-ed-u="${i}" data-ed-k="c" value="${u.c}"></label>
              <label>Pmin<input type="number" step="any" data-ed-u="${i}" data-ed-k="Pmin" value="${u.Pmin}"></label>
              <label>Pmax<input type="number" step="any" data-ed-u="${i}" data-ed-k="Pmax" value="${u.Pmax}"></label>
            </div>`
            )
            .join("")}
        </div>
        <div class="calc-hint">耗量特性：F<sub>i</sub> = a<sub>i</sub> + b<sub>i</sub>P<sub>i</sub> + c<sub>i</sub>P<sub>i</sub><sup>2</sup>（微增率 dF/dP = b + 2cP）</div>`;
    } else if (activeCalc === "freqControl") {
      const s = calcState.freqControl;
      html = `
        <div class="calc-preset-row">
          <span class="calc-preset-lbl">真题算例预设：</span>
          <button class="mini-btn" data-preset-fc="bg29_base" type="button">BG-029 基本工况</button>
          <button class="mini-btn" data-preset-fc="bg29_4" type="button">BG-029 工况(4)勘误验证</button>
        </div>
        <div class="calc-grid">
          <label>A 区发电机 KGA (MW/Hz)<input type="number" step="any" data-c="KGA" value="${s.KGA}"></label>
          <label>A 区负荷 KDA (MW/Hz)<input type="number" step="any" data-c="KDA" value="${s.KDA}"></label>
          <label>B 区发电机 KGB (MW/Hz)<input type="number" step="any" data-c="KGB" value="${s.KGB}"></label>
          <label>B 区负荷 KDB (MW/Hz)<input type="number" step="any" data-c="KDB" value="${s.KDB}"></label>
          <label>A 区负荷变动 ΔPDA (MW)<input type="number" step="any" data-c="dPDA" value="${s.dPDA}"></label>
          <label>B 区负荷变动 ΔPDB (MW)<input type="number" step="any" data-c="dPDB" value="${s.dPDB}"></label>
          <label>A 区二次调频 ΔPG0A (MW)<input type="number" step="any" data-c="dPG0A" value="${s.dPG0A}"></label>
          <label>B 区二次调频 ΔPG0B (MW)<input type="number" step="any" data-c="dPG0B" value="${s.dPG0B}"></label>
        </div>`;
    }

    els.calcPanel.innerHTML = `${html}<div id="calcResultBox" class="calc-result-box"></div>`;

    // Wire inputs & presets
    els.calcPanel.querySelectorAll("[data-c]").forEach((el) => {
      const handler = () => {
        const key = el.getAttribute("data-c");
        if (el.tagName === "SELECT") {
          calcState[activeCalc][key] = el.value;
          renderCalcPanel();
        } else {
          calcState[activeCalc][key] = Number(el.value);
          renderCalcResult();
        }
      };
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", handler);
    });

    const edTot = els.calcPanel.querySelector("[data-ed-total]");
    if (edTot) {
      edTot.addEventListener("input", () => {
        calcState.econDispatch.Ptotal = Number(edTot.value);
        renderCalcResult();
      });
    }
    els.calcPanel.querySelectorAll("[data-ed-u]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const u = Number(inp.getAttribute("data-ed-u"));
        const k = inp.getAttribute("data-ed-k");
        calcState.econDispatch.units[u][k] = Number(inp.value);
        renderCalcResult();
      });
    });

    // Presets
    els.calcPanel.querySelectorAll("[data-preset-pu]").forEach((b) => {
      b.addEventListener("click", () => {
        const p = b.getAttribute("data-preset-pu");
        if (p === "bg16_gen") calcState.perUnit = { type: "gen", SB: 100, UB: 10, SN: 30, UN: 10.5, xPct: 27, x1: 0.4, length: 100, IN: 1.5 };
        else if (p === "bg16_line") calcState.perUnit = { type: "line", SB: 100, UB: 115.238, SN: 30, UN: 10.5, xPct: 27, x1: 0.4, length: 100, IN: 1.5 };
        else if (p === "bg16_reactor") calcState.perUnit = { type: "reactor", SB: 100, UB: 6.914, SN: 30, UN: 6, xPct: 6, x1: 0.4, length: 100, IN: 1.5 };
        renderCalcPanel();
      });
    });
    els.calcPanel.querySelectorAll("[data-preset-lf]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.getAttribute("data-preset-lf") === "bg21_ab") {
          calcState.lineFlow = { P: 21.53, Q: 38.14, R: 10, X: 20, U: 121 };
        } else {
          calcState.lineFlow = { P: 10.16, Q: 15.4, R: 6, X: 15, U: 112.92 };
        }
        renderCalcPanel();
      });
    });
    els.calcPanel.querySelectorAll("[data-preset-tap]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.getAttribute("data-preset-tap") === "bg30") {
          calcState.tapSelect = {
            mode: "down", R: 9.88, X: 21.825,
            Pmax: 4.8, Qmax: 3.6, Pmin: 2.4, Qmin: 1.8,
            U1max: 36, U1min: 36, U2max: 10.25, U2min: 10.75, UN1: 35, UN2: 11,
          };
        } else {
          calcState.tapSelect = {
            mode: "up", R: 3, X: 48,
            Pmax: 24, Qmax: 16, Pmin: 13, Qmin: 10,
            U1max: 120, U1min: 110, U2max: 11, U2min: 10, UN1: 121, UN2: 10.5,
          };
        }
        renderCalcPanel();
      });
    });
    const edPre = els.calcPanel.querySelector("[data-preset-ed]");
    if (edPre) {
      edPre.addEventListener("click", () => {
        calcState.econDispatch = {
          Ptotal: 700,
          units: [
            { b: 0.3, c: 0.0007, Pmin: 100, Pmax: 200 },
            { b: 0.3, c: 0.0004, Pmin: 120, Pmax: 250 },
            { b: 0.3, c: 0.00045, Pmin: 150, Pmax: 300 },
          ],
        };
        renderCalcPanel();
      });
    }
    els.calcPanel.querySelectorAll("[data-preset-fc]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.getAttribute("data-preset-fc") === "bg29_base") {
          calcState.freqControl = { KGA: 800, KDA: 50, KGB: 700, KDB: 40, dPDA: 100, dPDB: 50, dPG0A: 0, dPG0B: 0 };
        } else {
          calcState.freqControl = { KGA: 400, KDA: 50, KGB: 700, KDB: 40, dPDA: 100, dPDB: 50, dPG0A: 0, dPG0B: 40 };
        }
        renderCalcPanel();
      });
    });

    renderCalcResult();
  }

  /* ==========================================================================
     Print / Export PDF Handout Modal
     ========================================================================== */
  function getPrintScopeItems(scope) {
    if (scope === "wrong") {
      return ALL_QUESTIONS.filter((q) => state.answers[q.id] && state.answers[q.id].correct === false);
    }
    if (scope === "bookmark") {
      return ALL_QUESTIONS.filter((q) => Boolean(state.bookmarks[q.id]));
    }
    if (scope === "essays") {
      return BANK.essay_big.slice();
    }
    return filteredList.length ? filteredList.slice() : ALL_QUESTIONS.slice();
  }

  function openPrintModal() {
    const curCount = filteredList.length ? filteredList.length : ALL_QUESTIONS.length;
    const wrongCount = ALL_QUESTIONS.filter((q) => state.answers[q.id] && state.answers[q.id].correct === false).length;
    const bookCount = Object.keys(state.bookmarks).filter((id) => state.bookmarks[id] && BY_ID.has(id)).length;
    els.prCountCurrent.textContent = filteredList.length ? `${curCount} 题` : `全部 ${curCount} 题`;
    els.prCountWrong.textContent = `${wrongCount} 题`;
    els.prCountBook.textContent = `${bookCount} 题`;
    els.prCountEssays.textContent = `${BANK.essay_big.length} 题`;
    els.printModal.classList.remove("hidden");
  }

  function closePrintModal() {
    els.printModal.classList.add("hidden");
  }

  function buildPrintHtml(items, scopeLabel, includeAnalysis) {
    const nowStr = new Date().toLocaleDateString("zh-CN");
    const cards = items
      .map((q, idx) => {
        const rightSet = new Set(q.answer_list || []);
        const inverse = isInverseQuestion(q);
        const ana = q.analysis || {};

        const stemImgs = (q.stem_images || [])
          .map((im) => `<img class="pr-img" src="${esc(im)}" alt="题图">`)
          .join("");
        const optsHtml = (q.options || []).length
          ? `<ul class="pr-opts">${q.options
              .map((o) => {
                const imgs = (o.images || []).map((im) => `<img class="pr-opt-img" src="${esc(im)}" alt="选项图">`).join("");
                return `<li><strong>${esc(o.key)}.</strong> ${renderText(o.text || "")} ${imgs}</li>`;
              })
              .join("")}</ul>`
          : "";

        let anaHtml = "";
        if (includeAnalysis) {
          const ansText = q.answer_missing
            ? "原课件未配置答案"
            : q.category === "fill_blank"
              ? (q.answer_list || []).map((a, i) => `${i + 1}. ${a}`).join(" / ")
              : q.answer || "";
          const stepsHtml =
            Array.isArray(ana.steps) && ana.steps.length
              ? `<ol class="pr-steps">${ana.steps.map((st) => `<li>${renderText(st)}</li>`).join("")}</ol>`
              : "";
          const pitHtml =
            Array.isArray(ana.pitfalls) && ana.pitfalls.length
              ? `<div class="pr-pitfalls"><strong>考场易错点：</strong>${ana.pitfalls.map((p) => renderText(p)).join("；")}</div>`
              : "";
          const oaHtml =
            (q.category === "single_choice" || q.category === "multiple_choice") && ana.option_analysis
              ? `<ul class="pr-oa">${(q.options || [])
                  .map((o) => {
                    const raw = ana.option_analysis[o.key];
                    if (!raw) return "";
                    const { badge, text } = cleanOptionAnalysisText(raw, rightSet.has(o.key), inverse);
                    return `<li><strong>${esc(o.key)} [${esc(badge)}]</strong> ${renderText(text)}</li>`;
                  })
                  .join("")}</ul>`
              : "";
          const baHtml =
            q.category === "fill_blank" && (ana.blank_analysis || []).length
              ? `<ol class="pr-oa">${ana.blank_analysis.map((b) => `<li>${renderText(b)}</li>`).join("")}</ol>`
              : "";
          const ansImgs = (q.answer_images || [])
            .slice(0, 2)
            .map((im) => `<img class="pr-img" src="${esc(im)}" alt="参考答案图">`)
            .join("");

          anaHtml = `
            <div class="pr-analysis">
              <div class="pr-ans"><strong>参考答案：</strong>${renderText(ansText)}</div>
              ${ansImgs}
              ${ana.summary ? `<div class="pr-summary"><strong>解析：</strong>${renderText(ana.summary)}</div>` : ""}
              ${stepsHtml}
              ${pitHtml}
              ${oaHtml}
              ${baHtml}
              ${q.explanation ? `<div class="pr-exp"><strong>原课件备注：</strong>${renderText(q.explanation)}</div>` : ""}
            </div>`;
        }

        return `
          <article class="pr-item">
            <div class="pr-item-head">
              <span class="pr-idx">${idx + 1}.</span>
              <span class="pr-qid">${esc(q.id)}</span>
              <span>${esc(q.category_label)}</span>
              <span>·</span>
              <span>${esc(q.chapter_title || q.source)}</span>
              ${(q.tags || []).length ? `<span class="pr-tags">（${esc(q.tags.join(" / "))}）</span>` : ""}
            </div>
            <div class="pr-stem">${renderText(q.stem || "（图题）", q.category === "fill_blank")}</div>
            ${stemImgs}
            ${optsHtml}
            ${anaHtml}
          </article>`;
      })
      .join("");

    return `
      <div class="pr-header">
        <h1>电力系统分析 · 精校题库讲义</h1>
        <p>${esc(scopeLabel)} · 共 ${items.length} 题 · ${includeAnalysis ? "含答案与解析" : "仅题目练习版"} · 打印日期：${esc(nowStr)}</p>
      </div>
      ${cards}`;
  }

  function triggerPrint() {
    const scopeEl = document.querySelector('input[name="printScope"]:checked');
    const scope = scopeEl ? scopeEl.value : "current";
    const includeAnalysis = els.printIncludeAnalysis.checked;
    const labels = { current: "当前筛选列表", wrong: "我的错题本", bookmark: "我的收藏夹", essays: "全部 32 道大题精讲" };
    const items = getPrintScopeItems(scope);
    if (!items.length) {
      showToast("所选导出范围为空，请先调整筛选或更换范围");
      return;
    }
    els.printArea.innerHTML = buildPrintHtml(items, labels[scope] || scope, includeAnalysis);
    closePrintModal();

    const imgs = Array.from(els.printArea.querySelectorAll("img"));
    const pending = imgs.filter((im) => !im.complete);
    let printed = false;
    const doNow = () => {
      if (printed) return;
      printed = true;
      window.print();
    };
    if (!pending.length) {
      requestAnimationFrame(() => requestAnimationFrame(doNow));
    } else {
      let left = pending.length;
      const done = () => { left -= 1; if (left <= 0) doNow(); };
      pending.forEach((im) => {
        im.addEventListener("load", done, { once: true });
        im.addEventListener("error", done, { once: true });
      });
      setTimeout(doNow, 800);
    }
  }

  /* ==========================================================================
     Lightbox
     ========================================================================== */
  function openLightbox(src, cap) {
    if (!src) return;
    els.lightboxImg.src = src;
    els.lightboxCap.textContent = cap || "";
    els.lightbox.classList.remove("hidden");
  }
  function closeLightbox() {
    els.lightbox.classList.add("hidden");
    els.lightboxImg.src = "";
  }

  /* ==========================================================================
     Event Wiring
     ========================================================================== */
  els.brandHome.addEventListener("click", showDashboard);

  document.querySelectorAll(".mode-tab, .mob-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-nav");
      if (target === "dashboard") showDashboard();
      else if (target === "exam") showExam();
      else if (target === "review") showMemorize();
      else openStudy({ mode: target, preserveId: view === "study" && filteredList[currentIndex] ? filteredList[currentIndex].id : null });
    });
  });

  if (els.btnToggleFilters && els.filterBar) {
    els.btnToggleFilters.addEventListener("click", () => {
      const expanded = els.filterBar.classList.toggle("expanded");
      els.btnToggleFilters.setAttribute("aria-expanded", String(expanded));
      els.btnToggleFilters.classList.toggle("active", expanded);
    });
  }

  // Mobile horizontal swipe navigation in study view
  let touchStartX = 0;
  let touchStartY = 0;
  let touchIgnore = false;
  els.studyView.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { touchIgnore = true; return; }
    const tgt = e.target;
    if (
      tgt.closest("input, textarea, select, .paper-img, .opt-img") ||
      !els.lightbox.classList.contains("hidden") ||
      !els.searchModal.classList.contains("hidden") ||
      !els.formulaModal.classList.contains("hidden") ||
      !els.printModal.classList.contains("hidden") ||
      els.sheetDrawer.classList.contains("open")
    ) {
      touchIgnore = true;
      return;
    }
    touchIgnore = false;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  els.studyView.addEventListener("touchend", (e) => {
    if (touchIgnore || !e.changedTouches.length || view !== "study") return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0 && currentIndex < filteredList.length - 1) goTo(currentIndex + 1);
      else if (dx > 0 && currentIndex > 0) goTo(currentIndex - 1);
    }
  }, { passive: true });

  els.btnOpenFormula.addEventListener("click", () => openFormulaModal("formulas"));
  els.btnCloseFormula.addEventListener("click", closeFormulaModal);
  els.formulaModal.addEventListener("click", (e) => {
    if (e.target === els.formulaModal) closeFormulaModal();
  });
  els.formulaModal.querySelectorAll(".fm-tab").forEach((b) => {
    b.addEventListener("click", () => switchFormulaTab(b.getAttribute("data-fm-tab")));
  });
  els.formulaSearch.addEventListener("input", () => {
    fmQuery = els.formulaSearch.value;
    renderFormulaGrid();
  });

  els.btnPrint.addEventListener("click", () => {
    els.popoverMenu.classList.add("hidden");
    openPrintModal();
  });
  els.btnClosePrint.addEventListener("click", closePrintModal);
  els.printModal.addEventListener("click", (e) => {
    if (e.target === els.printModal) closePrintModal();
  });
  els.btnDoPrint.addEventListener("click", triggerPrint);

  els.catSelect.addEventListener("change", () => {
    category = els.catSelect.value;
    currentIndex = 0;
    draftMulti.clear();
    draftBlanks = [];
    computeFilteredList();
    renderFilterBanner();
    renderCurrentQuestion();
  });

  els.chapterSelect.addEventListener("change", () => {
    chapterFilter = els.chapterSelect.value;
    currentIndex = 0;
    draftMulti.clear();
    draftBlanks = [];
    computeFilteredList();
    renderFilterBanner();
    renderCurrentQuestion();
  });

  els.sourceSelect.addEventListener("change", () => {
    sourceFilter = els.sourceSelect.value;
    deckFilter = "all";
    els.deckSelect.value = "all";
    currentIndex = 0;
    computeFilteredList();
    renderFilterBanner();
    renderCurrentQuestion();
  });

  els.deckSelect.addEventListener("change", () => {
    deckFilter = els.deckSelect.value;
    if (deckFilter !== "all") { sourceFilter = "all"; els.sourceSelect.value = "all"; }
    currentIndex = 0;
    computeFilteredList();
    renderFilterBanner();
    renderCurrentQuestion();
  });

  els.statusSelect.addEventListener("change", () => {
    statusFilter = els.statusSelect.value;
    currentIndex = 0;
    computeFilteredList();
    renderFilterBanner();
    renderCurrentQuestion();
  });

  els.btnShuffle.addEventListener("click", () => {
    state.shuffled = !state.shuffled;
    if (state.shuffled) shuffleSeed = (Date.now() & 0xfffffff) || 1;
    saveState();
    els.btnShuffle.classList.toggle("active", state.shuffled);
    const cur = filteredList[currentIndex];
    computeFilteredList(cur ? cur.id : null);
    renderCurrentQuestion();
    showToast(state.shuffled ? "已开启乱序练习" : "已恢复顺序排列");
  });

  els.btnOpenSheet.addEventListener("click", openSheet);
  els.btnCloseSheet.addEventListener("click", closeSheet);
  els.drawerBackdrop.addEventListener("click", closeSheet);

  els.answerSheet.addEventListener("click", (e) => {
    const btn = e.target.closest(".sheet-cell");
    if (!btn) return;
    goTo(Number(btn.getAttribute("data-idx")));
    closeSheet();
  });

  els.btnPrev.addEventListener("click", () => goTo(currentIndex - 1));
  els.btnNext.addEventListener("click", () => goTo(currentIndex + 1));
  els.btnToggleAnalysis.addEventListener("click", () => {
    if (filteredList[currentIndex]) toggleAnalysis(filteredList[currentIndex]);
  });

  els.btnTheme.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  els.btnOpenSearch.addEventListener("click", openSpotlight);
  els.searchModal.addEventListener("click", (e) => {
    if (e.target === els.searchModal) closeSpotlight();
  });
  els.spotlightInput.addEventListener("input", () => renderSpotlightResults(els.spotlightInput.value));
  els.spotlightInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (spItems.length) {
        spActiveIdx = (spActiveIdx + 1) % spItems.length;
        els.spotlightResults.querySelectorAll(".sp-item").forEach((el, i) => el.classList.toggle("active", i === spActiveIdx));
        const a = els.spotlightResults.querySelector(".sp-item.active");
        if (a) a.scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (spItems.length) {
        spActiveIdx = (spActiveIdx - 1 + spItems.length) % spItems.length;
        els.spotlightResults.querySelectorAll(".sp-item").forEach((el, i) => el.classList.toggle("active", i === spActiveIdx));
        const a = els.spotlightResults.querySelector(".sp-item.active");
        if (a) a.scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      pickSpotlight(spActiveIdx);
    }
  });
  els.spotlightResults.addEventListener("click", (e) => {
    const btn = e.target.closest(".sp-item");
    if (btn) pickSpotlight(Number(btn.getAttribute("data-sp-idx")));
  });

  // Menu popover
  els.btnMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !els.popoverMenu.classList.toggle("hidden");
    els.btnMenu.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", () => {
    els.popoverMenu.classList.add("hidden");
    els.btnMenu.setAttribute("aria-expanded", "false");
  });

  els.btnExport.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `电分题库进度_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("已导出进度与笔记备份");
  });

  els.btnImport.addEventListener("click", () => els.importFile.click());
  els.importFile.addEventListener("change", () => {
    const file = els.importFile.files && els.importFile.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const p = JSON.parse(String(reader.result));
        if (p && typeof p.answers === "object") {
          state = {
            answers: p.answers || {},
            bookmarks: p.bookmarks && typeof p.bookmarks === "object" ? p.bookmarks : {},
            shuffled: Boolean(p.shuffled),
            lastId: p.lastId || null,
            notes: p.notes && typeof p.notes === "object" ? p.notes : {},
            meta: p.meta && typeof p.meta === "object" ? p.meta : {},
            examHistory: Array.isArray(p.examHistory) ? p.examHistory : [],
            memorize: p.memorize && typeof p.memorize === "object" ? p.memorize : { levels: {}, submode: "mask", blind: false, shuffleOptions: true, scope: "choices", chapter: "all", roundIdx: 0 },
          };
          saveState();
          if (window.MemorizeStudio) window.MemorizeStudio.reset();
          if (view === "dashboard") renderDashboard();
          else if (view === "memorize") window.MemorizeStudio && window.MemorizeStudio.show();
          else if (view === "exam") window.ExamStudio && window.ExamStudio.show();
          else { computeFilteredList(); renderCurrentQuestion(); }
          updateGlobalNav();
          showToast("已导入进度、笔记与模考记录");
        } else showToast("文件格式不正确");
      } catch {
        showToast("解析备份文件失败");
      }
      els.importFile.value = "";
    };
    reader.readAsText(file, "utf-8");
  });

  els.btnReset.addEventListener("click", () => {
    if (!confirm("确定清空所有做题记录、错题本、收藏、笔记与模考历史吗？")) return;
    state = makeEmptyState();
    noteExpandedId = null;
    saveState();
    draftMulti.clear();
    draftBlanks = [];
    if (view === "dashboard") renderDashboard();
    else if (view === "memorize") { if (window.MemorizeStudio) { window.MemorizeStudio.reset(); window.MemorizeStudio.show(); } }
    else if (view === "exam") window.ExamStudio && window.ExamStudio.show();
    else { computeFilteredList(); renderCurrentQuestion(); }
    updateGlobalNav();
    showToast("已清空全部记录");
  });

  els.lightboxClose.addEventListener("click", closeLightbox);
  els.lightbox.addEventListener("click", (e) => { if (e.target === els.lightbox) closeLightbox(); });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!els.lightbox.classList.contains("hidden")) closeLightbox();
      else if (!els.printModal.classList.contains("hidden")) closePrintModal();
      else if (!els.formulaModal.classList.contains("hidden")) closeFormulaModal();
      else if (!els.searchModal.classList.contains("hidden")) closeSpotlight();
      else if (els.sheetDrawer.classList.contains("open")) closeSheet();
      else els.popoverMenu.classList.add("hidden");
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSpotlight();
      return;
    }

    const tag = (e.target && e.target.tagName) || "";
    const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

    if (e.key === "/" && !inInput) {
      e.preventDefault();
      openSpotlight();
      return;
    }

    if ((e.key === "f" || e.key === "F") && !inInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (view === "exam" && window.ExamStudio && window.ExamStudio.isInSession()) {
        showToast("模考进行中，交卷后可打开公式库");
        return;
      }
      if (!els.formulaModal.classList.contains("hidden")) closeFormulaModal();
      else openFormulaModal("formulas");
      return;
    }

    if (inInput) return;
    if (!els.formulaModal.classList.contains("hidden") || !els.printModal.classList.contains("hidden") || !els.searchModal.classList.contains("hidden")) {
      return;
    }

    if (view === "exam") {
      if (window.ExamStudio && typeof window.ExamStudio.handleKey === "function") {
        window.ExamStudio.handleKey(e);
      }
      return;
    }
    if (view === "memorize") {
      if (window.MemorizeStudio && typeof window.MemorizeStudio.handleKey === "function") {
        window.MemorizeStudio.handleKey(e);
      }
      return;
    }
    if (view !== "study") return;

    const q = filteredList[currentIndex];
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(currentIndex - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); goTo(currentIndex + 1); }
    else if (e.key === " " && q) { e.preventDefault(); toggleAnalysis(q); }
    else if (e.key === "g" || e.key === "G") {
      e.preventDefault();
      if (els.sheetDrawer.classList.contains("open")) closeSheet();
      else openSheet();
    } else if ((e.key === "b" || e.key === "B") && q) {
      e.preventDefault();
      toggleBookmark(q);
    } else if (e.key === "Enter" && q && mode !== "review") {
      const rec = state.answers[q.id];
      const graded = rec && rec.correct !== null && rec.correct !== undefined;
      if (!graded && q.category === "multiple_choice") { e.preventDefault(); submitMulti(q); }
    } else if (["1", "2", "3", "4"].includes(e.key) && q && mode !== "review") {
      const opt = q.options && q.options[Number(e.key) - 1];
      const rec = state.answers[q.id];
      const graded = rec && rec.correct !== null && rec.correct !== undefined;
      if (!opt || graded) return;
      e.preventDefault();
      if (q.category === "single_choice") submitSingle(q, opt.key);
      else if (q.category === "multiple_choice") {
        if (draftMulti.has(opt.key)) draftMulti.delete(opt.key);
        else draftMulti.add(opt.key);
        const row = els.questionCard.querySelector(`.opt-row[data-opt="${opt.key}"]`);
        if (row) row.classList.toggle("selected", draftMulti.has(opt.key));
      }
    }
  });

  // Initialize ExamStudio
  if (window.ExamStudio && typeof window.ExamStudio.init === "function") {
    window.ExamStudio.init({
      bank: BANK,
      allQuestions: ALL_QUESTIONS,
      byId: BY_ID,
      container: els.examView,
      getState: () => state,
      saveState,
      normalizeFill,
      openLightbox,
      toast: showToast,
      renderAnalysisInner: renderAnalysisPanel,
      syncWrongIds(ids) {
        for (const id of ids || []) {
          if (!BY_ID.has(id)) continue;
          const prev = state.answers[id] || {};
          state.answers[id] = { ...prev, correct: false, revealed: true };
          recordAttemptMeta(id, false);
        }
        saveState();
        updateGlobalNav();
        if (view === "dashboard") renderDashboard();
      },
      onHistoryChanged() {
        if (view === "dashboard") renderDashboard();
        updateGlobalNav();
      },
    });
  }

  // Initialize MemorizeStudio
  if (window.MemorizeStudio && typeof window.MemorizeStudio.init === "function") {
    window.MemorizeStudio.init({
      bank: BANK,
      allQuestions: ALL_QUESTIONS,
      byId: BY_ID,
      chapters: CHAPTERS,
      container: els.memorizeView,
      getState: () => state,
      saveState,
      renderText,
      esc,
      isInverseQuestion,
      cleanOptionAnalysisText,
      recordAttemptMeta,
      ensureMeta,
      openLightbox,
      updateGlobalNav,
      showDashboard,
      toast: showToast,
    });
  }

  // Boot
  initTheme();
  populateChapterDropdown();
  populateDeckDropdown();
  showDashboard();
})();
