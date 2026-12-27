/* ============================================================================
   《电力系统分析》模拟考试工作室 (Exam Studio)
   Exposes: window.ExamStudio = { init, show, isInSession, handleKey }
   100% offline, zero external dependencies.
   ============================================================================ */
(function (root) {
  "use strict";

  let ctx = null;
  let screen = "lobby"; // lobby | session | report
  let session = null;
  let activeReport = null;
  let timerHandle = null;
  let reportFilter = "all"; // all | wrong
  let customOpen = false;

  const esc = (s) => (root.MathRender ? root.MathRender.esc(s) : String(s ?? ""));
  const renderMath = (s, isFill) => (root.MathRender ? root.MathRender.renderText(s, isFill) : esc(s));

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startTimer() {
    stopTimer();
    timerHandle = setInterval(() => {
      if (!session || session.paused || screen !== "session") return;
      session.elapsedSec += 1;
      session.remainingSec = Math.max(0, session.durationSec - session.elapsedSec);
      const clock = document.getElementById("examClock");
      if (clock) {
        clock.textContent = formatDuration(session.remainingSec);
        clock.classList.toggle("urgent", session.remainingSec <= 300);
      }
      if (session.remainingSec <= 0) {
        stopTimer();
        submitExam(true);
      }
    }, 1000);
  }

  function getHistory() {
    const st = ctx.getState();
    return Array.isArray(st.examHistory) ? st.examHistory : [];
  }

  function saveHistory(list) {
    const st = ctx.getState();
    st.examHistory = list.slice(0, 30);
    ctx.saveState();
  }

  function pickQuestions({ chIds, nSC, nMC, nFB, nBG, preferWeak }) {
    const all = ctx.allQuestions.filter((q) => !chIds || !chIds.length || chIds.includes(q.chapter_id));
    const st = ctx.getState();

    const orderPool = (pool) => {
      if (!preferWeak) return shuffle(pool);
      const wrong = [];
      const unanswered = [];
      const done = [];
      for (const q of pool) {
        const rec = st.answers[q.id];
        if (rec && rec.correct === false) wrong.push(q);
        else if (!rec || rec.correct === null || rec.correct === undefined) unanswered.push(q);
        else done.push(q);
      }
      return [...shuffle(wrong), ...shuffle(unanswered), ...shuffle(done)];
    };

    // Balanced chapter round-robin helper for final mock
    const pickBalanced = (cat, count) => {
      const pool = all.filter((q) => q.category === cat);
      if (count <= 0 || !pool.length) return [];
      const target = Math.min(count, pool.length);
      if (preferWeak) return orderPool(pool).slice(0, target);
      const byCh = new Map();
      for (const q of pool) {
        if (!byCh.has(q.chapter_id)) byCh.set(q.chapter_id, []);
        byCh.get(q.chapter_id).push(q);
      }
      const buckets = Array.from(byCh.values()).map(shuffle);
      const picked = [];
      let round = 0;
      while (picked.length < target) {
        let added = false;
        for (const b of buckets) {
          if (round < b.length && picked.length < target) {
            picked.push(b[round]);
            added = true;
          }
        }
        if (!added) break;
        round++;
      }
      return picked;
    };

    return [
      ...pickBalanced("single_choice", nSC),
      ...pickBalanced("multiple_choice", nMC),
      ...pickBalanced("fill_blank", nFB),
      ...pickBalanced("essay_big", nBG),
    ];
  }

  function startPreset(kind) {
    let title = "";
    let durationMin = 60;
    let items = [];

    if (kind === "ct1") {
      title = "课堂测试（1）全真卷";
      durationMin = 60;
      items = ctx.allQuestions.filter((q) => [q.source, ...(q.also_in || [])].some((x) => x.includes("课堂测试（1）")));
    } else if (kind === "ct2") {
      title = "课堂测试（2）全真卷";
      durationMin = 50;
      items = ctx.allQuestions.filter((q) => [q.source, ...(q.also_in || [])].some((x) => x.includes("课堂测试（2）")));
    } else if (kind === "final") {
      title = "期末全真模拟卷（100 分）";
      durationMin = 90;
      items = pickQuestions({ chIds: null, nSC: 25, nMC: 10, nFB: 5, nBG: 3, preferWeak: false });
    } else if (kind === "quick") {
      title = "薄弱专项快测（15 题）";
      durationMin = 15;
      items = pickQuestions({ chIds: null, nSC: 10, nMC: 4, nFB: 1, nBG: 0, preferWeak: true });
    }

    if (!items.length) {
      ctx.toast("没有找到符合条件的题目");
      return;
    }

    const totalPoints = computeTotalPoints(items, kind === "final");
    beginSession({ title, durationMin, items, totalPoints, isFinal: kind === "final" });
  }

  function computeTotalPoints(items, isFinal) {
    if (isFinal) return 100;
    return items.reduce((acc, q) => acc + scoreForQuestion(q, items, isFinal), 0);
  }

  function scoreForQuestion(q, items, isFinal) {
    if (isFinal) {
      if (q.category === "single_choice") return 2;
      if (q.category === "multiple_choice") return 2;
      if (q.category === "fill_blank") return 2;
      const bgCount = items.filter((x) => x.category === "essay_big").length || 1;
      return Math.round((20 / bgCount) * 10) / 10;
    }
    if (q.category === "essay_big") return 10;
    if (q.category === "multiple_choice") return 2;
    if (q.category === "fill_blank") return 2;
    return 1;
  }

  function beginSession({ title, durationMin, items, isFinal }) {
    const scoreMap = {};
    let totalMax = 0;
    for (const q of items) {
      const sc = scoreForQuestion(q, items, isFinal);
      scoreMap[q.id] = sc;
      totalMax += sc;
    }
    session = {
      id: "EX-" + Date.now(),
      title,
      durationSec: Math.max(60, durationMin * 60),
      remainingSec: Math.max(60, durationMin * 60),
      elapsedSec: 0,
      paused: false,
      ids: items.map((q) => q.id),
      scoreMap,
      totalMax: Math.round(totalMax * 10) / 10,
      answers: {},
      flagged: {},
      index: 0,
      startedAt: new Date().toISOString(),
    };
    screen = "session";
    render();
    startTimer();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function isAnsweredInSession(qid) {
    const a = session.answers[qid];
    if (a == null) return false;
    if (Array.isArray(a)) return a.some((x) => String(x || "").trim() !== "");
    return String(a).trim() !== "";
  }

  function gradeReportItem(q, userAns, selfEssayGrade) {
    if (q.category === "single_choice") {
      const ok = Boolean(userAns) && userAns === q.answer;
      return { answered: Boolean(userAns), correct: ok };
    }
    if (q.category === "multiple_choice") {
      const arr = Array.isArray(userAns) ? userAns.slice().sort() : [];
      const exp = Array.from(new Set(q.answer_list || [])).sort();
      return { answered: arr.length > 0, correct: arr.length > 0 && arr.join("") === exp.join("") };
    }
    if (q.category === "fill_blank") {
      const arr = Array.isArray(userAns) ? userAns : [];
      const answered = arr.some((x) => String(x || "").trim() !== "");
      const ok =
        answered &&
        (q.answer_list || []).every((ans, i) => ctx.normalizeFill(arr[i] || "") === ctx.normalizeFill(ans));
      return { answered, correct: ok };
    }
    // Essay big: self-graded after submit
    if (selfEssayGrade === true) return { answered: true, correct: true, pendingSelf: false };
    if (selfEssayGrade === false) return { answered: true, correct: false, pendingSelf: false };
    return { answered: Boolean(String(userAns || "").trim()), correct: null, pendingSelf: true };
  }

  function buildReport(record) {
    const items = record.ids.map((id) => ctx.byId.get(id)).filter(Boolean);
    let score = 0;
    let maxScore = 0;
    let objCorrect = 0;
    let objTotal = 0;
    let wrongIds = [];
    let pendingEssays = 0;
    const byCh = new Map();

    const rows = items.map((q) => {
      const pts = record.scoreMap[q.id] || 1;
      maxScore += pts;
      const ua = record.answers[q.id];
      const selfG = record.essayGrades ? record.essayGrades[q.id] : undefined;
      const res = gradeReportItem(q, ua, selfG);

      if (q.category !== "essay_big") {
        objTotal++;
        if (res.correct) objCorrect++;
      } else if (res.pendingSelf) {
        pendingEssays++;
      }

      if (res.correct === true) score += pts;
      if (res.correct === false) wrongIds.push(q.id);

      if (!byCh.has(q.chapter_id)) {
        byCh.set(q.chapter_id, {
          id: q.chapter_id,
          title: q.chapter_title,
          total: 0,
          graded: 0,
          correct: 0,
        });
      }
      const chStat = byCh.get(q.chapter_id);
      chStat.total++;
      if (res.correct !== null) {
        chStat.graded++;
        if (res.correct) chStat.correct++;
      }
      return { q, pts, userAns: ua, res };
    });

    const totalGraded = rows.filter((r) => r.res.correct !== null).length;
    const totalCorrect = rows.filter((r) => r.res.correct === true).length;
    const acc = totalGraded > 0 ? Math.round((totalCorrect / totalGraded) * 100) : 0;

    const chStats = Array.from(byCh.values())
      .map((c) => ({ ...c, pct: c.graded > 0 ? Math.round((c.correct / c.graded) * 100) : 0 }))
      .sort((a, b) => a.pct - b.pct);

    return {
      rows,
      score: Math.round(score * 10) / 10,
      maxScore: Math.round(maxScore * 10) / 10,
      objCorrect,
      objTotal,
      wrongIds,
      pendingEssays,
      acc,
      chStats,
    };
  }

  function submitExam(autoTimeout) {
    if (!session) return;
    if (!autoTimeout) {
      const done = session.ids.filter(isAnsweredInSession).length;
      const remain = session.ids.length - done;
      const msg = remain > 0 ? `还有 ${remain} 题未作答，确定现在交卷吗？` : "确定交卷并生成诊断报告吗？";
      if (!confirm(msg)) return;
    }
    stopTimer();
    const record = {
      id: session.id,
      title: session.title,
      date: new Date().toISOString(),
      elapsedSec: session.elapsedSec,
      durationSec: session.durationSec,
      ids: session.ids.slice(),
      scoreMap: { ...session.scoreMap },
      totalMax: session.totalMax,
      answers: JSON.parse(JSON.stringify(session.answers)),
      essayGrades: {},
    };
    const report = buildReport(record);
    record.score = report.score;
    record.acc = report.acc;
    record.wrongCount = report.wrongIds.length;

    const hist = getHistory();
    hist.unshift(record);
    saveHistory(hist);

    activeReport = record;
    session = null;
    screen = "report";
    reportFilter = "all";
    render();
    ctx.onHistoryChanged();
    if (autoTimeout) ctx.toast("考试时间已到，已自动交卷");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderLobby() {
    const chapters = (ctx.bank.meta && ctx.bank.meta.chapters) || [];
    const hist = getHistory();
    const ct1Count = ctx.allQuestions.filter((q) => [q.source, ...(q.also_in || [])].some((x) => x.includes("课堂测试（1）"))).length;
    const ct2Count = ctx.allQuestions.filter((q) => [q.source, ...(q.also_in || [])].some((x) => x.includes("课堂测试（2）"))).length;

    const customHtml = customOpen
      ? `
        <div class="bento-card exam-custom-panel">
          <div class="exam-custom-head">
            <h3>自定义组卷配置</h3>
            <button id="exCloseCustom" class="ghost-btn" type="button">收起</button>
          </div>
          <div class="exam-ch-checks">
            ${chapters
              .map(
                (c) => `
              <label class="ex-check">
                <input type="checkbox" name="exCh" value="${esc(c.id)}" checked>
                <span>第 ${c.num} 章 · ${esc(c.short_title)} (${c.count})</span>
              </label>`
              )
              .join("")}
          </div>
          <div class="exam-num-grid">
            <label>单选题数<input id="exNSC" type="number" min="0" max="100" value="15"></label>
            <label>多选题数<input id="exNMC" type="number" min="0" max="50" value="5"></label>
            <label>填空题数<input id="exNFB" type="number" min="0" max="11" value="2"></label>
            <label>大题题数<input id="exNBG" type="number" min="0" max="10" value="1"></label>
            <label>考试时长(分)<input id="exMin" type="number" min="5" max="180" value="45"></label>
          </div>
          <div class="exam-custom-foot">
            <label class="ex-check inline">
              <input id="exWeak" type="checkbox" checked>
              <span>优先抽取错题与未做题目</span>
            </label>
            <button id="exStartCustom" class="cta-btn primary" type="button">开始自定义模考</button>
          </div>
        </div>`
      : "";

    const histHtml = hist.length
      ? `
        <div class="exam-hist-list">
          ${hist
            .map((h, i) => {
              const dt = new Date(h.date);
              const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
              return `
                <div class="exam-hist-row">
                  <div class="exam-hist-main">
                    <div class="exam-hist-title">${esc(h.title)}</div>
                    <div class="exam-hist-meta">${dateStr} · 共 ${h.ids.length} 题 · 用时 ${formatDuration(h.elapsedSec)}</div>
                  </div>
                  <div class="exam-hist-score">
                    <span class="ex-score-pill">${h.score ?? 0} / ${h.totalMax ?? 0} 分</span>
                    <span class="ex-acc-pill">${h.acc ?? 0}%</span>
                  </div>
                  <div class="exam-hist-actions">
                    <button class="mini-btn" data-view-hist="${i}" type="button">查看诊断</button>
                  </div>
                </div>`;
            })
            .join("")}
        </div>`
      : `<div class="exam-hist-empty">暂无模考记录，选一份试卷开始全真模拟吧。</div>`;

    ctx.container.innerHTML = `
      <div class="exam-header-band">
        <div>
          <span class="hero-eyebrow"><span class="hero-dot"></span>模拟考试工作室</span>
          <h1 class="exam-main-title">考前全真限时模拟</h1>
          <p class="exam-main-desc">交卷前隐藏全部解析，支持倒计时、标记存疑、大题草稿与交卷自评，自动生成九大章节薄弱诊断报告。</p>
        </div>
      </div>

      <div class="exam-preset-grid">
        <button class="bento-card interactive exam-preset-card featured" data-preset="final" type="button">
          <div class="preset-top">
            <span class="topic-tag">推荐 · 均衡抽题</span>
            <span class="preset-time">90 分钟 · 100 分</span>
          </div>
          <h3>期末全真模拟卷</h3>
          <p>覆盖 9 大章节均衡抽题：单选 25 + 多选 10 + 填空 5 + 大题 3</p>
          <span class="preset-cta">立即开考 →</span>
        </button>

        <button class="bento-card interactive exam-preset-card" data-preset="ct1" type="button">
          <div class="preset-top">
            <span class="topic-tag">原卷重现</span>
            <span class="preset-time">60 分钟</span>
          </div>
          <h3>课堂测试（1）全真卷</h3>
          <p>完整收录 ${ct1Count} 道客观原题，适合第 1–5 章阶段检测</p>
          <span class="preset-cta">开始测试 →</span>
        </button>

        <button class="bento-card interactive exam-preset-card" data-preset="ct2" type="button">
          <div class="preset-top">
            <span class="topic-tag">原卷重现</span>
            <span class="preset-time">50 分钟</span>
          </div>
          <h3>课堂测试（2）全真卷</h3>
          <p>完整收录 ${ct2Count} 道原题（含 SC-199 勘误题），强化后半程考点</p>
          <span class="preset-cta">开始测试 →</span>
        </button>

        <button class="bento-card interactive exam-preset-card" data-preset="quick" type="button">
          <div class="preset-top">
            <span class="topic-tag">碎片强化</span>
            <span class="preset-time">15 分钟</span>
          </div>
          <h3>薄弱专项快测</h3>
          <p>优先抽取错题与未做题（单选 10 + 多选 4 + 填空 1），快速查漏</p>
          <span class="preset-cta">开始快测 →</span>
        </button>
      </div>

      <div class="exam-toolbar-row">
        <button id="exToggleCustom" class="cta-btn" type="button">
          ${customOpen ? "收起自定义组卷" : "⚙ 自定义章节与题量组卷"}
        </button>
      </div>
      ${customHtml}

      <section class="bento-card exam-hist-card">
        <div class="insights-head">
          <h2 class="matrix-title">历史模考记录</h2>
          ${hist.length ? `<button id="exClearHist" class="ghost-btn" type="button">清空记录</button>` : ""}
        </div>
        ${histHtml}
      </section>
    `;

    ctx.container.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => startPreset(btn.getAttribute("data-preset")));
    });
    const tog = document.getElementById("exToggleCustom");
    if (tog) tog.addEventListener("click", () => { customOpen = !customOpen; renderLobby(); });
    const cc = document.getElementById("exCloseCustom");
    if (cc) cc.addEventListener("click", () => { customOpen = false; renderLobby(); });
    const sc = document.getElementById("exStartCustom");
    if (sc) {
      sc.addEventListener("click", () => {
        const chIds = Array.from(ctx.container.querySelectorAll('input[name="exCh"]:checked')).map((el) => el.value);
        if (!chIds.length) { ctx.toast("请至少勾选一个章节"); return; }
        const nSC = Math.max(0, Number(document.getElementById("exNSC").value) || 0);
        const nMC = Math.max(0, Number(document.getElementById("exNMC").value) || 0);
        const nFB = Math.max(0, Number(document.getElementById("exNFB").value) || 0);
        const nBG = Math.max(0, Number(document.getElementById("exNBG").value) || 0);
        const dur = Math.max(5, Number(document.getElementById("exMin").value) || 30);
        const preferWeak = document.getElementById("exWeak").checked;
        const items = pickQuestions({ chIds, nSC, nMC, nFB, nBG, preferWeak });
        if (!items.length) { ctx.toast("所选条件下无可用题目"); return; }
        beginSession({ title: `自定义模考（${items.length} 题）`, durationMin: dur, items, isFinal: false });
      });
    }
    const chBtn = document.getElementById("exClearHist");
    if (chBtn) {
      chBtn.addEventListener("click", () => {
        if (!confirm("确定清空全部历史模考记录吗？")) return;
        saveHistory([]);
        ctx.onHistoryChanged();
        renderLobby();
      });
    }
    ctx.container.querySelectorAll("[data-view-hist]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = hist[Number(btn.getAttribute("data-view-hist"))];
        if (rec) {
          activeReport = rec;
          screen = "report";
          reportFilter = "all";
          render();
          window.scrollTo({ top: 0, behavior: "instant" });
        }
      });
    });
  }

  function renderSession() {
    const q = ctx.byId.get(session.ids[session.index]);
    const done = session.ids.filter(isAnsweredInSession).length;
    const flagged = Boolean(session.flagged[q.id]);
    const ua = session.answers[q.id];
    const pts = session.scoreMap[q.id] || 1;

    let bodyHtml = "";
    if (q.category === "single_choice" || q.category === "multiple_choice") {
      const chosen = new Set(Array.isArray(ua) ? ua : ua ? [ua] : []);
      bodyHtml = `<div class="opt-list">
        ${(q.options || [])
          .map((o) => {
            const imgs = (o.images || [])
              .map((im) => `<img class="opt-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 选项 ${esc(o.key)}" alt="选项图">`)
              .join("");
            return `
              <div class="opt-row${chosen.has(o.key) ? " selected" : ""}" data-ex-opt="${esc(o.key)}" role="button" tabindex="0">
                <span class="opt-key">${esc(o.key)}</span>
                <div class="opt-body">
                  ${o.text ? `<span>${renderMath(o.text)}</span>` : ""}
                  ${imgs}
                </div>
              </div>`;
          })
          .join("")}
      </div>`;
    } else if (q.category === "fill_blank") {
      const n = (q.answer_list || []).length;
      const arr = Array.isArray(ua) ? ua : [];
      bodyHtml = `<div class="blank-inputs">
        ${Array.from({ length: n }, (_, i) => `
          <div class="blank-field">
            <label for="exBlank_${i}">填空 ${i + 1}</label>
            <input id="exBlank_${i}" class="blank-input" data-ex-blank="${i}" type="text" value="${esc(arr[i] || "")}" placeholder="输入答案…">
          </div>`).join("")}
      </div>`;
    } else {
      bodyHtml = `<div class="exam-essay-draft">
        <label for="exEssay">答题思路 / 关键结果草稿（交卷后对照参考答案自评得分）</label>
        <textarea id="exEssay" rows="5" placeholder="在此记录你的解题思路、关键公式与最终数值…">${esc(ua || "")}</textarea>
      </div>`;
    }

    const stemImgs = (q.stem_images || [])
      .map((im, i) => `<img class="paper-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 题图 ${i + 1}" alt="题图">`)
      .join("");

    const sheetCells = session.ids
      .map((id, i) => {
        const cls = ["sheet-cell"];
        if (isAnsweredInSession(id)) cls.push("ex-done");
        if (session.flagged[id]) cls.push("bookmarked");
        if (i === session.index) cls.push("current");
        return `<button class="${cls.join(" ")}" data-ex-go="${i}" type="button">${i + 1}</button>`;
      })
      .join("");

    ctx.container.innerHTML = `
      <div class="exam-session-bar">
        <div class="ex-bar-left">
          <span class="ex-session-title">${esc(session.title)}</span>
          <span class="ex-prog">已答 ${done} / ${session.ids.length}</span>
        </div>
        <div class="ex-bar-right">
          <span id="examClock" class="exam-clock${session.remainingSec <= 300 ? " urgent" : ""}">${formatDuration(session.remainingSec)}</span>
          <button id="exPause" class="chip-btn" type="button">${session.paused ? "继续" : "暂停"}</button>
          <button id="exSubmit" class="cta-btn primary compact" type="button">交卷</button>
          <button id="exQuit" class="chip-btn" type="button">退出</button>
        </div>
      </div>

      <div class="exam-layout">
        <article class="q-card exam-q-card">
          <div class="q-meta">
            <div class="meta-left">
              <span class="q-id">第 ${session.index + 1} 题</span>
              <span class="q-type-tag">${esc(q.category_label)} · ${pts} 分</span>
              <span class="q-source">${esc(q.chapter_title || "")}</span>
            </div>
            <div class="meta-actions">
              <button id="exFlag" class="mini-btn${flagged ? " active" : ""}" type="button">
                ${flagged ? "★ 已标存疑" : "☆ 标记存疑"}
              </button>
            </div>
          </div>
          ${q.stem ? `<div class="q-stem">${renderMath(q.stem, q.category === "fill_blank")}</div>` : ""}
          ${stemImgs ? `<div class="img-group">${stemImgs}</div>` : ""}
          ${bodyHtml}
          <div class="pager">
            <button id="exPrev" class="nav-btn" type="button" ${session.index <= 0 ? "disabled" : ""}>← 上一题</button>
            <span class="pager-counter">${session.index + 1} / ${session.ids.length}</span>
            <button id="exNext" class="nav-btn primary" type="button" ${session.index >= session.ids.length - 1 ? "disabled" : ""}>下一题 →</button>
          </div>
        </article>

        <aside class="bento-card exam-side-sheet">
          <div class="insights-head">
            <span class="card-kicker">答题卡</span>
            <span class="drawer-sub">${done}/${session.ids.length}</span>
          </div>
          <div class="answer-sheet">${sheetCells}</div>
          <div class="ex-sheet-legend">
            <span><i class="ex-dot done"></i>已作答</span>
            <span><i class="ex-dot flag"></i>存疑</span>
            <span><i class="ex-dot"></i>未作答</span>
          </div>
        </aside>
      </div>
    `;

    // Wire events
    ctx.container.querySelectorAll(".zoomable").forEach((img) => {
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.openLightbox(img.getAttribute("src"), img.getAttribute("data-cap") || "");
      });
    });

    ctx.container.querySelectorAll("[data-ex-opt]").forEach((row) => {
      row.addEventListener("click", () => {
        const key = row.getAttribute("data-ex-opt");
        if (q.category === "single_choice") {
          session.answers[q.id] = key;
          renderSession();
        } else {
          const set = new Set(Array.isArray(session.answers[q.id]) ? session.answers[q.id] : []);
          if (set.has(key)) set.delete(key);
          else set.add(key);
          session.answers[q.id] = Array.from(set).sort();
          row.classList.toggle("selected", set.has(key));
        }
      });
    });

    ctx.container.querySelectorAll("[data-ex-blank]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.getAttribute("data-ex-blank"));
        const arr = Array.isArray(session.answers[q.id]) ? session.answers[q.id].slice() : [];
        arr[idx] = inp.value;
        session.answers[q.id] = arr;
      });
    });

    const essay = document.getElementById("exEssay");
    if (essay) {
      essay.addEventListener("input", () => { session.answers[q.id] = essay.value; });
    }

    document.getElementById("exFlag").addEventListener("click", () => {
      if (session.flagged[q.id]) delete session.flagged[q.id];
      else session.flagged[q.id] = true;
      renderSession();
    });
    document.getElementById("exPrev").addEventListener("click", () => { if (session.index > 0) { session.index--; renderSession(); } });
    document.getElementById("exNext").addEventListener("click", () => { if (session.index < session.ids.length - 1) { session.index++; renderSession(); } });
    document.getElementById("exPause").addEventListener("click", () => { session.paused = !session.paused; renderSession(); });
    document.getElementById("exSubmit").addEventListener("click", () => submitExam(false));
    document.getElementById("exQuit").addEventListener("click", () => {
      if (!confirm("退出将丢失本次未交卷作答，确定退出吗？")) return;
      stopTimer();
      session = null;
      screen = "lobby";
      render();
    });
    ctx.container.querySelectorAll("[data-ex-go]").forEach((b) => {
      b.addEventListener("click", () => {
        session.index = Number(b.getAttribute("data-ex-go"));
        renderSession();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  function renderReport() {
    if (!activeReport) { screen = "lobby"; renderLobby(); return; }
    const rep = buildReport(activeReport);
    // Keep saved summary fresh if user self-graded essays
    activeReport.score = rep.score;
    activeReport.acc = rep.acc;
    activeReport.wrongCount = rep.wrongIds.length;

    const rowsToShow = reportFilter === "wrong"
      ? rep.rows.filter((r) => r.res.correct === false || r.res.pendingSelf)
      : rep.rows;

    const chBars = rep.chStats
      .map((c) => {
        const cls = c.graded === 0 ? "na" : c.pct < 60 ? "low" : c.pct < 80 ? "mid" : "ok";
        return `
          <div class="diag-bar-row">
            <span class="diag-bar-name">${esc(c.title)}</span>
            <div class="diag-track"><div class="diag-fill ${cls}" style="width:${c.graded ? c.pct : 0}%"></div></div>
            <span class="diag-bar-val">${c.graded ? `${c.pct}% (${c.correct}/${c.graded})` : "待评"}</span>
          </div>`;
      })
      .join("");

    const reviewCards = rowsToShow
      .map((r, i) => {
        const { q, pts, userAns, res } = r;
        let badge = `<span class="verdict-badge err">未答 / 错误</span>`;
        if (res.correct === true) badge = `<span class="verdict-badge ok">正确 (+${pts} 分)</span>`;
        else if (res.pendingSelf) badge = `<span class="verdict-badge warn">大题待自评（${pts} 分）</span>`;
        else if (res.answered) badge = `<span class="verdict-badge err">有误 (0/${pts} 分)</span>`;

        const uaStr = Array.isArray(userAns) ? userAns.join(" / ") : userAns || "（未作答）";
        const selfBtns = q.category === "essay_big"
          ? `<div class="action-bar" style="margin-top:10px;margin-bottom:0">
               <button class="btn ok-btn${res.correct === true ? " active" : ""}" data-self-ok="${esc(q.id)}" type="button">自评：已掌握 (+${pts})</button>
               <button class="btn err-btn${res.correct === false ? " active" : ""}" data-self-err="${esc(q.id)}" type="button">自评：未掌握 (0)</button>
             </div>`
          : "";

        return `
          <div class="bento-card exam-review-item">
            <div class="q-meta">
              <div class="meta-left">
                <span class="q-id">${esc(q.id)}</span>
                <span class="q-type-tag">${esc(q.category_label)} · ${pts} 分</span>
                <span class="q-source">${esc(q.chapter_title)}</span>
              </div>
              ${badge}
            </div>
            <div class="q-stem" style="font-size:15.5px;margin-bottom:12px">${renderMath(q.stem, q.category === "fill_blank")}</div>
            <div class="ex-ans-compare">
              <span><strong>我的作答：</strong>${esc(uaStr)}</span>
              <span><strong>参考答案：</strong>${renderMath(q.answer_missing ? "原课件未配置" : (q.answer_list || []).length && q.category === "fill_blank" ? q.answer_list.join(" / ") : q.answer)}</span>
            </div>
            ${selfBtns}
            ${ctx.renderAnalysisInner(q)}
          </div>`;
      })
      .join("");

    ctx.container.innerHTML = `
      <div class="bento-card exam-report-hero">
        <div>
          <span class="hero-eyebrow"><span class="hero-dot"></span>模考诊断报告</span>
          <h1 class="exam-main-title">${esc(activeReport.title)}</h1>
          <p class="exam-main-desc">用时 ${formatDuration(activeReport.elapsedSec)} · 客观题 ${rep.objCorrect}/${rep.objTotal} 题正确${rep.pendingEssays ? ` · 还有 ${rep.pendingEssays} 道大题待下方自评` : ""}</p>
          <div class="hero-actions">
            <button id="exSyncWrong" class="cta-btn primary" type="button">同步 ${rep.wrongIds.length} 道错题到错题本</button>
            <button id="exBackLobby" class="cta-btn" type="button">返回模考大厅</button>
          </div>
        </div>
        <div class="exam-score-big">
          <div class="score-num">${rep.score}<span> / ${rep.maxScore}</span></div>
          <div class="score-sub">综合正确率 ${rep.acc}%</div>
        </div>
      </div>

      <section class="bento-card" style="margin-top:16px">
        <div class="insights-head" style="margin-bottom:12px">
          <h2 class="matrix-title">各章节正确率薄弱诊断（从弱到强）</h2>
        </div>
        <div class="diag-bars">${chBars}</div>
      </section>

      <div class="exam-toolbar-row" style="margin-top:18px">
        <div class="filter-group">
          <button id="exRepAll" class="chip-btn${reportFilter === "all" ? " active" : ""}" type="button">全部复盘 (${rep.rows.length})</button>
          <button id="exRepWrong" class="chip-btn${reportFilter === "wrong" ? " active" : ""}" type="button">错题与待自评 (${rep.rows.filter((r) => r.res.correct === false || r.res.pendingSelf).length})</button>
        </div>
      </div>

      <div class="exam-review-list">${reviewCards || '<div class="bento-card empty-state"><h3>太棒了！</h3><p>筛选范围内没有错题。</p></div>'}</div>
    `;

    document.getElementById("exBackLobby").addEventListener("click", () => { screen = "lobby"; render(); window.scrollTo({ top: 0, behavior: "instant" }); });
    document.getElementById("exRepAll").addEventListener("click", () => { reportFilter = "all"; renderReport(); });
    document.getElementById("exRepWrong").addEventListener("click", () => { reportFilter = "wrong"; renderReport(); });
    document.getElementById("exSyncWrong").addEventListener("click", () => {
      if (!rep.wrongIds.length) { ctx.toast("本次模考无错题需要同步"); return; }
      ctx.syncWrongIds(rep.wrongIds);
      ctx.toast(`已将 ${rep.wrongIds.length} 道错题同步至错题本`);
    });
    ctx.container.querySelectorAll("[data-self-ok]").forEach((b) => {
      b.addEventListener("click", () => {
        activeReport.essayGrades = activeReport.essayGrades || {};
        activeReport.essayGrades[b.getAttribute("data-self-ok")] = true;
        saveReportUpdate();
        renderReport();
      });
    });
    ctx.container.querySelectorAll("[data-self-err]").forEach((b) => {
      b.addEventListener("click", () => {
        activeReport.essayGrades = activeReport.essayGrades || {};
        activeReport.essayGrades[b.getAttribute("data-self-err")] = false;
        saveReportUpdate();
        renderReport();
      });
    });
    ctx.container.querySelectorAll(".zoomable").forEach((img) => {
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.openLightbox(img.getAttribute("src"), img.getAttribute("data-cap") || "");
      });
    });
  }

  function saveReportUpdate() {
    const hist = getHistory();
    const idx = hist.findIndex((h) => h.id === activeReport.id);
    const rep = buildReport(activeReport);
    activeReport.score = rep.score;
    activeReport.acc = rep.acc;
    activeReport.wrongCount = rep.wrongIds.length;
    if (idx >= 0) hist[idx] = activeReport;
    saveHistory(hist);
    ctx.onHistoryChanged();
  }

  function render() {
    if (!ctx) return;
    if (screen === "session" && session) renderSession();
    else if (screen === "report" && activeReport) renderReport();
    else renderLobby();
  }

  function handleKey(e) {
    if (screen !== "session" || !session) return false;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
    const q = ctx.byId.get(session.ids[session.index]);
    if (e.key === "ArrowLeft" && session.index > 0) {
      e.preventDefault(); session.index--; renderSession(); return true;
    }
    if (e.key === "ArrowRight" && session.index < session.ids.length - 1) {
      e.preventDefault(); session.index++; renderSession(); return true;
    }
    if (["1", "2", "3", "4"].includes(e.key) && q && (q.category === "single_choice" || q.category === "multiple_choice")) {
      const opt = q.options && q.options[Number(e.key) - 1];
      if (!opt) return false;
      e.preventDefault();
      if (q.category === "single_choice") session.answers[q.id] = opt.key;
      else {
        const set = new Set(Array.isArray(session.answers[q.id]) ? session.answers[q.id] : []);
        if (set.has(opt.key)) set.delete(opt.key);
        else set.add(opt.key);
        session.answers[q.id] = Array.from(set).sort();
      }
      renderSession();
      return true;
    }
    return false;
  }

  root.ExamStudio = {
    init(context) { ctx = context; },
    show() { render(); },
    isInSession() { return screen === "session" && Boolean(session); },
    handleKey,
  };
})(typeof window !== "undefined" ? window : globalThis);
