# Model card: M1 盲区预测（大肠杆菌）

任务改到大肠杆菌。人类窗口仍无独立线性集，关口关闭。M1 定位为诊断分析，不是达标训练结果。

## 数据
- 图侧：minigraph `--call` 事件，不拆成 SNP。
- 线性侧：minimap2 `-cx asm5 --cs`，全部 cs 等位，不把 wave VCF 当线性。
- 全部事件 1238。画布任务：训练 637（正类 uncovered 564，负类 match 73）。
- 对照任务：covered vs uncovered，负类 = match + writing_diff，共 185 条，仍低于 300。
- `ecoli_m1_train`：关（探索）。
- 划分：K-12 上 100 kb 区块，五段连续留出。

## 模型
- B0 大小阈值；B1 逻辑回归；B2 梯度提升 / XGBoost。
- 探索：sklearn MLP；2 层 GCN。
- 画布分数来自 gbdt 的 OOF 概率，阈值 0.5。

## 指标
- GBDT 全特征 0.976，去 occupancy 0.976，去长度 0.979。
- 只留类型 0.967；类型+计数 0.970；只留 density 0.438。
- 打乱标签 0.441；随机特征 0.463。
- covered 对照 AUROC 0.902。
- 去掉 IAI39 0.985；IAI39 留出 0.971。
- GCN 0.890，去 occupancy 0.622。
- 误判见 `docs/m1-failures.md`。

## 不适用
只留插入/缺失/替换指示就能到 0.95 以上，说明分数几乎由事件类型决定，M1 是标签诊断而不是盲区预测。
不能推广到人类窗口。GCN 依赖 occupancy，不能说成从结构预测盲区。
