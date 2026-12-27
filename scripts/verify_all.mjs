import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadIntoSandbox(sandbox, relPath) {
  const code = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  vm.runInContext(code, sandbox, { filename: relPath });
}

const sandbox = { window: null, globalThis: null, console };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

loadIntoSandbox(sandbox, "data/question_bank.js");
loadIntoSandbox(sandbox, "js/math-render.js");
loadIntoSandbox(sandbox, "js/formulas.js");

const { QUESTION_BANK: qb, MathRender, PSA_FORMULAS, PSA_CALC } = sandbox;
const allQ = [...qb.single_choice, ...qb.multiple_choice, ...qb.fill_blank, ...qb.essay_big];

const errors = [];

// 1. Check XSS safety
const xssOut = MathRender.renderText('<script>alert(1)</script> $\\text{<b>x</b>}$ **ok**');
if (xssOut.includes("<script") || xssOut.includes("<b>x</b>")) {
  errors.push("XSS escape failed: " + xssOut);
}

// 2. Render every question & analysis field and verify zero leaked LaTeX / bare ** / broken HTML entities
const rawCmdRe = /\\(frac|dfrac|dot|tilde|sqrt|Sigma|Delta|delta|circ|angle|parallel|le|leq|ge|geq|neq|times|omega|psi|theta|max|min|text|mathrm|mathbf|sin|cos|lambda|varphi|phi|alpha|beta|pi|approx|propto|ll|gg|begin|end)\b/;
const rawCasesRe = /\b(begincases|endcases)\b/;
const badEntityRe = /&amp;(gt|lt|amp|nbsp|quot);/;

function inspect(label, raw) {
  if (!raw) return;
  const html = MathRender.renderText(raw, false);
  // Strip tags to inspect visible text
  const textOnly = html.replace(/<[^>]+>/g, "");
  if (rawCmdRe.test(textOnly) || rawCasesRe.test(textOnly)) {
    errors.push(`Raw LaTeX command in ${label}: ${textOnly.slice(0, 140)}`);
  }
  if (/\*\*/.test(textOnly)) {
    errors.push(`Raw ** markdown in ${label}: ${textOnly.slice(0, 140)}`);
  }
  if (badEntityRe.test(html)) {
    errors.push(`Double-escaped HTML entity in ${label}: ${html.slice(0, 140)}`);
  }
  // Check unpaired $ in output (ignore escaped \$)
  if (textOnly.includes("$")) {
    errors.push(`Leftover $ in ${label}: ${textOnly.slice(0, 140)}`);
  }
}

for (const q of allQ) {
  inspect(`${q.id}.stem`, q.stem);
  inspect(`${q.id}.answer`, q.answer);
  inspect(`${q.id}.explanation`, q.explanation);
  for (const o of q.options || []) inspect(`${q.id}.opt[${o.key}]`, o.text);
  const a = q.analysis || {};
  inspect(`${q.id}.ana.summary`, a.summary);
  for (const [k, v] of Object.entries(a.option_analysis || {})) inspect(`${q.id}.ana.opt[${k}]`, v);
  for (const [i, v] of (a.blank_analysis || []).entries()) inspect(`${q.id}.ana.blank[${i}]`, v);
  for (const [i, v] of (a.steps || []).entries()) inspect(`${q.id}.ana.steps[${i}]`, v);
  for (const [i, v] of (a.pitfalls || []).entries()) inspect(`${q.id}.ana.pitfalls[${i}]`, v);
}

for (const f of PSA_FORMULAS) {
  inspect(`formula:${f.id}.formula`, f.formula);
  inspect(`formula:${f.id}.meaning`, f.meaning);
  inspect(`formula:${f.id}.pitfall`, f.pitfall);
}

// 3. Numerical assertions for all 5 engineering calculators
function near(actual, expected, tol, label) {
  if (Math.abs(actual - expected) > tol) {
    errors.push(`CALC ${label}: expected ${expected}, got ${actual}`);
  }
}

