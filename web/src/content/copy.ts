export type Lang = "zh" | "en";
export type Bilingual = Record<Lang, string>;

export const HERO = {
  kicker: { zh: "泛基因组图 · 可读、可试用、可审计", en: "Pangenome graphs, made readable and testable" },
  title: { zh: "把泛基因组图，\n织成可读的东西", en: "Weaving pangenome\ngraphs into something legible" },
  lead: {
    zh: "三分钟走完看图、做补全、看审计。老师只看这一页也能读懂方法和局限；同学能动手改遮蔽比例，看分数怎么变。",
    en: "Three minutes: look at a graph, impute a held-out allele, and audit a score. The methods and the limits stay on the same page.",
  },
  start: { zh: "开始试用", en: "Let’s do it" },
  skip: { zh: "跳过，直接看结果", en: "Skip, show me the results" },
} satisfies Record<string, Bilingual>;

export const TASKS = {
  graph: {
    id: "task-graph",
    nav: { zh: "看图", en: "Look" },
    kicker: { zh: "任务 A · 看图", en: "Task A · Look" },
    title: { zh: "点一条分叉，看它从哪里来、往哪里去", en: "Click a fork and see where it joins again" },
    lead: {
      zh: "这是人类 C4 窗口的真实切片，不是示意。滚轮缩放，拖动画布，点节点看长度与邻接。",
      en: "A real slice of the human C4 window, not a schematic. Scroll to zoom, drag to pan, click a node for length and neighbours.",
    },
    idle: { zh: "还没有选中节点。点一个圆点或主干段。", en: "No node selected. Click a circle or a backbone segment." },
    result: {
      zh: "结果：这个窗口有 {nodes} 个节点、{edges} 条边，其中 {backbone} 个在参考主干上。分叉是图结构，不是着色装饰。",
      en: "Result: this window has {nodes} nodes and {edges} edges, {backbone} of them on the reference backbone. Forks are graph structure, not decoration.",
    },
  },
  impute: {
    id: "task-impute",
    nav: { zh: "做补全", en: "Impute" },
    kicker: { zh: "任务 B · 做补全", en: "Task B · Impute" },
    title: { zh: "挡住一部分位点，看三种方法怎么补", en: "Mask some sites and watch three methods fill them" },
    lead: {
      zh: "选一个体，拖动遮蔽比例，切换众数 / 最近邻 / 注意力 v2。格点来自 C4 位点块预览：实心是观测，斜线是预测。曲线是合池分数。",
      en: "Pick a haplotype, drag the mask rate, switch majority / nearest neighbour / attention v2. Solid cells were observed; hatched cells were predicted. The curve is pooled accuracy.",
    },
    result: {
      zh: "结果：{mask} 随机遮蔽下，{method} 合池准确率 {pooled}。稀有位点注意力 v2 为 {rareV2}，仍低于最近邻 {rareNn}（n={rareN}）。",
      en: "Result: at {mask} random masking, {method} pooled accuracy is {pooled}. On rare sites attention v2 is {rareV2}, still below nearest neighbour {rareNn} (n={rareN}).",
    },
  },
  audit: {
    id: "task-audit",
    nav: { zh: "看审计", en: "Audit" },
    kicker: { zh: "任务 C · 看审计", en: "Task C · Audit" },
    title: { zh: "把队列频率拿掉，或只看 indel / SNV", en: "Drop cohort frequency, or split indel from SNV" },
    lead: {
      zh: "M1 的高分有时来自队列能看见的频率，而不是线性盲区。切换特征或事件类型，分数必须跟着变，并把局限写在旁边。",
      en: "A high M1 score can come from cohort frequency rather than a linear blind spot. Switch features or event type and the number has to move, with the limit written next to it.",
    },
    resultFreq: {
      zh: "结果：含队列频率时 GBDT AUROC {withFreq}，去掉频率特征后 {minusFreq}，低于类型基线 {typeSnp}。图侧模型因此未按覆盖度部署。",
      en: "Result: GBDT AUROC is {withFreq} with cohort frequency and {minusFreq} without it, below the type baseline {typeSnp}. The graph-side model is not deployed as coverage.",
    },
    resultType: {
      zh: "结果：indel GBDT {indel}（已部署），SNV {snv}（配对区间含 0，未部署），合池 A+D {ad}。这是 HG002 单样本自召回，不是群体覆盖度。",
      en: "Result: indel GBDT {indel} (deployed), SNV {snv} (paired interval includes 0, not deployed), pooled A+D {ad}. This is HG002 self-recall, not population coverage.",
    },
  },
} as const;

