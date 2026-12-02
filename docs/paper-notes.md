# 论文笔记

阶段 J 可以开始写正文，但福大模板、学号、姓名、课程名称还没有，所以不能排版成最终稿，也不能拟发送邮件的主题。

数字只引用 `results/`。不要把界面文案、未过线的关口写成覆盖度。走法、试用人数和时间都不编。

## 现在能写进正文的事实

- 人类 SV rGFA `path_count` 仍是 0。GBZ 窗口走法已在 Actions 切出，写成 `thread_i`，对不上样本名；占用计在 GBZ 节点上，见 `results/human/gbz_walks.json`。覆盖度仍未定义。
- 人类 M2：wave VCF 位点补全，按个体留出加位点块。部署单倍型注意力（合池准确率 0.990，tau 0.002），最近邻 0.988。GRU 24 epoch、全窗 rho=0.05 后合池 0.901，低于众数 0.904，未部署。
- 人类 M1：位点级 wave 对照 HGSVC3 SNV/indel。正类 16394，负类 10508，关口开。部署类型基线 `type_snp`（AUROC 0.682），GBDT 0.596 更差，不上线。覆盖度未定义。
- 大肠杆菌 18 株装配。画布 M1 负类 203，不到 300，`ecoli_m1_train` 关。M2 22114×18，基因块 MLP 0.954 / 众数 0.937。occupancy 来自构图同一批装配。

## 还缺

1. 学校论文模板或格式说明。
2. 学号、姓名、课程名称。
3. 仓库已在 [github.com/XYX-v/panloom](https://github.com/XYX-v/panloom)。GitHub Pages 还没有。
4. 试用记录（阶段 I 之后）。
