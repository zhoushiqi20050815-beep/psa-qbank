/* ============================================================================
   电力系统分析 · 可视化交互实验台 (100% Offline, file:// Compatible)
   Modules:
     1. EAC      — 等面积定则与暂态稳定仿真 (第 9 章)
     2. SymComp  — 对称分量法与相量合成实验室 (第 8 章)
     3. Ferranti — 长线路费兰梯效应与无功补偿仿真 (第 2/6 章)
     4. AGF      — 两区域互联系统一次/二次调频动态演示 (第 5 章, BG-029)
   ============================================================================ */
(() => {
  "use strict";

  const THEME_KEY = "psa_qbank_theme_v1";
  const DEG = Math.PI / 180;
  const RAD = 180 / Math.PI;
  const FONT_SANS = '"PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif';
  const FONT_MONO = '"JetBrains Mono", "Cascadia Mono", ui-monospace, Consolas, monospace';

  const $ = (id) => document.getElementById(id);

  /* --------------------------------------------------------------------------
     Theme Sync (shared localStorage key with index.html)
     -------------------------------------------------------------------------- */
  const iconSun = $("iconSun");
  const iconMoon = $("iconMoon");
  const btnTheme = $("btnTheme");

  function applyTheme(theme, persist = true) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    const isDark = t === "dark";
    iconSun.classList.toggle("hidden", isDark);
    iconMoon.classList.toggle("hidden", !isDark);
    if (persist) {
      try { localStorage.setItem(THEME_KEY, t); } catch {}
    }
    redrawActive();
  }

  function initTheme() {
    let saved = "light";
    try {
      if (localStorage.getItem(THEME_KEY) === "dark") saved = "dark";
    } catch {}
    applyTheme(saved, false);
  }

  btnTheme.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(cur === "dark" ? "light" : "dark", true);
  });

  window.addEventListener("storage", (e) => {
    if (e.key === THEME_KEY && (e.newValue === "dark" || e.newValue === "light")) {
      applyTheme(e.newValue, false);
    }
  });

  function palette() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    return {
      isDark,
      bg: isDark ? "#151412" : "#fcfbf9",
      panelBg: isDark ? "#1c1b18" : "#ffffff",
      grid: isDark ? "rgba(255,255,255,0.075)" : "rgba(22,21,19,0.075)",
      gridSub: isDark ? "rgba(255,255,255,0.038)" : "rgba(22,21,19,0.04)",
      axis: isDark ? "rgba(239,236,230,0.46)" : "rgba(22,21,19,0.46)",
      text: isDark ? "#efece6" : "#1c1917",
      muted: isDark ? "#9a938a" : "#78716c",
      sapphire: isDark ? "#60a5fa" : "#1d4ed8",
      sapphireSoft: isDark ? "rgba(96,165,250,0.16)" : "rgba(29,78,216,0.10)",
      amber: isDark ? "#f59e0b" : "#d97706",
      amberSoft: isDark ? "rgba(245,158,11,0.18)" : "rgba(217,119,6,0.14)",
      emerald: isDark ? "#4ade80" : "#15803d",
      emeraldSoft: isDark ? "rgba(74,222,128,0.20)" : "rgba(21,128,61,0.16)",
      emeraldFaint: isDark ? "rgba(74,222,128,0.09)" : "rgba(21,128,61,0.07)",
      rose: isDark ? "#fb7185" : "#be123c",
      roseSoft: isDark ? "rgba(251,113,133,0.22)" : "rgba(190,18,60,0.16)",
      roseFaint: isDark ? "rgba(251,113,133,0.10)" : "rgba(190,18,60,0.07)",
      teal: isDark ? "#5eead4" : "#0f766e",
      wire: isDark ? "rgba(239,236,230,0.28)" : "rgba(22,21,19,0.22)",
    };
  }

  /* --------------------------------------------------------------------------
     DPI-Aware Canvas Utility & Drawing Primitives
     -------------------------------------------------------------------------- */
  function setupCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(100, Math.round(rect.width));
    const h = Math.max(100, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h, dpr };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, width = 2.2, headLen = 9, dashed = false) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1.5) return;
    const ux = dx / len;
    const uy = dy / len;
    const hl = Math.min(headLen, len * 0.45);
    const sx = x2 - ux * hl * 0.72;
    const sy = y2 - uy * hl * 0.72;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.setLineDash([]);

    const px = -uy;
    const py = ux;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ux * hl + px * hl * 0.42, y2 - uy * hl + py * hl * 0.42);
    ctx.lineTo(x2 - ux * hl - px * hl * 0.42, y2 - uy * hl - py * hl * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPillTag(ctx, text, cx, cy, fg, bg, border, font = `600 10.5px ${FONT_MONO}`) {
    ctx.save();
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    const pw = tw + 10;
    const ph = 18;
    roundRect(ctx, cx - pw / 2, cy - ph / 2, pw, ph, 5);
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  function niceStep(range, targetTicks = 5) {
    const rough = Math.max(range, 1e-6) / targetTicks;
    const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
    const frac = rough / pow10;
    if (frac <= 1.2) return 1 * pow10;
    if (frac <= 2.4) return 2 * pow10;
    if (frac <= 3.5) return 2.5 * pow10;
    if (frac <= 7) return 5 * pow10;
    return 10 * pow10;
  }

  /* --------------------------------------------------------------------------
     Complex Arithmetic Helpers (Exact Polar & Hyperbolic)
     -------------------------------------------------------------------------- */
  const C = {
    add: (a, b) => ({ re: a.re + b.re, im: a.im + b.im }),
    sub: (a, b) => ({ re: a.re - b.re, im: a.im - b.im }),
    mul: (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }),
    div: (a, b) => {
      const d = b.re * b.re + b.im * b.im;
      return d === 0 ? { re: 0, im: 0 } : { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
    },
    scale: (a, s) => ({ re: a.re * s, im: a.im * s }),
    abs: (a) => Math.hypot(a.re, a.im),
    argDeg: (a) => (C.abs(a) < 1e-9 ? 0 : Math.atan2(a.im, a.re) * RAD),
    fromPolar: (mag, deg) => ({ re: mag * Math.cos(deg * DEG), im: mag * Math.sin(deg * DEG) }),
    sqrt: (a) => {
      const r = Math.hypot(a.re, a.im);
      const th = Math.atan2(a.im, a.re) / 2;
      const sr = Math.sqrt(r);
      return { re: sr * Math.cos(th), im: sr * Math.sin(th) };
    },
    cosh: (z) => ({ re: Math.cosh(z.re) * Math.cos(z.im), im: Math.sinh(z.re) * Math.sin(z.im) }),
    sinh: (z) => ({ re: Math.sinh(z.re) * Math.cos(z.im), im: Math.cosh(z.re) * Math.sin(z.im) }),
  };

  const ALPHA = C.fromPolar(1, 120);
  const ALPHA2 = C.fromPolar(1, 240);

  function fmtPolar(z, dp = 3) {
    const m = C.abs(z);
    if (m < 1e-6) return `0.000 ∠ 0.0°`.replace("0.000", (0).toFixed(dp));
    let ang = C.argDeg(z);
    if (Math.abs(ang) < 0.05) ang = 0;
    return `${m.toFixed(dp)} ∠ ${ang >= 0 ? "" : "−"}${Math.abs(ang).toFixed(1)}°`;
  }

  function fmtRect(z, dp = 3) {
    const re = Math.abs(z.re) < 1e-6 ? 0 : z.re;
    const im = Math.abs(z.im) < 1e-6 ? 0 : z.im;
    const sgn = im >= 0 ? "+" : "−";
    return `${re < 0 ? "−" : ""}${Math.abs(re).toFixed(dp)} ${sgn} j${Math.abs(im).toFixed(dp)}`;
  }

  function fmtSigned(v, dp = 2, unit = "") {
    const abs = Math.abs(v);
    if (abs < Math.pow(10, -(dp + 1))) return `${(0).toFixed(dp)}${unit}`;
    return `${v > 0 ? "+" : "−"}${abs.toFixed(dp)}${unit}`;
  }

  /* ==========================================================================
     Active Tab Routing
     ========================================================================== */
  const LABS = ["eac", "sym", "ferranti", "agf"];
  let activeLab = "eac";

  const tabBtns = Array.from(document.querySelectorAll(".lab-tab"));
  const panels = {
    eac: $("panel-eac"),
    sym: $("panel-sym"),
    ferranti: $("panel-ferranti"),
    agf: $("panel-agf"),
  };

  function switchLab(name) {
    if (!LABS.includes(name)) name = "eac";
    activeLab = name;
    tabBtns.forEach((b) => {
      const active = b.dataset.lab === name;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    LABS.forEach((k) => panels[k].classList.toggle("hidden", k !== name));

    if (name !== "eac") stopEacAnim();
    if (name === "agf") startAgfLoop();
    else stopAgfLoop();

    if (history.replaceState) {
      history.replaceState(null, "", "#" + name);
    }
    requestAnimationFrame(() => redrawActive());
  }

  tabBtns.forEach((b) => b.addEventListener("click", () => switchLab(b.dataset.lab)));

  /* ==========================================================================
     LAB 1: 等面积定则与暂态稳定仿真 (第 9 章)
     ========================================================================== */
  const eacEls = {
    pt: $("eacPt"), pmax: $("eacPmax"), kf: $("eacKf"), kp: $("eacKp"), dc: $("eacDc"),
    ptVal: $("eacPtVal"), pmaxVal: $("eacPmaxVal"), kfVal: $("eacKfVal"), kpVal: $("eacKpVal"), dcVal: $("eacDcVal"),
    presetBtns: Array.from(document.querySelectorAll("[data-eac-preset]")),
    btnSetCrit: $("eacBtnSetCrit"),
    btnAnim: $("eacBtnAnimate"),
    animLabel: $("eacAnimLabel"),
    canvas: $("canvasEac"),
    badge: $("eacStatusBadge"),
    outD0: $("eacOutD0"), outDs: $("eacOutDs"),
    outDcm: $("eacOutDcm"), outDu: $("eacOutDu"),
    outDmax: $("eacOutDmax"), outAngleGap: $("eacOutAngleGap"),
    outAreas: $("eacOutAreas"), outMargin: $("eacOutMargin"),
    note: $("eacNote"),
  };

  const EAC_PRESETS = {
    threePhase:     { pt: 0.80, pmax: 1.80, kf: 0.00, kp: 0.75, dc: 55.0 },
    twoPhaseGround: { pt: 0.80, pmax: 1.80, kf: 0.40, kp: 0.75, dc: 72.0 },
    critical:       { setCritical: true },
    unstable:       { pt: 0.90, pmax: 1.80, kf: 0.00, kp: 0.70, dc: 85.0 },
  };

  let eacState = { pt: 0.80, pmax: 1.80, kf: 0.00, kp: 0.75, dc: 55.0 };
  let eacAnim = { running: false, raf: 0, lastTs: 0, phase: "fault", delta: 0, omega: 0, trail: [] };

  function solveEAC(s) {
    const { pt, pmax, kf, kp } = s;
    const p2max = kf * pmax;
    const p3max = kp * pmax;
    const dcRad = s.dc * DEG;

    const p1 = (d) => pmax * Math.sin(d);
    const p2 = (d) => p2max * Math.sin(d);
    const p3 = (d) => p3max * Math.sin(d);

    // Check pre-fault steady equilibrium
    if (pt >= pmax - 1e-6) {
      return { valid: false, reason: "noPre", pt, pmax, p2max, p3max, dcRad, p1, p2, p3 };
    }
    const d0 = Math.asin(pt / pmax);

    // Check post-fault steady equilibrium
    if (pt >= p3max - 1e-6) {
      return { valid: false, reason: "noPost", pt, pmax, p2max, p3max, d0, dcRad, p1, p2, p3 };
    }
    const ds = Math.asin(pt / p3max);
    const du = Math.PI - ds;

    // Signed accelerating integral from d0 to dc on fault curve P_II
    const intSa = (dc) => pt * (dc - d0) + p2max * (Math.cos(dc) - Math.cos(d0));
    // Signed net decelerating integral from dc to d on post-fault curve P_III
    const intSd = (dc, d) => p3max * (Math.cos(dc) - Math.cos(d)) - pt * (d - dc);
    // Margin function: F(dc) = Sa(dc) - Sd_max(dc)
    const F = (dc) => intSa(dc) - intSd(dc, du);

    // Solve critical clearing angle dcm on [d0, du] via bisection
    let dcm = null;
    let dcmNote = "normal";
    const fLow = F(d0);
    const fHigh = F(du);
    if (fLow >= 0) {
      dcm = d0;
      dcmNote = "belowD0";
    } else if (fHigh <= 0) {
      dcm = du;
      dcmNote = "alwaysStable";
    } else {
      let lo = d0, hi = du;
      for (let i = 0; i < 64; i++) {
        const mid = 0.5 * (lo + hi);
        if (F(mid) > 0) hi = mid;
        else lo = mid;
      }
      dcm = 0.5 * (lo + hi);
    }

    const sa = dcRad >= d0 ? intSa(dcRad) : 0;
    // Wait: if clearing occurs before ds (dc < ds), rotor continues accelerating from dc to ds on P_III
    const extraAcc = dcRad < ds && dcRad >= d0
      ? pt * (ds - dcRad) + p3max * (Math.cos(ds) - Math.cos(dcRad))
      : 0;
    const saTotal = dcRad >= d0 ? sa + extraAcc : 0;
    const decStart = Math.max(dcRad, ds);
    const sdMaxGross = dcRad < du ? Math.max(0, intSd(decStart, du)) : 0;
    // Net margin = Sd_max(dc -> du) - Sa(d0 -> dc) = sdMaxGross - saTotal
    const margin = sdMaxGross - saTotal;

    let status = "stable";
    if (dcRad < d0) {
      status = "stable";
    } else if (Math.abs(s.dc - dcm * RAD) <= 0.35 || Math.abs(margin) < 0.0025) {
      status = "critical";
    } else if (margin > 0) {
      status = "stable";
    } else {
      status = "unstable";
    }

    // Solve max swing angle dmax when stable or critical
    let dmax = null;
    if (status === "critical") {
      dmax = du;
    } else if (status === "stable") {
      if (dcRad < d0) {
        dmax = d0;
      } else if (saTotal <= 1e-6) {
        dmax = decStart;
      } else {
        // Find d in [decStart, du] where intSd(decStart, d) = saTotal
        let lo = decStart, hi = du;
        for (let i = 0; i < 64; i++) {
          const mid = 0.5 * (lo + hi);
          if (intSd(decStart, mid) >= saTotal) hi = mid;
          else lo = mid;
        }
        dmax = 0.5 * (lo + hi);
      }
    }

    return {
      valid: true, pt, pmax, p2max, p3max, d0, ds, du, dcRad, dcm, dcmNote, dmax,
      sa: Math.max(0, sa), extraAcc: Math.max(0, extraAcc), saTotal: Math.max(0, saTotal),
      sdMaxGross, margin, status, decStart, p1, p2, p3,
    };
  }

  function syncEacSliders() {
    eacEls.pt.value = eacState.pt.toFixed(2);
    eacEls.pmax.value = eacState.pmax.toFixed(2);
    eacEls.kf.value = eacState.kf.toFixed(2);
    eacEls.kp.value = eacState.kp.toFixed(2);
    eacEls.dc.value = eacState.dc.toFixed(1);

    eacEls.ptVal.textContent = `${eacState.pt.toFixed(2)} pu`;
    eacEls.pmaxVal.textContent = `${eacState.pmax.toFixed(2)} pu`;
    eacEls.kfVal.textContent = eacState.kf.toFixed(2);
    eacEls.kpVal.textContent = eacState.kp.toFixed(2);
    eacEls.dcVal.textContent = `${eacState.dc.toFixed(1)}°`;
  }

  function updateEacUI() {
    syncEacSliders();
    const res = solveEAC(eacState);

    if (!res.valid) {
      eacEls.badge.className = "status-badge err";
      eacEls.badge.textContent = res.reason === "noPre" ? "无静态稳定点 (P_T ≥ P_Imax)" : "切除后无稳定平衡点";
      eacEls.outD0.textContent = res.reason === "noPre" ? "无解" : `${(res.d0 * RAD).toFixed(2)}°`;
      eacEls.outDs.textContent = "切除后平衡角 δs = 无解";
      eacEls.outDcm.textContent = "—";
      eacEls.outDu.textContent = "失步临界角 δu = 无解";
      eacEls.outDmax.textContent = "失步";
      eacEls.outAngleGap.textContent = "无可用减速面积";
      eacEls.outAreas.textContent = "—";
      eacEls.outMargin.textContent = "P_T 已超过 P_IIImax";
      eacEls.note.innerHTML = res.reason === "noPre"
        ? "<strong>静态失稳警告：</strong>机械功率 <code>P_T ≥ P_Imax</code>，故障前即不存在稳态运行点。请降低 <code>P_T</code> 或增大 <code>P_Imax</code>。"
        : "<strong>切除后无平衡点：</strong>切除后极限功率 <code>P_IIImax = k_p · P_Imax ≤ P_T</code>，即使瞬间切除故障也无法产生减速面积。请增大 <code>k_p</code> 或降低 <code>P_T</code>。";
      drawEAC(res);
      return;
    }

    if (res.status === "stable") {
      eacEls.badge.className = "status-badge ok";
      eacEls.badge.textContent = "暂态稳定";
      eacEls.outDmax.className = "kpi-value emerald";
    } else if (res.status === "critical") {
      eacEls.badge.className = "status-badge amber";
      eacEls.badge.textContent = "临界稳定";
      eacEls.outDmax.className = "kpi-value amber";
    } else {
      eacEls.badge.className = "status-badge err";
      eacEls.badge.textContent = "暂态失稳（失步）";
      eacEls.outDmax.className = "kpi-value rose";
    }

    eacEls.outD0.textContent = `${(res.d0 * RAD).toFixed(2)}°`;
    eacEls.outDs.textContent = `切除后平衡角 δs = ${(res.ds * RAD).toFixed(2)}°`;
    eacEls.outDcm.textContent = res.dcmNote === "belowD0" ? "≤ δ₀" : `${(res.dcm * RAD).toFixed(2)}°`;
    eacEls.outDu.textContent = `失步临界角 δu = ${(res.du * RAD).toFixed(2)}°`;
    eacEls.outDmax.textContent = res.dmax !== null ? `${(res.dmax * RAD).toFixed(2)}°` : "失步 (>δu)";

    const angleGap = res.dcm * RAD - eacState.dc;
    eacEls.outAngleGap.textContent = `角度裕度 δcm−δc = ${fmtSigned(angleGap, 2, "°")}`;
    eacEls.outAreas.textContent = `${res.saTotal.toFixed(3)} / ${res.sdMaxGross.toFixed(3)}`;
    const pct = res.sdMaxGross > 1e-6 ? (res.margin / res.sdMaxGross) * 100 : 0;
    eacEls.outMargin.textContent = `ΔS = ${fmtSigned(res.margin, 3)} rad·pu (${fmtSigned(pct, 1, "%")})`;

    let extraTxt = "";
    if (res.dcRad < res.d0) {
      extraTxt = " 当前切除角小于初始角 δ₀，故障几乎未累积加速能量。";
    } else if (res.extraAcc > 1e-4) {
      extraTxt = ` 注意：由于 <code>δc &lt; δs</code>，切除后在 <code>δc→δs</code> 区间仍有 <code>P_III &lt; P_T</code>，转子会继续加速（已计入额外加速面积 <code>${res.extraAcc.toFixed(3)}</code>）。`;
    } else if (res.dcmNote === "alwaysStable") {
      extraTxt = " 故障期间输出功率较高，直至失步临界角前仍满足减速面积大于加速面积。";
    }

    const concl = res.status === "stable"
      ? `加速面积 <code>S_a = ${res.saTotal.toFixed(3)}</code> 小于最大可用减速面积 <code>S_d,max = ${res.sdMaxGross.toFixed(3)}</code>，转子摆至 <strong>${(res.dmax * RAD).toFixed(2)}°</strong> 后回摆，保持同步。`
      : res.status === "critical"
      ? `当前切除角位于数值二分求解的 <strong>临界切除角 δ_cm ≈ ${(res.dcm * RAD).toFixed(2)}°</strong> 附近，加速与最大减速面积恰好相等，转子将逼近失步临界点 δ_u。`
      : `加速面积超出最大可用减速面积 <code>${Math.abs(res.margin).toFixed(3)} rad·pu</code>，转子越过 <strong>δ_u = ${(res.du * RAD).toFixed(2)}°</strong> 后再次进入加速区（P_T &gt; P_III），发生失步。`;

    eacEls.note.innerHTML = `<strong>等面积判据结论：</strong>${concl}${extraTxt} &nbsp;（功率系数：<code>P_IImax = ${res.p2max.toFixed(2)} pu</code>，<code>P_IIImax = ${res.p3max.toFixed(2)} pu</code>）`;

    drawEAC(res);
  }

  function fillBetween(ctx, dStart, dEnd, fnTop, fnBot, tx, ty, fillStyle, steps = 80) {
    if (dEnd <= dStart + 1e-6) return;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const d = dStart + (dEnd - dStart) * (i / steps);
      const x = tx(d);
      const y = ty(fnTop(d));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const d = dStart + (dEnd - dStart) * (i / steps);
      ctx.lineTo(tx(d), ty(fnBot(d)));
    }
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.restore();
  }

  function drawEAC(res) {
    const { ctx, w, h } = setupCanvas(eacEls.canvas);
    const c = palette();
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    const pad = { l: 58, r: 28, t: 28, b: 46 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const yMax = Math.max(2.0, Math.ceil((Math.max(res.pmax, res.pt) + 0.22) * 4) / 4);
    const tx = (rad) => pad.l + (rad / Math.PI) * pw;
    const ty = (p) => pad.t + ph - (p / yMax) * ph;

    // Grid
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    const yStep = niceStep(yMax, 5);
    ctx.font = `500 11px ${FONT_MONO}`;
    ctx.fillStyle = c.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let v = 0; v <= yMax + 1e-6; v += yStep) {
      const y = ty(v);
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + pw, y);
      ctx.stroke();
      ctx.fillText(v.toFixed(yStep < 0.5 ? 2 : 1), pad.l - 8, y);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let deg = 0; deg <= 180; deg += 30) {
      const x = tx(deg * DEG);
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, pad.t + ph);
      ctx.stroke();
      ctx.fillText(`${deg}°`, x, pad.t + ph + 8);
    }

    // Axis lines
    ctx.strokeStyle = c.axis;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t);
    ctx.lineTo(pad.l, pad.t + ph);
    ctx.lineTo(pad.l + pw, pad.t + ph);
    ctx.stroke();

    // Axis labels
    ctx.fillStyle = c.text;
    ctx.font = `600 11.5px ${FONT_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("P (pu)", pad.l - 4, pad.t - 8);
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("功角 δ (°)", pad.l + pw, h - 6);

    // Shaded Areas (before curves so strokes stay razor-sharp)
    if (res.valid) {
      // Accelerating area Sa: d0 -> min(dc, PI)
      if (res.dcRad > res.d0) {
        fillBetween(
          ctx, res.d0, Math.min(res.dcRad, Math.PI),
          (d) => Math.max(res.pt, res.p2(d)),
          (d) => Math.min(res.pt, res.p2(d)),
          tx, ty, c.roseSoft, 64
        );
        // Extra accelerating pocket if dc < ds
        if (res.dcRad < res.ds) {
          fillBetween(
            ctx, res.dcRad, res.ds,
            () => res.pt,
            (d) => res.p3(d),
            tx, ty, c.roseSoft, 36
          );
        }
      }
      // Decelerating area Sd
      if (res.status !== "unstable" && res.dmax !== null && res.dmax > res.decStart) {
        fillBetween(
          ctx, res.decStart, res.dmax,
          (d) => res.p3(d),
          () => res.pt,
          tx, ty, c.emeraldSoft, 64
        );
        // Stability margin outline (dmax -> du)
        if (res.du > res.dmax + 0.008) {
          fillBetween(
            ctx, res.dmax, res.du,
            (d) => res.p3(d),
            () => res.pt,
            tx, ty, c.emeraldFaint, 48
          );
          ctx.save();
          ctx.strokeStyle = c.emerald;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          const steps = 40;
          for (let i = 0; i <= steps; i++) {
            const d = res.dmax + (res.du - res.dmax) * (i / steps);
            if (i === 0) ctx.moveTo(tx(d), ty(res.p3(d)));
            else ctx.lineTo(tx(d), ty(res.p3(d)));
          }
          ctx.stroke();
          ctx.restore();
        }
      } else if (res.status === "unstable" && res.dcRad < res.du) {
        // Show all available decelerating area Sd_max
        fillBetween(
          ctx, res.decStart, res.du,
          (d) => res.p3(d),
          () => res.pt,
          tx, ty, c.emeraldSoft, 64
        );
        // Past du warning arrow
        const ax1 = tx(res.du) + 6;
        const ax2 = Math.min(tx(Math.PI) - 8, ax1 + 48);
        if (ax2 > ax1 + 12) {
          drawArrow(ctx, ax1, ty(res.pt) - 18, ax2, ty(res.pt) - 18, c.rose, 2.2, 8, true);
          ctx.fillStyle = c.rose;
          ctx.font = `600 10.5px ${FONT_SANS}`;
          ctx.textAlign = "left";
          ctx.textBaseline = "bottom";
          ctx.fillText("失步加速 →", ax1, ty(res.pt) - 23);
        }
      }
    }

    // Curves P_I, P_II, P_III
    const plotSine = (fn, color, width, dash = []) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const d = i * DEG;
        const x = tx(d);
        const y = ty(fn(d));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    plotSine(res.p1, c.sapphire, 2.4);
    plotSine(res.p3, c.emerald, 2.2, [7, 4]);
    plotSine(res.p2, c.rose, 2.2);

    // Peak labels
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = c.sapphire;
    ctx.fillText(`PI (${res.pmax.toFixed(2)})`, tx(Math.PI / 2), ty(res.pmax) - 5);
    ctx.fillStyle = c.emerald;
    ctx.fillText(`PIII (${res.p3max.toFixed(2)})`, tx(Math.PI / 2), ty(res.p3max) - 5);
    if (res.p2max > 0.08) {
      ctx.fillStyle = c.rose;
      ctx.fillText(`PII (${res.p2max.toFixed(2)})`, tx(Math.PI / 2), ty(res.p2max) - 5);
    }

    // Horizontal P_T line
    ctx.save();
    ctx.strokeStyle = c.text;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pad.l, ty(res.pt));
    ctx.lineTo(pad.l + pw, ty(res.pt));
    ctx.stroke();
    ctx.restore();
    drawPillTag(ctx, `PT=${res.pt.toFixed(2)}`, pad.l + pw - 38, ty(res.pt) - 13, c.text, c.panelBg, c.axis);

    // Vertical marker lines & dots
    const markAngle = (rad, label, color, alignY = 0, showDotAt = null, dashed = true) => {
      if (rad === null || rad === undefined || rad < 0 || rad > Math.PI) return;
      const x = tx(rad);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.25;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, pad.t + ph);
      ctx.lineTo(x, Math.min(ty(res.pt), showDotAt !== null ? ty(showDotAt) : ty(res.pt)));
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, ty(showDotAt !== null ? showDotAt : res.pt), 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = c.panelBg;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      drawPillTag(ctx, label, x, pad.t + ph - 14 - alignY * 21, color, c.panelBg, color, `600 10px ${FONT_MONO}`);
    };

    if (res.valid) {
      // Vertical jump guide at clearing angle dc
      const yFaultAtDc = ty(res.p2(res.dcRad));
      const yPostAtDc = ty(res.p3(res.dcRad));
      ctx.save();
      ctx.strokeStyle = c.sapphire;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tx(res.dcRad), yFaultAtDc);
      ctx.lineTo(tx(res.dcRad), yPostAtDc);
      ctx.stroke();
      ctx.restore();

      // Draw area centroid labels
      if (res.sa > 0.03 && res.dcRad > res.d0 + 0.14) {
        const mid = 0.5 * (res.d0 + res.dcRad);
        const my = 0.5 * (res.pt + res.p2(mid));
        ctx.fillStyle = c.rose;
        ctx.font = `700 12px ${FONT_SANS}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Sa", tx(mid), ty(my));
      }
      const sdEnd = res.status !== "unstable" && res.dmax !== null ? res.dmax : res.du;
      if (res.sdMaxGross > 0.03 && sdEnd > res.decStart + 0.16) {
        const mid = 0.5 * (res.decStart + sdEnd);
        const my = 0.5 * (res.pt + res.p3(mid));
        ctx.fillStyle = c.emerald;
        ctx.font = `700 12px ${FONT_SANS}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Sd", tx(mid), ty(my));
      }

      markAngle(res.d0, `δ₀=${(res.d0 * RAD).toFixed(1)}°`, c.amber, 0);
      markAngle(res.dcRad, `δc=${(res.dcRad * RAD).toFixed(1)}°`, c.sapphire, 1, res.p3(res.dcRad), false);
      if (res.dcm !== null && Math.abs(res.dcm - res.dcRad) > 0.05) {
        ctx.save();
        ctx.strokeStyle = c.amber;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(tx(res.dcm), pad.t + ph);
        ctx.lineTo(tx(res.dcm), ty(res.p3(res.dcm)));
        ctx.stroke();
        ctx.restore();
        drawPillTag(ctx, `δcm=${(res.dcm * RAD).toFixed(1)}°`, tx(res.dcm), pad.t + 14, c.amber, c.panelBg, c.amber, `600 10px ${FONT_MONO}`);
      }
      if (res.status !== "unstable" && res.dmax !== null && res.dmax > res.decStart + 0.04) {
        markAngle(res.dmax, `δmax=${(res.dmax * RAD).toFixed(1)}°`, c.emerald, 0);
      }
      markAngle(res.du, `δu=${(res.du * RAD).toFixed(1)}°`, c.rose, 1);
    }

    // Animated rotor operating point
    if (eacAnim.running && res.valid) {
      let pe = res.p1(eacAnim.delta);
      let col = c.sapphire;
      if (eacAnim.phase === "fault") { pe = res.p2(eacAnim.delta); col = c.rose; }
      else if (eacAnim.phase === "post") { pe = res.p3(eacAnim.delta); col = c.emerald; }
      const ax = tx(eacAnim.delta);
      const ay = ty(pe);

      // Trail
      if (eacAnim.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        eacAnim.trail.forEach((pt, idx) => {
          const px = tx(pt.d), py = ty(pt.p);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(ax, ay, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(ax, ay, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function stopEacAnim() {
    eacAnim.running = false;
    if (eacAnim.raf) {
      cancelAnimationFrame(eacAnim.raf);
      eacAnim.raf = 0;
    }
    eacEls.animLabel.textContent = "播放摇摆轨迹";
  }

  function startEacAnim() {
    const res = solveEAC(eacState);
    if (!res.valid) return;
    eacAnim.running = true;
    eacAnim.phase = "fault";
    eacAnim.delta = res.d0;
    eacAnim.omega = 0;
    eacAnim.lastTs = 0;
    eacAnim.trail = [{ d: res.d0, p: res.p2(res.d0) }];
    eacEls.animLabel.textContent = "停止摇摆";

    const step = (ts) => {
      if (!eacAnim.running || activeLab !== "eac") return;
      const cur = solveEAC(eacState);
      if (!cur.valid) { stopEacAnim(); drawEAC(cur); return; }
      if (!eacAnim.lastTs) eacAnim.lastTs = ts;
      const dtReal = Math.min(0.05, (ts - eacAnim.lastTs) / 1000);
      eacAnim.lastTs = ts;

      // Integrate simplified swing equation: d²δ/dt² = (PT - Pe(δ)) / M with sub-steps
      const M = 0.14;
      const sub = 12;
      const dt = (dtReal * 0.72) / sub;
      for (let i = 0; i < sub; i++) {
        if (eacAnim.phase === "fault" && eacAnim.delta >= cur.dcRad) {
          eacAnim.phase = "post";
          eacAnim.trail.push({ d: eacAnim.delta, p: cur.p3(eacAnim.delta) });
        }
        const pe = eacAnim.phase === "fault" ? cur.p2(eacAnim.delta) : cur.p3(eacAnim.delta);
        const acc = (cur.pt - pe) / M;
        eacAnim.omega += acc * dt;
        eacAnim.delta += eacAnim.omega * dt;
        if (eacAnim.delta < 0) { eacAnim.delta = 0; eacAnim.omega = Math.abs(eacAnim.omega); }
        if (eacAnim.delta > Math.PI) {
          // Reset loop after brief unstable run-off
          eacAnim.phase = "fault";
          eacAnim.delta = cur.d0;
          eacAnim.omega = 0;
          eacAnim.trail = [{ d: cur.d0, p: cur.p2(cur.d0) }];
          break;
        }
      }
      const pNow = eacAnim.phase === "fault" ? cur.p2(eacAnim.delta) : cur.p3(eacAnim.delta);
      eacAnim.trail.push({ d: eacAnim.delta, p: pNow });
      if (eacAnim.trail.length > 55) eacAnim.trail.shift();

      drawEAC(cur);
      eacAnim.raf = requestAnimationFrame(step);
    };
    eacAnim.raf = requestAnimationFrame(step);
  }

  function clearEacPresetActive() {
    eacEls.presetBtns.forEach((b) => b.classList.remove("active"));
  }

  function applyEacPreset(key) {
    const p = EAC_PRESETS[key];
    if (!p) return;
    if (p.setCritical) {
      const res = solveEAC(eacState);
      if (res.valid && res.dcm !== null) {
        eacState.dc = Math.max(10, Math.min(150, Number((res.dcm * RAD).toFixed(1))));
      }
    } else {
      eacState = { ...p };
    }
    eacEls.presetBtns.forEach((b) => b.classList.toggle("active", b.dataset.eacPreset === key));
    stopEacAnim();
    updateEacUI();
  }

  eacEls.presetBtns.forEach((b) => b.addEventListener("click", () => applyEacPreset(b.dataset.eacPreset)));
  [
    ["pt", "pt"], ["pmax", "pmax"], ["kf", "kf"], ["kp", "kp"], ["dc", "dc"],
  ].forEach(([elKey, stKey]) => {
    eacEls[elKey].addEventListener("input", () => {
      eacState[stKey] = parseFloat(eacEls[elKey].value);
      clearEacPresetActive();
      updateEacUI();
    });
  });
  eacEls.btnSetCrit.addEventListener("click", () => applyEacPreset("critical"));
  eacEls.btnAnim.addEventListener("click", () => {
    if (eacAnim.running) stopEacAnim();
    else startEacAnim();
    drawEAC(solveEAC(eacState));
  });

  /* ==========================================================================
     LAB 2: 对称分量法与相量合成实验室 (第 8 章)
     ========================================================================== */
  const symEls = {
    presetBtns: Array.from(document.querySelectorAll("[data-sym-preset]")),
    magA: $("symMagA"), angA: $("symAngA"), magAVal: $("symMagAVal"), angAVal: $("symAngAVal"),
    magB: $("symMagB"), angB: $("symAngB"), magBVal: $("symMagBVal"), angBVal: $("symAngBVal"),
    magC: $("symMagC"), angC: $("symAngC"), magCVal: $("symMagCVal"), angCVal: $("symAngCVal"),
    unified: $("symUnifiedScale"),
    canvas: $("canvasSym"),
    badge: $("symUnbalanceBadge"),
    outF1: $("symOutF1"), outF1Ang: $("symOutF1Ang"),
    outF2: $("symOutF2"), outF2Ratio: $("symOutF2Ratio"),
    outF0: $("symOutF0"), outF0Ratio: $("symOutF0Ratio"),
    outKclErr: $("symOutKclErr"), outSum: $("symOutSum"),
    tableBody: $("symTableBody"),
    presetMeta: $("symPresetMeta"),
    kclStrip: $("symKclStrip"),
  };

  const SYM_PRESETS = {
    balanced: {
      label: "正常三相对称运行（仅存在正序分量）",
      ma: 1.00, aa: 0, mb: 1.00, ab: -120, mc: 1.00, ac: 120,
    },
    slgA: {
      label: "A相单相接地短路电流：Ḟ₁ = Ḟ₂ = Ḟ₀ = ⅓ Ḟa",
      ma: 1.80, aa: -90, mb: 0.00, ab: 0, mc: 0.00, ac: 0,
    },
    llBC: {
      label: "BC两相短路电流：Ḟ₀ = 0，Ḟ₂ = −Ḟ₁，İb = −İc",
      ma: 0.00, aa: 0, mb: 1.50, ab: 180, mc: 1.50, ac: 0,
    },
    openA: {
      label: "A相断线（中性点接地，B/C保持不变）：含正/负/零序",
      ma: 0.00, aa: 0, mb: 1.00, ab: -120, mc: 1.00, ac: 120,
    },
    custom: {
      label: "自定义不对称三相相量",
      ma: 1.40, aa: 15, mb: 0.70, ab: -100, mc: 1.15, ac: 145,
    },
  };

  let symState = { ma: 1.00, aa: 0, mb: 1.00, ab: -120, mc: 1.00, ac: 120, label: SYM_PRESETS.balanced.label };

  function computeSym(s) {
    const Fa = C.fromPolar(s.ma, s.aa);
    const Fb = C.fromPolar(s.mb, s.ab);
    const Fc = C.fromPolar(s.mc, s.ac);

    // Symmetrical components (A-phase reference)
    const F1 = C.scale(C.add(C.add(Fa, C.mul(ALPHA, Fb)), C.mul(ALPHA2, Fc)), 1 / 3);
    const F2 = C.scale(C.add(C.add(Fa, C.mul(ALPHA2, Fb)), C.mul(ALPHA, Fc)), 1 / 3);
    const F0 = C.scale(C.add(C.add(Fa, Fb), Fc), 1 / 3);

    // B & C phase sequence components
    const Fb1 = C.mul(ALPHA2, F1), Fc1 = C.mul(ALPHA, F1);
    const Fb2 = C.mul(ALPHA, F2),  Fc2 = C.mul(ALPHA2, F2);
    const Fb0 = F0,                Fc0 = F0;

    // Reconstruction & KCL check
    const sumABC = C.add(C.add(Fa, Fb), Fc);
    const threeF0 = C.scale(F0, 3);
    const kclErr = C.abs(C.sub(sumABC, threeF0));
    const recA = C.add(C.add(F1, F2), F0);
    const recB = C.add(C.add(Fb1, Fb2), Fb0);
    const recC = C.add(C.add(Fc1, Fc2), Fc0);
    const recErr = Math.max(C.abs(C.sub(recA, Fa)), C.abs(C.sub(recB, Fb)), C.abs(C.sub(recC, Fc)));

    return {
      Fa, Fb, Fc, F1, F2, F0,
      Fb1, Fc1, Fb2, Fc2, Fb0, Fc0,
      sumABC, threeF0, kclErr, recErr,
    };
  }

  function syncSymSliders() {
    symEls.magA.value = symState.ma.toFixed(2);
    symEls.angA.value = Math.round(symState.aa);
    symEls.magB.value = symState.mb.toFixed(2);
    symEls.angB.value = Math.round(symState.ab);
    symEls.magC.value = symState.mc.toFixed(2);
    symEls.angC.value = Math.round(symState.ac);

    symEls.magAVal.textContent = symState.ma.toFixed(2);
    symEls.angAVal.textContent = `${Math.round(symState.aa)}°`;
    symEls.magBVal.textContent = symState.mb.toFixed(2);
    symEls.angBVal.textContent = `${Math.round(symState.ab)}°`;
    symEls.magCVal.textContent = symState.mc.toFixed(2);
    symEls.angCVal.textContent = `${Math.round(symState.ac)}°`;
  }

  function updateSymUI() {
    syncSymSliders();
    const r = computeSym(symState);
    const m1 = C.abs(r.F1), m2 = C.abs(r.F2), m0 = C.abs(r.F0);

    symEls.outF1.textContent = m1.toFixed(3);
    symEls.outF1Ang.textContent = `相角 ${m1 < 1e-6 ? "0.0" : C.argDeg(r.F1).toFixed(1)}°`;
    symEls.outF2.textContent = m2.toFixed(3);
    symEls.outF2Ratio.textContent = m1 > 1e-4 ? `不平衡度 |F₂|/|F₁| = ${(m2 / m1 * 100).toFixed(1)}%` : "不平衡度 |F₂|/|F₁| = —";
    symEls.outF0.textContent = m0.toFixed(3);
    symEls.outF0Ratio.textContent = m1 > 1e-4 ? `零序比 |F₀|/|F₁| = ${(m0 / m1 * 100).toFixed(1)}%` : "零序比 |F₀|/|F₁| = —";
    symEls.outKclErr.textContent = r.kclErr.toExponential(1);
    symEls.outSum.textContent = `ΣḞ = ${fmtPolar(r.sumABC, 2)}`;

    if (m2 < 1e-3 && m0 < 1e-3 && m1 > 1e-3) {
      symEls.badge.className = "status-badge ok";
      symEls.badge.textContent = "三相对称";
    } else if (m0 < 1e-3) {
      symEls.badge.className = "status-badge amber";
      symEls.badge.textContent = "不对称 · 无零序 (ΣḞ=0)";
    } else {
      symEls.badge.className = "status-badge err";
      symEls.badge.textContent = "含正 / 负 / 零序";
    }

    symEls.presetMeta.textContent = symState.label;
    symEls.tableBody.innerHTML = [
      ["原始三相", fmtPolar(r.Fa), fmtRect(r.Fa), fmtPolar(r.Fb), fmtPolar(r.Fc)],
      ["正序分量 (1)", fmtPolar(r.F1), fmtRect(r.F1), fmtPolar(r.Fb1), fmtPolar(r.Fc1)],
      ["负序分量 (2)", fmtPolar(r.F2), fmtRect(r.F2), fmtPolar(r.Fb2), fmtPolar(r.Fc2)],
      ["零序分量 (0)", fmtPolar(r.F0), fmtRect(r.F0), fmtPolar(r.Fb0), fmtPolar(r.Fc0)],
    ].map(([name, a, rect, b, c]) =>
      `<tr><td>${name}</td><td>${a}</td><td>${rect}</td><td>${b}</td><td>${c}</td></tr>`
    ).join("");

    symEls.kclStrip.innerHTML =
      `<span>ΣḞ = Ḟa+Ḟb+Ḟc = <strong>${fmtRect(r.sumABC)}</strong></span>` +
      `<span>3Ḟ₀ = <strong>${fmtRect(r.threeF0)}</strong></span>` +
      `<span>矩阵重构最大误差 = <strong>${r.recErr.toExponential(2)}</strong></span>`;

    drawSym(r);
  }

  function drawSym(r) {
    const { ctx, w, h } = setupCanvas(symEls.canvas);
    const c = palette();
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    const cols = w < 720 ? 2 : 4;
    const rows = cols === 2 ? 2 : 1;
    const cw = w / cols;
    const ch = h / rows;

    const unified = symEls.unified.checked;
    const globalMax = Math.max(
      0.5,
      C.abs(r.Fa), C.abs(r.Fb), C.abs(r.Fc),
      C.abs(r.F1), C.abs(r.F2), C.abs(r.F0)
    );

    const plots = [
      { title: "原始三相", sub: "Fa, Fb, Fc", vecs: [r.Fa, r.Fb, r.Fc], zero: false, rot: null },
      { title: "正序分量", sub: "F1 · a→b→c", vecs: [r.F1, r.Fb1, r.Fc1], zero: false, rot: "ccw" },
      { title: "负序分量", sub: "F2 · a→c→b", vecs: [r.F2, r.Fb2, r.Fc2], zero: false, rot: "ccw" },
      { title: "零序分量", sub: "F0 · 三相同相", vecs: [r.F0, r.Fb0, r.Fc0], zero: true, rot: null },
    ];
    const phaseColors = [c.amber, c.emerald, c.rose];
    const phaseNames = ["A", "B", "C"];

    plots.forEach((pl, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ox = col * cw;
      const oy = row * ch;

      // Subtle cell divider
      ctx.save();
      ctx.strokeStyle = c.grid;
      ctx.lineWidth = 1;
      if (col > 0) {
        ctx.beginPath(); ctx.moveTo(ox, oy + 12); ctx.lineTo(ox, oy + ch - 12); ctx.stroke();
      }
      if (row > 0) {
        ctx.beginPath(); ctx.moveTo(ox + 12, oy); ctx.lineTo(ox + cw - 12, oy); ctx.stroke();
      }
      ctx.restore();

      const headerH = 42;
      const radius = Math.max(36, Math.min(cw * 0.40, (ch - headerH - 22) * 0.44));
      const cx = ox + cw / 2;
      const cy = oy + headerH + (ch - headerH) * 0.47;

      // Title & subtitle
      ctx.fillStyle = c.text;
      ctx.font = `700 12.5px ${FONT_SANS}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(pl.title, cx, oy + 10);
      ctx.fillStyle = c.muted;
      ctx.font = `500 10.5px ${FONT_MONO}`;
      ctx.fillText(pl.sub, cx, oy + 27);

      const localMax = unified ? globalMax : Math.max(0.25, ...pl.vecs.map(C.abs));
      const scaleMax = Math.ceil(localMax * 2) / 2;
      const pxPerUnit = radius / scaleMax;

      // Concentric polar grid circles
      ctx.save();
      const rings = 3;
      for (let i = 1; i <= rings; i++) {
        const rr = (radius * i) / rings;
        ctx.strokeStyle = i === rings ? c.axis : c.grid;
        ctx.lineWidth = i === rings ? 0.9 : 0.9;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Crosshair axes
      ctx.strokeStyle = c.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - radius - 6, cy);
      ctx.lineTo(cx + radius + 6, cy);
      ctx.moveTo(cx, cy - radius - 6);
      ctx.lineTo(cx, cy + radius + 6);
      ctx.stroke();

      // Scale label
      ctx.fillStyle = c.muted;
      ctx.font = `500 9.5px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${scaleMax.toFixed(1)}`, cx + 3, cy - radius - 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText("+Re", cx + radius + 6, cy + 3);
      ctx.restore();

      // Vectors
      const anyNonZero = pl.vecs.some((v) => C.abs(v) > 1e-4);
      if (!anyNonZero) {
        drawPillTag(ctx, "0 (无分量)", cx, cy + radius * 0.56, c.muted, c.panelBg, c.grid, `500 10px ${FONT_MONO}`);
        return;
      }

      if (pl.zero) {
        const v = pl.vecs[0];
        const mag = C.abs(v);
        const len = mag * pxPerUnit;
        const th = Math.atan2(v.im, v.re);
        const ux = Math.cos(th), uy = -Math.sin(th);
        const px = -uy, py = ux;
        // Fan three identical zero-sequence vectors slightly sideways so all 3 colors show
        [-4.5, 0, 4.5].forEach((off, i) => {
          const sx = cx + px * off;
          const sy = cy + py * off;
          drawArrow(ctx, sx, sy, sx + ux * len, sy + uy * len, phaseColors[i], 2.1, 8);
        });
        const lx = Math.max(ox + 28, Math.min(ox + cw - 28, cx + ux * (len + 18)));
        const ly = Math.max(oy + headerH + 10, Math.min(oy + ch - 12, cy + uy * (len + 18)));
        drawPillTag(ctx, "A=B=C", lx, ly, c.rose, c.panelBg, c.rose, `700 9.5px ${FONT_MONO}`);
      } else {
        pl.vecs.forEach((v, i) => {
          const mag = C.abs(v);
          if (mag < 1e-4) return;
          const vx = cx + v.re * pxPerUnit;
          const vy = cy - v.im * pxPerUnit;
          drawArrow(ctx, cx, cy, vx, vy, phaseColors[i], 2.3, 9);
          const ang = Math.atan2(-v.im, v.re);
          const lx = vx + Math.cos(ang) * 12;
          const ly = vy + Math.sin(ang) * 12;
          ctx.fillStyle = phaseColors[i];
          ctx.font = `700 11px ${FONT_MONO}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(phaseNames[i], lx, ly);
        });
      }

      // Origin dot
      ctx.fillStyle = c.text;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function applySymPreset(key) {
    const p = SYM_PRESETS[key];
    if (!p) return;
    symState = { ...p };
    symEls.presetBtns.forEach((b) => b.classList.toggle("active", b.dataset.symPreset === key));
    updateSymUI();
  }

  symEls.presetBtns.forEach((b) => b.addEventListener("click", () => applySymPreset(b.dataset.symPreset)));
  [
    ["magA", "ma"], ["angA", "aa"],
    ["magB", "mb"], ["angB", "ab"],
    ["magC", "mc"], ["angC", "ac"],
  ].forEach(([elKey, stKey]) => {
    symEls[elKey].addEventListener("input", () => {
      symState[stKey] = parseFloat(symEls[elKey].value);
      symState.label = "自定义不对称三相相量";
      symEls.presetBtns.forEach((b) => b.classList.toggle("active", b.dataset.symPreset === "custom"));
      updateSymUI();
    });
  });
  symEls.unified.addEventListener("change", () => drawSym(computeSym(symState)));

  /* ==========================================================================
     LAB 3: 长线路费兰梯效应与无功补偿仿真 (第 2/6 章)
     ========================================================================== */
  const LINE_SPECS = {
    220:  { name: "220 kV（典型单分裂/LGJ-400）", r1: 0.075, x1: 0.410, b1: 2.75e-6 },
    500:  { name: "500 kV（4×LGJ-400 四分裂）",   r1: 0.020, x1: 0.278, b1: 4.10e-6 },
    1000: { name: "1000 kV 特高压（8×LGJ-500）",  r1: 0.008, x1: 0.258, b1: 4.46e-6 },
  };

  const ferEls = {
    voltBtns: Array.from(document.querySelectorAll("[data-volt]")),
    lineSpec: $("ferLineSpec"),
    presetBtns: Array.from(document.querySelectorAll("[data-fer-preset]")),
    len: $("ferLen"), load: $("ferLoad"), comp: $("ferComp"),
    lenVal: $("ferLenVal"), loadVal: $("ferLoadVal"), compVal: $("ferCompVal"),
    canvas: $("canvasFer"),
    badge: $("ferStatusBadge"),
    outU2: $("ferOutU2"), outU2kV: $("ferOutU2kV"),
    outRise: $("ferOutRise"), outTheta: $("ferOutTheta"),
    outPN: $("ferOutPN"), outP2: $("ferOutP2"),
    outQL: $("ferOutQL"), outQLReq: $("ferOutQLReq"),
    note: $("ferNote"),
  };

  const FER_PRESETS = {
    noload500: { volt: 500, len: 500, load: 0.00, comp: 0 },
    comp500:   { volt: 500, len: 500, load: 0.00, comp: 100 },
    sil1000:   { volt: 1000, len: 600, load: 1.00, comp: 0 },
    heavy220:  { volt: 220, len: 300, load: 1.30, comp: 0 },
  };

  let ferState = { volt: 500, len: 500, load: 0.00, comp: 0 };

  function solveFerranti(s) {
    const spec = LINE_SPECS[s.volt];
    const z = { re: spec.r1, im: spec.x1 };
    const y = { re: 0, im: spec.b1 };
    const gamma = C.sqrt(C.mul(z, y));
    const Zc = C.sqrt(C.div(z, y));
    const Pn = (s.volt * s.volt) / Zc.re; // MW (surge impedance loading)

    const l = s.len;
    const A = C.cosh(C.scale(gamma, l));
    const B = C.mul(Zc, C.sinh(C.scale(gamma, l)));

    // Receiving-end shunt reactor (compensates kL% of half-line charging susceptance b1*l/2)
    const bHalf = 0.5 * spec.b1 * l;
    const bL = (s.comp / 100) * bHalf;
    // Resistive load (cos φ = 1) proportional to SIL
    const gLoad = s.load / Zc.re;
    const Y2 = { re: gLoad, im: -bL };

    // Exact linear ABCD solution normalized to U1 = 1.0 pu
    const denom = C.add(A, C.mul(B, Y2));
    const U2pu = C.div({ re: 1, im: 0 }, denom);
    const I2pu = C.mul(Y2, U2pu);

    // No-load uncompensated reference
    const U2ref = C.div({ re: 1, im: 0 }, A);

    const samples = 100;
    const profile = [];
    const refProfile = [];
    let uMax = 0, uMin = 10;
    for (let i = 0; i <= samples; i++) {
      const distFromSend = (l * i) / samples;
      const xFromRecv = l - distFromSend; // x=0 at end 2, x=l at end 1
      const gx = C.scale(gamma, xFromRecv);
      const Ux = C.add(C.mul(C.cosh(gx), U2pu), C.mul(C.mul(Zc, C.sinh(gx)), I2pu));
      const mag = C.abs(Ux);
      profile.push({ s: distFromSend, u: mag });
      if (mag > uMax) uMax = mag;
      if (mag < uMin) uMin = mag;

      const UxRef = C.mul(C.cosh(gx), U2ref);
      refProfile.push({ s: distFromSend, u: C.abs(UxRef) });
    }

    const u2Mag = C.abs(U2pu);
    const risePct = (u2Mag - 1) * 100;
    const thetaDeg = gamma.im * l * RAD;
    // Actual reactor reactive power absorbed at U2 (Mvar) & rated at Un
    const qLActual = bL * Math.pow(s.volt * u2Mag, 2);
    const qLRated = bL * s.volt * s.volt;

    // Solve exact rated B_L_req needed to restore |U2| = |U1| = 1.0 pu at current load (if U2 > 1)
    let qLReq = 0;
    if (C.abs(C.div({ re: 1, im: 0 }, C.add(A, C.mul(B, { re: gLoad, im: 0 })))) > 1.0005) {
      let lo = 0, hi = spec.b1 * l * 1.5;
      for (let i = 0; i < 48; i++) {
        const mid = 0.5 * (lo + hi);
        const uMid = C.abs(C.div({ re: 1, im: 0 }, C.add(A, C.mul(B, { re: gLoad, im: -mid }))));
        if (uMid > 1) lo = mid;
        else hi = mid;
      }
      qLReq = 0.5 * (lo + hi) * s.volt * s.volt;
    }

    const qChargingTotal = spec.b1 * l * s.volt * s.volt;

    return {
      spec, gamma, Zc, Pn, profile, refProfile,
      u2Mag, uMax, uMin, risePct, thetaDeg,
      qLActual, qLRated, qLReq, qChargingTotal,
      p2Actual: s.load * Pn * u2Mag * u2Mag,
    };
  }

  function syncFerControls() {
    ferEls.voltBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.volt) === ferState.volt));
    ferEls.len.value = ferState.len;
    ferEls.load.value = ferState.load.toFixed(2);
    ferEls.comp.value = ferState.comp;

    ferEls.lenVal.textContent = `${ferState.len} km`;
    ferEls.loadVal.innerHTML = `${ferState.load.toFixed(2)} P<sub>N</sub>`;
    ferEls.compVal.textContent = `${ferState.comp}%`;

    const sp = LINE_SPECS[ferState.volt];
    ferEls.lineSpec.innerHTML =
      `${sp.name}<br>` +
      `r₁=${sp.r1.toFixed(3)} · x₁=${sp.x1.toFixed(3)} Ω/km · b₁=${(sp.b1 * 1e6).toFixed(2)} μS/km`;
  }

  function updateFerUI() {
    syncFerControls();
    const r = solveFerranti(ferState);

    ferEls.outU2.textContent = `${r.u2Mag.toFixed(3)} pu`;
    ferEls.outU2kV.textContent = `≈ ${(r.u2Mag * ferState.volt).toFixed(1)} kV`;
    ferEls.outRise.textContent = fmtSigned(r.risePct, 2, "%");
    ferEls.outTheta.textContent = `电角度 βl = ${r.thetaDeg.toFixed(1)}°`;
    ferEls.outPN.textContent = `${r.Pn.toFixed(0)} MW`;
    ferEls.outP2.textContent = `负荷 P₂ = ${r.p2Actual.toFixed(0)} MW`;
    ferEls.outQL.textContent = `${r.qLActual.toFixed(0)} Mvar`;
    ferEls.outQLReq.textContent = r.qLReq > 1 ? `压回 1.00 pu 需 ${r.qLReq.toFixed(0)} Mvar` : `当前无需高抗压降`;

    if (r.uMax >= 1.10) {
      ferEls.badge.className = "status-badge err";
      ferEls.badge.textContent = "严重过电压 (≥1.10 pu)";
      ferEls.outU2.className = "kpi-value rose";
      ferEls.outRise.className = "kpi-value rose";
    } else if (r.uMax > 1.05) {
      ferEls.badge.className = "status-badge amber";
      ferEls.badge.textContent = "轻度费兰梯效应 (>1.05 pu)";
      ferEls.outU2.className = "kpi-value amber";
      ferEls.outRise.className = "kpi-value amber";
    } else if (r.uMin < 0.90) {
      ferEls.badge.className = "status-badge err";
      ferEls.badge.textContent = "末端严重低电压 (<0.90 pu)";
      ferEls.outU2.className = "kpi-value rose";
      ferEls.outRise.className = "kpi-value rose";
    } else if (r.uMin < 0.95) {
      ferEls.badge.className = "status-badge amber";
      ferEls.badge.textContent = "末端电压偏低 (<0.95 pu)";
      ferEls.outU2.className = "kpi-value amber";
      ferEls.outRise.className = "kpi-value amber";
    } else {
      ferEls.badge.className = "status-badge ok";
      ferEls.badge.textContent = "电压分布合格 (0.95–1.05)";
      ferEls.outU2.className = "kpi-value emerald";
      ferEls.outRise.className = "kpi-value emerald";
    }

    ferEls.note.innerHTML =
      `<strong>分布参数洞察：</strong>波阻抗 <code>Z_c = ${fmtRect(r.Zc, 1)} Ω</code>，全线空载充电无功 <code>Q_c = ${r.qChargingTotal.toFixed(0)} Mvar</code>（π 型等值单端 <code>Q_c/2 = ${(r.qChargingTotal / 2).toFixed(0)} Mvar</code>）。` +
      (ferState.load === 0 && ferState.comp === 0
        ? ` 空载时末端电容电流流经线路电感产生压升，<code>U₂/U₁ ≈ 1/cos(βl) = ${(1 / Math.cos(r.thetaDeg * DEG)).toFixed(3)}</code>，即为<strong>费兰梯效应</strong>。`
        : Math.abs(ferState.load - 1.0) < 0.06 && ferState.comp === 0
        ? ` 当前运行在<strong>自然功率 (SIL)</strong> 附近，线路吸收与发出的无功沿线抵消，电压分布最平坦。`
        : ferState.comp > 0
        ? ` 末端并联电抗器就地吸收容性充电功率 <code>${r.qLActual.toFixed(0)} Mvar</code>，有效抑制过电压。`
        : ` 重载下感性无功损耗大于电容充电无功，末端出现电压降落，需就地补偿无功。`);

    drawFerranti(r);
  }

  function drawFerranti(r) {
    const { ctx, w, h } = setupCanvas(ferEls.canvas);
    const c = palette();
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    const pad = { l: 58, r: 30, t: 28, b: 48 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const maxRef = Math.max(...r.refProfile.map((p) => p.u), r.uMax);
    const yMin = Math.min(0.85, Math.floor((r.uMin - 0.04) * 20) / 20);
    const yMax = Math.max(1.20, Math.min(2.30, Math.ceil((Math.max(r.uMax, Math.min(maxRef, 1.85)) + 0.04) * 10) / 10));

    const tx = (s) => pad.l + (s / ferState.len) * pw;
    const ty = (u) => pad.t + ph - ((u - yMin) / (yMax - yMin)) * ph;

    // Danger zone >= 1.10 pu
    if (yMax > 1.10) {
      const yTop = pad.t;
      const y110 = Math.min(pad.t + ph, ty(1.10));
      ctx.fillStyle = c.roseFaint;
      ctx.fillRect(pad.l, yTop, pw, Math.max(0, y110 - yTop));
    }

    // Normal operating band 0.95 - 1.05 pu
    const y105 = Math.max(pad.t, ty(1.05));
    const y095 = Math.min(pad.t + ph, ty(0.95));
    ctx.fillStyle = c.emeraldFaint;
    ctx.fillRect(pad.l, y105, pw, Math.max(0, y095 - y105));

    // Grid
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    const yStep = niceStep(yMax - yMin, 6);
    ctx.font = `500 11px ${FONT_MONO}`;
    ctx.fillStyle = c.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const yStart = Math.ceil(yMin / yStep) * yStep;
    for (let v = yStart; v <= yMax + 1e-6; v += yStep) {
      const y = ty(v);
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
      ctx.fillText(v.toFixed(2), pad.l - 8, y);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const xStep = niceStep(ferState.len, 5);
    for (let x = 0; x <= ferState.len + 1e-6; x += xStep) {
      const px = tx(x);
      ctx.beginPath(); ctx.moveTo(px, pad.t); ctx.lineTo(px, pad.t + ph); ctx.stroke();
      ctx.fillText(`${Math.round(x)}`, px, pad.t + ph + 8);
    }

    // Threshold lines
    const drawThresh = (val, label, color, dash) => {
      if (val <= yMin || val >= yMax) return;
      const y = ty(val);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = color;
      ctx.font = `600 10px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(label, val === 1.00 ? pad.l + 14 : pad.l + 6, y - 3);
    };
    drawThresh(1.10, "1.10 pu 过电压危险区", c.rose, [5, 3]);
    drawThresh(1.05, "1.05 pu 运行上限", c.amber, [4, 4]);
    drawThresh(1.00, "1.00 pu 额定", c.muted, [2, 4]);
    drawThresh(0.95, "0.95 pu 运行下限", c.amber, [4, 4]);

    // Axes
    ctx.strokeStyle = c.axis;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t);
    ctx.lineTo(pad.l, pad.t + ph);
    ctx.lineTo(pad.l + pw, pad.t + ph);
    ctx.stroke();

    ctx.fillStyle = c.text;
    ctx.font = `600 11.5px ${FONT_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("电压 U(x) / U₁ (pu)", pad.l - 4, pad.t - 8);
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("距首端距离 (km)   [首端 → 末端]", pad.l + pw, h - 6);

    // Uncompensated no-load reference curve
    if (ferState.load > 0 || ferState.comp > 0) {
      ctx.save();
      ctx.strokeStyle = c.muted;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      r.refProfile.forEach((p, idx) => {
        const px = tx(p.s), py = ty(Math.min(yMax, p.u));
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Active voltage profile curve
    const lineColor = r.uMax >= 1.10 || r.uMin < 0.90 ? c.rose : r.uMax > 1.05 || r.uMin < 0.95 ? c.amber : c.sapphire;
    ctx.save();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    r.profile.forEach((p, idx) => {
      const px = tx(p.s), py = ty(p.u);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();

    // Endpoints
    const endX = tx(ferState.len), endY = ty(r.u2Mag);
    ctx.fillStyle = c.sapphire;
    ctx.beginPath(); ctx.arc(tx(0), ty(1.0), 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = lineColor;
    ctx.beginPath(); ctx.arc(endX, endY, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c.panelBg;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const tagY = endY < pad.t + 26 ? endY + 20 : endY - 18;
    drawPillTag(ctx, `U₂=${r.u2Mag.toFixed(3)} pu`, endX - 42, tagY, lineColor, c.panelBg, lineColor);
  }

  function applyFerPreset(key) {
    const p = FER_PRESETS[key];
    if (!p) return;
    ferState = { ...p };
    ferEls.presetBtns.forEach((b) => b.classList.toggle("active", b.dataset.ferPreset === key));
    updateFerUI();
  }

  ferEls.voltBtns.forEach((b) => {
    b.addEventListener("click", () => {
      ferState.volt = Number(b.dataset.volt);
      ferEls.presetBtns.forEach((x) => x.classList.remove("active"));
      updateFerUI();
    });
  });
  ferEls.presetBtns.forEach((b) => b.addEventListener("click", () => applyFerPreset(b.dataset.ferPreset)));
  [["len", "len"], ["load", "load"], ["comp", "comp"]].forEach(([ek, sk]) => {
    ferEls[ek].addEventListener("input", () => {
      ferState[sk] = parseFloat(ferEls[ek].value);
      ferEls.presetBtns.forEach((x) => x.classList.remove("active"));
      updateFerUI();
    });
  });

  /* ==========================================================================
     LAB 4: 两区域互联系统一次/二次调频动态演示 (第 5 章 · BG-029)
     ========================================================================== */
  const agfEls = {
    presetBtns: Array.from(document.querySelectorAll("[data-agf-preset]")),
    kga: $("agfKga"), kda: $("agfKda"), pda: $("agfPda"), g0a: $("agfG0a"),
    kgb: $("agfKgb"), kdb: $("agfKdb"), pdb: $("agfPdb"), g0b: $("agfG0b"),
    kgaVal: $("agfKgaVal"), kdaVal: $("agfKdaVal"), pdaVal: $("agfPdaVal"), g0aVal: $("agfG0aVal"),
    kgbVal: $("agfKgbVal"), kdbVal: $("agfKdbVal"), pdbVal: $("agfPdbVal"), g0bVal: $("agfG0bVal"),
    canvas: $("canvasAgf"),
    badge: $("agfSupportBadge"),
    outDf: $("agfOutDf"), outFreq: $("agfOutFreq"),
    outPab: $("agfOutPab"), outDir: $("agfOutDir"),
    outDga: $("agfOutDga"), outKa: $("agfOutKa"),
    outDgb: $("agfOutDgb"), outKb: $("agfOutKb"),
    errataBox: $("agfErrataBox"),
    compareBody: $("agfCompareBody"),
  };

  const AGF_PRESETS = {
    base:  { name: "基本工况", note: "均参加一次调频",                 kga: 800, kgb: 700, kda: 50, kdb: 40, pda: 100, pdb: 50, g0a: 0,  g0b: 0 },
    case1: { name: "工况 1",   note: "仅 A 参加一次调频",              kga: 800, kgb: 0,   kda: 50, kdb: 40, pda: 100, pdb: 50, g0a: 0,  g0b: 0 },
    case2: { name: "工况 2",   note: "均不参加一次调频",               kga: 0,   kgb: 0,   kda: 50, kdb: 40, pda: 100, pdb: 50, g0a: 0,  g0b: 0 },
    case3: { name: "工况 3",   note: "A 二次调频 +50 MW（课件截断 -0.0628 Hz）", kga: 800, kgb: 700, kda: 50, kdb: 40, pda: 100, pdb: 50, g0a: 50, g0b: 0 },
    case4: { name: "工况 4",   note: "原课件误算 -24.37 MW", errata: true, kga: 400, kgb: 700, kda: 50, kdb: 40, pda: 100, pdb: 50, g0a: 0,  g0b: 40 },
  };

  let agfState = { ...AGF_PRESETS.base };
  let agfActiveKey = "base";
  let agfAnim = { raf: 0, offset: 0, lastTs: 0 };

  function solveAGF(s) {
    const ka = s.kga + s.kda;
    const kb = s.kgb + s.kdb;
    const netA = s.pda - s.g0a; // A net power deficit
    const netB = s.pdb - s.g0b; // B net power deficit
    const denom = ka + kb;
    const df = denom > 0 ? -(netA + netB) / denom : 0;
    const pab = denom > 0 ? (ka * netB - kb * netA) / denom : 0; // A -> B positive
    const dga = s.g0a - s.kga * df;
    const dgb = s.g0b - s.kgb * df;
    const ddaAct = s.pda + s.kda * df;
    const ddbAct = s.pdb + s.kdb * df;
    return { ka, kb, netA, netB, df, pab, dga, dgb, ddaAct, ddbAct };
  }

  function renderAgfCompareTable() {
    agfEls.compareBody.innerHTML = Object.entries(AGF_PRESETS).map(([k, p]) => {
      const r = solveAGF(p);
      const dir = Math.abs(r.pab) < 0.05 ? "无交换" : r.pab > 0 ? "A → B" : "B → A";
      const noteHtml = p.errata
        ? `<span class="errata-tag">勘误：课件 -24.37 MW</span>`
        : p.note;
      return `<tr data-agf-row="${k}" class="${k === agfActiveKey ? "active-row" : ""}">
        <td>${p.name}</td>
        <td>${r.ka} / ${r.kb}</td>
        <td>${r.df.toFixed(5)}</td>
        <td><strong>${fmtSigned(r.pab, 3)}</strong></td>
        <td>${dir}</td>
        <td>${noteHtml}</td>
      </tr>`;
    }).join("");

    Array.from(agfEls.compareBody.querySelectorAll("tr")).forEach((tr) => {
      tr.addEventListener("click", () => applyAgfPreset(tr.dataset.agfRow));
    });
  }

  function syncAgfSliders() {
    ["kga", "kda", "pda", "g0a", "kgb", "kdb", "pdb", "g0b"].forEach((k) => {
      agfEls[k].value = agfState[k];
      agfEls[k + "Val"].textContent = agfState[k];
    });
  }

  function updateAgfUI() {
    syncAgfSliders();
    const r = solveAGF(agfState);
    const freq = 50 + r.df;

    agfEls.outDf.textContent = fmtSigned(r.df, 5, " Hz");
    agfEls.outDf.className = "kpi-value " + (Math.abs(r.df) > 0.2 ? "rose" : Math.abs(r.df) > 0.1 ? "amber" : "emerald");
    agfEls.outFreq.textContent = `稳态频率 f = ${freq.toFixed(4)} Hz`;

    agfEls.outPab.textContent = fmtSigned(r.pab, 3, " MW");
    if (Math.abs(r.pab) < 0.05) {
      agfEls.badge.className = "status-badge ok";
      agfEls.badge.textContent = "联络线功率平衡";
      agfEls.outPab.className = "kpi-value emerald";
      agfEls.outDir.textContent = "交换功率 ≈ 0";
    } else if (r.pab > 0) {
      agfEls.badge.className = "status-badge amber";
      agfEls.badge.textContent = `A → B 支援 ${Math.abs(r.pab).toFixed(2)} MW`;
      agfEls.outPab.className = "kpi-value amber";
      agfEls.outDir.textContent = "由区域 A 流向区域 B";
    } else {
      agfEls.badge.className = "status-badge info";
      agfEls.badge.textContent = `B → A 支援 ${Math.abs(r.pab).toFixed(2)} MW`;
      agfEls.outPab.className = "kpi-value sapphire";
      agfEls.outDir.textContent = "由区域 B 流向区域 A";
    }

    agfEls.outDga.textContent = fmtSigned(r.dga, 2, " MW");
    agfEls.outKa.textContent = `K_A = ${r.ka} MW/Hz`;
    agfEls.outDgb.textContent = fmtSigned(r.dgb, 2, " MW");
    agfEls.outKb.textContent = `K_B = ${r.kb} MW/Hz`;

    if (agfActiveKey === "case4") {
      agfEls.errataBox.classList.remove("hidden");
      agfEls.errataBox.innerHTML =
        `<div class="errata-title">⚠ 原课件 BG-029 算术勘误提示（同步训练（17）(3) p.13）</div>` +
        `原课件第 (4) 问列式 <code>(450 × (50 − 40) − 740 × 100) / (450 + 740)</code> 完全正确，但末行误将 <code>(50 − 40) = 10</code> 当作 <code>100</code> 计算，` +
        `得出错误答案 <code>−24.37 MW</code>。严格按列式精确求解：<code>(4500 − 74000) / 1190 = </code><strong><code>−58.403 MW</code></strong>（即 <strong>B 向 A 支援 58.403 MW</strong>）。`;
    } else if (agfActiveKey === "case3") {
      agfEls.errataBox.classList.remove("hidden");
      agfEls.errataBox.innerHTML =
        `<div class="errata-title">ℹ 数值修约核对</div>` +
        `第 (3) 问精确值为 <code>Δf = −100 / 1590 = −0.06289 Hz</code>（四舍五入为 <code>−0.0629 Hz</code>），原课件截断写作 <code>−0.0628 Hz</code>。`;
    } else {
      agfEls.errataBox.classList.add("hidden");
    }

    agfEls.presetBtns.forEach((b) => b.classList.toggle("active", b.dataset.agfPreset === agfActiveKey));
    renderAgfCompareTable();
    drawAGF(r);
  }

  function drawAGF(r) {
    const { ctx, w, h } = setupCanvas(agfEls.canvas);
    const c = palette();
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    // Layout split: top 60% droop cross-plot, bottom 40% animated schematic
    const splitY = Math.round(h * 0.60);

    // ---------------- TOP PANEL: Two-area static f - ΔP_AB characteristics ----------------
    const pad = { l: 64, r: 28, t: 28, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = splitY - pad.t - pad.b;

    const pExtent = Math.max(80, Math.ceil((Math.max(Math.abs(r.pab), Math.abs(r.netA), Math.abs(r.netB), 60) * 1.45) / 20) * 20);
    const fMinAbs = Math.max(0.22, Math.abs(r.df) * 1.5);
    const fStep = niceStep(fMinAbs * 1.25, 3);
    const fLow = r.df <= 0 ? -Math.ceil(fMinAbs / fStep) * fStep : -fStep;
    const fHigh = r.df >= 0 ? Math.max(fStep, Math.ceil(fMinAbs / fStep) * fStep) : fStep;

    const tx = (p) => pad.l + ((p + pExtent) / (2 * pExtent)) * pw;
    const ty = (f) => pad.t + ph - ((f - fLow) / (fHigh - fLow)) * ph;

    // Safe ±0.2 Hz band
    const bTop = Math.max(pad.t, ty(0.2));
    const bBot = Math.min(pad.t + ph, ty(-0.2));
    if (bBot > bTop) {
      ctx.fillStyle = c.emeraldFaint;
      ctx.fillRect(pad.l, bTop, pw, bBot - bTop);
    }

    // Grid
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    ctx.font = `500 10.5px ${FONT_MONO}`;
    ctx.fillStyle = c.muted;

    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let fv = fLow; fv <= fHigh + 1e-6; fv += fStep) {
      const y = ty(fv);
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
      ctx.fillText(fmtSigned(fv, fStep < 0.1 ? 2 : 1), pad.l - 7, y);
    }

    const pStep = niceStep(2 * pExtent, 6);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const pStart = Math.ceil(-pExtent / pStep) * pStep;
    for (let pv = pStart; pv <= pExtent + 1e-6; pv += pStep) {
      const x = tx(pv);
      ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ph); ctx.stroke();
      ctx.fillText(`${Math.round(pv)}`, x, pad.t + ph + 6);
    }

    // Zero axes
    ctx.strokeStyle = c.axis;
    ctx.lineWidth = 1.25;
    if (fLow < 0 && fHigh > 0) {
      ctx.beginPath(); ctx.moveTo(pad.l, ty(0)); ctx.lineTo(pad.l + pw, ty(0)); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(tx(0), pad.t); ctx.lineTo(tx(0), pad.t + ph); ctx.stroke();

    // Panel labels
    ctx.fillStyle = c.text;
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("Δf (Hz)  [±0.2 Hz 绿带]", pad.l - 4, pad.t - 8);
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("联络线交换 ΔP_AB (MW)  [A→B 为正]", pad.l + pw, splitY - 6);

    // Clip to plot area for droop lines
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.l, pad.t, pw, ph);
    ctx.clip();

    // Unshifted baseline droop lines (faint dashed)
    const drawDroopLine = (fn, color, width, dash) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(tx(fn(fLow)), ty(fLow));
      ctx.lineTo(tx(fn(fHigh)), ty(fHigh));
      ctx.stroke();
      ctx.restore();
    };
    drawDroopLine((f) => -r.ka * f, c.amber + "55", 1.1, [4, 4]);
    drawDroopLine((f) => r.kb * f, c.emerald + "55", 1.1, [4, 4]);

    // Shifted droop lines: A: Pab = -netA - KA*df, B: Pab = netB + KB*df
    drawDroopLine((f) => -r.netA - r.ka * f, c.amber, 2.5, []);
    drawDroopLine((f) => r.netB + r.kb * f, c.emerald, 2.5, []);
    ctx.restore();

    // Operating point crosshairs & marker
    const ox = tx(r.pab);
    const oy = ty(r.df);
    ctx.save();
    ctx.strokeStyle = c.sapphire;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(ox, ty(0));
    ctx.lineTo(ox, oy);
    ctx.lineTo(tx(0), oy);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = c.sapphire;
    ctx.beginPath(); ctx.arc(ox, oy, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c.panelBg;
    ctx.lineWidth = 2;
    ctx.stroke();

    const tagX = ox + (r.pab >= 0 ? -62 : 62);
    const tagY = oy + (r.df < -0.5 * (fHigh - fLow) ? -18 : 18);
    drawPillTag(
      ctx,
      `(${fmtSigned(r.pab, 1)} MW, ${fmtSigned(r.df, 3)} Hz)`,
      Math.max(pad.l + 80, Math.min(pad.l + pw - 80, tagX)),
      Math.max(pad.t + 14, Math.min(pad.t + ph - 14, tagY)),
      c.sapphire, c.panelBg, c.sapphire, `600 10px ${FONT_MONO}`
    );

    // Divider line between top chart and bottom schematic
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(18, splitY + 4);
    ctx.lineTo(w - 18, splitY + 4);
    ctx.stroke();

    // ---------------- BOTTOM PANEL: Animated Two-Area Schematic ----------------
    const botTop = splitY + 14;
    const botH = h - botTop - 14;
    const boxW = Math.min(250, Math.max(132, w * 0.28));
    const boxH = Math.min(132, Math.max(106, botH - 18));
    const boxY = botTop + (botH - boxH) / 2;
    const axLeft = Math.max(20, w * 0.06);
    const bxLeft = w - axLeft - boxW;
    const midY = boxY + boxH / 2;

    const drawAreaBox = (x, label, color, softBg, kVal, g0, dg, pd, pdAct) => {
      roundRect(ctx, x, boxY, boxW, boxH, 12);
      ctx.fillStyle = softBg;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Header bar
      const compact = boxW < 195;
      ctx.fillStyle = color;
      ctx.font = `700 ${compact ? 11.5 : 13}px ${FONT_SANS}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(label, x + 11, boxY + 10);

      ctx.font = `600 ${compact ? 9.5 : 10.5}px ${FONT_MONO}`;
      ctx.textAlign = "right";
      ctx.fillText(`K=${kVal}`, x + boxW - 11, boxY + 12);

      // Generator icon circle
      const gx = x + (compact ? 22 : 28), gy = boxY + 56;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(gx, gy, compact ? 10 : 13, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      const s = compact ? 5.5 : 7;
      ctx.moveTo(gx - s, gy);
      ctx.quadraticCurveTo(gx - s / 2, gy - 5, gx, gy);
      ctx.quadraticCurveTo(gx + s / 2, gy + 5, gx + s, gy);
      ctx.stroke();

      ctx.fillStyle = c.text;
      ctx.font = `600 ${compact ? 10 : 11.5}px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(`ΔPG ${fmtSigned(dg, 1)}`, x + (compact ? 38 : 50), gy - 7);
      ctx.fillStyle = c.muted;
      ctx.font = `500 ${compact ? 9 : 10}px ${FONT_MONO}`;
      ctx.fillText(
        compact ? `二${fmtSigned(g0, 0)} 一${fmtSigned(dg - g0, 1)}` : `二次 ${fmtSigned(g0, 0)} · 一次 ${fmtSigned(dg - g0, 1)}`,
        x + (compact ? 38 : 50), gy + 9
      );

      // Load readout
      ctx.fillStyle = c.text;
      ctx.font = `500 ${compact ? 9.5 : 10.5}px ${FONT_MONO}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(
        compact ? `ΔPD ${fmtSigned(pd, 0)}→${fmtSigned(pdAct, 1)}` : `ΔPD设定 ${fmtSigned(pd, 0)} → 实际 ${fmtSigned(pdAct, 1)} MW`,
        x + 11, boxY + boxH - 11
      );
    };

    drawAreaBox(axLeft, "区域 A", c.amber, c.amberSoft, r.ka, agfState.g0a, r.dga, agfState.pda, r.ddaAct);
    drawAreaBox(bxLeft, "区域 B", c.emerald, c.emeraldSoft, r.kb, agfState.g0b, r.dgb, agfState.pdb, r.ddbAct);

    // Connecting Tie-line
    const lx1 = axLeft + boxW;
    const lx2 = bxLeft;
    const span = lx2 - lx1;

    ctx.save();
    ctx.strokeStyle = c.wire;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lx1 + 2, midY);
    ctx.lineTo(lx2 - 2, midY);
    ctx.stroke();
    ctx.restore();

    // Animated power-flow particles
    const absP = Math.abs(r.pab);
    if (absP >= 0.05 && span > 24) {
      const dir = r.pab > 0 ? 1 : -1;
      const dotColor = r.pab > 0 ? c.amber : c.sapphire;
      const spacing = 26;
      const count = Math.max(2, Math.floor((span - 16) / spacing));
      const dotR = Math.min(6, Math.max(3.5, 3.0 + absP / 28));
      for (let i = 0; i < count; i++) {
        let frac = ((i / count) + dir * agfAnim.offset) % 1;
        if (frac < 0) frac += 1;
        const px = lx1 + 10 + frac * (span - 20);
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(px, midY, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
      // Direction arrowhead above tie-line
      const arrowLen = Math.min(46, Math.max(24, span * 0.28));
      const cxMid = (lx1 + lx2) / 2;
      drawArrow(ctx, cxMid - dir * arrowLen / 2, midY - 20, cxMid + dir * arrowLen / 2, midY - 20, dotColor, 2.2, 8);
    }

    // Center tie-line readout badge
    const tieLabel = absP < 0.05 ? "ΔPAB ≈ 0 MW" : `ΔPAB = ${fmtSigned(r.pab, 2)} MW`;
    const tieCol = absP < 0.05 ? c.emerald : r.pab > 0 ? c.amber : c.sapphire;
    drawPillTag(ctx, tieLabel, (lx1 + lx2) / 2, midY + 26, tieCol, c.panelBg, tieCol, `700 11px ${FONT_MONO}`);
    ctx.fillStyle = c.muted;
    ctx.font = `500 10px ${FONT_SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(
      absP < 0.05 ? "联络线平衡" : r.pab > 0 ? "A → B 支援" : "B → A 支援",
      (lx1 + lx2) / 2, midY - 26
    );
  }

  function startAgfLoop() {
    if (agfAnim.raf) return;
    agfAnim.lastTs = 0;
    const tick = (ts) => {
      if (activeLab !== "agf") { agfAnim.raf = 0; return; }
      if (!agfAnim.lastTs) agfAnim.lastTs = ts;
      const dt = Math.min(0.05, (ts - agfAnim.lastTs) / 1000);
      agfAnim.lastTs = ts;
      const r = solveAGF(agfState);
      const speed = Math.min(1.15, 0.14 + Math.abs(r.pab) / 95);
      agfAnim.offset = (agfAnim.offset + dt * speed) % 1;
      drawAGF(r);
      agfAnim.raf = requestAnimationFrame(tick);
    };
    agfAnim.raf = requestAnimationFrame(tick);
  }

  function stopAgfLoop() {
    if (agfAnim.raf) {
      cancelAnimationFrame(agfAnim.raf);
      agfAnim.raf = 0;
    }
  }

  function applyAgfPreset(key) {
    const p = AGF_PRESETS[key];
    if (!p) return;
    agfActiveKey = key;
    agfState = { kga: p.kga, kgb: p.kgb, kda: p.kda, kdb: p.kdb, pda: p.pda, pdb: p.pdb, g0a: p.g0a, g0b: p.g0b };
    updateAgfUI();
  }

  agfEls.presetBtns.forEach((b) => b.addEventListener("click", () => applyAgfPreset(b.dataset.agfPreset)));
  ["kga", "kda", "pda", "g0a", "kgb", "kdb", "pdb", "g0b"].forEach((k) => {
    agfEls[k].addEventListener("input", () => {
      agfState[k] = parseFloat(agfEls[k].value);
      agfActiveKey = "";
      updateAgfUI();
    });
  });

  /* --------------------------------------------------------------------------
     Global Redraw & Resize Management
     -------------------------------------------------------------------------- */
  function redrawActive() {
    if (activeLab === "eac") drawEAC(solveEAC(eacState));
    else if (activeLab === "sym") drawSym(computeSym(symState));
    else if (activeLab === "ferranti") drawFerranti(solveFerranti(ferState));
    else if (activeLab === "agf") drawAGF(solveAGF(agfState));
  }

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => redrawActive(), 40);
  });

  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(() => redrawActive());
    document.querySelectorAll(".canvas-wrap").forEach((el) => ro.observe(el));
  }

  /* --------------------------------------------------------------------------
     Init
     -------------------------------------------------------------------------- */
  initTheme();
  updateEacUI();
  updateSymUI();
  updateFerUI();
  updateAgfUI();

  const initialHash = (location.hash || "").replace("#", "");
  switchLab(LABS.includes(initialHash) ? initialHash : "eac");
})();
