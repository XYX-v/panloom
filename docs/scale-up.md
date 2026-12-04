# 规模补强（不做 UI）

工作台空，是因为**产品只拿到了结果的薄切片**。底下 `results/` 已经比页面大一个数量级。先把真实矩阵和图走法送进仓库，再抽更大的图。

## 0. 现在到底有多大

| 层 | 实际 | 产品里 |
|---|---|---|
| 人类等位 | `results/<id>/alleles.json`：C4 **464×970**，MHC-II **464×9782**，五窗合计 **23145 位点**（约 40 MB） | web 只留 `bubble_calls`：C4 **7 列** |
| 人类图 | SV rGFA 窗口：C4 35 节点，MHC-II 295，KIR 206；**path_count=0** | 同左，画不出单倍型走法 |
| GBZ | Actions 已有 C4 thread 384 / path 434 / 样本 231 | 只有路径**名字**，没有节点序列 |
| 大肠杆菌 | `results/ecoli/graph.json`：**6315 节点 / 8749 边 / 18 条 GAF 走法**（节点列表在 results） | web 图有节点，但 `paths` 被裁成只有名字 |
| M2 | 位点块评分约 **974 万** 次；`c4.m2.json` 已有 464 行气泡预测 | 工作台 C4 矩阵曾用 12 人 demo，后用气泡 7 列 |

`haplotypes_in_cut` 全是 0。SV rGFA 没有 P/W 线，这是事实，不能编走法。大肠杆菌走法已经在 GAF 里。

## 1. P0 把已有结果送进产品（本地，立刻）

1. **位点级矩阵**：从 `results/<id>/alleles.json` 写出紧凑 `web/public/regions/<id>.sites.json`（无缩进）：`haplotypes`、`calls`（每条单倍型一根等位串）、`sites`（pos、mapping、bubble_ids）。五窗都写。体积按 minified JSON，MHC-II 大约数 MB。
2. **大肠杆菌走法**：web `ecoli.graph.json` 的 `paths[]` 必须带 **有序节点 id**（从 GAF `nodes_on_path` 拼，禁止 `sorted(set)`）。`path_count=18`。
3. **气泡嵌套**：从已有 `bubbles.json` 的 `parent` 写出 `results/<id>/bubbles.hierarchy.json`（根/子、层数）。C4 已有 parent。
4. 测试：web sites 的 `site_count` 等于 `results`；ecoli 每条 path.nodes 非空且顺序可对照 GAF。
5. 工作台**最小接线**（不是改视觉）：有 `calls` 就用位点矩阵，否则回退气泡。有 ecoli `paths[].nodes` 就按走法高亮。`prefs.REGIONS` 只在 P1 加窗时扩展。

禁止重做 CSS、任务条、封面。

## 2. P1 本地再切公开窗口

SV GFA 已在 `overnight_raw/hprc/hprc-v2.1-mc-grch38.sv.gfa.gz`（841 185 082 字节）。用现有 `rgfa_cut` / `extract_regions.py`，**不要编坐标**。

新增窗口（HPRC JBrowse 教程已发表，见 https://jbrowse.org/jb2/docs/tutorials/pangenome_hprc/）：

| id | 符号 | chrom | start | end | 出处 |
|---|---|---|---|---|---|
| cfh | CFH/CFHR | chr1 | 196740001 | 196850000 | 教程 loc `chr1:196740001-196850000` |

不要加 CYP2D6 / SMN1 / RHD：同一教程写明 minigraph 把近等同拷贝收成一条线，图是空的。

流程：`regions.yaml` 追加 `status: not_extracted` → `extract_regions.py` → `annotate_windows.py`（GENCODE 若本机有）→ `wave_alleles.py`（Docker bcftools；失败写 not_obtained，不编矩阵）。

## 3. P2 GitHub Actions（人类真图 + 40 株菌）

**GBZ 节点图（这才是人类图从 35 节点变成能干活的规模）**

改 `pipeline/gbz_walk_extract.py` + `gbz-walks.yml`：

- 窗口子图转 GFA 后解析 S/L 与 P 或 W 线，写出紧凑 `results/human/walks/<id>.graph.json`：节点 id、length、so（有则写）、preview≤48 bp，**不要全长序列**；paths 为节点 id 列表。
- 样本名仍禁止发明。thread_i 保持 thread_i。能对上 `vg paths --metadata` 的（目前只有 HG002）才写 sample。
- 20 MB 守卫仍有效；先 C4，再 `window=all`。
- `gh workflow run gbz-walks.yml -f window=c4`，成功再 `all`。
- 提交的切片可进 `web/public/regions/<id>.gbz.json`（若体积允许）。

**40 株大肠杆菌**

`gh workflow run ecoli-ext.yml`。不覆盖 18 株。超时或失败写 not_obtained。

### P2 执行（2026-12-04）

| 项 | 结果 |
|---|---|
| 脚本 | `b9ba860` 解析器+单测；`adc2730` 超 20 MB 时先丢序列再丢走法列表 |
| C4 | https://github.com/XYX-v/panloom/actions/runs/47282798625 成功。`c4.graph.json` **node_count 1921 / path_count 434 / named_sample_paths 0**，7 091 775 字节，thread_0 有节点 id 列表。Actions 提交 `9975101` |
| all 首次 | https://github.com/XYX-v/panloom/actions/runs/47285241665 失败：amy1 30.9 MB、lpa 24.7 MB、kir 44.7 MB |
| all 重跑 | https://github.com/XYX-v/panloom/actions/runs/47288947390 成功，提交 `13a20f0`。C4 走法保留。AMY1 7585 节点 / KIR 10981 节点图 obtained，走法列表 `dropped_over_size`。LPA 6432、MHC-II 20729、CFH 4804 节点图 obtained 且 < 20 MB |
| 样本 | 窗口 GFA 只有 thread_i；SAMPLE 空，未发明 HG002 以外的样本 |
| ecoli-ext | https://github.com/XYX-v/panloom/actions/runs/47282804645 成功。graph finished，n_neg 277 未过 300。18 株未改 |
| 界面 | 未改 |

## 4. 红线

- 不读 landfall。不杀 5173。不编走法、AUROC、样本名。
- 数字只来自脚本产物。
- 不 force-push。不改 v1.0.0–v1.4.0 标签。新结果用新 commit；需要 tag 用 `v1.5.0`。
- Windows 提交不要 bash HEREDOC。