export const SCIENCE = {
  method: {
    kicker: { zh: "方法", en: "Method" },
    title: { zh: "三条线：建图、找盲区、补断口", en: "Three threads: build, find the gap, mend it" },
    lead: {
      zh: "M0 把组装体织进一张图，M1 指出图覆盖不到的位置，M2 用图上的邻近等位把缺口补齐。三件事共用同一份坐标。",
      en: "M0 weaves assemblies into one graph, M1 points at places the graph cannot reach, M2 fills holes from neighbouring alleles. They share one coordinate space.",
    },
  },
  m2: {
    kicker: { zh: "M2 · 等位补全", en: "M2 · allele imputation" },
    title: { zh: "合池很高，稀有位点仍然输给最近邻", en: "Pooled accuracy is high; rare sites still lose to nearest neighbour" },
    lead: {
      zh: "留一个体加连续位点块。部署注意力 v2，只因为它在合池上超过原注意力且稀有箱不低于原注意力。稀有箱输给最近邻，写在这里。",
      en: "Hold out one individual and a contiguous site block. Attention v2 deploys only because it beats attention on the pool without losing the rare bin. The rare bin still loses to nearest neighbour.",
    },
  },
  m1: {
    kicker: { zh: "M1 · 盲区", en: "M1 · blind spots" },
    title: { zh: "先证明盲区不是假象", en: "First prove the blind spot is real" },
    lead: {
      zh: "HG002 GIAB 真值上的自召回：indel 可部署，SNV 不能。队列频率一旦拿掉，图侧增益消失。",
      en: "Self-recall on HG002 GIAB truth: indels may deploy, SNVs may not. Drop cohort frequency and the graph-side gain disappears.",
    },
  },
  ecoli: {
    kicker: { zh: "E. coli", en: "E. coli" },
    title: { zh: "同一个问题，换一个物种再问一次", en: "The same question, asked in another species" },
    lead: {
      zh: "区间覆盖用构建占用，基因块 MLP 对照众数与 Mash。覆盖不是事件级盲区；Mash 未超过 MLP，未部署。",
      en: "Interval coverage uses construction occupancy; gene-block MLP is checked against majority and Mash. Coverage is not event-level blindness. Mash does not beat MLP and is not deployed.",
    },
  },
  honest: {
    kicker: { zh: "诚实与审计", en: "Honesty and audit" },
    title: { zh: "输了的地方也留在这里", en: "The places we lose stay on the page" },
    lead: {
      zh: "未部署模型、部署规则、近亲同折、泄漏检查。删掉它们会让前面的数字变得不可信。",
      en: "Undeployed models, deploy rules, relatedness in the same fold, leakage checks. Removing them would make the numbers above less believable.",
    },
  },
  reproduce: {
    kicker: { zh: "复现与数据", en: "Reproduce and data" },
    title: { zh: "从命令到你屏幕上的这张图", en: "From the command to the figure on your screen" },
    lead: {
      zh: "GBZ 实体只在 Actions 里生成，不进仓库。页面数字全部从 JSON 读出。",
      en: "GBZ artifacts are produced in Actions only and never committed. Every number on this page is read from JSON.",
    },
  },
  api: {
    kicker: { zh: "只读 API", en: "Read-only API" },
    title: { zh: "curl 就能拿到同一份数字", en: "The same numbers, via curl" },
    lead: {
      zh: "静态 JSON，可部署到 GitHub / Gitee Pages。没有上传，没有服务端训练，没有登录。",
      en: "Static JSON, deployable to GitHub or Gitee Pages. No upload, no server-side training, no login.",
    },
  },
} as const;

export const COLOPHON = {
  title: { zh: "这页本身", en: "About this page" },
  body: {
    zh: "所有数字从 results/ 与 web/public JSON 读出。图用 SVG 直接绘制。研究与教学用途，不用于临床决策。",
    en: "Every number is read from results/ and web/public JSON. Figures are drawn in SVG. Research and teaching use only; not for clinical decisions.",
  },
};

export const REPRO_CMD = `Set-Location E:\\生物信息学\\panloom
python -m panloom eval-m2
python -m panloom export-demo
Set-Location web
npm install
npm run dev`;
