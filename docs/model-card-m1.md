# Model card: M1

页面上的人类 M1 是 HG002 GIAB 自召回，不是群体覆盖度。合池部署 `gbdt`；indel 部署 `indel_gbdt`；SNV 未部署。数字见文末「HG002 v2」和 `results/models/human_m1_hg002_v2.json`。

## 人类位点级（wave 对照 HGSVC3；已部署 type_snp；图侧增益来自频率/队列特征，未部署）

任务改动：标签是 wave VCF 位点对照 HGSVC3 SNV/indel，不是 SV 气泡，也不是覆盖度。
正类 `graph_only|allele_mismatch` = 16394，负类 `match` = 10508，`m1_train` 开。
划分：按窗口留出。特征不含窗口 one-hot（它在 leave-window-out 下失败）。
部署 `type_snp` AUROC 0.682。只用类型与长度特征的 GBDT 为 0.596（`results/models/human_m1.json`，即 `human_m1_features.json` 的 type_only 消融）；加入全部图侧特征后 GBDT 为 0.798，去掉频率/队列特征后降到 0.621，两者均未部署，详见下文「图侧额外特征」。occupancy 未用。
合池与分层见 `results/human/hgsvc3_snv.json`、`results/human/reconcile_strata.json`。
GIAB 高置信 BED 只定义区内/区外，不打开覆盖度关口。区内 4159 行（正 2881 / 负 1278）上 type_snp AUROC 0.609，GBDT 0.429，未部署。数字见 `results/models/human_m1_coverage.json`。

## 大肠杆菌标签诊断（探索）

任务改到大肠杆菌。人类窗口仍无覆盖度标签。大肠杆菌 M1 定位为诊断分析，`ecoli_m1_train` 关闭。

## 数据
- 图侧：minigraph `--call` 事件，不拆成 SNP。
- 线性侧：minimap2 `-cx asm5 --cs`，全部 cs 等位，不把 wave VCF 当线性。
- 全部事件 5296。画布任务：训练 2335（正类 uncovered 2132，负类 match 203）。
- 对照任务：covered vs uncovered，负类 = match + writing_diff，共 714 条，仍低于 300。
- `ecoli_m1_train`：关（探索）。
- 另开区间覆盖任务：K-12 上 1 kb 箱，y=1 当该株 minimap2 主比对未盖住至少一半。n=78914（正 9468 / 负 69446）。leave-100kb-block-out。GBDT AUROC 0.920，重复指示 0.540，众数 0.255。`ecoli_coverage_train` 开。构图 occupancy 来自同一批装配。图页着色仍是事件级类型诊断。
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

## 图侧额外特征（leave-window-out）

特征来自 wave `alleles.json` / `bubbles.json` 和 GIAB 区内旗标，不含 HGSVC3 标签，不含窗口 one-hot。
标签是 wave 位点对照 HGSVC3 的 match / graph_only / allele_mismatch，不是覆盖度，也不是线性流程盲区。
特征：log_ref_len, log_alt_len, log_span, snp, ins, deletion, wave_af, missing_rate, n_alleles, site_density_500, edge_distance, bubble_member_bp, bubble_n_members, bubble_is_tip, gc_frac, in_giab_highconf。未映射位点 0。
全量 n=26902（正 16394 / 负 10508）。
type_snp AUROC 0.681635320497314 AUPRC 0.738485409861253。
全特征 GBDT AUROC 0.7979964659979635 AUPRC 0.8815360152256158；相对 type_snp AUROC 差 0.11649013629026143（[0.11102500131365496, 0.12119695736836236]）。
logit AUROC 0.7732691559842124 AUPRC 0.8595364918702751；相对 type_snp AUROC 差 0.09145697975025065（[0.08578172869211945, 0.09709735338388317]）。
消融 type_only GBDT AUROC 0.5961777543187438；minus_freq（去掉 wave_af,n_alleles,missing_rate）AUROC 0.6207691628339984，差 -0.06072394764426562（[-0.06522589185676667, -0.05551596032406849]）；freq_only AUROC 0.7045929273102088。
去掉频率/队列特征 {wave_af, n_alleles, missing_rate} 后不能超过 type_snp。全特征增益是 HGSVC3/队列可检出性（wave 队列里罕见 ⇒ 易被标成 graph_only），不是线性流程盲区。未部署新的 M1 模型，恢复 type_snp。
全量部署：`type_snp`。未部署图侧模型。
GIAB 区内 n=4159（正 2881 / 负 1278）。300/300=通过。
区内全特征 type_snp AUROC 0.6085269959841584；GBDT 0.8876910077845296；logit 0.6106766907899633。
区内 minus_freq GBDT AUROC 0.6042083229447262。
coverage_m1_train=关。区内覆盖度关口要求去掉频率特征后仍超过 type_snp；本标签仍不是覆盖度标签。
wave_af 分箱阳性率见 results/models/human_m1_features.json 的 wave_af_bins。
数字在 results/models/human_m1_features.json。

## 频率限制 / 匹配

