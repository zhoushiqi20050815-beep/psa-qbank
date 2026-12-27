/* ============================================================================
   《电力系统分析》高频公式速查库 + 5 个纯函数工程计算器
   Exposes: window.PSA_FORMULAS, window.PSA_CALC
   ============================================================================ */
(function (root) {
  "use strict";

  const FORMULAS = [
    // Ch01
    {
      id: "F01", chapterId: "ch01", title: "发电机与变压器额定电压规则",
      formula: "$$U_{NG} = 1.05\\,U_{NL},\\quad U_{T1} = \\begin{cases} U_{NG} & (\\text{升压}) \\\\ U_{NL} & (\\text{降压}) \\end{cases},\\quad U_{T2} = 1.1\\,U_{NL}$$",
      meaning: "线路额定电压 $U_{NL}$ 为基准（用电设备等于线）；发电机高于线路 5%；升压变一次等于发电机，降压变一次等于线路；二次绕组通常高于线路 10%（距负荷极近时 +5%）。",
      pitfall: "500 kV 升压变高压侧额定电压是 550 kV，10 kV 降压变低压绕组额定电压是 11 kV。",
      relatedTags: ["额定电压"],
    },
    {
      id: "F02", chapterId: "ch01", title: "电能质量三大指标与允许偏差",
      formula: "$$\\Delta f \\le \\pm 0.2\\text{ Hz},\\quad \\Delta U_{\\text{220V}} = +7\\% \\sim -10\\%,\\quad \\text{THD}$$",
      meaning: "优质电能包含电压质量、频率质量与波形质量（谐波畸变率）；大容量系统允许频率偏差一般为 $\\pm 0.2\\text{Hz}$（小容量 $\\pm 0.5\\text{Hz}$）。",
      pitfall: "“优质”不包含供电可靠性（后者属“可靠”要求）。",
      relatedTags: ["电能质量", "电网互联"],
    },
    {
      id: "F03", chapterId: "ch01", title: "高压三相交流输电与 HVDC 适用场景",
      formula: "$$\\Delta P = 3I^2R = \\frac{P^2 + Q^2}{U^2}R \\propto \\frac{1}{U^2}$$",
      meaning: "高压降损耗与压降、交流便变压、三相省材料；HVDC 适用于远距离大容量、海底/地下电缆、异频异步联网、限短路容量与电力牵引。",
      pitfall: "台湾电网为 60 Hz，接入大陆 50 Hz 电网必须用直流异步互联 + 跨海海缆。",
      relatedTags: ["高压输电", "直流输电"],
    },
    {
      id: "F04", chapterId: "ch01", title: "负荷曲线与最大负荷利用小时数",
      formula: "$$T_{\\max} = \\frac{W}{P_{\\max}},\\quad \\tau = (0.124 + \\frac{T_{\\max}}{10^4})^2 \\times 8760$$",
      meaning: "有功日负荷曲线用于制定发电计划与削峰填谷；年最大负荷曲线用于安排检修与扩建；$T_{\\max}$ 用于规划估算全年用电量 $W$。",
      pitfall: "区分最大负荷利用小时数 $T_{\\max}$（算电量）与最大负荷损耗时间 $\\tau$（算电能损耗）。",
      relatedTags: ["负荷曲线"],
    },
    // Ch02
    {
      id: "F05", chapterId: "ch02", title: "架空线路单位长度电抗与电纳",
      formula: "$$x_1 = 0.1445\\lg\\frac{D_m}{r_{eq}} + 0.0157\\ (\\Omega/\\text{km}),\\quad b_1 = \\frac{7.58}{\\lg(D_m/r_{eq})}\\times 10^{-6}\\ (\\text{S/km})$$",
      meaning: "$D_m = \\sqrt[3]{D_{ab}D_{bc}D_{ca}}$ 为几何均距，$r_{eq}$ 为导线半径（或分裂导线等值半径）；反映磁场与电场效应。",
      pitfall: "增大 $D_m$ 使电抗增大、电纳减小；分裂导线通过增大 $r_{eq}$ 使电抗减小、电纳增大并减少电晕。",
      relatedTags: ["架空线参数", "分裂导线"],
    },
    {
      id: "F06", chapterId: "ch02", title: "分裂导线等值半径",
      formula: "$$r_{eq} = \\sqrt[n]{n\\,r\\,d^{n-1}}$$",
      meaning: "$n$ 为每相分裂根数，$r$ 为单根子导线半径，$d$ 为子导线间距。",
      pitfall: "分裂数出现在对数内，随 $n$ 增大电抗下降趋缓、造价上升，故工程不宜分裂过多。",
      relatedTags: ["分裂导线"],
    },
    {
      id: "F07", chapterId: "ch02", title: "波阻抗与自然功率",
      formula: "$$Z_c = \\sqrt{\\frac{L_1}{C_1}} = \\sqrt{\\frac{x_1}{b_1}},\\quad P_N = \\frac{U_N^2}{Z_c}$$",
      meaning: "无损线路末端负荷为波阻抗时，感性消耗与容性发出无功就地抵消，沿线电压电流幅值恒定、相角线性滞后。",
      pitfall: "架空线波阻抗约 300–400 Ω（分裂导线略低至 250–300 Ω），电缆波阻抗约 30–50 Ω。",
      relatedTags: ["波阻抗与自然功率", "无损线路"],
    },
    {
      id: "F08", chapterId: "ch02", title: "费兰梯效应与四种补偿装置对照",
      formula: "$$\\frac{U_2}{U_1} \\approx \\frac{1}{\\cos(\\beta l)} > 1\\ (\\text{空载长线})$$",
      meaning: "并联电抗器：吸容性无功、抑费兰梯效应；并联电容器：补感性负荷、升电压；串联电容器：减电抗、提输送能力；串联电抗器：限短路电流。",
      pitfall: "不要把并联电抗器（调轻载过压）与串联电抗器（限短路电流）混淆。",
      relatedTags: ["费兰梯效应", "无功补偿"],
    },
    {
      id: "F09", chapterId: "ch02", title: "双绕组变压器等值电路参数",
      formula: "$$G_T = \\frac{\\Delta P_0}{1000\\,U_N^2},\\quad B_T = \\frac{I_0\\%\\,S_N}{100\\,U_N^2},\\quad R_T = \\frac{\\Delta P_s\\,U_N^2}{1000\\,S_N^2},\\quad X_T = \\frac{U_s\\%\\,U_N^2}{100\\,S_N}$$",
      meaning: "单位约定：$\\Delta P_0,\\Delta P_s$ 用 kW，$S_N$ 用 MVA，$U_N$ 用 kV，得出 $G_T,B_T$ 为 S，$R_T,X_T$ 为 $\\Omega$。",
      pitfall: "已知激磁功率 $\\Delta Q_0$（kvar）时 $B_T = \\Delta Q_0 / (1000 U_N^2)$；损耗项分母带 1000，百分数项带 100。",
      relatedTags: ["变压器参数"],
    },
    {
      id: "F10", chapterId: "ch02", title: "三绕组变压器短路损耗与电抗分解",
      formula: "$$\\Delta P_1 = \\frac{\\Delta P_{s(1-2)} + \\Delta P_{s(1-3)} - \\Delta P_{s(2-3)}}{2},\\quad \\Delta P_{s(1-3)} = \\Delta P'_{s(1-3)}\\left(\\frac{100}{\\alpha}\\right)^2$$",
      meaning: "对于容量比为 100/100/$\\alpha$ 的三绕组变，未折算的短路损耗须先按容量比平方折算至最大绕组容量 $S_N$；短路电压同理分解。",
      pitfall: "等值电抗 $X_2$ 为小负值完全正常，是星形等值数学结果，不可擅自取 0 或绝对值。",
      relatedTags: ["三绕组变压器", "变压器参数"],
    },
    {
      id: "F11", chapterId: "ch02", title: "标幺值换算与电抗器参数",
      formula: "$$Z_* = Z\\cdot\\frac{S_B}{U_B^2},\\quad X_{*G} = \\frac{x_d\\%}{100}\\frac{S_B}{S_N}\\left(\\frac{U_N}{U_B}\\right)^2,\\quad X_R = \\frac{x_R\\%}{100}\\frac{U_N}{\\sqrt{3}\\,I_N}$$",
      meaning: "基准电压可由精确变比逐级递推，也可在工程近似计算中采用各电压级的平均额定电压 $U_{av}$。",
      pitfall: "高压侧归算低压侧时，阻抗除以 $k^2$（变小）、导纳乘以 $k^2$（变大）；电抗器公式分母含 $\\sqrt{3}$。",
      relatedTags: ["标幺值计算", "参数归算"],
    },
    // Ch03
    {
      id: "F12", chapterId: "ch03", title: "电压损耗、偏移与电压降落纵横分量",
      formula: "$$\\Delta U = \\frac{PR + QX}{U},\\quad \\delta U = \\frac{PX - QR}{U},\\quad \\text{电压损耗}\\% = \\frac{U_1 - U_2}{U_N}\\times 100$$",
      meaning: "压降纵分量 $\\Delta U$ 主要由无功 $Q$ 与电抗 $X$ 决定（高压网 $X\\gg R$）；横分量 $\\delta U$ 主要由有功 $P$ 与电抗 $X$ 决定。",
      pitfall: "电压损耗分子是 $U_1 - U_2$；电压偏移分子是 $U - U_N$；电压调整率分母是空载电压 $U_{20}$。",
      relatedTags: ["电压损耗", "电压降落", "电压偏移"],
    },
    {
      id: "F13", chapterId: "ch03", title: "支路功率损耗公式",
      formula: "$$\\Delta P = \\frac{P^2 + Q^2}{U^2}R,\\quad \\Delta Q = \\frac{P^2 + Q^2}{U^2}X$$",
      meaning: "当 $P,Q$ 为 MW/Mvar、$U$ 为 kV、$R,X$ 为 $\\Omega$ 时，结果直接为 MW/Mvar。",
      pitfall: "计算有功损耗不仅与 $P$ 有关，也与无功 $Q$ 平方成正比，因此就地补偿无功可显著降损。",
      relatedTags: ["功率损耗"],
    },
    {
      id: "F14", chapterId: "ch03", title: "高压线路功率传输与电压相角规律",
      formula: "$$P \\approx \\frac{U_1 U_2}{X}\\sin\\delta,\\quad Q \\approx \\frac{U_1(U_1 - U_2\\cos\\delta)}{X}$$",
      meaning: "高压输电网（$X\\gg R$）中：有功主要取决于两端电压**相角差**（从超前流向滞后）；无功主要取决于**幅值差**（从高电压流向低电压）。",
      pitfall: "中低压配电网不满足 $R\\ll X$，上述解耦规律不再严格成立。",
      relatedTags: ["简单网潮流", "电压降落"],
    },
    {
      id: "F15", chapterId: "ch03", title: "环网自然分布、均一网与循环功率",
      formula: "$$S_{12} = \\frac{S_a Z_2 + S_b Z_3 + \\cdots}{\\sum Z},\\quad S_c = \\frac{\\Delta\\dot{U}}{Z_\\Sigma}\\cdot U_N$$",
      meaning: "两电源或环网的供载功率按对侧阻抗加权分配；各段 $r/x$ 相等（均一网）时自然分布即为经济分布。",
      pitfall: "在多电压等级环网中改变变压器变比，主要引入**无功循环功率**；串入横向加压器/移相器主要调**有功**。",
      relatedTags: ["同质网与循环功率", "环网潮流", "潮流调控"],
    },
    {
      id: "F16", chapterId: "ch03", title: "变压器满载与半载损耗反推",
      formula: "$$A = x + y,\\quad C = \\frac{x}{4} + y \\implies x = \\frac{4}{3}(A - C),\\quad y = \\frac{4C - A}{3}$$",
      meaning: "$x$ 为满载铜损（随负荷率平方变化），$y$ 为铁损（电压不变时恒定）。",
      pitfall: "半载铜损是满载的 $1/4$ 而非 $1/2$。",
      relatedTags: ["变压器损耗"],
    },
    // Ch04
    {
      id: "F17", chapterId: "ch04", title: "节点导纳矩阵基本性质",
      formula: "$$Y_{ii} = \\sum_{j\\in i} y_{ij} + y_{i0},\\quad Y_{ij} = -y_{ij}\\ (i \\neq j)$$",
      meaning: "对角元素为与节点 $i$ 相连全部支路（含对地）导纳之和；非对角元素为支路导纳的负值；矩阵对称且高度稀疏。",
      pitfall: "两节点间新增一条支路时，不仅改 $Y_{ij}, Y_{ji}$，还要同时改 $Y_{ii}$ 和 $Y_{jj}$；不改变矩阵阶数。",
      relatedTags: ["节点导纳矩阵"],
    },
    {
      id: "F18", chapterId: "ch04", title: "潮流计算节点分类与方程维数",
      formula: "$$n_{\\text{eq}} = 2m + k = n + m - 1\\ (\\text{设 } 1 \\text{ 个平衡节点})$$",
      meaning: "共 $n$ 个节点：PQ 节点 $m$ 个（已知 $P,Q$，2 个方程）、PV 节点 $k = n-m-1$ 个（已知 $P,U$，1 个有功方程）、平衡节点 1 个（已知 $U,\\delta$）。",
      pitfall: "平衡节点全网至少 1 个（常规取 1 个），它负责承担网损与全网功率平衡，其功率最后算出。",
      relatedTags: ["节点分类", "牛拉法"],
    },
    {
      id: "F19", chapterId: "ch04", title: "牛顿-拉夫逊法与 P-Q 分解法对比",
      formula: "$$\\Delta P / U = B'\\Delta\\theta,\\quad \\Delta Q / U = B''\\Delta U$$",
      meaning: "牛拉法具有平方收敛性，雅可比矩阵每次迭代更新；P-Q 分解法基于 $X\\gg R$、$\\delta_{ij}$ 极小、$U\\approx 1$ 简化，系数阵 $B',B''$ 恒定只需分解一次。",
      pitfall: "辐射形配电网电阻较大（不满足 $X\\gg R$），不能直接用 P-Q 分解法，常改用前推回代法。",
      relatedTags: ["P-Q分解法", "牛拉法", "辐射网潮流"],
    },
    {
      id: "F20", chapterId: "ch04", title: "高斯-赛德尔法与 N-1 校验",
      formula: "$$U_i^{(k+1)} = \\frac{1}{Y_{ii}}\\left(\\frac{P_i - jQ_i}{(U_i^{(k)})^*} - \\sum_{j<i} Y_{ij}U_j^{(k+1)} - \\sum_{j>i} Y_{ij}U_j^{(k)}\\right)$$",
      meaning: "高斯-赛德尔法每次迭代都使用**最新**计算出的电压值，但收敛慢；N-1 校验即逐一开断一条线路或变压器检验是否过载。",
      pitfall: "适用于电力系统规划和静态安全分析的快速近似潮流算法通常是直流潮流法或 P-Q 分解法。",
      relatedTags: ["高斯-赛德尔法", "N-1校验"],
    },
    // Ch05
    {
      id: "F21", chapterId: "ch05", title: "系统备用容量规范取值",
      formula: "$$P_{\\text{负荷备用}} \\approx (2\\%\\sim 5\\%)P_{\\max},\\quad P_{\\text{事故备用}} \\approx (5\\%\\sim 10\\%)P_{\\max}\\ (\\ge P_{G\\max})$$",
      meaning: "热备用（负荷备用 + 部分事故备用）可迅速增出力；冷备用（检修备用、国民经济备用及部分事故备用）需启机过程。",
      pitfall: "注意 `SC-199` 原课件误写“最小负荷”，标准教材中事故备用均按**最大负荷**的 5%~10% 且不小于最大单机容量。",
      relatedTags: ["备用容量", "有功平衡"],
    },
    {
      id: "F22", chapterId: "ch05", title: "等耗量微增率经济分配准则",
      formula: "$$\\frac{dF_1}{dP_{G1}} = \\frac{dF_2}{dP_{G2}} = \\cdots = \\frac{dF_n}{dP_{Gn}} = \\lambda$$",
      meaning: "不计网损时，使总燃料耗量最小的充要条件是各并列运行机组的耗量微增率相等；考虑网损时引入网损修正系数。",
      pitfall: "某机组越上/下限时，必须将其**锁定在边界值**，然后仅对剩余机组按剩余总负荷重新求 $\\lambda'$。",
      relatedTags: ["经济分配", "水火电协调"],
    },
    {
      id: "F23", chapterId: "ch05", title: "单区域一次调频与二次调频",
      formula: "$$K_S = K_G + K_D,\\quad \\Delta f = -\\frac{\\Delta P_D - \\Delta P_{G0}}{K_G + K_D}$$",
      meaning: "一次调频由调速器自动完成（有差调节）；二次调频由调频器/AGC 完成（可实现无差调节），调频厂宜选水电厂或大容量调节性能好的火电厂。",
      pitfall: "不参加一次调频的机组不计入 $K_G$，但负荷频率调节效应 $K_D$ 始终存在。",
      relatedTags: ["一次调频", "二次调频", "调频厂选择"],
    },
    {
      id: "F24", chapterId: "ch05", title: "互联系统频率与联络线功率变化",
      formula: "$$\\Delta f = -\\frac{(\\Delta P_{DA}-\\Delta P_{G0A})+(\\Delta P_{DB}-\\Delta P_{G0B})}{K_A+K_B},\\quad \\Delta P_{AB} = \\frac{K_A(\\Delta P_{DB}-\\Delta P_{G0B})-K_B(\\Delta P_{DA}-\\Delta P_{G0A})}{K_A+K_B}$$",
      meaning: "约定 $\\Delta P_{AB}$ 由 A 流向 B 为正；$K_A = K_{GA}+K_{DA}$，$K_B = K_{GB}+K_{DB}$；两系统互联后抗负荷冲击能力大幅提高。",
      pitfall: "若 $\\Delta P_{AB} < 0$ 表示功率由 B 流向 A；注意区分各工况下哪些机组退出一次调频。",
      relatedTags: ["互联系统调频"],
    },
    // Ch06
    {
      id: "F25", chapterId: "ch06", title: "无功电源特性与电压平方关系",
      formula: "$$Q_C = U^2 \\omega C \\propto U^2$$",
      meaning: "并联电容器发出的无功与电压**平方**成正比（电压低时反而发不出无功！）；同步调相机既可发无功也可吸无功，具备连续调节能力。",
      pitfall: "系统严重缺无功导致电压下跌时，并联电容器出力急剧减小，容易诱发电压雪崩。",
      relatedTags: ["无功补偿"],
    },
    {
      id: "F26", chapterId: "ch06", title: "电压中枢点三大调压方式",
      formula: "$$\\text{逆调压}:\\ \\begin{cases} U_{\\max} = 1.05\\,U_N \\\\ U_{\\min} = 1.00\\,U_N \\end{cases},\\quad \\text{恒调压}:\\ 1.02\\sim 1.05\\,U_N$$",
      meaning: "逆调压在高峰负荷抬高至 105%、低谷压回 100%（适合供电线路长且负荷波动大的中枢点）；顺调压允许高峰略低（102.5%）、低谷略高（107.5%）。",
      pitfall: "牢记逆调压基准范围是 $100\\%\\sim 105\\%\\,U_N$，高峰高、低谷低。",
      relatedTags: ["电压中枢点调压"],
    },
    {
      id: "F27", chapterId: "ch06", title: "降压变压器分接头选择公式",
      formula: "$$U_{t\\max} = \\frac{U_{1\\max} - \\Delta U_{\\max}}{U_{2\\max}} U_{N2},\\quad U_{t\\min} = \\frac{U_{1\\min} - \\Delta U_{\\min}}{U_{2\\min}} U_{N2}$$",
      meaning: "理想分接头取值范围应满足 $U_{t\\min} \\le U_t \\le U_{t\\max}$；若无公共交集说明固定分接头无法同时满足要求，需用有载调压或补偿装置。",
      pitfall: "代入的 **$U_{N2}$ 是变压器低压绕组额定电压**（如 10 kV 电网取 **11 kV**），绝对不是电网标称 10 kV！",
      relatedTags: ["分接头选择", "调压措施"],
    },
    {
      id: "F28", chapterId: "ch06", title: "升压变压器分接头选择公式",
      formula: "$$U_{t\\max} = \\frac{U_{1\\max} + \\Delta U_{\\max}}{U_{G\\max}} U_{NG},\\quad U_{t\\min} = \\frac{U_{1\\min} + \\Delta U_{\\min}}{U_{G\\min}} U_{NG}$$",
      meaning: "电能由发电机流向高压网，高压侧需加上变压器损耗；配合发电机逆调压（高峰取 $U_{G\\max}$、低谷取 $U_{G\\min}$）。",
      pitfall: "与降压变相比，分子是**加号**（$+\\Delta U$），且发电机电压 $U_G$ 处于分母。",
      relatedTags: ["分接头选择", "调压措施"],
    },
    // Ch07
    {
      id: "F29", chapterId: "ch07", title: "Park 变换物理意义与同步机方程",
      formula: "$$u_q = -r i_q - x_d i_d + E_q,\\quad \\dot{U} = -r\\dot{I} - jx_d\\dot{I}_d - jx_q\\dot{I}_q + \\dot{E}_q$$",
      meaning: "Park 变换将静止三相 abc 绕组变换至随转子同步旋转的 dq0 坐标系，将变系数微分方程化为常系数方程；定子基频周期分量变为 dq 轴直流分量。",
      pitfall: "凸极机直轴气隙小磁阻小，故 **$X_d > X_q$**；隐极机 $X_d = X_q$。$E_q$ 为交轴（空载）电动势。",
      relatedTags: ["Park变换", "同步机方程", "同步机参数"],
    },
    {
      id: "F30", chapterId: "ch07", title: "功角特性与发电机进相运行",
      formula: "$$P_E = \\frac{E_q U}{X_d}\\sin\\delta\\ (\\text{隐极}),\\quad Q_E = \\frac{E_q U \\cos\\delta - U^2}{X_d}$$",
      meaning: "功角在 $0^\\circ \\sim 180^\\circ$ 内发电机始终发出有功，在 $90^\\circ$ 达最大；无功在小于 $90^\\circ$ 处有过零点，欠励磁时吸收无功称进相运行。",
      pitfall: "有功极值决定静态稳定性，无功过零特性与电压稳定性密切相关。",
      relatedTags: ["功角特性", "发电机运行极限"],
    },
    {
      id: "F31", chapterId: "ch07", title: "短路冲击电流与衰减时间常数",
      formula: "$$i_{sh} = K_{sh}\\sqrt{2}I'',\\quad K_{sh} = 1 + e^{-0.01/T_a},\\quad T_a = \\frac{X}{\\omega R}$$",
      meaning: "最恶劣条件下（空载、电压过零瞬间三相短路）经半个周期 $t = 0.01\\text{s}$ 出现冲击电流，用于校验电气设备**动稳定性**。",
      pitfall: "阻抗角 $\\varphi$ 越大（电阻越小），$T_a$ 越大、$K_{sh}$ 越大（接近 2，工程取 1.8 或 1.9）。",
      relatedTags: ["短路冲击电流", "短路暂态过程"],
    },
    {
      id: "F32", chapterId: "ch07", title: "平均额定电压近似法三相短路电流",
      formula: "$$I_{f*} = \\frac{1}{x_{\\Sigma*}},\\quad I_f = I_{f*}\\cdot\\frac{S_B}{\\sqrt{3}\\,U_{av,f}}$$",
      meaning: "工程计算通常取 $S_B = 100\\text{MVA}$、$U_B = U_{av}$（6.3/10.5/37/115/230/525 kV），忽略电阻、负荷与并联导纳，电源次暂态电势取 1。",
      pitfall: "还原有名电流时务必用**短路点所在电压级**的基准电流 $I_B$！",
      relatedTags: ["短路实用计算", "三相短路"],
    },
    // Ch08
    {
      id: "F33", chapterId: "ch08", title: "对称分量法变换与序网独立性",
      formula: "$$\\dot{F}_a = \\dot{F}_{a1} + \\dot{F}_{a2} + \\dot{F}_{a0},\\quad \\dot{F}_0 = \\frac{1}{3}(\\dot{F}_a + \\dot{F}_b + \\dot{F}_c)$$",
      meaning: "三相对称静止元件的正、负、零序网络彼此独立；中性点接地阻抗 $Z_n$ 在零序网中以 **$3Z_n$** 计入，不出现在正、负序网中。",
      pitfall: "零序电流三相**同相位**，必须在变压器或负荷中性点有接地通路且绕组能构成回路才能流通。",
      relatedTags: ["对称分量法", "序网与零序参数"],
    },
    {
      id: "F34", chapterId: "ch08", title: "变压器零序等值电路接线判定",
      formula: "$$\\text{YNd}:\\ \\text{Y侧通地, d侧断路};\\quad \\text{YNy}:\\ \\text{开路}(Z_0=\\infty\\text{或}Z_{m0})$$",
      meaning: "YNd 型变压器零序电流在 d 绕组内感应形成环流（但不到外部线路），故零序网 d 侧断开、励磁支路与漏抗并联；三相三柱式铁芯磁路不闭合，零序励磁电抗 $X_{m0}$ 有限（不可视为无穷大）。",
      pitfall: "三相变压器组（三个单相变组成）零序励磁电抗 $X_{m0} \\to \\infty$（近似开路）。",
      relatedTags: ["变压器零序网", "序网与零序参数"],
    },
    {
      id: "F35", chapterId: "ch08", title: "正序等效定则完整速查表",
      formula: "$$I_k^{(n)} = \\frac{k^{(n)} E_\\Sigma}{x_{1\\Sigma} + \\Delta x^{(n)}}$$",
      meaning: "① 三相 $f^{(3)}$：$k^{(3)}=1,\\ \\Delta x=0$；② 两相 $f^{(2)}$：$k^{(2)}=\\sqrt{3},\\ \\Delta x=x_{2\\Sigma}$；③ 单相接地 $f^{(1)}$：$k^{(1)}=3,\\ \\Delta x=x_{2\\Sigma}+x_{0\\Sigma}$；④ 两相接地 $f^{(1,1)}$：$\\Delta x = x_{2\\Sigma}\\parallel x_{0\\Sigma}$，$k^{(1,1)}=\\sqrt{3}\\sqrt{1-\\frac{x_{2\\Sigma}x_{0\\Sigma}}{(x_{2\\Sigma}+x_{0\\Sigma})^2}}$。",
      pitfall: "单相接地短路时故障处零序电压最大（当 $x_1=x_2<x_0$）；三相和两相短路零序电压均为 0。",
      relatedTags: ["正序等效定则", "复合序网", "不对称短路"],
    },
    {
      id: "F36", chapterId: "ch08", title: "Yd11 变压器相序移相规律",
      formula: "$$\\dot{I}_{a1} = \\dot{I}_{A1} e^{+j30^\\circ},\\quad \\dot{I}_{a2} = \\dot{I}_{A2} e^{-j30^\\circ}$$",
      meaning: "按时钟 11 点钟约定：星形高压侧线量超前三角形低压侧 **30°**（正序：Y 超前 d 30° 或 d 滞后 Y 30°，**视方向而定**；负序方向与正序**相反**！）；零序分量不能穿越三角形侧。",
      pitfall: "本题 `SC-177` Y 侧 BC 两相短路时，三角形侧线电流必满足 $I_a + I_b + I_c = 0$（KCL 快速排除错项），且最大电流为 $\\frac{2}{\\sqrt{3}}I_f$。",
      relatedTags: ["Yd11移相", "不对称短路"],
    },
    // Ch09
    {
      id: "F37", chapterId: "ch09", title: "静态稳定实用判据与储备系数",
      formula: "$$S_E = \\frac{dP_E}{d\\delta} > 0,\\quad K_p = \\frac{P_{\\max} - P_0}{P_0}\\times 100\\%$$",
      meaning: "小干扰法线性化后，简单系统静态稳定要求整步功率系数大于 0（恒电动势隐极机对应 $\\delta < 90^\\circ$）；导则要求正常 $K_p \\ge 15\\%\\sim 20\\%$、事故后 $K_p \\ge 10\\%$。",
      pitfall: "切勿把“事故后 $10\\%$”和“正常运行 $15\\%\\sim 20\\%$”记反！",
      relatedTags: ["静态稳定", "静态稳定储备"],
    },
    {
      id: "F38", chapterId: "ch09", title: "转子摇摆方程与等面积定则",
      formula: "$$T_J\\frac{d^2\\delta}{dt^2} = P_T - P_E,\\quad S_{\\text{加速}} \\le S_{\\text{减速}}$$",
      meaning: "暂态稳定性指系统遭受**大扰动**后各同步机保持同步运行的能力。等面积定则通过比较故障加速面积与切除后最大可能减速面积判断是否保持同步及求极限切除角 $\\delta_{cm}$。",
      pitfall: "最不利的短路故障类型是**三相短路**（$P_E$ 跌落最深、加速面积最大）。",
      relatedTags: ["暂态稳定", "等面积定则"],
    },
    {
      id: "F39", chapterId: "ch09", title: "提高电力系统暂态稳定性的关键措施",
      formula: "$$\\text{快切故障} + \\text{降} X_\\Sigma + \\text{保} E_q + \\text{减} P_T$$",
      meaning: "快速切除故障（减小加速面积）、单相/自动重合闸、强行励磁（抬高 $P_E$）、电气制动（串联/并联电阻但避免过制动）、快关汽门（减原动机功率）、变压器中性点经小电阻接地。",
      pitfall: "单相重合闸主要提高瞬时单相接地故障下的供电可靠性与暂态稳定性；电气制动须防止**过制动**。",
      relatedTags: ["提高暂态稳定措施", "暂态稳定"],
    },
  ];

  // ==========================================================================
  // 5 Pure-Function Power-System Engineering Calculators
  // ==========================================================================
  const CALC = {
    /**
     * 1. Per-unit conversion
     * type: 'gen' | 'trans' | 'line' | 'reactor'
     */
    perUnit({ type, SB, UB, SN, UN, xPct, x1, length, IN }) {
      if (!(SB > 0) || !(UB > 0)) throw new Error("基准功率 SB 与基准电压 UB 必须大于 0");
      const ZB = (UB * UB) / SB;
      const IB = (SB * 1000) / (Math.sqrt(3) * UB); // A
      let Xohm = 0;
      let Xpu = 0;
      let formula = "";
      if (type === "gen") {
        Xpu = (xPct / 100) * (SB / SN) * Math.pow(UN / UB, 2);
        Xohm = (xPct / 100) * ((UN * UN) / SN);
        formula = `X* = (${xPct}/100) × (${SB}/${SN}) × (${UN}/${UB})²`;
      } else if (type === "trans") {
        Xpu = (xPct / 100) * (SB / SN) * Math.pow(UN / UB, 2);
        Xohm = (xPct / 100) * ((UN * UN) / SN);
        formula = `X* = (${xPct}/100) × (${SB}/${SN}) × (${UN}/${UB})²`;
      } else if (type === "line") {
        Xohm = x1 * length;
        Xpu = Xohm * (SB / (UB * UB));
        formula = `X* = (${x1} × ${length}) × ${SB} / ${UB}²`;
      } else if (type === "reactor") {
        Xohm = (xPct / 100) * (UN / (Math.sqrt(3) * IN));
        Xpu = Xohm * (SB / (UB * UB));
        formula = `XR = (${xPct}/100) × ${UN}/(√3×${IN}), X* = XR × ${SB}/${UB}²`;
      } else {
        throw new Error("未知元件类型");
      }
      return { ZB, IB, Xohm, Xpu, formula };
    },

    /**
     * 2. Line voltage drop & power loss (P MW, Q Mvar, R ohm, X ohm, U kV)
     */
    lineFlow({ P, Q, R, X, U }) {
      if (!(U > 0)) throw new Error("电压 U 必须大于 0");
      const S2 = P * P + Q * Q;
      const dP = (S2 / (U * U)) * R;
      const dQ = (S2 / (U * U)) * X;
      const dU = (P * R + Q * X) / U; // kV
      const deltaU = (P * X - Q * R) / U; // kV
      const U2 = Math.hypot(U - dU, deltaU);
      const lossPct = ((U - U2) / U) * 100;
      const Psend = P + dP;
      const Qsend = Q + dQ;
      return { dP, dQ, dU, deltaU, U2, lossPct, Psend, Qsend };
    },

    /**
     * 3. Transformer tap selection (step-down / step-up)
     */
    tapSelect({ mode, R, X, Pmax, Qmax, Pmin, Qmin, U1max, U1min, U2max, U2min, UN1, UN2 }) {
      if (!(UN1 > 0) || !(UN2 > 0)) throw new Error("额定电压必须大于 0");
      if (mode === "down") {
        const dUmax = (Pmax * R + Qmax * X) / UN1;
        const dUmin = (Pmin * R + Qmin * X) / UN1;
        const Utmax = ((U1max - dUmax) / U2max) * UN2;
        const Utmin = ((U1min - dUmin) / U2min) * UN2;
        const feasible = Utmin <= Utmax;
        const UtAvg = (Utmax + Utmin) / 2;
        return { mode, dUmax, dUmin, Utmax, Utmin, feasible, UtAvg };
      } else {
        // Step-up: high side power & voltage drop; U1max/U1min are target HV voltages, U2max/U2min are UGmax/UGmin
        const dUmax = (Pmax * R + Qmax * X) / U1max;
        const dUmin = (Pmin * R + Qmin * X) / U1min;
        const Utmax = ((U1max + dUmax) / U2max) * UN2;
        const Utmin = ((U1min + dUmin) / U2min) * UN2;
        const feasible = true;
        const UtAvg = (Utmax + Utmin) / 2;
        return { mode, dUmax, dUmin, Utmax, Utmin, feasible, UtAvg };
      }
    },

    /**
     * 4. Equal incremental cost economic dispatch (3 units, quadratic F = a + b*P + c*P^2)
     */
    econDispatch({ Ptotal, units }) {
      const clamped = [false, false, false];
      const P = [0, 0, 0];
      const trace = [];
      let lambda = 0;

      for (let iter = 1; iter <= 4; iter++) {
        let remP = Ptotal;
        let denom = 0;
        let numShift = 0;
        for (let i = 0; i < 3; i++) {
          if (clamped[i]) {
            remP -= P[i];
          } else {
            const slope = 2 * units[i].c;
            denom += 1 / slope;
            numShift += units[i].b / slope;
          }
        }
        if (denom <= 0) break;
        lambda = (remP + numShift) / denom;

        let violated = [];
        for (let i = 0; i < 3; i++) {
          if (clamped[i]) continue;
          const p = (lambda - units[i].b) / (2 * units[i].c);
          P[i] = p;
          if (p > units[i].Pmax + 1e-9) violated.push({ i, bound: "max", val: units[i].Pmax });
          else if (p < units[i].Pmin - 1e-9) violated.push({ i, bound: "min", val: units[i].Pmin });
        }
        trace.push({ iter, lambda, P: P.slice(), violated: violated.map((v) => ({ ...v })) });
        if (!violated.length) break;
        for (const v of violated) {
          clamped[v.i] = true;
          P[v.i] = v.val;
        }
      }
      const sumP = P[0] + P[1] + P[2];
      return { lambda, P, clamped, trace, sumP, feasible: Math.abs(sumP - Ptotal) < 0.1 };
    },

    /**
     * 5. Two-area interconnected frequency control (P_AB positive from A to B)
     */
    freqControl({ KGA, KDA, KGB, KDB, dPDA, dPDB, dPG0A, dPG0B }) {
      const KA = KGA + KDA;
      const KB = KGB + KDB;
      if (KA + KB <= 0) throw new Error("等效单位调节功率之和必须大于 0");
      const netA = dPDA - dPG0A;
      const netB = dPDB - dPG0B;
      const df = -(netA + netB) / (KA + KB);
      const dPAB = (KA * netB - KB * netA) / (KA + KB);
      const dir =
        Math.abs(dPAB) < 1e-6
          ? "联络线功率无变化"
          : dPAB > 0
            ? `由 A 向 B 支援 ${dPAB.toFixed(3)} MW`
            : `由 B 向 A 支援 ${Math.abs(dPAB).toFixed(3)} MW`;
      return { KA, KB, df, dPAB, dir };
    },
  };

  root.PSA_FORMULAS = FORMULAS;
  root.PSA_CALC = CALC;
})(typeof window !== "undefined" ? window : globalThis);
