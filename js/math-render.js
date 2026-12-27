/* ============================================================================
   Offline Zero-Dependency LaTeX & Power-System Math Renderer
   Exposes: window.MathRender = { esc, renderMath, renderText }
   Safe for file:// loading and Node.js CommonJS/global testing.
   ============================================================================ */
(function (root) {
  "use strict";

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const SYMBOLS = {
    // Greek uppercase
    Delta: "Δ", Sigma: "Σ", Omega: "Ω", Phi: "Φ", Psi: "Ψ",
    Lambda: "Λ", Gamma: "Γ", Theta: "Θ", Pi: "Π", Xi: "Ξ",
    // Greek lowercase
    delta: "δ", omega: "ω", theta: "θ", varphi: "φ", phi: "φ",
    psi: "ψ", lambda: "λ", alpha: "α", beta: "β", gamma: "γ",
    pi: "π", mu: "μ", rho: "ρ", sigma: "σ", tau: "τ", eta: "η",
    varepsilon: "ε", epsilon: "ε", kappa: "κ", xi: "ξ", zeta: "ζ",
    // Operators & relations
    circ: "°", angle: "∠", parallel: "∥", perp: "⊥", propto: "∝",
    approx: "≈", sim: "~", neq: "≠", ne: "≠",
    le: "≤", leq: "≤", ge: "≥", geq: "≥", ll: "≪", gg: "≫",
    pm: "±", mp: "∓", times: "×", cdot: "·", div: "÷",
    infty: "∞", partial: "∂", in: "∈", notin: "∉",
    to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒",
    Leftarrow: "⇐", Leftrightarrow: "⇔", leftrightarrow: "↔",
    cdotp: "·", cdots: "⋯", ldots: "…", dots: "…",
    sum: "∑", prod: "∏", int: "∫",
    quad: "\u2003", qquad: "\u2003\u2003",
    // Escaped punctuation
    "%": "%", "{": "{", "}": "}", "_": "_", "$": "$", "&": "&",
    ",": "\u2009", ";": "\u2005", ":": "\u2004", "!": "", " ": "\u00a0",
  };

  const UPRIGHT_FUNCS = new Set([
    "sin", "cos", "tan", "cot", "sec", "csc",
    "arcsin", "arccos", "arctan",
    "ln", "lg", "log", "exp", "max", "min", "lim", "arg", "Re", "Im", "det",
  ]);

  const ACCENTS = {
    dot: { cls: "dot", mark: "˙" },
    ddot: { cls: "ddot", mark: "¨" },
    tilde: { cls: "tilde", mark: "˜" },
    widetilde: { cls: "tilde", mark: "˜" },
    bar: { cls: "bar", mark: "¯" },
    overline: { cls: "bar", mark: "¯" },
    hat: { cls: "hat", mark: "^" },
    vec: { cls: "vec", mark: "→" },
  };

  function renderMath(tex, opts) {
    const src = String(tex == null ? "" : tex);
    const display = Boolean(opts && opts.display);
    let pos = 0;

    function skipSpace() {
      while (pos < src.length && (src[pos] === " " || src[pos] === "\t" || src[pos] === "\n" || src[pos] === "\r")) {
        pos++;
      }
    }

    function readRawGroup() {
      skipSpace();
      if (pos >= src.length) return "";
      if (src[pos] === "{") {
        pos++;
        let depth = 1;
        const start = pos;
        while (pos < src.length && depth > 0) {
          if (src[pos] === "\\") {
            pos += 2;
            continue;
          }
          if (src[pos] === "{") depth++;
          else if (src[pos] === "}") depth--;
          if (depth > 0) pos++;
        }
        const out = src.slice(start, pos);
        if (pos < src.length && src[pos] === "}") pos++;
        return out;
      }
      if (src[pos] === "\\") {
        const start = pos;
        pos++;
        if (pos < src.length && /[A-Za-z]/.test(src[pos])) {
          while (pos < src.length && /[A-Za-z]/.test(src[pos])) pos++;
        } else if (pos < src.length) {
          pos++;
        }
        return src.slice(start, pos);
      }
      return src[pos++];
    }

    function parseGroupOrAtom(upright) {
      skipSpace();
      if (pos >= src.length) return "";
      const ch = src[pos];
      if (ch === "{") {
        pos++;
        const inner = parseExpr("}", upright);
        if (pos < src.length && src[pos] === "}") pos++;
        return inner;
      }
      if (ch === "\\") {
        return parseCommand(upright);
      }
      pos++;
      return renderChar(ch, upright);
    }

    function renderChar(ch, upright) {
      if (ch === "-") return '<span class="math-op">−</span>';
      if (ch === "'" || ch === "′") return "′";
      if (ch === '"') return "″";
      if (ch === "*") return "∗";
      if (!upright && /[A-Za-z]/.test(ch)) {
        return `<var class="math-var">${ch}</var>`;
      }
      return esc(ch);
    }

    function parseCommand(upright) {
      pos++; // skip '\'
      if (pos >= src.length) return "";
      let name = "";
      if (/[A-Za-z]/.test(src[pos])) {
        while (pos < src.length && /[A-Za-z]/.test(src[pos])) {
          name += src[pos++];
        }
      } else {
        name = src[pos++];
      }

      // Sizing / delimiter hints
      if (name === "left" || name === "right" || name === "big" || name === "Big" || name === "bigg" || name === "Bigg") {
        skipSpace();
        if (pos < src.length && src[pos] === ".") {
          pos++;
          return "";
        }
        return "";
      }

      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const num = parseGroupOrAtom(false);
        const den = parseGroupOrAtom(false);
        return `<span class="math-frac"><span class="math-num">${num}</span><span class="math-den">${den}</span></span>`;
      }

      if (name === "sqrt") {
        skipSpace();
        let idxHtml = "";
        if (pos < src.length && src[pos] === "[") {
          pos++;
          let idxTex = "";
          while (pos < src.length && src[pos] !== "]") idxTex += src[pos++];
          if (pos < src.length && src[pos] === "]") pos++;
          idxHtml = `<sup class="math-sqrt-idx">${renderMathInner(idxTex, false)}</sup>`;
        }
        const rad = parseGroupOrAtom(false);
        return `<span class="math-sqrt">${idxHtml}<span class="math-rad">√</span><span class="math-radicand">${rad}</span></span>`;
      }

      if (Object.prototype.hasOwnProperty.call(ACCENTS, name)) {
        const acc = ACCENTS[name];
        const base = parseGroupOrAtom(upright);
        return `<span class="math-accent math-accent-${acc.cls}"><span class="math-accent-mark" aria-hidden="true">${acc.mark}</span><span class="math-accent-base">${base}</span></span>`;
      }

      if (name === "text" || name === "mathrm" || name === "operatorname") {
        const raw = readRawGroup();
        return `<span class="math-text">${esc(raw.replace(/\\%/g, "%").replace(/\\_/g, "_"))}</span>`;
      }
      if (name === "mathbf" || name === "boldsymbol" || name === "bm") {
        const raw = readRawGroup();
        return `<span class="math-bold">${renderMathInner(raw, name === "mathbf")}</span>`;
      }
      if (name === "mathit") {
        const raw = readRawGroup();
        return renderMathInner(raw, false);
      }

      if (name === "begin") {
        const env = readRawGroup().trim();
        const endToken = `\\end{${env}}`;
        const endIdx = src.indexOf(endToken, pos);
        if (endIdx !== -1) {
          const body = src.slice(pos, endIdx);
          pos = endIdx + endToken.length;
          if (env === "cases" || env === "aligned" || env === "array") {
            const rows = body.split(/\\\\/).map((r) => r.trim()).filter(Boolean);
            const rowsHtml = rows
              .map((row) => {
                const cols = row.split("&").map((c) => renderMathInner(c.trim(), false));
                return `<span class="math-case-row">${cols.map((c) => `<span class="math-case-cell">${c}</span>`).join("")}</span>`;
              })
              .join("");
            if (env === "cases") {
              return `<span class="math-cases"><span class="math-case-brace" aria-hidden="true">{</span><span class="math-case-rows">${rowsHtml}</span></span>`;
            }
            return `<span class="math-aligned">${rowsHtml}</span>`;
          }
          return renderMathInner(body, false);
        }
        return "";
      }

      if (UPRIGHT_FUNCS.has(name)) {
        return `<span class="math-func">${name}</span>`;
      }

      if (Object.prototype.hasOwnProperty.call(SYMBOLS, name)) {
        const sym = SYMBOLS[name];
        if (["∑", "∏", "∫", "≈", "≠", "≤", "≥", "≪", "≫", "±", "∓", "×", "÷", "⇒", "⇔", "→", "←", "↔", "∝", "∥", "⊥", "∈", "∉"].includes(sym)) {
          return `<span class="math-sym">${sym}</span>`;
        }
        return esc(sym);
      }

      // Unknown command fallback: render literal name without backslash
      return `<span class="math-text">${esc(name)}</span>`;
    }

    function parseExpr(stopChar, upright) {
      let out = "";
      while (pos < src.length) {
        if (stopChar && src[pos] === stopChar) break;
        const ch = src[pos];
        if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
          pos++;
          continue;
        }
        if (ch === "^" || ch === "_") {
          // Leading orphan script without base
          const isSup = ch === "^";
          pos++;
          const script = parseGroupOrAtom(upright);
          out += isSup ? `<sup>${script}</sup>` : `<sub>${script}</sub>`;
          continue;
        }

        const base = parseGroupOrAtom(upright);

        // Attach following subscripts / superscripts (supports both in any order)
        let sub = null;
        let sup = null;
        while (true) {
          const saved = pos;
          skipSpace();
          if (pos < src.length && src[pos] === "_" && sub === null) {
            pos++;
            sub = parseGroupOrAtom(upright);
          } else if (pos < src.length && src[pos] === "^" && sup === null) {
            pos++;
            sup = parseGroupOrAtom(upright);
          } else {
            pos = saved;
            break;
          }
        }

        if (sub !== null && sup !== null) {
          out += `${base}<span class="math-subsup"><sup>${sup}</sup><sub>${sub}</sub></span>`;
        } else if (sub !== null) {
          out += `${base}<sub>${sub}</sub>`;
        } else if (sup !== null) {
          out += `${base}<sup>${sup}</sup>`;
        } else {
          out += base;
        }
      }
      return out;
    }

    function renderMathInner(subTex, upright) {
      return renderMath(subTex, { display: false, _raw: true, _upright: upright });
    }

    const innerHtml = parseExpr(null, Boolean(opts && opts._upright));
    if (opts && opts._raw) return innerHtml;
    return display
      ? `<span class="math-display">${innerHtml}</span>`
      : `<span class="math-inline">${innerHtml}</span>`;
  }

  /* Format plain-text segment (already checked not inside $...$):
     escapes HTML first, supports [填空n], and legacy bare sub/sup notation.
     (**bold** is applied after segment concatenation so **$...$** works.) */
  function formatPlainSegment(str, isFillStem) {
    let s = esc(str);

    // Legacy bare braced subscripts/superscripts like x_{1Σ}, I_k^{(n)}, 10^{-5}, X_{G*}
    s = s.replace(
      /([A-Za-zδλΔΦφΣΩ0-9])_\{([^}]+)\}\^\{([^}]+)\}/g,
      (_, b, sub, sup) => `${b}<span class="math-subsup"><sup>${sup}</sup><sub>${sub}</sub></span>`
    );
    s = s.replace(/([A-Za-zδλΔΦφΣΩ0-9])\^\{([^}]+)\}/g, (_, b, sup) => `${b}<sup>${sup}</sup>`);
    s = s.replace(/([A-Za-zδλΔΦφΣΩ0-9])_\{([^}]+)\}/g, (_, b, sub) => `${b}<sub>${sub}</sub>`);

    // Legacy bare simple superscripts like U_i^2, PG1^2, e^-t (keep away from URLs/paths)
    s = s.replace(/([A-Za-z0-9δλΔΦφΣΩ\)′'"])\^([0-9]+|′+|''|\*)/g, (_, b, sup) => `${b}<sup>${sup}</sup>`);
    // Greek symbol subscripts (e.g. cosδ_ij, Δx_1)
    s = s.replace(/([δλΔΦφΣΩ])_([A-Za-z0-9Σαβγδ′'*\-]+)(?=[^A-Za-z0-9_]|$)/g, (_, b, sub) => `${b}<sub>${sub}</sub>`);
    // Latin single-letter subscripts (avoid touching SC-001 or paths)
    s = s.replace(
      /(?<![A-Za-z0-9_-])([A-Za-z])_([A-Za-z0-9Σαβγδ′'*\-]+)(?=[^A-Za-z0-9_]|$)/g,
      (_, b, sub) => `${b}<sub>${sub}</sub>`
    );

    if (isFillStem) {
      s = s.replace(/\[填空(\d+)\]/g, (_, n) => `<span class="blank-chip">填空 ${n}</span>`);
    }
    return s;
  }

  function applyBoldAcrossSegments(html) {
    // Allow bold **...** to wrap rendered math spans (e.g. **$U_{N2}=11\text{kV}$**),
    // without crossing blank lines (\n\n).
    return html.replace(/\*\*((?:(?!\n\n)[\s\S])+?)\*\*/g, "<strong>$1</strong>");
  }

  function renderText(input, isFillStem) {
    const str = String(input == null ? "" : input);
    if (!str) return "";

    // Fast path: no dollar signs
    if (str.indexOf("$") === -1) {
      return applyBoldAcrossSegments(formatPlainSegment(str, Boolean(isFillStem)));
    }

    let out = "";
    let i = 0;
    const len = str.length;
    while (i < len) {
      const idx = str.indexOf("$", i);
      if (idx === -1) {
        out += formatPlainSegment(str.slice(i), Boolean(isFillStem));
        break;
      }
      if (idx > 0 && str[idx - 1] === "\\") {
        // Escaped \$
        out += formatPlainSegment(str.slice(i, idx - 1), Boolean(isFillStem)) + "$";
        i = idx + 1;
        continue;
      }
      if (idx > i) {
        out += formatPlainSegment(str.slice(i, idx), Boolean(isFillStem));
      }

      // Display math $$...$$
      if (str[idx + 1] === "$") {
        const end = str.indexOf("$$", idx + 2);
        if (end !== -1) {
          out += renderMath(str.slice(idx + 2, end), { display: true });
          i = end + 2;
          continue;
        }
        out += esc("$$");
        i = idx + 2;
        continue;
      }

      // Inline math $...$ (do not span blank lines)
      let end = idx + 1;
      let found = -1;
      while (end < len) {
        if (str[end] === "\n" && str[end + 1] === "\n") break;
        if (str[end] === "$" && str[end - 1] !== "\\") {
          found = end;
          break;
        }
        end++;
      }
      if (found !== -1 && found > idx + 1) {
        out += renderMath(str.slice(idx + 1, found), { display: false });
        i = found + 1;
      } else {
        out += "$";
        i = idx + 1;
      }
    }
    return applyBoldAcrossSegments(out);
  }

  root.MathRender = { esc, renderMath, renderText };
})(typeof window !== "undefined" ? window : globalThis);
