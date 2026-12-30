# 数据字典

| 字段 | 含义 |
|---|---|
| `path_count` | 图切片里的 P/W 路径条数。人类 SV rGFA 为 0，不表示“空走法已验证”。 |
| `occupancy` | 大肠杆菌 GAF 走法覆盖该节点的株数。不是独立队列。 |
| `gbz.occupancy` | GBZ 窗口子图上 thread 访问的节点分类：core / shell / cloud / unassigned。不是 SV rGFA 占用，也不是覆盖度。 |
| `gbz.thread_count` | `vg chunk -T` 写出的互异局部走法条数。名字是 `thread_i`，不是样本 ID。 |
| `gbz.haplotype_sum` | annotate 文件里 thread 频率之和。不是公开样本数。 |
| `gbz.haplotype_trace` | 本窗 `haplotype_sum` 对照同一次抽出的五窗最高值。低于一半记 `incomplete`。 |
| `gbz.sample_map` | 从路径名读到的 HPRC 样本。只有 `thread_i` 时为 `not_obtained`，不从频率编名单。 |
| `sv_path_count` | 人类 SV rGFA 切片的 P/W 路径，现为 0。 |
| `bubble_calls` | wave VCF 等位压到气泡列。缺失保持 `.`，未映射为 `u`。图画布频率着色用这一列的非 `0` 比例，不是走法占用。 |
| `giab.overlap_bp` | GIAB HG002 GRCh38 高置信 BED 与公开窗口的重叠碱基数。BED 是 0-based 半开，窗口是 1-based 闭区间。 |
| `giab.m1.n_in` | 位点级 M1 行落在高置信区内的条数。区内 graph_only\|allele_mismatch 为覆盖度候选正类；区外对覆盖度不可比。 |
| `reconcile.totals.match` | 图侧与独立线性侧同一位置同一等位。 |
| `reconcile.totals.graph_only` | 只在图侧。 |
| `reconcile.totals.linear_only` | 只在线性侧。 |
| `reconcile.totals.allele_mismatch` | 位置同、等位不同。 |
| `reconcile.totals.incomparable` | 尺度或类型对不上，例如等长替换对 SV。 |
| `gates.m1_train` | 由脚本写。正负类同时过线才开。 |
| `gates.m2_train` | 由脚本写。按个体留出后部署方法优于众数才开。 |
| `gates.ecoli_coverage_train` | 由脚本写。1 kb 区间覆盖正负类都过 300，且 GBDT 赢过重复指示和众数才开。不是事件级 `ecoli_m1_train`。 |
| `mash_non_core` | Mash 最近株在非核心基因上的准确率。整份 FASTA 素描，不是基因矩阵。 |
| `attention` | 按可见位点 Hamming 距离对其他单倍型做 softmax 投票的位点块准确率。 |
| `calls` 中的 `*` | `wave_alleles.py` 把编号大于 35 的等位统一记为 `*`。冻结编码器按缺失处理。 |
| `allele_star` | 目标等位为 `*` 的格子，标签为 `?`（不可评估），与 `.` 的 `target_missing` 分开记录。 |
| `must_type` | 训练折中含频率 < 0.05 或出现 < 5 次的等位，或整列无观测的位点。 |
| `selected_rare_aware` | 按位点上稀有等位（频率 < 0.05 或出现 < 5 次）的观测总数降序选点，必须位点优先。 |
| `selected_overall` | 按训练折列熵降序选点，必须位点优先。 |
| `sensitivity`（`*.loo.json`） | 换种子 `20261218` 再简单随机抽 64 个目标的参考贡献敏感性。 |
| `population_stratified`（`*.loo.json`） | 用 HPRC 人群标签分层重抽 64 个目标的敏感性，不替换冻结的主抽取。 |
