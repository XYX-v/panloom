# Model card: M1

## 人类位点级（已部署 type_snp）

任务改动：标签是 wave VCF 位点对照 HGSVC3 SNV/indel，不是 SV 气泡，也不是覆盖度。
正类 `graph_only|allele_mismatch` = 16394，负类 `match` = 10508，`m1_train` 开。
划分：按窗口留出。特征不含窗口 one-hot（它在 leave-window-out 下失败）。
部署 `type_snp` AUROC 0.682。GBDT 0.596，未部署。occupancy 未用。
合池与分层见 `results/human/hgsvc3_snv.json`、`results/human/reconcile_strata.json`。

## 大肠杆菌标签诊断（探索）

任务改到大肠杆菌。人类窗口仍无覆盖度标签。大肠杆菌 M1 定位为诊断分析，`ecoli_m1_train` 关闭。

## 数据
- 图侧：minigraph `--call` 事件，不拆成 SNP。
- 线性侧：minimap2 `-cx asm5 --cs`，全部 cs 等位，不把 wave VCF 当线性。
- 全部事件 5296。画布任务：训练 2335（正类 uncovered 2132，负类 match 203）。
- 对照任务：covered vs uncovered，负类 = match + writing_diff，共 714 条，仍低于 300。
- `ecoli_m1_train`：关（探索）。
- 划分：K-12 上 100 kb 区块，五段连续留出。

## 模型
- B0 大小阈值；B1 逻辑回归；B2 梯度提升 / XGBoost。
- 探索：sklearn MLP；2 层 GCN。
- 画布分数来自 gbdt 的 OOF 概率，阈值 0.5。

## 指标
- GBDT 全特征 0.982，去 occupancy 0.982，去长度 0.988。
- 只留类型 0.978；类型+计数 0.977；只留 density 0.351。
- 打乱标签 0.496；随机特征 0.467。
- covered 对照 AUROC 0.881。
- 去掉 IAI39 0.987；IAI39 留出 0.979。
- GCN 0.947，去 occupancy 0.885。
- 误判见 `docs/m1-failures.md`。

## 不适用
只留插入/缺失/替换指示就能到 0.95 以上，说明分数几乎由事件类型决定，M1 是标签诊断而不是盲区预测。
不能推广到人类窗口。GCN 依赖 occupancy，不能说成从结构预测盲区。