限制到 wave 等位频率高到 HGSVC3 几乎应当收得到的位点，去掉 {wave_af, n_alleles, missing_rate}，只留长度、类型、site_density_500、edge_distance、气泡、gc_frac、in_giab_highconf。划分仍是按窗口留出，对照 type_snp 用配对 bootstrap。
wave_af≥0.05 全量 n=14772（正 7516 / 负 7256）。GBDT AUROC 0.7789421248635032 vs type_snp 0.7640945182434767，差 0.014954860828637355（[0.009803271903288752, 0.019635613078052238]）。logit 0.8252103615924397。300/300=通过。
wave_af≥0.10 全量 n=12563（正 6251 / 负 6312）。GBDT AUROC 0.7829155193217249 vs type_snp 0.7770942960913326，差 0.005712486687931771（[0.001013108718520342, 0.010654166422515937]）。300/300=通过。
区内 wave_af≥0.05 n=712（正 236 / 负 476）。GBDT 0.9639429924512177 vs type_snp 0.9388975929354794，差 0.024547141612706536（[0.011249424888290999, 0.036811649229877466]）。区内≥0.10 正 227 / 负 379。
频率匹配（全量、去频率特征后按箱评估）加权 AUROC 0.6836114415292623 vs type_snp 0.697583596405295（权 n=26620）。分箱见 results/models/human_m1_matched.json。
全量限制集 GBDT 超过 type_snp、配对区间不含 0，但区内正类未过 300，coverage_m1_train 仍关，全量仍部署 type_snp。
数字由 pipeline/human_m1_matched.py 写入 results/models/human_m1_matched.json。

## 大肠杆菌类型内

事件级 M1 几乎由类型决定（只留类型 AUROC 约 0.97）。这里把已部署的探索 GBDT 放进插入/缺失/替换各自内部评估，并另训一套无类型特征（log 长度、ref/alt GC、同聚物、K-12 重复重叠、局部 occupancy），对照众数。不改 ecoli_m1_train（仍关）。不重训 GCN。
训练行 n=2335（正 2132 / 负 203）。
ins n=49（正 16 / 负 33）：GBDT AUROC 0.5435606060606061（[0.3940637745643307, 0.7296666882193199]）；只留类型 0.5（构造上应约 0.5）；无类型 0.7007575757575758。
del n=221（正 51 / 负 170）：GBDT AUROC 0.41309111880046134（[0.3086447458897125, 0.5237831472852232]）；只留类型 0.5（构造上应约 0.5）；无类型 0.39561707035755483。
sub n=43（正 43 / 负 0）：GBDT AUROC None（None）；只留类型 None（构造上应约 0.5）；无类型 None。
complex n=2022（正 2022 / 负 0）：GBDT AUROC None（None）；只留类型 None（构造上应约 0.5）；无类型 None。
合池无类型 AUROC 0.9804619266351816 接近只留类型 0.9783593194022125：长度等特征在合池上能重建事件类型，这不是类型内部的剩余信号。
在正负类都≥30 的类型内部，无类型 AUROC 不能以区间下界 > 0.5 超过随机。已部署 GBDT 的类型内分数也在 0.5 附近。只留类型在单类内部按构造为 0.5。
ecoli_m1_train 仍关。数字在 results/models/ecoli_m1_within_type.json。

## HG002 GIAB 自召回

标签是 GIAB HG002 GRCh38 v4.2.1 高置信区内的真变异（het/hom-alt，PASS，SNV+indel）对照 wave VCF 的 HG002 单倍型。正类 = 图未带上同一等位；负类 = 任一 HG002 单倍型带上该等位。缺失基因型丢掉，不填。特征不含 wave_af/n_alleles/missing_rate，也不含标签来源，扩窗区不含气泡特征。
wave VCF 与 Minigraph-Cactus 图同源；GIAB 真值与图独立。HG002 可能是构图用的 HPRC 成员，所以这是训练成员上的图自召回，不是对未见样本的推广，也不是群体覆盖度。
合池 n=23667（正 459 / 负 23208）。按区：chr2_56 正 14 / 负 781（n=795）；chr1_49 正 10 / 负 603（n=613）；chr6_98 正 19 / 负 888（n=907）；chr18_38 正 15 / 负 1003（n=1018）；chr4_104 正 11 / 负 783（n=794）；chr1_107 正 19 / 负 1388（n=1407）；chr8_110 正 11 / 负 569（n=580）；chr3_164 正 18 / 负 940（n=958）；chr3_167 正 16 / 负 767（n=783）；chr2_81 正 15 / 负 988（n=1003）；chr2_163 正 24 / 负 991（n=1015）；chr9_24 正 20 / 负 1187（n=1207）；chr18_33 正 10 / 负 890（n=900）；chr9_99 正 21 / 负 926（n=947）；chr6_119 正 23 / 负 1313（n=1336）；chr6_91 正 16 / 负 1079（n=1095）；chr14_40 正 28 / 负 1189（n=1217）；chr8_79 正 11 / 负 936（n=947）；chr8_50 正 21 / 负 1243（n=1264）；chr13_96 正 11 / 负 1256（n=1267）；chr2_21 正 30 / 负 1356（n=1386）；chr2_184 正 28 / 负 1135（n=1163）；chr3_97 正 8 / 负 782（n=790）；chr1_185 正 0 / 负 0（n=0）；public_c4 正 45 / 负 51（n=96）；public_mhc-ii 正 15 / 负 40（n=55）；public_amy1 正 0 / 负 11（n=11）；public_lpa 正 0 / 负 113（n=113）；public_kir 正 0 / 负 0（n=0）。
划分：leave-chromosome-out（每折训练染色体数见 results/models/human_m1_hg002.json 的 folds，最少 9）。GBDT AUROC 0.8971246767886364 vs type_snp 0.5540858966820096，差 0.34202946721961（[0.30845178680718266, 0.3713257637300807]）。logit 0.8891444164321671。
SNV n=19990 GBDT 0.88621962087993 vs type_snp 0.5；indel n=3677 GBDT 0.8149400243651017 vs type_snp 0.5。去密度 GBDT 0.5010456258415887；只留类型 0.47820749963013287。消融塌到只留类型=是。
扩窗试点 5.0 Mb，正 69 / 负 4058，每 Mb 正 13.8，60 Mb 外推正 828.0。继续扩窗。
300/300=通过。hg002_m1_train=关。coverage_m1_train 不复用（这不是群体覆盖度标签）。部署 `type_snp`。
数字由 pipeline/human_m1_hg002_expand.py 写入 results/models/human_m1_hg002.json 与 results/human/hg002_expand_pilot.json。

