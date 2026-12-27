#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Export study packs from data/question_bank.json into exports/.

Outputs generated (deterministic, fixed seed=2026):
1. exports/电分高频卡片_Anki导入.tsv
   - Format: UTF-8 (no BOM), LF line endings, Anki 2.1.54+ native directives:
       #separator:tab
       #html:true
       #tags column:4
   - Data rows: exactly 325 rows (1 card per unique question), 4 columns:
       col 1: id    (SC-xxx / MC-xxx / FB-xxx / BG-xxx)
       col 2: front (badge + stem + formatted options for SC/MC + image notes)
       col 3: back  (answer + summary + option/blank analysis or steps/pitfalls)
       col 4: tags  (space-separated chXX, category, source groups, topic tags)
   - Every cell is sanitized: raw text is HTML-escaped first, Markdown **bold**
     is rendered to <b>...</b>, and all tabs/CR/LF are eliminated so no TSV row
     can ever break.
2. exports/期末全真模拟卷A_含答案解析.md
3. exports/期末全真模拟卷B_含答案解析.md
   - Strictly disjoint (0 overlapping question IDs between Paper A and Paper B).
   - 100 points / 120 min each, balanced across all 9 chapters (ch01-ch09):
       一、单项选择题 (25 × 2 = 50 分)
       二、多项选择题 (10 × 2 = 20 分)
       三、填空题     ( 5 × 2 = 10 分)
       四、计算与简答大题 (2 × 10 = 20 分)
   - First half: clean printable exam paper (no answers or hints).
   - Second half: quick answer table, grading rubric, full analyses
     (option_analysis / blank_analysis / steps & pitfalls), and chapter blueprint.
4. exports/32道大题计算模板与公式速背表.md
   - All 32 essay/big questions (BG-001 to BG-032) grouped into 5 types:
     概念简答题 / 额定电压与等值参数计算 / 潮流与调压计算 / 经济分配与调频计算 / 短路电流计算
   - Includes a quick-memorization formula sheet, index table, and per-question
     template card (ID, source, key formula, steps, final answer, pitfalls).
