# 专家分块（v1.7.0 → v1.8.0）

status: done (v1.8.0)

作业硬条件不变。规格可破。不读 landfall。不编走法/样本名/AUROC。不杀 5173。

v1.7 联结了主干坐标。下面是下一轮按领域拆开的必改项（每块小、可测）。

## 1. 图布局（计算基因组）

非主干节点 `so=null`，点分叉对不上矩阵。改 `gbzLayout`：非主干 `so` 用已放置邻接的平均 x（与 x 相同），并在节点上可区分主干/插值（`backbone` 已有）。单测：分叉节点 so 非 null。诚实：插值不是 rGFA SO。

## 2. 公开 API（平台）

`api/regions.json` 仍写 C4 `node_count: 35` `path_count: 0`，产品默认却是 GBZ 1921/434。这是对外撒谎。

每区增加：`sv` 节点/边/path_count，`gbz`：node_count、path_count、named_sample_paths、walks（inline|deferred|dropped_over_size|none）。脚本从 walks.json + SV json 生成，禁止手改数字。OpenAPI 同步。单测断言 C4 gbz.node_count>=1000。

## 3. 失败案例（科学 QA）

老师要对账失败可钻取。工作台底栏加 **失败** tab：C4/人类用 reconcile records 里非 match 的前 80 条（pos、category、ref/alt）；大肠杆菌用 `m1_failures` / `reconcile_failures` 的 examples（已有 reason）。点 pos → 走 join。`data-surface=failures`。把 examples 拷到 `web/public/api/failures.json`（由脚本从 results 生成）。

## 4. 会话 HTML（可复现）

`export-session` 再写一份 `panloom-<region>-session.html`：当前 URL、区段、graph、thread、hap、节点、M2 方法、一句诚实限制、`python -m panloom eval-m2`。数字只出快照里已有字段。

## 5. 参考路径（浏览器）

`path_names` 含 GRCh38 与 CHM13 时，工具行可切换 layout 主干 `ref=GRCh38|CHM13`，写入 URL。没有第二条参考则禁用。

## 6. 气泡表（数据）

底栏 **气泡** tab：来自 alleles/bubbles + hierarchy.json（根/嵌套）。点行 → SV 成员或 pos join。虚拟滚动不必新依赖。

## 7. 测试

- vitest：插值 so；regions.json gbz 字段。
- Playwright：GBZ 下点矩阵列 `data-selected` 为数字 id；失败 tab 可点；`api/regions.json` 的 c4.gbz.node_count>=1000。
- 若 `@axe-core/playwright` 已装，工作台无 critical。

## 8. 不做

不换色板、不新封面、不编 AMY1/KIR 走法、不编 SAMPLE、不开 40 株关口、不编 CFH 等位（Docker 真能跑 bcftools 才写矩阵）。