## HG002 无标签邻接特征

同一批 HG002 自召回行，按特征组重训。A=类型/长度；B=真值位点密度（标签来源相邻，只另报）；C=wave_density_500（oracle/标签相邻，只报，从不用来开闸）；D=参考序列上下文与 UCSC 注释重叠（与 wave 召回结果和真值位点都独立）。
wave VCF 与 Minigraph-Cactus 图同源；GIAB 真值与图独立。HG002 可能是构图用的 HPRC 成员，所以这是训练成员上的图自召回，不是对未见样本的推广，也不是群体覆盖度。coverage_m1_train 不复用。
合池 n=23667（正 459 / 负 23208）。划分：leave-chromosome-out。注释来源见 results/human/hg002_annot_probe.json。
(1) A+D GBDT AUROC 0.6231674676075187 vs type_snp 0.5540858966820096，差 0.06902044985708747（[0.04156221979318192, 0.09907565678987415]）。(2) A+B+D 0.9164399117876114。(3) A+B+C oracle 0.8994915921863019。(4) 只留 D 0.6161192444345311。(5) 只留 A 0.47820749963013287。只留 D 减只留 A 0.13929135505051168（[0.10462609985765947, 0.16929029786784386]）。
A+D SNV n=19990 GBDT 0.5458818326703634；indel n=3677 GBDT 0.8325461531252927。A+D 特征组重要性 A=0.17512580929324031 D=0.8248741740360855。
300/300=通过。A+D 超过 type_snp=是。只留 D 超过只留 A=是。hg002_m1_train=开。coverage_m1_train 不复用。部署 `gbdt`。旧的 density 模型文件 results/models/human_m1_hg002.json 未改。
数字由 pipeline/human_m1_hg002_expand.py 写入 results/models/human_m1_hg002_clean.json。

## HG002 v2

同一套 HG002 GIAB 自召回标签，扩窗朝约 60 Mb，优先新染色体。特征组 A=类型/长度；D=参考序列与 UCSC 注释（simpleRepeat period/copies、rmsk class/family、low-complexity、segdup identity、序列窗 GC）。不用 wave_density，不用队列频率。coverage_m1_train 不复用。
合池 n=61716（正 1075 / 负 60641）。窗 65 个，合计 60470005 bp。划分：leave-chromosome-out。
A+D GBDT AUROC 0.6474005345220806。基线 type_snp 0.5664625475971242；重复指示 0.5667580265558301；同聚物 0.5496915088916356；indel 长度 0.5717707146481217；D 逻辑回归 0.6353285117176459。最强基线 d_logit 0.6353285117176459。A+D 减最强基线 0.012322369537027452（[0.00016739717246798402, 0.0258834127469507]）。
indel-only n=9392 正 304 / 负 9088 GBDT 0.8336428676913453 vs d_logit 0.7994946705314121，差 0.033775369950576756（[0.016673491047241487, 0.0554558143433799]），部署 `indel_gbdt`。SNV-only n=52324 正 771 / 负 51553 GBDT 0.5682345014938475 vs repeat_rule 0.5610997011298585，部署 `None`。
Brier 0.016381266952255013。染色体 bootstrap AUROC 0.6512057838804517（[0.6179468241406594, 0.6848142837888368]）。组置换重要性 A=0.011265448818310037 D=0.15864527986403273。
300/300=通过。A+D 超过最强基线=是。hg002_m1_train=开。coverage_m1_train 不复用。合池部署 `gbdt`。
数字由 pipeline/human_m1_hg002_v2.py 写入 results/models/human_m1_hg002_v2.json。
