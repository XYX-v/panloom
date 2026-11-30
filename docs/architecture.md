# 架构

PanLoom 是一张图页，不是工作台。切开、对账和模型分数写在 `results/`。界面只读这些文件。

```
config/          窗口与装配登录号
pipeline/        切开、对账、训练脚本
results/         数字来源
web/             图页（Vite + React）
panloom/         CLI 与 REST
```

人类窗口的图画来自 SV rGFA 切片。矩阵来自同一张 Minigraph-Cactus 图的 wave VCF。独立线性集是 HGSVC3。走法只在 GBZ 上用 vg 抽出；抽不到就保持 path_count 0，不编路径。

大肠杆菌图画来自 minigraph，线性对照来自 minimap2。occupancy 来自构图的同一批装配。
