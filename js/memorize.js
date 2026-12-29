(() => {
  "use strict";

  const BATCH_SIZE = 20;
  const DISP_KEYS = ["A", "B", "C", "D", "E", "F"];
  const DAY_MS = 86400000;
  const NEG_PATTERN = /不正确|错误的是|错误的说法|不属于|不是|不会|无关|不包括|不可能|不能/g;
  const REF_OPTION_PATTERN = /以上|上述|均正确|均错误|都对|都错|全选|都不|[A-D][、和与或及][A-D]|前[两三]项|后[两三]项/;

  let ctx = null;
  let roundQueue = [];
  let roundBaseIds = [];
  let clearedSet = new Set();
  let requeuedSet = new Set();
  let firstTryPass = 0;
  let attemptedSet = new Set();
  let historyStack = []; // [{ qid, dispOrder }]
  let currentId = null;
  let currentDispOrder = null; // array of origKeys in displayed order
  let currentRevealed = false;
  let detailsOpen = false;
  let roundComplete = false;
  let activePoolIds = [];
  let initialized = false;

  function ensureMemState() {
    const st = ctx.getState();
    if (!st.memorize || typeof st.memorize !== "object") {
      st.memorize = {};
    }
    const m = st.memorize;
    if (!m.levels || typeof m.levels !== "object") m.levels = {};
    if (!["mask", "answer_only", "full"].includes(m.submode)) m.submode = "mask";
    if (typeof m.blind !== "boolean") m.blind = false;
    if (typeof m.shuffleOptions !== "boolean") m.shuffleOptions = true;
    if (!["choices", "unmastered", "ct", "inverse", "all_obj"].includes(m.scope)) m.scope = "choices";
    if (typeof m.chapter !== "string") m.chapter = "all";
    if (typeof m.roundIdx !== "number" || m.roundIdx < 0) m.roundIdx = 0;
    return m;
  }

  function isInverse(q) {
    if (!q) return false;
    if (ctx.isInverseQuestion && ctx.isInverseQuestion(q)) return true;
    const stem = String(q.stem || "");
    NEG_PATTERN.lastIndex = 0;
    return NEG_PATTERN.test(stem);
  }

  function highlightNegatives(renderedHtml, flag) {
    if (!flag) return renderedHtml;
    // Highlight only outside HTML tags
    return String(renderedHtml).replace(
      /(<[^>]+>)|([^<]+)/g,
      (_, tag, text) => {
        if (tag) return tag;
        return text.replace(NEG_PATTERN, (m) => `<mark class="neg-mark">${m}</mark>`);
      }
    );
  }

  function canShuffleOptions(q) {
    const opts = q.options || [];
    if (opts.length < 2) return false;
    if (q.category !== "single_choice" && q.category !== "multiple_choice") return false;
    // Never shuffle when any option text references other letters/positions
    for (const o of opts) {
      if (REF_OPTION_PATTERN.test(String(o.text || ""))) return false;
    }
    return true;
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildPool(mem) {
    return ctx.allQuestions.filter((q) => {
      if (mem.scope === "choices" || mem.scope === "unmastered" || mem.scope === "ct" || mem.scope === "inverse") {
        if (q.category !== "single_choice" && q.category !== "multiple_choice") return false;
      } else if (mem.scope === "all_obj") {
        if (q.category === "essay_big") return false;
      }
      if (mem.scope === "unmastered" && mem.levels[q.id] === "known") return false;
      if (mem.scope === "ct" && !(q.source_groups || []).includes("课堂测试")) return false;
      if (mem.scope === "inverse" && !isInverse(q)) return false;
      if (mem.chapter !== "all" && q.chapter_id !== mem.chapter) return false;
      return true;
    });
  }

  function countScopeKnown(pool, mem) {
    let known = 0;
    let fuzzy = 0;
    let forgot = 0;
    for (const q of pool) {
      const lv = mem.levels[q.id];
      if (lv === "known") known++;
      else if (lv === "fuzzy") fuzzy++;
      else if (lv === "forgot") forgot++;
    }
    return { known, fuzzy, forgot };
  }

  function totalRoundsFor(poolLen) {
    return Math.max(1, Math.ceil(poolLen / BATCH_SIZE));
  }

  function loadRound(customIds = null) {
    const mem = ensureMemState();
    const pool = buildPool(mem);
    activePoolIds = pool.map((q) => q.id);

    if (customIds && customIds.length) {
      roundBaseIds = customIds.slice();
    } else {
      const maxRounds = totalRoundsFor(pool.length);
      if (mem.roundIdx >= maxRounds) mem.roundIdx = 0;
      const start = mem.roundIdx * BATCH_SIZE;
      roundBaseIds = activePoolIds.slice(start, start + BATCH_SIZE);
    }

    roundQueue = roundBaseIds.slice();
    clearedSet = new Set();
    requeuedSet = new Set();
    attemptedSet = new Set();
    firstTryPass = 0;
    historyStack = [];
    roundComplete = false;
    detailsOpen = false;
    pickNextCard(false);
    ctx.saveState();
  }

  function prepareDispOrder(q, mem) {
    const opts = q.options || [];
    if (!opts.length) return [];
    const origKeys = opts.map((o) => o.key);
    if (mem.shuffleOptions && canShuffleOptions(q)) {
      return shuffleArray(origKeys);
    }
    return origKeys;
  }

  function getDisplayOptions(q, dispOrder) {
    const rightSet = new Set(q.answer_list || []);
    const byKey = new Map((q.options || []).map((o) => [o.key, o]));
    const keys =
      dispOrder && dispOrder.length === (q.options || []).length
        ? dispOrder
        : (q.options || []).map((o) => o.key);
    return keys.map((origKey, idx) => {
      const o = byKey.get(origKey) || { key: origKey, text: "", images: [] };
      return {
        origKey,
        dispKey: DISP_KEYS[idx] || origKey,
        text: o.text || "",
        images: o.images || [],
        isRight: rightSet.has(origKey),
      };
    });
  }

  function pickNextCard(pushHistory = false) {
    const mem = ensureMemState();
    if (pushHistory && currentId) {
      historyStack.push({ qid: currentId, dispOrder: currentDispOrder });
    }
    if (!roundQueue.length) {
      currentId = null;
      currentDispOrder = null;
      roundComplete = roundBaseIds.length > 0;
      return;
    }
    roundComplete = false;
    currentId = roundQueue.shift();
    const q = ctx.byId.get(currentId);
    currentDispOrder = q ? prepareDispOrder(q, mem) : [];
    currentRevealed = mem.submode !== "mask";
    detailsOpen = false;
  }

  function stepBack() {
    if (!historyStack.length) {
      ctx.toast("已经是本关第一张");
      return;
    }
    const mem = ensureMemState();
    if (currentId) {
      roundQueue.unshift(currentId);
    }
    const prev = historyStack.pop();
    currentId = prev.qid;
    currentDispOrder = prev.dispOrder;
    roundComplete = false;
    currentRevealed = mem.submode !== "mask";
    detailsOpen = false;
    render();
  }

  function revealAnswer() {
    if (currentRevealed) return;
    currentRevealed = true;
    render();
  }

  function rateCurrent(level) {
    if (!currentId) return;
    const q = ctx.byId.get(currentId);
    if (!q) return;
    const mem = ensureMemState();
    const st = ctx.getState();
    const qid = q.id;
    const isFirstTry = !attemptedSet.has(qid);
    attemptedSet.add(qid);

    mem.levels[qid] = level;

    if (level === "forgot") {
      st.answers[qid] = { ...(st.answers[qid] || {}), correct: false, revealed: true };
      ctx.recordAttemptMeta(qid, false);
      requeuedSet.add(qid);
      const insertAt = Math.min(3, roundQueue.length);
      roundQueue.splice(insertAt, 0, qid);
      ctx.toast(insertAt > 0 ? `已安排 ${insertAt + 1} 张后回炉` : "已加入回炉，马上再考");
    } else if (level === "fuzzy") {
      const m = ctx.ensureMeta(qid);
      m.lastAt = Date.now();
      m.nextReviewAt = Date.now() + DAY_MS;
      requeuedSet.add(qid);
      roundQueue.push(qid);
      ctx.toast("已排到本关末尾再背");
    } else if (level === "known") {
      st.answers[qid] = { ...(st.answers[qid] || {}), correct: true, revealed: true };
      ctx.recordAttemptMeta(qid, true);
      clearedSet.add(qid);
      if (isFirstTry && !requeuedSet.has(qid)) firstTryPass++;
    }

    ctx.saveState();
    ctx.updateGlobalNav();
    pickNextCard(true);
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function getRemappedAnswerText(dispOpts) {
    return dispOpts
      .filter((o) => o.isRight)
      .map((o) => o.dispKey)
      .join("");
  }

  function renderOptionAnalysisHtml(q, dispOpts, inverse) {
    const ana = q.analysis || {};
    const oa = ana.option_analysis;
    if ((q.category === "single_choice" || q.category === "multiple_choice") && oa) {
      const items = dispOpts
        .map((o) => {
          const rawTxt = oa[o.origKey];
          if (!rawTxt) return "";
          const { badge, text } = ctx.cleanOptionAnalysisText(rawTxt, o.isRight, inverse);
          return `
            <div class="opt-analysis-item ${o.isRight ? "is-right" : "is-wrong"}">
              <span class="oa-badge">${ctx.esc(o.dispKey)}</span>
              <div><span class="oa-verdict">${ctx.esc(badge)}</span>${ctx.renderText(text)}</div>
            </div>`;
        })
        .join("");
      if (items) {
        return `<div><div class="sub-block-title">逐项解析</div><div class="opt-analysis-list">${items}</div></div>`;
      }
    }
    if (q.category === "fill_blank" && (ana.blank_analysis || []).length) {
      const items = ana.blank_analysis
        .map(
          (txt, idx) => `
          <div class="opt-analysis-item is-right">
            <span class="oa-badge">${idx + 1}</span>
            <div>${ctx.renderText(txt)}</div>
          </div>`
        )
        .join("");
      return `<div><div class="sub-block-title">分空解析</div><div class="opt-analysis-list">${items}</div></div>`;
    }
    return "";
  }

  function renderDetailsExtras(q, dispOpts, inverse) {
    const parts = [];
    const oaHtml = renderOptionAnalysisHtml(q, dispOpts, inverse);
    if (oaHtml) parts.push(oaHtml);
    if (Array.isArray(q.analysis && q.analysis.pitfalls) && q.analysis.pitfalls.length) {
      parts.push(`
        <div class="pitfalls-box">
          <div class="pitfalls-title">考场易错点</div>
          <ul class="pitfalls-list">${q.analysis.pitfalls.map((p) => `<li>${ctx.renderText(p)}</li>`).join("")}</ul>
        </div>`);
    }
    if (q.explanation) {
      parts.push(`<div><div class="sub-block-title">原课件备注</div><div class="orig-exp-box">${ctx.renderText(q.explanation)}</div></div>`);
    }
    if (q.explanation_images && q.explanation_images.length) {
      parts.push(
        `<div><div class="sub-block-title">原课件解析图</div><div class="img-group">${q.explanation_images
          .map((im, i) => `<img class="paper-img zoomable" src="${ctx.esc(im)}" data-cap="${ctx.esc(q.id)} 原课件解析图 ${i + 1}" alt="解析图">`)
          .join("")}</div></div>`
      );
    }
    return parts.join("");
  }

  function renderToolbar(mem, pool) {
    const esc = ctx.esc;
    const totalRounds = totalRoundsFor(pool.length);
    const scopeKnown = countScopeKnown(pool, mem);
    const roundTotal = roundBaseIds.length;
    const roundDone = clearedSet.size;
    const roundPct = roundTotal ? Math.round((roundDone / roundTotal) * 100) : 0;
    const pendingRequeue = roundQueue.filter((id) => requeuedSet.has(id)).length;

    const roundOptions = Array.from({ length: totalRounds }, (_, i) => {
      const start = i * BATCH_SIZE + 1;
      const end = Math.min(pool.length, (i + 1) * BATCH_SIZE);
      return `<option value="${i}"${mem.roundIdx === i ? " selected" : ""}>第 ${i + 1}/${totalRounds} 关 (${start}-${end})</option>`;
    }).join("");

    const chOptions =
      `<option value="all"${mem.chapter === "all" ? " selected" : ""}>全部章节</option>` +
      ctx.chapters
        .map(
          (c) =>
            `<option value="${esc(c.id)}"${mem.chapter === c.id ? " selected" : ""}>第${c.num}章 · ${esc(c.short_title)}</option>`
        )
        .join("");

    return `
      <div class="mem-toolbar">
        <div class="mem-scope-row">
          <div class="mem-submode-tabs" role="tablist" aria-label="背题方式">
            <button class="mem-sub-tab${mem.submode === "mask" ? " active" : ""}" data-mem-sub="mask" type="button">遮罩自测</button>
            <button class="mem-sub-tab${mem.submode === "answer_only" ? " active" : ""}" data-mem-sub="answer_only" type="button">只看正确项</button>
            <button class="mem-sub-tab${mem.submode === "full" ? " active" : ""}" data-mem-sub="full" type="button">完整精读</button>
          </div>
          <div class="mem-toggles">
            <button class="chip-btn${mem.shuffleOptions ? " active" : ""}" id="btnMemShuffleOpt" type="button" title="打乱选项顺序防止只背字母">
              打乱选项
            </button>
            ${mem.submode === "mask"
              ? `<button class="chip-btn${mem.blind ? " active" : ""}" id="btnMemBlind" type="button" title="隐藏选项，逼自己直接回忆答案">盲背</button>`
              : ""}
          </div>
        </div>
        <div class="mem-filter-row">
          <select id="memScopeSelect" class="mini-select" aria-label="背题范围">
            <option value="choices"${mem.scope === "choices" ? " selected" : ""}>全部选择题 (282)</option>
            <option value="unmastered"${mem.scope === "unmastered" ? " selected" : ""}>仅未牢记</option>
            <option value="ct"${mem.scope === "ct" ? " selected" : ""}>课堂测试专背 (156)</option>
            <option value="inverse"${mem.scope === "inverse" ? " selected" : ""}>反选题专攻</option>
            <option value="all_obj"${mem.scope === "all_obj" ? " selected" : ""}>选择 + 填空 (293)</option>
          </select>
          <select id="memChapterSelect" class="mini-select" aria-label="按章节背题">${chOptions}</select>
          <select id="memRoundSelect" class="mini-select" aria-label="选择闯关分组">${pool.length ? roundOptions : '<option value="0">暂无题目</option>'}</select>
        </div>
        <div class="mem-round-bar">
          <div class="mem-round-meta">
            <span>本关进度 <strong>${roundDone} / ${roundTotal}</strong></span>
            ${pendingRequeue > 0 ? `<span class="mem-requeue-pill">待回炉 ${pendingRequeue}</span>` : ""}
            <span class="mem-scope-stat">范围已牢记 ${scopeKnown.known}/${pool.length}</span>
          </div>
          <div class="bar-track"><div class="bar-fill sc" style="width:${roundPct}%"></div></div>
        </div>
      </div>`;
  }

  function renderCard(q, mem) {
    const esc = ctx.esc;
    const st = ctx.getState();
    const bookmarked = Boolean(st.bookmarks[q.id]);
    const inverse = isInverse(q);
    const dispOpts = getDisplayOptions(q, currentDispOrder);
    const wasShuffled =
      mem.shuffleOptions &&
      canShuffleOptions(q) &&
      dispOpts.some((o, i) => o.origKey !== (q.options[i] && q.options[i].key));
    const remappedAns =
      q.category === "single_choice" || q.category === "multiple_choice"
        ? getRemappedAnswerText(dispOpts)
        : q.category === "fill_blank"
          ? (q.answer_list || []).map((a, i) => `${i + 1}. ${a}`).join(" / ")
          : q.answer || "";

    const levelTag =
      mem.levels[q.id] === "known"
        ? `<span class="mem-lvl-tag known">已牢记</span>`
        : mem.levels[q.id] === "fuzzy"
          ? `<span class="mem-lvl-tag fuzzy">模糊</span>`
          : mem.levels[q.id] === "forgot"
            ? `<span class="mem-lvl-tag forgot">需回炉</span>`
            : "";

    const slideBtn = q.slide_image
      ? `<button id="btnMemSlide" class="mini-btn" type="button" title="查看原课件页">原课件</button>`
      : "";

    const prevBtn = `<button id="btnMemPrev" class="mini-btn" type="button"${historyStack.length ? "" : " disabled"} title="上一张 (←)">上一张</button>`;

    const stemHtml = highlightNegatives(ctx.renderText(q.stem || "", q.category === "fill_blank"), inverse);

    let stemImgsHtml = "";
    if (!(q.stem || "").trim() && q.slide_image) {
      stemImgsHtml = `<div class="img-group"><img class="paper-img zoomable" src="${esc(q.slide_image)}" data-cap="${esc(q.id)}" alt="题目原图"></div>`;
    } else if (q.stem_images && q.stem_images.length) {
      stemImgsHtml = `<div class="img-group">${q.stem_images
        .map((im, i) => `<img class="paper-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 题图 ${i + 1}" alt="题图">`)
        .join("")}</div>`;
    }

    let bodyHtml = "";
    const isChoice = q.category === "single_choice" || q.category === "multiple_choice";

    if (mem.submode === "mask" && !currentRevealed) {
      if (mem.blind) {
        bodyHtml = `
          <button id="btnMemBlindReveal" class="mem-blind-box" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
            <strong>先在脑中说出答案</strong>
            <span>盲背已开启 · 点击此处或按 Space 揭晓选项与答案</span>
          </button>`;
      } else if (isChoice) {
        bodyHtml = `<div class="opt-list mem-opt-list">${dispOpts
          .map((o) => {
            const imgs = o.images
              .map((im) => `<img class="opt-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 选项 ${esc(o.dispKey)}" alt="选项 ${esc(o.dispKey)}">`)
              .join("");
            return `
              <div class="opt-row mem-tap-reveal" role="button" tabindex="0">
                <span class="opt-key">${esc(o.dispKey)}</span>
                <div class="opt-body">
                  ${o.text ? `<span>${ctx.renderText(o.text)}</span>` : ""}
                  ${imgs}
                </div>
              </div>`;
          })
          .join("")}</div>`;
      } else {
        bodyHtml = `
          <button id="btnMemBlindReveal" class="mem-blind-box" type="button">
            <strong>先默想每个空的答案</strong>
            <span>点击此处或按 Space 揭晓答案与分空解析</span>
          </button>`;
      }
    } else if (mem.submode === "answer_only") {
      if (isChoice) {
        const rightOpts = dispOpts.filter((o) => o.isRight);
        bodyHtml = `
          <div class="mem-pos-label">${inverse ? "本题应选（错误 / 不符合项）：" : "直接记住正确结论："}</div>
          <div class="opt-list mem-opt-list">${rightOpts
            .map((o) => {
              const imgs = o.images
                .map((im) => `<img class="opt-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 选项 ${esc(o.dispKey)}" alt="选项">`)
                .join("");
              return `
                <div class="opt-row correct disabled">
                  <span class="opt-key">${esc(o.dispKey)}</span>
                  <div class="opt-body">
                    ${o.text ? `<span>${ctx.renderText(o.text)}</span>` : ""}
                    ${imgs}
                  </div>
                  <span class="opt-state">${inverse ? "反选答案" : "正确"}</span>
                </div>`;
            })
            .join("")}</div>`;
      } else {
        bodyHtml = `
          <div class="mem-answer-banner">
            <span class="ans-label">参考答案</span>
            <span class="ans-value text-mode">${ctx.renderText(remappedAns)}</span>
          </div>`;
      }

      if (q.analysis && q.analysis.summary) {
        bodyHtml += `
          <div class="mem-summary-card">
            <div class="sub-block-title">一句话核心结论</div>
            <div class="summary-text">${ctx.renderText(q.analysis.summary)}</div>
          </div>`;
      }

      const distractorsHtml = isChoice
        ? `<div class="mem-distractors">
             <div class="sub-block-title">其他干扰项</div>
             ${dispOpts
               .filter((o) => !o.isRight)
               .map(
                 (o) => `
                 <div class="mem-dist-item">
                   <span class="oa-badge">${esc(o.dispKey)}</span>
                   <div>${o.text ? ctx.renderText(o.text) : ""}${o.images
                     .map((im) => `<img class="opt-img zoomable" src="${esc(im)}" alt="干扰项">`)
                     .join("")}</div>
                 </div>`
               )
               .join("")}
           </div>`
        : "";
      const extras = renderDetailsExtras(q, dispOpts, inverse);
      if (distractorsHtml || extras) {
        bodyHtml += `
          <details class="mem-details"${detailsOpen ? " open" : ""}>
            <summary>查看干扰项与逐项解析</summary>
            <div class="mem-details-body">${distractorsHtml}${extras}</div>
          </details>`;
      }
    } else {
      // mask (revealed) OR full
      if (isChoice) {
        bodyHtml += `<div class="opt-list mem-opt-list">${dispOpts
          .map((o) => {
            const imgs = o.images
              .map((im) => `<img class="opt-img zoomable" src="${esc(im)}" data-cap="${esc(q.id)} 选项 ${esc(o.dispKey)}" alt="选项 ${esc(o.dispKey)}">`)
              .join("");
            return `
              <div class="opt-row disabled${o.isRight ? " correct" : " mem-dim"}">
                <span class="opt-key">${esc(o.dispKey)}</span>
                <div class="opt-body">
                  ${o.text ? `<span>${ctx.renderText(o.text)}</span>` : ""}
                  ${imgs}
                </div>
                ${o.isRight ? `<span class="opt-state">${inverse ? "应选" : "正确"}</span>` : ""}
              </div>`;
          })
          .join("")}</div>`;
      }

      const ansBanner = `
        <div class="mem-answer-banner">
          <span class="ans-label">正确答案</span>
          <span class="ans-value${isChoice ? "" : " text-mode"}">${isChoice ? esc(remappedAns) : ctx.renderText(remappedAns)}</span>
          ${wasShuffled && remappedAns !== q.answer ? `<span class="mem-orig-hint">选项已重排（原序 ${esc(q.answer)}）</span>` : wasShuffled ? `<span class="mem-orig-hint">选项已重排</span>` : ""}
        </div>`;
      bodyHtml += ansBanner;

      if (q.analysis && q.analysis.summary) {
        bodyHtml += `
          <div class="mem-summary-card">
            <div class="sub-block-title">核心解析</div>
            <div class="summary-text">${ctx.renderText(q.analysis.summary)}</div>
          </div>`;
      }

      const extras = renderDetailsExtras(q, dispOpts, inverse);
      if (extras) {
        if (mem.submode === "full") {
          bodyHtml += `<div class="mem-full-extras">${extras}</div>`;
        } else {
          bodyHtml += `
            <details class="mem-details"${detailsOpen ? " open" : ""}>
              <summary>展开逐项解析与备注</summary>
              <div class="mem-details-body">${extras}</div>
            </details>`;
        }
      }
    }

    return `
      <article class="q-card mem-card">
        <div class="q-meta">
          <div class="meta-left">
            <span class="q-id">${esc(q.id)}</span>
            <span class="q-type-tag">${esc(q.category_label)}</span>
            ${q.chapter_title ? `<span class="q-source">${esc(q.chapter_title)}</span>` : ""}
            ${levelTag}
            ${requeuedSet.has(q.id) ? `<span class="mem-lvl-tag requeue">回炉中</span>` : ""}
          </div>
          <div class="meta-actions">
            ${prevBtn}
            ${slideBtn}
            <button id="btnMemBookmark" class="mini-btn${bookmarked ? " active" : ""}" type="button" title="收藏 (B)">
              ${bookmarked ? "已收藏" : "收藏"}
            </button>
          </div>
        </div>
        ${inverse ? `<div class="mem-inverse-banner">注意：本题为反选题，需选出 <strong>错误 / 不符合</strong> 条件的选项</div>` : ""}
        <div class="q-stem">${stemHtml}</div>
        ${stemImgsHtml}
        ${bodyHtml}
      </article>`;
  }

  function renderDock() {
    if (roundComplete || !currentId) return "";
    if (!currentRevealed) {
      return `
        <div id="memDock" class="mem-dock">
          <button id="btnMemReveal" class="cta-btn primary mem-reveal-btn" type="button">
            显示答案
            <kbd class="keycap mem-kbd">Space</kbd>
          </button>
        </div>`;
    }
    return `
      <div id="memDock" class="mem-dock rating">
        <button class="mem-rate-btn forgot" data-rate="forgot" type="button">
          <span class="mem-rate-title">忘了</span>
          <span class="mem-rate-sub">4 题后回炉 · 1</span>
        </button>
        <button class="mem-rate-btn fuzzy" data-rate="fuzzy" type="button">
          <span class="mem-rate-title">模糊</span>
          <span class="mem-rate-sub">本关末尾再背 · 2</span>
        </button>
        <button class="mem-rate-btn known" data-rate="known" type="button">
          <span class="mem-rate-title">牢记</span>
          <span class="mem-rate-sub">过关并下一张 · 3</span>
        </button>
      </div>`;
  }

  function renderCompleteCard(mem, pool) {
    const totalRounds = totalRoundsFor(pool.length);
    const hasNext = mem.roundIdx + 1 < totalRounds;
    const weakIds = roundBaseIds.filter((id) => requeuedSet.has(id));
    const scopeKnown = countScopeKnown(pool, mem);
    return `
      <section class="q-card mem-round-complete">
        <div class="mem-done-badge">本关通关</div>
        <h2 class="mem-done-title">第 ${mem.roundIdx + 1} 关已完成</h2>
        <p class="mem-done-desc">这一关的 ${roundBaseIds.length} 道题已全部过关，保持节奏继续巩固。</p>
        <div class="mem-done-stats">
          <div class="mem-done-stat">
            <strong class="ok">${firstTryPass}</strong>
            <span>一次牢记</span>
          </div>
          <div class="mem-done-stat">
            <strong class="warm">${weakIds.length}</strong>
            <span>回炉巩固</span>
          </div>
          <div class="mem-done-stat">
            <strong class="brand">${scopeKnown.known}/${pool.length}</strong>
            <span>本范围总牢记</span>
          </div>
        </div>
        <div class="mem-done-actions">
          ${hasNext ? `<button id="btnMemNextRound" class="cta-btn primary" type="button">进入第 ${mem.roundIdx + 2} 关</button>` : ""}
          ${weakIds.length ? `<button id="btnMemReplayWeak" class="cta-btn" type="button">重背本关回炉题 (${weakIds.length})</button>` : ""}
          <button id="btnMemReplayRound" class="cta-btn" type="button">重背本关</button>
          <button id="btnMemBackDash" class="cta-btn" type="button">返回总览</button>
        </div>
      </section>`;
  }

  function render() {
    const mem = ensureMemState();
    const pool = buildPool(mem);
    const toolbar = renderToolbar(mem, pool);

    let mainHtml = "";
    if (!pool.length) {
      mainHtml = `
        <div class="q-card empty-state">
          <h3>当前筛选范围暂无题目</h3>
          <p>${mem.scope === "unmastered" ? "恭喜！这一范围的选择题你都已经标记牢记。" : "可以切换其他范围或章节继续背题。"}</p>
          <div style="margin-top:16px">
            <button id="btnMemResetScope" class="cta-btn primary" type="button">切回全部选择题</button>
          </div>
        </div>`;
    } else if (roundComplete) {
      mainHtml = renderCompleteCard(mem, pool);
    } else {
      const q = ctx.byId.get(currentId);
      if (q) {
        mainHtml = renderCard(q, mem) + renderDock();
      }
    }

    ctx.container.innerHTML = `${toolbar}${mainHtml}`;
    bindEvents(mem, pool);
    ctx.updateGlobalNav();
  }

  function bindEvents(mem, pool) {
    // Sub-mode tabs
    ctx.container.querySelectorAll("[data-mem-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mem.submode = btn.getAttribute("data-mem-sub");
        currentRevealed = mem.submode !== "mask";
        detailsOpen = false;
        ctx.saveState();
        render();
      });
    });

    const btnShuf = ctx.container.querySelector("#btnMemShuffleOpt");
    if (btnShuf) {
      btnShuf.addEventListener("click", () => {
        mem.shuffleOptions = !mem.shuffleOptions;
        const q = currentId ? ctx.byId.get(currentId) : null;
        if (q) currentDispOrder = prepareDispOrder(q, mem);
        ctx.saveState();
        ctx.toast(mem.shuffleOptions ? "已开启选项重排（防背字母）" : "已恢复原课件选项顺序");
        render();
      });
    }

    const btnBlind = ctx.container.querySelector("#btnMemBlind");
    if (btnBlind) {
      btnBlind.addEventListener("click", () => {
        mem.blind = !mem.blind;
        if (mem.blind && mem.submode === "mask") currentRevealed = false;
        ctx.saveState();
        render();
      });
    }

    const scopeSel = ctx.container.querySelector("#memScopeSelect");
    if (scopeSel) {
      scopeSel.addEventListener("change", () => {
        mem.scope = scopeSel.value;
        mem.roundIdx = 0;
        loadRound();
        render();
      });
    }

    const chSel = ctx.container.querySelector("#memChapterSelect");
    if (chSel) {
      chSel.addEventListener("change", () => {
        mem.chapter = chSel.value;
        mem.roundIdx = 0;
        loadRound();
        render();
      });
    }

    const rdSel = ctx.container.querySelector("#memRoundSelect");
    if (rdSel) {
      rdSel.addEventListener("change", () => {
        mem.roundIdx = Number(rdSel.value) || 0;
        loadRound();
        render();
      });
    }

    const btnResetScope = ctx.container.querySelector("#btnMemResetScope");
    if (btnResetScope) {
      btnResetScope.addEventListener("click", () => {
        mem.scope = "choices";
        mem.chapter = "all";
        mem.roundIdx = 0;
        loadRound();
        render();
      });
    }

    // Card controls
    const btnRev = ctx.container.querySelector("#btnMemReveal");
    if (btnRev) btnRev.addEventListener("click", revealAnswer);

    const btnBlindRev = ctx.container.querySelector("#btnMemBlindReveal");
    if (btnBlindRev) btnBlindRev.addEventListener("click", revealAnswer);

    ctx.container.querySelectorAll(".mem-tap-reveal").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest(".zoomable")) return;
        revealAnswer();
      });
    });

    ctx.container.querySelectorAll(".zoomable").forEach((img) => {
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        ctx.openLightbox(img.getAttribute("src"), img.getAttribute("data-cap") || "");
      });
    });

    ctx.container.querySelectorAll("[data-rate]").forEach((btn) => {
      btn.addEventListener("click", () => rateCurrent(btn.getAttribute("data-rate")));
    });

    const btnPrev = ctx.container.querySelector("#btnMemPrev");
    if (btnPrev) btnPrev.addEventListener("click", stepBack);

    const btnSlide = ctx.container.querySelector("#btnMemSlide");
    if (btnSlide && currentId) {
      const q = ctx.byId.get(currentId);
      if (q) btnSlide.addEventListener("click", () => ctx.openLightbox(q.slide_image, `${q.id} · ${q.source} 第 ${q.slide_index} 页`));
    }

    const btnBm = ctx.container.querySelector("#btnMemBookmark");
    if (btnBm && currentId) {
      const q = ctx.byId.get(currentId);
      if (q) {
        btnBm.addEventListener("click", () => {
          const st = ctx.getState();
          if (st.bookmarks[q.id]) { delete st.bookmarks[q.id]; ctx.toast("已取消收藏"); }
          else { st.bookmarks[q.id] = true; ctx.toast("已收藏本题"); }
          ctx.saveState();
          ctx.updateGlobalNav();
          render();
        });
      }
    }

    const det = ctx.container.querySelector(".mem-details");
    if (det) {
      det.addEventListener("toggle", () => { detailsOpen = det.open; });
    }

    // Complete screen
    const btnNR = ctx.container.querySelector("#btnMemNextRound");
    if (btnNR) {
      btnNR.addEventListener("click", () => {
        mem.roundIdx += 1;
        loadRound();
        render();
      });
    }
    const btnRW = ctx.container.querySelector("#btnMemReplayWeak");
    if (btnRW) {
      btnRW.addEventListener("click", () => {
        const weakIds = roundBaseIds.filter((id) => requeuedSet.has(id));
        loadRound(weakIds);
        render();
      });
    }
    const btnRR = ctx.container.querySelector("#btnMemReplayRound");
    if (btnRR) {
      btnRR.addEventListener("click", () => {
        loadRound(roundBaseIds.slice());
        render();
      });
    }
    const btnBD = ctx.container.querySelector("#btnMemBackDash");
    if (btnBD) btnBD.addEventListener("click", () => ctx.showDashboard());
  }

  function handleKey(e) {
    if (roundComplete || !currentId) return;
    if (e.key === " ") {
      e.preventDefault();
      if (!currentRevealed) revealAnswer();
      else {
        detailsOpen = !detailsOpen;
        const det = ctx.container.querySelector(".mem-details");
        if (det) det.open = detailsOpen;
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepBack();
    } else if (e.key === "1" && currentRevealed) {
      e.preventDefault();
      rateCurrent("forgot");
    } else if (e.key === "2" && currentRevealed) {
      e.preventDefault();
      rateCurrent("fuzzy");
    } else if (e.key === "3" && currentRevealed) {
      e.preventDefault();
      rateCurrent("known");
    } else if ((e.key === "b" || e.key === "B") && currentId) {
      e.preventDefault();
      const st = ctx.getState();
      if (st.bookmarks[currentId]) { delete st.bookmarks[currentId]; ctx.toast("已取消收藏"); }
      else { st.bookmarks[currentId] = true; ctx.toast("已收藏本题"); }
      ctx.saveState();
      ctx.updateGlobalNav();
      render();
    }
  }

  function init(config) {
    ctx = config;
    initialized = true;
  }

  function show(opts = {}) {
    if (!initialized) return;
    const mem = ensureMemState();
    let needReload = !roundBaseIds.length;
    if (opts.scope && opts.scope !== mem.scope) {
      mem.scope = opts.scope;
      mem.roundIdx = 0;
      needReload = true;
    }
    if (opts.chapter && opts.chapter !== mem.chapter) {
      mem.chapter = opts.chapter;
      mem.roundIdx = 0;
      needReload = true;
    }
    if (needReload) loadRound();
    else {
      const pool = buildPool(mem);
      if (!pool.length) {
        currentId = null;
        roundBaseIds = [];
      }
    }
    render();
  }

  window.MemorizeStudio = {
    init,
    show,
    handleKey,
    reset() {
      roundBaseIds = [];
      roundQueue = [];
      currentId = null;
      roundComplete = false;
    },
  };
})();
