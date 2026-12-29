# 架构

PanLoom 是单页工作台。切开、对账和模型分数写在 `results/`。界面只读这些文件，以及由它们导出的 `web/public/` 切片。

```
config/          窗口与装配登录号
pipeline/        切开、对账、训练脚本
results/         数字来源
web/             工作台（Vite + React）
panloom/         CLI 与 REST
```

人类窗口默认画 GBZ 子图。C4 走法在 `web/public/regions/c4.walks.json` 内联；MHC-II、AMY1、LPA、KIR、CFH 的走法在 deferred sidecar。占用计在 GBZ 节点上，不能涂到 SV rGFA。`thread_i` 是 `vg chunk -T` 收成的局部走法，不是样本名。`named_sample_paths=0`。

SV rGFA 切片仍保留作对照。这张图没有 P/W 行，窗口 `path_count` 为 0，不编路径。矩阵来自同一张 Minigraph-Cactus 图的 wave VCF。独立线性集是 HGSVC3。矩阵列和 GBZ 节点按 GRCh38 坐标联结，不把单倍型行画成 GBZ 路径。

大肠杆菌图画来自 minigraph，线性对照来自 minimap2。occupancy 来自构图的同一批装配。图上有 18 条有序 GAF 走法。