"""

from __future__ import annotations

import html
import json
import random
import re
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
BANK_PATH = ROOT / "data" / "question_bank.json"
OUT_DIR = ROOT / "exports"

SEED = 2026

ANKI_PATH = OUT_DIR / "电分高频卡片_Anki导入.tsv"
PAPER_A_PATH = OUT_DIR / "期末全真模拟卷A_含答案解析.md"
PAPER_B_PATH = OUT_DIR / "期末全真模拟卷B_含答案解析.md"
ESSAY_SHEET_PATH = OUT_DIR / "32道大题计算模板与公式速背表.md"

CATEGORIES = ("single_choice", "multiple_choice", "fill_blank", "essay_big")

CATEGORY_DISPLAY = {
    "single_choice": "单选题",
    "multiple_choice": "多选题",
    "fill_blank": "填空题",
    "essay_big": "大题",
}

CHAPTER_SHORT = {
    "ch01": "第1章 基本概念",
    "ch02": "第2章 元件参数与等值",
    "ch03": "第3章 简单网潮流与控制",
    "ch04": "第4章 复杂网潮流算法",
    "ch05": "第5章 有功与调频",
    "ch06": "第6章 无功与调压",
    "ch07": "第7章 同步机与三相短路",
    "ch08": "第8章 不对称故障分析",
    "ch09": "第9章 电力系统稳定性",
}

# Fixed balanced quotas per paper (total SC=25, MC=10, FB=5, BG=2)
SC_QUOTA = {
    "ch01": 2,
    "ch02": 3,
    "ch03": 3,
    "ch04": 2,
    "ch05": 3,
    "ch06": 3,
    "ch07": 3,
    "ch08": 3,
    "ch09": 3,
}

MC_QUOTA_A = {f"ch0{i}": 1 for i in range(1, 10)}
MC_QUOTA_A["ch06"] = 2

MC_QUOTA_B = {f"ch0{i}": 1 for i in range(1, 10)}
MC_QUOTA_B["ch08"] = 2

FB_QUOTA = {
    "ch02": 3,
    "ch03": 1,
    "ch04": 1,
}

# Self-contained essay/big question pools (complete answers, clear text parameters)
ESSAY_POOL_CORE = ["BG-011", "BG-014", "BG-016", "BG-030", "BG-031"]
ESSAY_POOL_DISPATCH_FREQ = ["BG-028", "BG-029"]

# Explicit grouping of all 32 essay/big questions into 5 required types
ESSAY_GROUPS: list[tuple[str, str, list[str]]] = [
    (
        "一、概念简答题",
        "聚焦输电制式、电网结构、架空线参数物理意义、长线波过程、补偿装置、潮流与环网运行控制等高频简答考点。",
        [
            "BG-001", "BG-002", "BG-003", "BG-004", "BG-005",
            "BG-009", "BG-010", "BG-011", "BG-012", "BG-013",
            "BG-019", "BG-020", "BG-023", "BG-025", "BG-026", "BG-027",
        ],
    ),
    (
        "二、额定电压与等值参数计算",
        "涵盖发电机/变压器额定电压标注、分接头变比、双/三绕组变压器铭牌参数换算、多电压等级有名值与标幺值等值电路及非标准变比变压器计算。",
        ["BG-006", "BG-007", "BG-008", "BG-014", "BG-015", "BG-016", "BG-017"],
    ),
    (
        "三、潮流与调压计算",
        "涵盖变压器铜损铁损分离、110 kV 辐射网前推回代手算、10 kV 配网简化电压损耗、并列变压器循环功率分离及降压/升压变分接头选择与校验。",
        ["BG-018", "BG-021", "BG-022", "BG-024", "BG-030", "BG-031"],
    ),
    (
        "四、经济分配与调频计算",
        "涵盖发电厂多机组等耗量微增率经济分配（含越限锁定重算）及互联两区域一次/二次调频与联络线功率变化计算。",
        ["BG-028", "BG-029"],
    ),
    (
        "五、短路电流计算",
        "涵盖采用标幺制与平均额定电压近似法计算金属性三相短路起始次暂态电流的标准四步法。",
        ["BG-032"],
    ),
]

# Concise key formula / mnemonic per BG ID (grounded in question_bank.json)
ESSAY_META: dict[str, tuple[str, str]] = {
    "BG-001": (
        "高压三相交流输电的理由",
        r"$P=\sqrt{3}UI\cos\varphi,\quad \Delta P=3I^2R=\frac{P^2+Q^2}{U^2}R$；口诀：**高压降损压降、交流易变压、三相省投资**",
    ),
    "BG-002": (
        "热电联产发电厂识别",
        "识别判据：锅炉→汽轮机（同时带动发电机供电 + 抽/背压汽向热力网供热）→ 能源梯级利用，综合热效率 60%–80%+",
    ),
    "BG-003": (
        "台湾电网并入大陆电网方案",
        r"核心约束：异频（大陆 $50\text{Hz}$ vs 台湾 $60\text{Hz}$）+ 跨海长电缆电容充电电流 $\Rightarrow$ **HVDC / VSC-HVDC 异步跨海互联**",
    ),
    "BG-004": (
        "直流输电（HVDC）适用场景",
        "记忆五条：**远距离大容量、地下/海底电缆、异频异步联网、限制短路容量、电力牵引**",
    ),
    "BG-005": (
        "电力系统互联优势",
        "记忆四点：**可靠性与电能质量↑、装机/备用容量↓且利用率↑、便于装设大型机组、动力资源互补提高经济性**",
    ),
    "BG-006": (
        "简单系统额定电压与分接头变比",
        r"$U_{NG}=1.05U_N$；升压变一次 $=U_{NG}$、降压变一次 $=U_N$；二次送电 $=1.1U_N$（近距 $1.05U_N$）；分接头仅调**高压侧**：$U_t=U_{NH}(1\pm \alpha\%)$",
    ),
    "BG-007": (
        "多机多电压等级三绕组系统额定电压",
        r"同 BG-006 规则；三绕组降压变（如 220/110/35 kV）**中、低压两侧均为送电侧**，同取 $1.1U_N$（$220/121/38.5\text{kV}$）",
    ),
    "BG-008": (
        "500 kV 系统额定电压与抽头变比",
        r"关键记住 $500\text{kV}\times 1.1=550\text{kV}$（区别于平均额定电压 $U_{av}=525\text{kV}$）；抽头计算：$U_t=550\times(1+2.5\%)=563.75\text{kV}$",
    ),
    "BG-009": (
        "三相导线间距对电抗与电纳的影响",
        r"$x_1=0.1445\lg\frac{D_m}{r_{eq}}+0.0157$，$\quad b_1=\frac{7.58}{\lg(D_m/r_{eq})}\times10^{-6}\text{S/km}$；$D_m\uparrow \Rightarrow x_1\uparrow,\ b_1\downarrow$",
    ),
    "BG-010": (
        "架空线不采用过多分裂数的原因",
        r"$r_{eq}=\sqrt[n]{r\cdot d^{n-1}}$，$x_1\propto \lg(D_m/r_{eq})$；分裂数 $n$ 处于对数内，增大 $n$ 时电抗下降边际递减而造价激增",
    ),
    "BG-011": (
        "费兰梯效应机理与抑制",
        r"$\Delta \dot{U}\approx \frac{PR+QX}{U}$；空/轻载时 $Q_C>0$（电容注入，$Q<0$）$\Rightarrow \Delta U<0 \Rightarrow U_2>U_1$；抑制：**并联电抗器**",
    ),
    "BG-012": (
        "无损线路（自然功率下）沿线特点",
        r"$Z_c=\sqrt{L_0/C_0},\quad P_n=U_N^2/Z_c$；匹配时：全线 $|U|,|I|$ 处处相等、同相位（$\cos\varphi=1, Q=0$）、相位滞后 $\theta=\beta l$",
    ),
    "BG-013": (
        "线路各类补偿装置作用汇总",
        "并抗：抑空/轻载过电压；并容：重载补无功调压；串抗：限短路电流/分流；串容：抵消感抗提极限与稳定；SVC/STATCOM：快速连续无功调节",
    ),
    "BG-014": (
        "双绕组变压器铭牌参数换算",
        r"$G_T=\frac{\Delta P_0}{1000U_N^2},\ B_T=\frac{I_0\%S_N}{100U_N^2},\ R_T=\frac{\Delta P_s U_N^2}{1000S_N^2},\ X_T=\frac{U_s\%U_N^2}{100S_N}$（kW / MVA / kV）",
    ),
    "BG-015": (
        "三绕组变压器参数换算（非等容量比）",
        r"损耗先折算：$\Delta P_{s(i-j)}=\Delta P'_{s(i-j)}\left(\frac{S_N}{S_{\min}}\right)^2$；再分解 $\Delta P_{s1}=\frac{1}{2}(\Delta P_{s12}+\Delta P_{s13}-\Delta P_{s23})$；$U_{s1}\%$ 同理",
    ),
    "BG-016": (
        "有名值归算与标幺值（精确变比法）对比",
        r"有名值折算：$Z'=Z(k_1\cdots k_m)^2$；标幺值：$x_*=x\frac{S_B}{U_B^2}$、发电机/变压器 $x_*=x_N\frac{S_B}{S_N}\left(\frac{U_N}{U_B}\right)^2$、电抗器 $x_*=\frac{x_R\%}{100}\frac{U_N}{\sqrt{3}I_N}\frac{S_B}{U_B^2}$",
    ),
    "BG-017": (
        "非标准变比变压器 Γ / π 等值电路",
        r"归算一次侧：$k_*=k/k_B$；$\Gamma$ 形或 $\pi$ 形等值串/并联导纳随变比变化：$Y_{10}=\frac{k-1}{k Z_T},\ Y_{20}=\frac{1-k}{k^2 Z_T}$（按实际侧约定），再由分压求解 $U_D$",
    ),
    "BG-018": (
        "变压器满载铜损与铁损分离",
        r"$\Delta P=\beta^2 P_{CuN}+P_0$；满载 $A=x+y$，半载 $C=\frac{x}{4}+y \Rightarrow x=\frac{4}{3}(A-C),\ y=\frac{4C-A}{3}$",
    ),
    "BG-019": (
        "潮流计算概念、目的与常用方法",
        "目的：校核电压/过载/网损/稳定初值；常用方法：**前推回代法（辐射网）、高斯-赛德尔法、牛顿-拉夫逊法、P-Q 分解法**",
    ),
    "BG-020": (
        "含 PV 节点的前推回代法步骤",
        r"初值 $U_i, Q_i^{(0)}$ → 反向回代求 $S$ → 正向前推求 $U$ → 按 $Q_i^{(k+1)}=Q_i^{(k)}+\Delta Q_i$ 修正 PV 节点无功（并校验 $Q_{\min}\le Q_i\le Q_{\max}$）",
    ),
    "BG-021": (
        "110 kV 辐射网一轮前推回代计算",
        r"回代（用 $U_N$）：$\Delta \tilde{S}=\frac{P^2+Q^2}{U_N^2}(R+jX)$；前推（用首端 $U_A$）：$\Delta U=\frac{PR+QX}{U_{\text{首}}}$；口诀：**回代用额压，前推用实压**",
    ),
    "BG-022": (
        "10 kV 配电网简化最大电压损耗",
        r"忽略网损直接叠加支路功率；各段 $\Delta U_i=\frac{P_iR_i+Q_iX_i}{U_N}$（kW/kvar、Ω、kV 得 V）；比较各末端累加路径取最大",
    ),
    "BG-023": (
        "多电压等级配电网三种处理方法",
        "三种方法：**有名值归算法、标幺值法（精确变比/平均额定电压近似）、含理想变压器等值电路法**",
    ),
    "BG-024": (
        "内阻相同、变比不同并列变压器循环功率",
        r"$S_1=S_{LD}+S_c,\ S_2=S_{LD}-S_c \Rightarrow S_c=\frac{S_1-S_2}{2},\quad S_{LD}=\frac{S_1+S_2}{2}$（循环功率仅在环路内流动，不降低总供电能力但增损）",
    ),
    "BG-025": (
        "新旧变压器并列运行过载分析",
        r"功率按阻抗反比分担：$\frac{S_1}{S_2}=\frac{Z_{T2}}{Z_{T1}}$（同变比）；新变内阻小 → **新变易先过载**；措施：调分接头/串电抗/解列/换容",
    ),
    "BG-026": (
        "最优潮流分布与安全潮流分布",
        r"经济（最优）分布：$\min \Delta P_{\Sigma}$；均一网（同质网，$X/R$ 相同）环网自然分布即为经济分布；安全分布依靠调整阻抗或注入循环功率避开薄弱支路过载",
    ),
    "BG-027": (
        "高压环网过载潮流转移方法",
        "两条主线：**改阻抗**（轻载串容、过载串抗、FACTS）+ **造循环功率**（纵/横向加压器/移相器 PST、OLTC 调变比）+ 解环/改运行方式（原课件无答案，已按教材补充）",
    ),
    "BG-028": (
        "三台机组有功功率经济分配",
        r"等耗量微增率：$b_i=\frac{dF_i}{dP_{Gi}}=\lambda$，$\sum P_{Gi}=P_L$；若某机组越限，**锁定边界**后用剩余负荷对未越限机组**重算 $\lambda'$**",
    ),
    "BG-029": (
        "互联两区域一次/二次调频与联络线功率",
        r"$K_A=K_{GA}+K_{DA},\ K_B=K_{GB}+K_{DB}$；$\Delta f=-\frac{(\Delta P_{DA}-\Delta P_{G0A})+(\Delta P_{DB}-\Delta P_{G0B})}{K_A+K_B}$；$\Delta P_{AB}=\frac{K_A(\Delta P_{DB}-\Delta P_{G0B})-K_B(\Delta P_{DA}-\Delta P_{G0A})}{K_A+K_B}$（附课件勘误）",
    ),
    "BG-030": (
        "35 kV 电网降压变分接头选择",
        r"$\Delta U=\frac{PR+QX}{U_1}$；降压变：$U_t=\frac{U_1-\Delta U}{U_2}\cdot U_{N2}$；联立重载 $U_{t\max}$ 与轻载 $U_{t\min}$ 判交集（**低压母线 10 kV $\Rightarrow U_{N2}=11\text{kV}$**）",
    ),
    "BG-031": (
        "升压变压器分接头选择与逆调压校验",
        r"$\Delta U=\frac{PR+QX}{U_{\text{高}}}$；升压变：$U_t=\frac{U_{\text{高}}+\Delta U}{U_G}\cdot U_{NG}$；逆调压：**高峰取 $U_{G\max}$、低谷取 $U_{G\min}$**，选档后反算校验",
    ),
    "BG-032": (
        "三相短路起始次暂态电流（标幺制法）",
        r"取 $S_B=100\text{MVA}, U_B=U_{av}$ → 求各 $x_*$ 化简得 $x_{\Sigma*}$ → $I_{f*}=\frac{E''_*}{x_{\Sigma*}}=\frac{1}{x_{\Sigma*}}$ → $I_f=I_{f*}\cdot \frac{S_B}{\sqrt{3}U_{av,f}}$（用**短路点**基准电压）",
    ),
}


def load_bank(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    total = sum(len(data[c]) for c in CATEGORIES)
    if total != 325:
        raise ValueError(f"Expected 325 questions, got {total}")
    return data


def sanitize_single_line(text: str) -> str:
    return re.sub(r"[\t\r\n]+", " ", text).strip()


def md_to_anki_html(text: str) -> str:
    """Escape raw HTML first, convert **bold** to <b>...</b>, preserve line breaks as <br>."""
    if not text:
        return ""
    s = str(text).replace("\r\n", "\n").replace("\r", "\n").replace("\t", " ")
    s = html.escape(s, quote=False)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = s.replace("\n", "<br>")
    return s.strip()


def format_anki_tags(q: dict[str, Any]) -> str:
    raw_tags: list[str] = [q["chapter_id"], q["category"]]
    for sg in q.get("source_groups") or []:
        raw_tags.append(sg)
    if q.get("also_in"):
        raw_tags.append("高频重复考点")
    if q.get("stem_images") or q.get("has_image_options"):
        raw_tags.append("含图题")
    for t in q.get("tags") or []:
        raw_tags.append(t)

    cleaned: list[str] = []
    seen: set[str] = set()
    for tag in raw_tags:
        t = re.sub(r"[\s\t\r\n]+", "_", str(tag).strip())
        if t and t not in seen:
            seen.add(t)
            cleaned.append(t)
    return " ".join(cleaned)


def build_anki_front(q: dict[str, Any]) -> str:
    parts: list[str] = []
    ch_label = CHAPTER_SHORT.get(q["chapter_id"], q["chapter_title"])
    cat_label = CATEGORY_DISPLAY.get(q["category"], q.get("category_label", ""))
    src = q.get("source", "")
    freq_badge = " · 课堂测试" if "课堂测试" in (q.get("source_groups") or []) else ""
    parts.append(
        f'<div style="color:#475569;font-size:12px;margin-bottom:6px;">'
        f'[{html.escape(cat_label)}] {html.escape(ch_label)} | {html.escape(src)}{html.escape(freq_badge)}'
        f'</div>'
    )
    parts.append(f'<div>{md_to_anki_html(q.get("stem", ""))}</div>')

    stem_imgs = q.get("stem_images") or []
    if stem_imgs:
        img_note = "、".join(Path(p).name for p in stem_imgs)
        parts.append(
            f'<div style="color:#b45309;font-size:12px;margin-top:4px;">'
            f'<i>[附图提醒：含 {len(stem_imgs)} 张题图（{html.escape(img_note)}），请配合网页题库或原课件图查看]</i>'
            f'</div>'
        )
    if q.get("has_image_options"):
        parts.append(
            '<div style="color:#b45309;font-size:12px;margin-top:2px;">'
            '<i>[图片选项提醒：本题选项含图/公式截图，请配合原图对照]</i>'
            '</div>'
        )

    options = q.get("options") or []
    if q["category"] in ("single_choice", "multiple_choice") and options:
        opt_lines: list[str] = []
        for opt in options:
            key = html.escape(str(opt.get("key", "")))
            txt = md_to_anki_html(opt.get("text", ""))
            imgs = opt.get("images") or []
            if imgs and not txt:
                txt = f'<i>[图片选项：{html.escape(", ".join(Path(p).name for p in imgs))}]</i>'
            elif imgs:
                txt = f'{txt} <i>[附选项图]</i>'
            opt_lines.append(f'<b>{key}.</b> {txt}')
        parts.append('<div style="margin-top:8px;">' + "<br>".join(opt_lines) + "</div>")

    return "".join(parts)


def build_anki_back(q: dict[str, Any]) -> str:
    parts: list[str] = []
    ans = (q.get("answer") or "").strip()
    if ans:
        parts.append(f'<div><b>【参考答案】</b>{md_to_anki_html(ans)}</div>')
    elif q.get("answer_missing"):
        parts.append('<div><b>【参考答案】</b><i>原课件未配置官方答案，详见下方补充要点。</i></div>')

    if q.get("answer_images") or q.get("solution_slides"):
        n_ai = len(q.get("answer_images") or [])
        n_ss = len(q.get("solution_slides") or [])
        notes = []
        if n_ai:
            notes.append(f"{n_ai} 张答案图")
        if n_ss:
            notes.append(f"{n_ss} 页解答幻灯片")
        parts.append(
            f'<div style="color:#64748b;font-size:12px;"><i>[附带原图：{"、".join(notes)}]</i></div>'
        )

    analysis = q.get("analysis") or {}
    summary = (analysis.get("summary") or "").strip()
    if summary:
        parts.append(f'<div style="margin-top:6px;"><b>【核心解析】</b>{md_to_anki_html(summary)}</div>')

    expl = (q.get("explanation") or "").strip()
    if expl and expl != summary:
        parts.append(f'<div style="margin-top:4px;color:#334155;"><b>【课堂提示】</b>{md_to_anki_html(expl)}</div>')

    cat = q["category"]
    if cat in ("single_choice", "multiple_choice"):
        opt_ana = analysis.get("option_analysis") or {}
        if opt_ana:
            items = [
                f"<b>{html.escape(str(k))}</b>：{md_to_anki_html(v)}"
                for k, v in opt_ana.items()
            ]
            parts.append('<div style="margin-top:6px;"><b>【选项辨析】</b><br>' + "<br>".join(items) + "</div>")
    elif cat == "fill_blank":
        blanks = analysis.get("blank_analysis") or []
        if blanks:
            items = [md_to_anki_html(b) for b in blanks]
            parts.append('<div style="margin-top:6px;"><b>【逐空解析】</b><br>' + "<br>".join(items) + "</div>")
    elif cat == "essay_big":
        steps = analysis.get("steps") or []
        if steps:
            step_lines = [f"{i}. {md_to_anki_html(s)}" for i, s in enumerate(steps, 1)]
            parts.append('<div style="margin-top:6px;"><b>【关键步骤】</b><br>' + "<br>".join(step_lines) + "</div>")
        pitfalls = analysis.get("pitfalls") or []
        if pitfalls:
            pit_lines = [f"• {md_to_anki_html(p)}" for p in pitfalls]
            parts.append('<div style="margin-top:6px;color:#9a3412;"><b>【易错点】</b><br>' + "<br>".join(pit_lines) + "</div>")

    return "".join(parts)


def export_anki_tsv(bank: dict[str, Any], out_path: Path) -> int:
    lines: list[str] = [
        "#separator:tab",
        "#html:true",
        "#tags column:4",
    ]
    count = 0
    for cat in CATEGORIES:
        for q in bank[cat]:
            qid = sanitize_single_line(q["id"])
            front = sanitize_single_line(build_anki_front(q))
            back = sanitize_single_line(build_anki_back(q))
            tags = sanitize_single_line(format_anki_tags(q))
            row = f"{qid}\t{front}\t{back}\t{tags}"
            if row.count("\t") != 3:
                raise RuntimeError(f"Broken TSV row for {qid}")
            lines.append(row)
            count += 1

    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    return count


def _pick_disjoint_by_chapter(
    items: list[dict[str, Any]],
    quota_a: dict[str, int],
    quota_b: dict[str, int],
    rng: random.Random,
    prefer_text_only: bool = True,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Deterministically pick disjoint subsets for Paper A and Paper B by chapter."""
    by_ch: dict[str, list[dict[str, Any]]] = {}
    for q in items:
        if prefer_text_only and (q.get("stem_images") or q.get("has_image_options")):
            continue
        by_ch.setdefault(q["chapter_id"], []).append(q)

    # Sort deterministically, then shuffle within priority tiers (classroom test first)
    a_out: list[dict[str, Any]] = []
    b_out: list[dict[str, Any]] = []
    all_chs = sorted(set(quota_a.keys()) | set(quota_b.keys()))
    for ch in all_chs:
        na = quota_a.get(ch, 0)
        nb = quota_b.get(ch, 0)
        pool = sorted(by_ch.get(ch, []), key=lambda x: x["id"])
        if len(pool) < na + nb:
            raise ValueError(f"Not enough items in {ch}: need {na + nb}, have {len(pool)}")
        tier1 = [q for q in pool if "课堂测试" in (q.get("source_groups") or [])]
        tier2 = [q for q in pool if "课堂测试" not in (q.get("source_groups") or [])]
        rng.shuffle(tier1)
        rng.shuffle(tier2)
        combined = tier1 + tier2
        # Interleave assignment so both papers get balanced high-frequency coverage
        chosen = combined[: na + nb]
        a_slice: list[dict[str, Any]] = []
        b_slice: list[dict[str, Any]] = []
        for idx, q in enumerate(chosen):
            if idx % 2 == 0 and len(a_slice) < na:
                a_slice.append(q)
            elif len(b_slice) < nb:
                b_slice.append(q)
            else:
                a_slice.append(q)
        a_out.extend(a_slice)
        b_out.extend(b_slice)

    # Order within paper by chapter then ID for clean exam progression
    a_out.sort(key=lambda x: (x["chapter_id"], x["id"]))
    b_out.sort(key=lambda x: (x["chapter_id"], x["id"]))
    return a_out, b_out