// Per-unit BG-016 generator check: xG%=27, SN=30, UN=10.5, SB=100, UB=10 -> 0.99225
const puGen = PSA_CALC.perUnit({ type: "gen", SB: 100, UB: 10, SN: 30, UN: 10.5, xPct: 27 });
near(puGen.Xpu, 0.99225, 1e-4, "perUnit gen BG-016");

// Line flow BG-021 AB segment: P=21.53, Q=38.14, R=10, X=20, U=121 -> dU=8.08
const lf = PSA_CALC.lineFlow({ P: 21.53, Q: 38.14, R: 10, X: 20, U: 121 });
near(lf.dU, 8.0835, 0.01, "lineFlow BG-021 dU_AB");

// Tap select BG-030 (step-down)
const tap30 = PSA_CALC.tapSelect({
  mode: "down", R: 9.88, X: 21.825, Pmax: 4.8, Qmax: 3.6, Pmin: 2.4, Qmin: 1.8,
  U1max: 36, U1min: 36, U2max: 10.25, U2min: 10.75, UN1: 35, UN2: 11,
});
near(tap30.dUmax, 3.5998, 0.005, "tapSelect BG-030 dUmax");
near(tap30.Utmax, 34.771, 0.01, "tapSelect BG-030 Utmax");
near(tap30.Utmin, 34.995, 0.01, "tapSelect BG-030 Utmin");
if (tap30.feasible) errors.push("CALC BG-030 should be infeasible (no overlap)");

// Tap select BG-031 (step-up)
const tap31 = PSA_CALC.tapSelect({
  mode: "up", R: 3, X: 48, Pmax: 24, Qmax: 16, Pmin: 13, Qmin: 10,
  U1max: 120, U1min: 110, U2max: 11, U2min: 10, UN1: 121, UN2: 10.5,
});
near(tap31.Utmax, 121.227, 0.01, "tapSelect BG-031 Utmax");
near(tap31.Utmin, 120.454, 0.01, "tapSelect BG-031 Utmin");

// Economic dispatch BG-028
const ed = PSA_CALC.econDispatch({
  Ptotal: 700,
  units: [
    { b: 0.3, c: 0.0007, Pmin: 100, Pmax: 200 },
    { b: 0.3, c: 0.0004, Pmin: 120, Pmax: 250 },
    { b: 0.3, c: 0.00045, Pmin: 150, Pmax: 300 },
  ],
});
near(ed.lambda, 0.5465, 0.001, "econDispatch BG-028 lambda'");
near(ed.P[0], 176.1, 0.15, "econDispatch BG-028 PG1");
near(ed.P[1], 250, 0.01, "econDispatch BG-028 PG2");
near(ed.P[2], 273.9, 0.15, "econDispatch BG-028 PG3");

// Freq control BG-029 base + case 4 (exact -58.403 MW)
const fc0 = PSA_CALC.freqControl({ KGA: 800, KDA: 50, KGB: 700, KDB: 40, dPDA: 100, dPDB: 50, dPG0A: 0, dPG0B: 0 });
near(fc0.df, -0.09434, 1e-4, "freqControl BG-029 base df");
near(fc0.dPAB, -19.811, 0.01, "freqControl BG-029 base dPAB");

const fc4 = PSA_CALC.freqControl({ KGA: 400, KDA: 50, KGB: 700, KDB: 40, dPDA: 100, dPDB: 50, dPG0A: 0, dPG0B: 40 });
near(fc4.df, -0.09244, 1e-4, "freqControl BG-029 (4) df");
near(fc4.dPAB, -58.403, 0.02, "freqControl BG-029 (4) dPAB");

if (errors.length) {
  console.error(`VERIFY FAILED (${errors.length} issues):`);
  for (const e of errors.slice(0, 40)) console.error("  -", e);
  process.exit(1);
}

console.log(`VERIFY PASSED: ${allQ.length} questions + ${PSA_FORMULAS.length} formula cards rendered cleanly (0 raw LaTeX, 0 **, 0 $, XSS safe) + all 5 calculator suites passed.`);
