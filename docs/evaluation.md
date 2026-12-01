# 评估口径

数字只引用 `results/`。关口由脚本写，不手改。

## 对账五类

`match + graph_only + linear_only + allele_mismatch + incomparable` 等于记录条数。人类窗口 SV 尺度 `match` 仍为 0，不当覆盖度。位点级 SNV/indel 对账写在 `results/human/hgsvc3_snv.json`，分层写在 `results/human/reconcile_strata.json`。公开窗 `reconcile.json` 可能截断；完整计数以分层文件为准。

## M1

正类 = `graph_only | allele_mismatch`。负类 = `match`。`incomparable` 丢掉。大肠杆菌负类低于约 300 时 `ecoli_m1_train` 关闭。人类覆盖度仍未定义。人类位点级关口按同一规则打开，部署类型基线，不是盲区预测。

## GBZ 占用

占用是 GBZ 窗口子图上 thread 访问的节点分类，写在 `results/human/walks/<id>.paths.json`。不能当成 SV rGFA 着色，也不能当成覆盖度。`haplotype_sum` 是 annotate 频率之和，对照的是同一次抽出的五窗最高值，不是公开样本数。`sample_map` 在只有 `thread_i` 时为 `not_obtained`。

## M2

按个体留出，同一人的两条单倍型不拆开。再按窗口内连续位点块留出。部署方法必须优于众数，且配对差的 95% 区间不含 0。更差的 GRU 或 nn_ls 只记探索，不部署。
