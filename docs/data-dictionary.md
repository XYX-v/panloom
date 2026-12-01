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
| `bubble_calls` | wave VCF 等位压到气泡列。缺失保持 `.`，未映射为 `u`。 |
| `reconcile.totals.match` | 图侧与独立线性侧同一位置同一等位。 |
| `reconcile.totals.graph_only` | 只在图侧。 |
| `reconcile.totals.linear_only` | 只在线性侧。 |
| `reconcile.totals.allele_mismatch` | 位置同、等位不同。 |
| `reconcile.totals.incomparable` | 尺度或类型对不上，例如等长替换对 SV。 |
| `gates.m1_train` | 由脚本写。正负类同时过线才开。 |
| `gates.m2_train` | 由脚本写。按个体留出后部署方法优于众数才开。 |
