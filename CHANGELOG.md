# Changelog

## 0.1.3

- 图页增加占用栏：GBZ 窗口核心/壳/云/未访问条形，不涂到 SV rGFA。
- `thread_i` 对不上样本名，写成 `sample_map: not_obtained`。追迹低于五窗最高值一半的窗口标 `incomplete`。
- 导出 HTML 带上 GBZ 占用表。数字仍来自 `results/`。

## 0.1.2

- 文档与 `results/` 对齐：人类位点级 M1 关口打开，部署 `type_snp`；等位补全部署 `nn`；大肠杆菌 18 株。
- `panloom export` 与图页写出对账 VCF。HTML 报告含五类表。
- 按窗、SNP/indel 分层写入 `results/human/reconcile_strata.json`，图页用条形展示。
- 文献对照按 18 株重跑；stx2A 图改成网格。

## 0.1.1

- 图页：气泡表与 CSV、wave 两行对照、矩阵聚类、着色模式接到画布、对账五类与 match=0 说明。
- `panloom export` 写出 HTML、BED、GFA、`reproduce.sh`。
- 大肠杆菌装配列表解冻，可追加公开完整基因组。负类未到 300 不断言过线。
- GBZ 走法脚本与 Actions 工作流。抽不到保持 path_count 0。
- CI、demo-data 说明、架构/数据字典/评估文档。

## 0.1.0

- 五个公开窗口从本地 SV rGFA 切开，图画在一张图页上。
- 大肠杆菌五株：基因名与图节点核心/壳/云，minimap2 对照 K-12 的独立线性对账。
- 三项文献对照写在 `results/reproduce.json`。
- 人类窗口没有走法。线性侧是 HGSVC3 SV，对账 `compared`。盲区关口关闭；等位补全关口打开。
- 大肠杆菌页面着色改为类型诊断。M1 按 K-12 IS/repeat 分层。对账写出位点级 records。失败归因与气泡核对写入 `results/models/`。
- 五个窗口 10 万点坐标往返写入 `results/coordinates_roundtrip.json`。C4 首屏与缩放、Lighthouse/axe 写入 `results/perf.json`、`results/lighthouse.json`、`results/axe.json`。Playwright 按联动表逐行覆盖；没有走法的路径切换不编路径。
- 本地 REST（`docs/openapi.yaml`）、`panloom` CLI、`docker compose up`。
- 大肠杆菌 M1/M2 作为探索任务写出指标；负类低于 300，人类关口关闭。判定见 `docs/acceptance.md`。