def select_exam_papers(
    bank: dict[str, Any], seed: int = SEED
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, list[dict[str, Any]]]]:
    rng = random.Random(seed)
    sc_a, sc_b = _pick_disjoint_by_chapter(bank["single_choice"], SC_QUOTA, SC_QUOTA, rng, True)
    mc_a, mc_b = _pick_disjoint_by_chapter(bank["multiple_choice"], MC_QUOTA_A, MC_QUOTA_B, rng, True)
    fb_a, fb_b = _pick_disjoint_by_chapter(bank["fill_blank"], FB_QUOTA, FB_QUOTA, rng, True)

    bg_map = {q["id"]: q for q in bank["essay_big"]}
    pool_core = [bg_map[bid] for bid in ESSAY_POOL_CORE]
    pool_df = [bg_map[bid] for bid in ESSAY_POOL_DISPATCH_FREQ]
    for q in pool_core + pool_df:
        if q.get("answer_missing"):
            raise ValueError(f"Essay {q['id']} is missing answer")
    rng.shuffle(pool_core)
    rng.shuffle(pool_df)
    bg_a = [pool_core[0], pool_df[0]]
    bg_b = [pool_core[1], pool_df[1]]
    bg_a.sort(key=lambda x: (x["chapter_id"], x["id"]))
    bg_b.sort(key=lambda x: (x["chapter_id"], x["id"]))

    paper_a = {
        "single_choice": sc_a,
        "multiple_choice": mc_a,
        "fill_blank": fb_a,
        "essay_big": bg_a,
    }
    paper_b = {
        "single_choice": sc_b,
        "multiple_choice": mc_b,
        "fill_blank": fb_b,
        "essay_big": bg_b,
    }
    return paper_a, paper_b


