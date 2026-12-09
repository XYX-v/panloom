# Flagship bar（作业能交，作品按开源旗舰）

100k star 的科学站（Nextstrain / JBrowse / Auspice）不是控件多，是 **打开 URL 十秒内能操作真实对象**。老师要的仍满足：单页工作台、≥5 联动视图、URL 会话、导出、M1/M2、中英、亮暗、数字可追溯。规格条款可破。禁止读 landfall。禁止编走法/样本名/AUROC。

## 角色拍板（已定，按此实现）

**产品：** 主线只有一句——在浏览器里走 C4 窗口的真实单倍型图。默认对象是 GBZ 子图（1921 节点 / 434 thread），不是 35 节点 SV 示意图。任务条降为可关帮助，不是产品身份。

**科学：** 画布走法来自 `results/human/walks/<id>.graph.json` 的 P/W 节点列表。thread_i 保持 thread_i。`named_sample_paths=0` 必须写在状态栏。占用是 GBWT thread 共有，不是独立覆盖度。矩阵仍是 wave VCF 464×位点。稀有位点注意力输 NN 必须可见。大肠杆菌 18 条有序 GAF 走法已经在图上，保持。

**工程：** 禁止把 7–20 MB 原始 walks JSON 丢给浏览器一次描 434 条路径。必须：
1. 紧凑切片 `web/public/regions/<id>.walks.json`（C4 目标未压缩 < 2.5 MB）。节点用整数下标；路径用下标数组（可 base64 的 Uint16/32）。preview 可丢或只留选中节点。
2. 客户端布局：GBZ 节点没有 SO/x/y。用参考 path（名字含 GRCh38 或最长 path）当主干赋 x，其余点按邻接均值 + hop 的 y。与现有 ecoli `layout` 同思想，写在 `web/src/model/gbzLayout.ts`，要有单测。
3. Canvas LOD：总览只画节点+边+占用着色；最多同时描 **2 条实线 + 可选 8 条浅带**（现有 tubes）。禁止 434 条全描。
4. `graphAsset`：有 walks 切片则默认 GBZ，SV 图作对照可切换 `graph=sv|gbz`（URL）。
5. MHC-II/LPA/CFH 若压完仍 > 3 MB，只预置节点+占用，走法按 thread 懒加载分片，或先只上 C4+CFH+ecoli。AMY1/KIR 走法已 dropped_over_size，不要发明。

**设计：** 不换色板（OWID 深蓝 `#1d3f66` / 纸白 / Playfair+Lato+IBM Plex Mono）。不新封面。Wow 来自 1921 节点的占用图 + 一条 thread 色带。Ctrl/Cmd+K 命令面板（搜节点/thread/基因/区段/着色）。状态栏写 `GBZ · 1921 nodes · 434 threads · SAMPLE not mapped`。

**文档：** README 按旗舰开源：顶上 live demo、一句话、30 秒操作、截图、诚实限制、引用。CITATION.cff 与 NOTICE 许可可见。

**质检：** Playwright：C4 默认 `data-graph-source=gbz` 且 `data-node-count>=1000`；选一条 thread 后 `data-pathcount>=1` 且节点来自 walks 切片；`graph=sv` 时 `data-node-count` 回到 35 且 path_count 文案诚实。e2e 仍 5192，不杀 5173。

## 不做

- 不承诺临床、不编 10 万 star、不编样本名。
- 不把 64 GB 全图当入口。
- 不重做 Pudding/OWID/封面叙事。
- 不覆盖 18 株 ecoli。40 株 n_neg 277 保持关口关。
