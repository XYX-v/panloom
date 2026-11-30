# 数据字典

| 字段 | 含义 |
|---|---|
| `path_count` | 图切片里的 P/W 路径条数。人类 SV rGFA 为 0，不表示“空走法已验证”。 |
| `occupancy` | 大肠杆菌 GAF 走法覆盖该节点的株数。不是独立队列。 |
| `bubble_calls` | wave VCF 等位压到气泡列。缺失保持 `.`，未映射为 `u`。 |
| `reconcile.totals.match` | 图侧与独立线性侧同一位置同一等位。 |
| `reconcile.totals.graph_only` | 只在图侧。 |
| `reconcile.totals.linear_only` | 只在线性侧。 |
| `reconcile.totals.allele_mismatch` | 位置同、等位不同。 |
| `reconcile.totals.incomparable` | 尺度或类型对不上，例如等长替换对 SV。 |
| `gates.m1_train` | 由脚本写。正负类同时过线才开。 |
| `gates.m2_train` | 由脚本写。按个体留出后部署方法优于众数才开。 |