def clean_exam_stem(stem: str) -> str:
    """Strip original slide question number prefix like '1、' or '5-8 ' for clean numbering."""
    s = stem.strip()
    s = re.sub(r"^\d+\s*[、.．]\s*", "", s)
    s = re.sub(r"^\d+-\d+\s+", "", s)
    return s.strip()


def format_md_blanks(stem: str) -> str:
    """Convert [填空1] markers into clean printable blanks."""
    return re.sub(r"\[填空\d+\]", "________", stem)


def format_choice_stem(stem: str) -> str:
    s = clean_exam_stem(stem).replace("\n", "\n> ")
    has_blank_paren = bool(re.search(r"[（(][\s\u3000_]*[)）]", s))
    return s if has_blank_paren else f"{s}（　　）"


def render_paper_markdown(
    paper: dict[str, list[dict[str, Any]]],
    label: str,
    seed: int,
) -> str:
    lines: list[str] = []
    lines.append(f"# 《电力系统分析》期末全真模拟卷（{label}卷）")
    lines.append("")
    lines.append("> **课程**：电力系统分析（2026秋）  ")
    lines.append("> **考试时间**：120 分钟　|　**满分**：100 分　|　**形式**：闭卷（可使用无编程科学计算器）  ")
    lines.append(f"> **抽卷方式**：固定随机种子 `seed={seed}`（A/B 两卷题目严格零重复，全覆盖第 1–9 章）")
    lines.append("")
    lines.append("| 题型 | 一、单项选择题 | 二、多项选择题 | 三、填空题 | 四、计算与简答大题 | 合计 |")
    lines.append("| --- | :---: | :---: | :---: | :---: | :---: |")
    lines.append("| 题量 | 25 题 | 10 题 | 5 题 | 2 题 | 42 题 |")
    lines.append("| 分值 | 50 分 | 20 分 | 10 分 | 20 分 | 100 分 |")
    lines.append("| 得分 |  |  |  |  |  |")
    lines.append("")
    lines.append("**答题说明**：请将选择题、填空题答案填写在对应题号处；计算题须写出关键公式、代入过程、单位与最终结论。**本页及上半部分为纯净打印试卷，参考答案与详细解析位于下半部分分隔线之后。**")
    lines.append("")
    lines.append("---")
    lines.append("")

    # Section I: Single Choice
    lines.append("## 一、单项选择题（本大题共 25 小题，每小题 2 分，共 50 分）")
    lines.append("")
    lines.append("*在每小题列出的选项中只有一个符合题目要求，错选、多选或未选均不得分。*")
    lines.append("")
    for idx, q in enumerate(paper["single_choice"], 1):
        lines.append(f"**{idx}.** {format_choice_stem(q['stem'])}")
        lines.append("")
        for opt in q.get("options") or []:
            lines.append(f"- {opt['key']}. {opt['text']}")
        lines.append("")

    # Section II: Multiple Choice
    lines.append("## 二、多项选择题（本大题共 10 小题，每小题 2 分，共 20 分）")
    lines.append("")
    lines.append("*在每小题列出的选项中至少有两个符合题目要求，全部选对得 2 分，错选、多选或漏选均不得分。*")
    lines.append("")
    for idx, q in enumerate(paper["multiple_choice"], 1):
        lines.append(f"**{idx}.** {format_choice_stem(q['stem'])}")
        lines.append("")
        for opt in q.get("options") or []:
            lines.append(f"- {opt['key']}. {opt['text']}")
        lines.append("")

    # Section III: Fill in the Blank
    lines.append("## 三、填空题（本大题共 5 小题，每小题 2 分，共 10 分）")
    lines.append("")
    lines.append("*请在横线处填入最准确的专业术语或数值；多空题每题合计 2 分，按空均分。*")
    lines.append("")
    for idx, q in enumerate(paper["fill_blank"], 1):
        stem = format_md_blanks(clean_exam_stem(q["stem"]))
        stem = stem.replace("\n", "  \n")
        lines.append(f"**{idx}.** {stem}")
        lines.append("")

    # Section IV: Essay / Big Calculation
    lines.append("## 四、计算与简答大题（本大题共 2 小题，每小题 10 分，共 20 分）")
    lines.append("")
    lines.append("*要求写出必要的公式、计算步骤、物理单位及最终校验/结论。*")
    lines.append("")
    for idx, q in enumerate(paper["essay_big"], 1):
        stem = clean_exam_stem(q["stem"]).replace("\n", "  \n")
        lines.append(f"**{idx}.** （10 分）{stem}")
        lines.append("")
        imgs = q.get("stem_images") or []
        if imgs:
            img_refs = " ".join(f"[原题参考图 {j}](../{p})" for j, p in enumerate(imgs, 1))
            lines.append(f"> *附图（供参考，不涉及答案）：*{img_refs}")
            lines.append("")
        lines.append("<br><br><br><br>")
        lines.append("")

    # ================= Divider to Answer & Analysis Section =================
    lines.append("---")
    lines.append("")
    lines.append('<div style="page-break-before: always;"></div>')
    lines.append("")
    lines.append(f"# {label}卷 参考答案、评分标准与详细解析")
    lines.append("")

    # Quick Answer Key Table
    lines.append("## 答案速查表")
    lines.append("")
    lines.append("### 一、单项选择题（每题 2 分，共 50 分）")
    lines.append("")
    for start in range(0, 25, 5):
        chunk = paper["single_choice"][start:start + 5]
        header = "| 题号 | " + " | ".join(str(start + j + 1) for j in range(len(chunk))) + " |"
        sep = "| --- | " + " | ".join(":---:" for _ in chunk) + " |"
        ans_row = "| 答案 | " + " | ".join(f"**{q['answer']}**" for q in chunk) + " |"
        id_row = "| 题库ID | " + " | ".join(f"`{q['id']}`" for q in chunk) + " |"
        lines.extend([header, sep, ans_row, id_row, ""])

    lines.append("### 二、多项选择题（每题 2 分，共 20 分）")
    lines.append("")
    for start in range(0, 10, 5):
        chunk = paper["multiple_choice"][start:start + 5]
        header = "| 题号 | " + " | ".join(str(start + j + 1) for j in range(len(chunk))) + " |"
        sep = "| --- | " + " | ".join(":---:" for _ in chunk) + " |"
        ans_row = "| 答案 | " + " | ".join(f"**{q['answer']}**" for q in chunk) + " |"
        id_row = "| 题库ID | " + " | ".join(f"`{q['id']}`" for q in chunk) + " |"
        lines.extend([header, sep, ans_row, id_row, ""])

    lines.append("### 三、填空题（每题 2 分，共 10 分）")
    lines.append("")
    lines.append("| 题号 | 题库ID | 参考答案 | 章节 |")
    lines.append("| :---: | :---: | --- | --- |")
    for idx, q in enumerate(paper["fill_blank"], 1):
        lines.append(f"| {idx} | `{q['id']}` | **{q['answer']}** | {CHAPTER_SHORT.get(q['chapter_id'], q['chapter_id'])} |")
    lines.append("")

    lines.append("### 四、计算与简答大题（每题 10 分，共 20 分）")
    lines.append("")
    lines.append("| 题号 | 题库ID | 章节 | 评分口径 |")
    lines.append("| :---: | :---: | --- | --- |")
    for idx, q in enumerate(paper["essay_big"], 1):
        n_steps = max(len((q.get("analysis") or {}).get("steps") or []), 1)
        lines.append(f"| {idx} | `{q['id']}` | {CHAPTER_SHORT.get(q['chapter_id'], q['chapter_id'])} | 分 {n_steps} 步给分（公式、代入、结果与校验/结论合计 10 分） |")
    lines.append("")

    # Chapter Blueprint Table
    ch_counts: dict[str, Counter[str]] = {f"ch0{i}": Counter() for i in range(1, 10)}
    for cat in CATEGORIES:
        for q in paper[cat]:
            ch_counts[q["chapter_id"]][cat] += 1
    lines.append("### 试卷双向细目表（章节与题型分布）")
    lines.append("")
    lines.append("| 章节 | 单选 (2分) | 多选 (2分) | 填空 (2分) | 大题 (10分) | 题数 | 分值 |")
    lines.append("| --- | :---: | :---: | :---: | :---: | :---: | :---: |")
    tot_q = 0
    tot_pts = 0
    for ch in sorted(ch_counts):
        c = ch_counts[ch]
        nq = sum(c.values())
        pts = c["single_choice"] * 2 + c["multiple_choice"] * 2 + c["fill_blank"] * 2 + c["essay_big"] * 10
        tot_q += nq
        tot_pts += pts
        lines.append(
            f"| {CHAPTER_SHORT[ch]} | {c['single_choice']} | {c['multiple_choice']} | {c['fill_blank']} | {c['essay_big']} | {nq} | {pts} |"
        )
    lines.append(f"| **合计** | **25** | **10** | **5** | **2** | **{tot_q}** | **{tot_pts}** |")
    lines.append("")
    lines.append("---")
    lines.append("")

    # Detailed analyses
    lines.append("## 一、单项选择题逐题解析（50 分）")
    lines.append("")
    for idx, q in enumerate(paper["single_choice"], 1):
        ana = q.get("analysis") or {}
        lines.append(f"### {idx}. `{q['id']}`｜答案：**{q['answer']}**（2 分）｜{CHAPTER_SHORT[q['chapter_id']]}｜来源：{q['source']}")
        lines.append("")
        if ana.get("summary"):
            lines.append(f"- **核心解析**：{ana['summary']}")
        if q.get("explanation"):
            lines.append(f"- **原课件提示**：{q['explanation']}")
        opt_ana = ana.get("option_analysis") or {}
        if opt_ana:
            lines.append("- **逐项辨析**：")
            for k, v in opt_ana.items():
                mark = "✓" if k in (q.get("answer_list") or []) else "✗"
                lines.append(f"  - **{k}**（{mark}）：{v}")
        lines.append("")

    lines.append("## 二、多项选择题逐题解析（20 分）")
    lines.append("")
    lines.append("> **评分标准**：全对得 2 分，多选、少选、错选均得 0 分。")
    lines.append("")
    for idx, q in enumerate(paper["multiple_choice"], 1):
        ana = q.get("analysis") or {}
        lines.append(f"### {idx}. `{q['id']}`｜答案：**{q['answer']}**（2 分）｜{CHAPTER_SHORT[q['chapter_id']]}｜来源：{q['source']}")
        lines.append("")
        if ana.get("summary"):
            lines.append(f"- **核心解析**：{ana['summary']}")
        if q.get("explanation"):
            lines.append(f"- **原课件提示**：{q['explanation']}")
        opt_ana = ana.get("option_analysis") or {}
        if opt_ana:
            lines.append("- **逐项辨析**：")
            for k, v in opt_ana.items():
                mark = "✓" if k in (q.get("answer_list") or []) else "✗"
                lines.append(f"  - **{k}**（{mark}）：{v}")
        lines.append("")

    lines.append("## 三、填空题逐题解析（10 分）")
    lines.append("")
    for idx, q in enumerate(paper["fill_blank"], 1):
        ana = q.get("analysis") or {}
        n_blanks = max(len(re.findall(r"\[填空\d+\]", q["stem"])), 1)
        per_blank = round(2.0 / n_blanks, 2)
        lines.append(f"### {idx}. `{q['id']}`｜答案：**{q['answer']}**（2 分，共 {n_blanks} 空，约 {per_blank} 分/空）｜{CHAPTER_SHORT[q['chapter_id']]}｜来源：{q['source']}")
        lines.append("")
        if ana.get("summary"):
            lines.append(f"- **核心解析**：{ana['summary']}")
        for b in ana.get("blank_analysis") or []:
            lines.append(f"- {b}")
        lines.append("")

    lines.append("## 四、计算与简答大题评分标准与详细解析（20 分）")
    lines.append("")
    for idx, q in enumerate(paper["essay_big"], 1):
        ana = q.get("analysis") or {}
        steps = ana.get("steps") or []
        pitfalls = ana.get("pitfalls") or []
        lines.append(f"### {idx}. `{q['id']}`｜{ESSAY_META[q['id']][0]}（10 分）｜{CHAPTER_SHORT[q['chapter_id']]}｜来源：{q['source']}")
        lines.append("")
        if q.get("also_in"):
            lines.append(f"> **高频关联**：亦见于 {'；'.join(q['also_in'])}")
            lines.append("")
        lines.append(f"**标准参考答案**：")
        lines.append("")
        for ans_line in q["answer"].splitlines():
            lines.append(f"> {ans_line}")
        lines.append("")
        if ana.get("summary"):
            lines.append(f"**解题思路**：{ana['summary']}")
            lines.append("")
        if steps:
            # Distribute 10 points cleanly across steps (integer points summing to 10)
            n = len(steps)
            base, rem = divmod(10, n)
            pts_list = [base + (1 if i < rem else 0) for i in range(n)]
            lines.append("**分步给分标准与过程**：")
            lines.append("")
            for si, (st, sp) in enumerate(zip(steps, pts_list), 1):
                lines.append(f"{si}. **（{sp} 分）** {st}")
            lines.append("")
        if pitfalls:
            lines.append("**易错提示与阅卷提醒**：")
            lines.append("")
            for p in pitfalls:
                lines.append(f"- ⚠️ {p}")
            lines.append("")
        refs = []
        for p in q.get("answer_images") or []:
            refs.append(f"[答案图](../{p})")
        for p in q.get("solution_slides") or []:
            refs.append(f"[补充解答页](../{p})")
        if refs:
            lines.append(f"**原课件解答图链接**：{' · '.join(refs)}")
            lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def export_essay_templates(bank: dict[str, Any], out_path: Path) -> int:
    bg_map = {q["id"]: q for q in bank["essay_big"]}
    grouped_ids = [bid for _, _, ids in ESSAY_GROUPS for bid in ids]
    if sorted(grouped_ids) != sorted(bg_map.keys()) or len(grouped_ids) != 32:
        raise ValueError("ESSAY_GROUPS must contain every BG-001..BG-032 exactly once")

    lines: list[str] = []
    lines.append("# 《电力系统分析》32 道大题计算模板与公式速背表")
    lines.append("")
    lines.append("> **数据来源**：`data/question_bank.json`（涵盖 `BG-001`–`BG-032` 全部 32 道大题）  ")
    lines.append("> **用法建议**：考前先背「通用高频公式速背卡」，再按 5 大题型过一遍每道题的**关键公式 / 标准步骤 / 最终答案 / 易错点**。注：`BG-027` 原雨课堂课件未附答案，已按教材完整要点补充；`BG-029` 第（4）问原课件存在抄算误值，已标注勘误。")
    lines.append("")

    # Quick-memorization cheat sheet
    lines.append("## 考前 10 分钟通用高频公式速背卡")
    lines.append("")
    lines.append("### 1. 额定电压与平均额定电压（$U_{av}=1.05U_N$）")
    lines.append("")
    lines.append("| 标称电压等级 $U_N$ (kV) | 3 | 6 | 10 | 35 | 110 | 220 | 330 | 500 |")
    lines.append("| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |")
    lines.append("| 发电机额定 $U_{NG}$ (kV) | 3.15 | 6.3 | 10.5 | — | — | — | — | — |")
    lines.append("| 升压变高压侧 $1.1U_N$ (kV) | — | — | 11 | 38.5 | 121 | 242 | 363 | 550 |")
    lines.append("| 平均额定电压 $U_{av}$ (kV) | 3.15 | 6.3 | 10.5 | 37 | 115 | 230 | 345 | 525 |")
    lines.append("")
    lines.append("> **口诀**：用电等于线，发电高 5%；升压一次等发电，降压一次等于线，送电二次高 10%（近距 5%）；**抽头永远调高压侧**。")
    lines.append("")
    lines.append("### 2. 元件参数与标幺值核心公式（单位：MW/MVA、kW、kV、Ω）")
    lines.append("")
    lines.append("- **双绕组变压器**：")
    lines.append(r"  $$G_T=\frac{\Delta P_0}{1000U_N^2},\quad B_T=\frac{I_0\% S_N}{100U_N^2},\quad R_T=\frac{\Delta P_s U_N^2}{1000S_N^2},\quad X_T=\frac{U_s\% U_N^2}{100S_N}$$")
    lines.append(r"- **三绕组变压器**（若容量比非 100/100/100，短路损耗先按 $(S_N/S_{\min})^2$ 折算）：")
    lines.append(r"  $$\Delta P_{s1}=\frac{1}{2}\big(\Delta P_{s(1-2)}+\Delta P_{s(1-3)}-\Delta P_{s(2-3)}\big),\quad U_{s1}\%=\frac{1}{2}\big(U_{s(1-2)}\%+U_{s(1-3)}\%-U_{s(2-3)}\%\big)$$")
    lines.append("- **标幺值换算**：")
    lines.append(r"  $$x_{l*}=x_l\frac{S_B}{U_B^2},\quad x_{G/T*}=x_{N*}\frac{S_B}{S_N}\left(\frac{U_N}{U_B}\right)^2,\quad I_B=\frac{S_B}{\sqrt{3}U_B}$$")
    lines.append("")
    lines.append("### 3. 潮流、电压损耗、调压与经济调频")
    lines.append("")
    lines.append(r"- **电压损耗 / 功率损耗**：$\Delta U=\frac{PR+QX}{U}$，$\Delta P+j\Delta Q=\frac{P^2+Q^2}{U^2}(R+jX)$")
    lines.append(r"- **变压器分接头**（降压 vs 升压注意符号相反）：")
    lines.append(r"  - 降压变：$U_t=\frac{U_1-\Delta U}{U_2}U_{N2}$　｜　升压变：$U_t=\frac{U_{\text{高}}+\Delta U}{U_G}U_{NG}$")
    lines.append(r"- **经济分配（等耗量微增率）**：$b_i=\frac{dF_i}{dP_{Gi}}=\lambda$ 且 $\sum P_{Gi}=P_L$（越限机组锁定边界，剩余负荷重算 $\lambda'$）")
    lines.append(r"- **互联两区域调频**（$\Delta P_{AB}$ 由 A→B 为正）：")
    lines.append(r"  $$\Delta f=-\frac{(\Delta P_{DA}-\Delta P_{G0A})+(\Delta P_{DB}-\Delta P_{G0B})}{K_A+K_B},\quad \Delta P_{AB}=\frac{K_A(\Delta P_{DB}-\Delta P_{G0B})-K_B(\Delta P_{DA}-\Delta P_{G0A})}{K_A+K_B}$$")
    lines.append(r"- **三相短路起始次暂态电流（近似标幺制）**：$I_{f*}=\frac{1}{x_{\Sigma*}},\quad I_f=I_{f*}\cdot \frac{S_B}{\sqrt{3}U_{av,f}}$")
    lines.append("")

    # Overview index table
    lines.append("## 32 道大题分类统计与速查总表")
    lines.append("")
    lines.append("| 题型分类 | 题量 | 包含题号 |")
    lines.append("| --- | :---: | --- |")
    for gname, _, ids in ESSAY_GROUPS:
        lines.append(f"| {gname} | {len(ids)} | {', '.join(f'`{i}`' for i in ids)} |")
    lines.append("")
    lines.append("| ID | 题型 | 章节 | 核心主题 | 来源 | 题图/答案状态 |")
    lines.append("| :---: | --- | --- | --- | --- | --- |")
    for gname, _, ids in ESSAY_GROUPS:
        short_g = gname.split("、", 1)[1]
        for bid in ids:
            q = bg_map[bid]
            title = ESSAY_META[bid][0]
            img_flag = "有题图" if q.get("stem_images") else "纯文本"
            ans_flag = "教材补全" if q.get("answer_missing") else ("含解答页" if q.get("solution_slides") else "完整")
            lines.append(
                f"| `{bid}` | {short_g} | {CHAPTER_SHORT[q['chapter_id']]} | {title} | {q['source']} | {img_flag} / {ans_flag} |"
            )
    lines.append("")
    lines.append("---")
    lines.append("")

    # Detailed grouped cards
    for gname, gdesc, ids in ESSAY_GROUPS:
        lines.append(f"## {gname}（{len(ids)} 题）")
        lines.append("")
        lines.append(f"*{gdesc}*")
        lines.append("")
        for bid in ids:
            q = bg_map[bid]
            title, formula = ESSAY_META[bid]
            ana = q.get("analysis") or {}
            src_info = q["source"]
            if q.get("also_in"):
                src_info += f"（另见：{'；'.join(q['also_in'])}）"
            tags_str = "、".join(q.get("tags") or [])
            lines.append(f"### `{bid}` {title}")
            lines.append("")
            lines.append(f"- **来源**：{src_info}　｜　**章节**：{CHAPTER_SHORT[q['chapter_id']]}　｜　**标签**：{tags_str}")
            lines.append(f"- **关键公式 / 得分关键词**：{formula}")
            if q.get("stem_images"):
                img_links = " · ".join(f"[题图{j}](../{p})" for j, p in enumerate(q["stem_images"], 1))
                lines.append(f"- **原题图**：{img_links}")
            lines.append("- **标准步骤**：")
            for si, st in enumerate(ana.get("steps") or [], 1):
                lines.append(f"  {si}. {st}")
            ans = (q.get("answer") or "").strip()
            if ans:
                ans_flat = " / ".join(ln.strip() for ln in ans.splitlines() if ln.strip())
                lines.append(f"- **最终答案**：{ans_flat}")
            else:
                lines.append("- **最终答案**：原课件未附参考答案；作答时按上述 6 条要点（改阻抗 + 造循环功率 + 运行方式调整）分点论述。")
            pitfalls = ana.get("pitfalls") or []
            if pitfalls:
                lines.append(f"- **易错点**：{'；'.join(pitfalls)}")
            lines.append("")

    out_path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8", newline="\n")
    return len(grouped_ids)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bank = load_bank(BANK_PATH)

    n_cards = export_anki_tsv(bank, ANKI_PATH)

    paper_a, paper_b = select_exam_papers(bank, seed=SEED)
    PAPER_A_PATH.write_text(render_paper_markdown(paper_a, "A", SEED), encoding="utf-8", newline="\n")
    PAPER_B_PATH.write_text(render_paper_markdown(paper_b, "B", SEED), encoding="utf-8", newline="\n")

    n_essays = export_essay_templates(bank, ESSAY_SHEET_PATH)

    ids_a = {q["id"] for cat in CATEGORIES for q in paper_a[cat]}
    ids_b = {q["id"] for cat in CATEGORIES for q in paper_b[cat]}
    overlap = ids_a & ids_b
    print(f"Anki cards exported: {n_cards} -> {ANKI_PATH.name}")
    print(f"Paper A: {len(ids_a)} questions -> {PAPER_A_PATH.name} (BG: {[q['id'] for q in paper_a['essay_big']]})")
    print(f"Paper B: {len(ids_b)} questions -> {PAPER_B_PATH.name} (BG: {[q['id'] for q in paper_b['essay_big']]})")
    print(f"A/B overlap: {len(overlap)}")
    print(f"Essay templates exported: {n_essays} -> {ESSAY_SHEET_PATH.name}")


if __name__ == "__main__":
    main()
