# 专家分块（v1.8.0 → v1.9.0）

status: done (v1.9.0)

作业硬条件不变：单页工作台、≥5 联动视图、URL 会话、导出、M1/M2 诚实数字、中英、亮暗、GitHub Pages。规格可破。不读 `E:\生物信息学\landfall`。不编走法 / SAMPLE 名 / AUROC。不杀 5173。e2e 用 5192。不 force-push。保留 v1.0.0–v1.8.0。

v1.8.0 已落地诚实 API、插值 so、失败 tab、HTML 会话。下面按更小领域拆开。每个领域按该领域约 50 人评审后的**唯一裁决**改；不做空讨论。

## 0. 产品经理（50）— 裁决：工作台要能交作业，不只是能看图

用户打开 https://xyx-v.github.io/panloom/ 必须能完成一次调查并带走产物。缺口：对账只有三类按钮、浏览器导出会话没有 BED/GFA/VCF/`reproduce.sh`、详情栏不显示 M1/M2 分数、状态栏没有许可与免责。

## 1. 信息架构（50）— 裁决：工作台自带页脚信息，不把用户赶到文章页

工作台底状态条（已有 `data-surface=status`）追加可见：`v1.9.0`、许可 SPDX（仓库 LICENSE）、`research/teaching only · not clinical`。中英随 `lang`。不要新封面。`/data` 仍是 API 预览。

## 2. 视觉系统（50）— 裁决：工作台去编辑风，保留 OWID 色，不抄 Landfall

`Playfair Display` 只适合封面。工作台词标、控件、表改用 `--font-text` / `--font-mono`。色板仍 `#1d3f66` / `#3e6d8a` / `#e5a50a` / `#b13507`，深色已有。对账五类除颜色外加 `data-cat` 与短标签，不全靠色。焦点环保留。不新插画、不新渐变英雄区。

## 3. 对账科学（50）— 裁决：五类全部可点可钻

老师要五类：`match` `graph_only` `linear_only` `allele_mismatch` `incomparable`。`RECONCILE_CATS` 现在只有前三。改成五类；计数来自 `reconcile.totals` 或 records 聚合。点类 → 底栏对账 tab 过滤；点行 `pos` → 现有 join。`reason` 有则显示。颜色映射已有。禁止手改 totals。

## 4. 会话产物（50）— 裁决：浏览器一次导出作业清单

`export-session` 除现有 JSON+HTML+CSV 再下载（可多个 blob，不必 zip）：

| 文件 | 内容 | 诚实边界 |
|---|---|---|
| `panloom-<region>-session.html` | 已有，补五类计数若快照有 | 无则写 `n/a` |
| `panloom-<region>-session.json` | 已有 | 不加假分 |
| `panloom-<region>.csv` | 已有补全/位点表 | |
| `panloom-<region>.bed` | 当前窗基因或气泡 `chrom start end name` | 无坐标则空表头 |
| `panloom-<region>.gfa` | 已加载图的 S + L；选中 thread/path 才写 W/P | 无走法不编 P；preview 可当序列 |
| `panloom-<region>.vcf` | 对账 records → CHROM POS REF ALT；INFO=category | 不是基因型 VCF |
| `reproduce.sh` | `python -m panloom eval-m2` 与 `python -m panloom export --region <id>` | 不写假训练 |

实现放 `web/src/data/export.ts`（纯函数）+ Workbench 调用。Vitest 断言 GFA 含 `H`/`S`/`L`、无编造 SAMPLE。

## 5. 详情栏（50）— 裁决：点谁看谁的科学，不只是 id

Inspector 增加可选字段（没有就隐藏，不写 0.99）：

- 节点：已有 id/length/so/backbone/occupancy/preview/邻居。加 **重叠基因**、**M1 分数**（`region m1.json` nodes[id]，ColorBy 盲区时优先）、so 插值标注（`backbone===false` 则写 interpolated so）。
- 单倍型：已有观测/预测/差异。加对照 hap2 id。
- 基因：已有。

`data-inspect` 不变。M1 缺失时写「本节点无预计算分数」，不编。

## 6. 矩阵（50）— 裁决：预测格必须一眼可分

含补全模式下，预测格 `data-predicted=1`，斜线或点纹（CSS），观测格无该属性。Playwright：`imputed` 视图下至少一个 `data-predicted=1`。不把矩阵行画成 GBZ 路径。

## 7. 轨道（50）— 裁决：三条轨道可点，算第五联动面

基因 / 多样性 / 气泡轨道已有 `data-surface`。保证默认可见（不要 `display:none`）。点轨道 → join pos/bubble。Playwright：`[data-surface=gene-track]` 可见且可点。

## 8. 空态 / 加载 / 错误（50）— 裁决：每个主面都有

画布、矩阵、详情、底表：loading 用已有骨架或 `Loading…`；error 用 fetch 失败文案（中英）；empty 用「搜 C4A，或点图，或点矩阵一行」。不要空白白屏。

## 9. 失败案例（50）— 裁决：产品里能数到 ≥30 条带类别

`api/failures.json` 人类非 match 已截 80。UI 失败 tab 显示计数 `n=…`。Playwright：失败 tab 行数 ≥30 或页面声明的 n≥30。不编 reason。

## 10. 测试（50）— 裁决：联动表每行一条自动化

新增/改 Playwright（5192，不动 5173）：

1. 五类对账按钮都在，点 `allele_mismatch` 或 `incomparable` 底栏出现过滤。
2. `export-session` 触发下载（可检查函数/或 download 事件）；vitest 覆盖 GFA/BED/VCF/sh 字符串。
3. 基因轨道可见。
4. 矩阵 imputed 有 `data-predicted`。
5. 状态条含 `not clinical` 或中文「不能用于临床」。
6. 保持旧：GBZ 首页 node_count≥1000、失败 tab、join。

Vitest：export 新函数；五类常量。pipeline 若改 export-demo/openapi 则跑现有 unittest。

## 11. API 文档（50）— 裁决：OpenAPI 跟 1.9.0

`web/public/api/openapi.yaml` 与 `docs/openapi.yaml`（若仍存在）写 1.9.0。curl 示例仍指向 Pages。数字仍由脚本生成。

## 12. 不做

- 不编 AMY1/KIR 走法、不编 SAMPLE、不开 40 株 n_neg 关口、不编 CFH wave 等位（Docker 没跑通就不写矩阵）。
- 不写论文、不填同学可用性试验。
- 不把 GBZ thread 当成样本。
- 不把 CHM13 so 当成 GRCh38。
- 不部署输给基线的模型当「更好」。

## 13. 发布

CHANGELOG 1.9.0、README 一句、`docs/review-board.md` 本轮裁决。提交、tag `v1.9.0`、push `master` 与 tag。保留旧 tag。
