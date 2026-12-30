# PanLoom 验收判定与总步骤

本文是后续执行的唯一清单。做完每一步都要按本文自检。不符合就停下来和用户讨论，不要绕过去。

论文正文与福大排版不在当前执行范围（阶段 9 先不做）。同学试用、录屏、邮件仍要用户安排（阶段 7–10）。

数字只引用 `results/`。不编造。不读、不改、不复制 `E:\生物信息学\landfall`。不打开覆盖度训练关口，除非脚本在高置信区内写出过线标签并写入 `ml_feasibility.json`。不把 wave VCF 当独立线性集。不发明 SAMPLE 名、拷贝数或单倍型走法。GBZ 二进制不进仓库；窗口图与 packed 走法在 `results/human/walks/` 与 `web/public/regions/`。执行顺序以 `docs/plan-v2.md` 为准。

---

## 0. 总判定（2026-12-24）

- **覆盖度/盲区 M1 仍不合格。** 大肠杆菌画布任务负类 203，低于约 300。类型特征单独就能打出高 AUROC，是标签诊断，不是盲区预测。GNN 弱于树模型，且依赖 occupancy。人类覆盖度标签以 `results/human/giab_highconf.json` 为准；未 compared 之前不得声称有覆盖度。
- **位点级人类 M1 关口已开（任务改动）。** wave 位点对照 HGSVC3 SNV/indel：正类 16394，负类 10508，都过 300。部署 `type_snp` AUROC 0.682；只用类型与长度特征的 GBDT 为 0.596（`results/models/human_m1.json`，即 `human_m1_features.json` 的 type_only 消融）；加入全部图侧特征后 GBDT 为 0.798，去掉频率/队列特征后降到 0.621，两者均未部署。这不是覆盖度预测。
- **M2 人类关口已开。** 决策台部署冻结 `attention_v2`（未重训）。决策包六窗：C4 / MHC-II / AMY1 / LPA / KIR / CFH。M2 位点块评估只有前五窗，CFH 不在其中。五窗合池稀有 0.495 vs 最近邻 0.541 不是窗口决策数。数字见 `results/decision/compare.json` 与 `results/models/human_m2_attention_v2.json`。
- **GBZ 走法已取得，SAMPLE 仍未映射。** `api/regions.json`：C4 inline 1921 节点 / 434 thread；MHC-II / AMY1 / LPA / KIR / CFH 为 deferred sidecar（AMY1 624、KIR 760）。占用是 GBWT thread 计数。`named_sample_paths=0`。人类 SV rGFA `path_count` 仍为 0。不把 `thread_i` 当样本名。
- **工作台与公开页。** https://github.com/XYX-v/panloom ，demo https://xyx-v.github.io/panloom/ 。产品版本 `v1.12.1`。
- **课程仍缺：** 用户测试 2 轮 × ≥3 人、3 分钟录屏、福大论文、邮件/QQ。
- **仍做不到、也不做：** thread→SAMPLE、拷贝数（Yilmaz AMY1 只对上 99/232，未过 ≥100）、重训、临床声明。

---

## 1. M1 / M2 对照表

### M1

| 要求 | 现状 | 判定 |
|---|---|---|
| 正负类各约 300 | 大肠杆菌画布负类 203；人类位点级负类 10508 / 正类 16394 | 大肠杆菌不满足；人类位点级过线，但不是覆盖度 |
| 按区段留出 | K-12 上 100 kb 五折 | 部分满足（只有一条染色体） |
| B0/B1/B2 + GNN，同划分同指标 | 已做；GNN 弱于 GBDT | 形式满足，科学结论弱 |
| AUROC/AUPRC、校准、bootstrap | 已做 | 满足 |
| 按大小/类型分层 | 已做 | 满足 |
| 按重复分层 | K-12 RefSeq IS/repeat 重叠分层 | 满足（分层已写；诊断结论不变） |
| 特征不含标签来源 | 类型指示单独约 0.967；泄漏测试写明类型即标签机制 | 不满足（科学限制，已显式记录） |
| 划分单元测试 | `test_stage_e.py` 区块不重叠 | 满足 |
| 固定种子重训容差 | 同种子两次 OOF | 满足 |
| 预计算与模型输出一致 | 重算 GBDT AUROC 对照 `ecoli_metrics.json` | 满足 |
| 点气泡出概率、区间、贡献特征 | 大肠杆菌节点/气泡，标探索 | 满足 |
| 画布名称“类型诊断” | 与诊断口径一致 | 满足 |
| 人类窗口使用 | 位点级 `m1_train` 开；覆盖度仍未定义 | 部分满足（任务改动） |
| 模型卡 | `docs/model-card-m1.md` | 满足（口径需保持诊断） |
| `make train` 可复现 | 有 | 满足 |

### M2

| 要求 | 现状 | 判定 |
|---|---|---|
| 单倍型 ≥40、个体 ≥20 | 人类 wave VCF 232 个个体；GBZ 六窗 packed `thread_i` 走法已取得；SV `path_count` 仍 0；`sample_map` not_obtained | 矩阵满足；GBZ 走法满足（thread，不是样本名）；按样本着色仍不满足 |
| 按个体留出 | 人类 leave-individual-out + 位点块；细菌仍有 leave-strain-out | 人类满足 |
| 众数 / 最近邻 / Li–Stephens | 人类已做，分数在 `results/models/human_m2.json` | 满足 |
| 序列模型 GRU/Transformer | 人类 GRU 低于众数，未部署；细菌仍是 sklearn MLP | 探索，未部署更差模型 |
| 遮蔽 5/20/50% 与连续遮蔽 | 人类五窗已做 | 满足 |
| 按等位频率分箱 | 人类 rare/mid/common；细菌 core/shell/cloud | 人类满足 |
| 基因块留出（独立验证） | 细菌仍保留；人类用位点块 | 人类改任务已写明 |
| 矩阵预测格子与观测可区分 | 人类斜线为预测，实心为观测 | 满足 |
| 划分/泄漏/容差测试 | `pipeline/test_human_m2.py` | 满足 |
| 模型卡 | `docs/model-card-m2.md` | 满足 |

规格 §8A 允许数据不足时改任务、深度学习只作探索。这是退路，不是达标。

---

## 2. 其余已完成内容检查

### 满足

- 图主画布、四级语义缩放、气泡展开折叠
- 区段 ≥5（C4、MHC-II、AMY1、LPA、KIR、CFH），含复杂位点
- 线性轨道、人类 wave 等位矩阵（464 单倍型）；GBZ 走法按窗 inline 或 deferred
- 大肠杆菌 18 株构图、minimap2 独立线性对账、核心/壳/云
- 文献复现 3 项（`results/reproduce.json`）
- OpenAPI、CLI、Dockerfile、`CITATION.cff`、LICENSE、NOTICE、CONTRIBUTING、CHANGELOG
- 模型卡 2 份、`docs/ui-checkpoints/` 有截图
- Python 流水线测试、前端 Vitest + tsc
- 命令面板、URL 状态、亮/暗、中英文、引导、C4 演示、打印样式
- `DATA_MANIFEST.json` 存在（sha256 多为 null）
- `ml_feasibility.json` 存在，人类位点级 M1 / M2 关口打开，大肠杆菌 M1 探索、关口关闭

### 部分满足

- 会话导出：`panloom export` 写出 HTML、表、GFA、BED、对账 VCF、`reproduce.sh`；图页另导出会话 JSON/HTML 和本窗 BED/GFA/VCF
- `docker compose up`：Docker Hub 拉 nginx 曾 401，未实测通过
- 坐标往返：五个窗口 10 万点，结果在 `results/coordinates_roundtrip.json`（mapped 100000，mismatch 0）
- 联动：`web/e2e/linkage.spec.ts`。GBZ 点 `thread_0` 断言 packed 走法；SV 示意仍断言 `path_count 0`。不编 SAMPLE
- `make data`：有分项 target，不是一条命令从公开源重建且校验 sha256

### 不满足

1. 按样本着色的人类走法（SV rGFA `path_count` 仍为 0。GBZ 六窗有 `thread_i` 局部走法，`sample_map` 为 `not_obtained`。对照比较 wave VCF 两行，不是 GBZ 路径。对账已对照 HGSVC3，状态 `compared`）
2. ~~公开演示链接~~ https://xyx-v.github.io/panloom/ （Pages 随 `master` 推送构建）
3. ~~公开 GitHub 仓库~~ https://github.com/XYX-v/panloom
4. ~~CI~~ `.github/workflows/ci.yml` 与 `gbz-walks.yml` 已在该仓库跑过
5. ~~release tag~~ `v1.0.0` 起至 `v1.12.0` 已打；本版 `v1.12.1` 以 CHANGELOG / `CITATION.cff` 为准
6. ~~`demo-data/`~~ 目录说明离线用 `web/public/regions/`；`pip install -e .` 已在 1.12.0 实测
7. ~~大肠杆菌对账失败归因~~ 已写入 `docs/failures-attribution.md`（30 条，脚本统计 6803 条失败）
8. ~~气泡分类核对 ≥40~~ 已写入 `docs/bubble-checks.md`（40 条一致，核对人：用户/协作者）
9. 用户测试：2 轮 × ≥3 人，一次未做
10. 3 分钟录屏
11. ~~性能预算实测~~ 见 `results/perf.json`（C4 预览 5192）
12. ~~Lighthouse/axe~~ 见 `results/lighthouse.json`、`results/axe.json`。axe 严重项 0。Lighthouse 无障碍 0.97；`target-size` 记为轨道/矩阵跨度的 essential 例外
13. ~~Playwright E2E~~ `web/e2e/`，含 C4 / MHC-II / AMY1 / KIR GBZ 走法加载
14. ~~架构文档~~ `docs/architecture.md`、`data-dictionary.md`、`evaluation.md`、`paper-notes.md`
15. ~~DATA_MANIFEST 的 sha256~~ 已填现有文件；全基因组 GBZ 二进制仍为 null（不进仓库）
16. 论文福大格式与案例图（阶段 9 暂不做）
17. 邮件与 QQ 确认（阶段 10）

---

## 3. 阶段 0：必须用户答复后才能做的事

未答复前：只做阶段 1，以及阶段 2 的**检查**（读白名单、不下载、不改关口）。

- **A.** 大肠杆菌替代人类做 M1/M2，是否接受？ **2026-11-20：不接受。先解决人类走法，再谈模型。**
- **B.** 公开仓库放哪个平台、用什么账号？ **2026-11-20：GitHub。账号未给。**
- **C.** 同学试用能找到几个人、什么时候？ **2026-11-20：暂时找不到人；先把任务单和界面改好。**
- **D.** 福大论文模板或格式说明在哪里？（论文暂不做，仍先记下）
- **E.** 学号、姓名、课程名称（邮件主题用）
- **走法：** 允许下载染色体切分图。HEAD 后体积过大，**未下载**，见执行记录。

---

## 4. 总步骤

自检规则：每完成一条，对照本节原文。缺产物、测不过、数字对不上、或需要白名单外下载 → **停下来和用户讨论**。

### 阶段 1：保底

1. 检查 `.gitignore` 排除 `overnight_raw` 和大文件。
2. 检查仓库不含 landfall 内容、不含把禁用测量串写进 README/UI 测试。
3. 写本文 `docs/acceptance.md`。
4. 跑 `make test`（Python 单测 + 前端测试）。
5. 分批提交当前工作区。提交信息写清改了什么。提交前再跑测试。

### 阶段 2：人类走法

6. 读数据源核对报告和白名单，确认有没有带 P/W 或可抽路径的人类图。
7. 有：只切五个公开窗口，Docker 里 odgi/vg 取路径，等位矩阵缺失保持 unknown，更新 `ml_feasibility.json`，再决定关口。
8. 没有：页面、模型卡写明局限，人类关口保持关闭。不发明走法。

### 阶段 3：机器学习补齐

9. 划分单元测试：训练/测试在区块、嵌套、个体层面不重叠。
10. 泄漏检查测试：特征不含标签本身；类型特征的问题写成显式限制。
11. 固定种子重训容差测试。
12. 预计算分数与模型输出一致测试。
13. M1 按重复分层（先把重复注释接到事件）。
14. 点气泡显示概率、区间、贡献特征（探索口径）。
15. M2 序列模型：补 GRU/Transformer 并同划分比较，或在模型卡写明未实现及原因。
16. 页面把“盲区风险”改成与诊断一致的名称；模型栏显示类型单独 AUROC；标出无分数类别。

### 阶段 4：评估补齐

17. 大肠杆菌对账写入位点级 `records`，五类可钻取。
18. 对账失败 ≥30 条逐条归因，`docs/failures-attribution.md`，条数由脚本统计。
19. M1 的 30 条误判各写一行归因。
20. 气泡分类人工核对 ≥40 条，结果入库。
21. ~~坐标往返数量核对~~ `results/coordinates_roundtrip.json` n=100000，mismatch 0。
22. ~~性能实测写入 `results/`~~ `results/perf.json`。
23. ~~Lighthouse 与 axe，严重项必须修~~ axe 严重项已修；`target-size` 见上。

### 阶段 5：产品化补齐

24. ~~GitHub Actions 文件~~ `.github/workflows/ci.yml`；尚未在公开仓库跑过。Issue/PR 模板已写。
25. ~~`demo-data/`~~ 说明离线用已有 `web/public/regions/`。
26. 验证 `pip install` 与 CLI 子命令。
27. 解决 Docker 镜像问题，实测 `docker compose up`。
28. ~~会话导出文件~~ `panloom export` 写出 HTML/BED/GFA/`reproduce.sh`；干净目录由 `pipeline/test_export.py` 覆盖。
29. ~~Playwright：联动规则表每一行一个测试~~ `web/e2e/link.spec.ts`。
30. ~~架构文档~~ `docs/architecture.md`、`data-dictionary.md`、`evaluation.md`、`paper-notes.md`。
31. `make data` 加 sha256；缺文件提示来源，不下载白名单外内容。

### 阶段 6：发布

32. ~~建公开仓库并推送~~ https://github.com/XYX-v/panloom
33. ~~静态站点~~ https://xyx-v.github.io/panloom/ ；`pages.yml` 在 `master` 推送后构建。
34. ~~README 顶部放链接；curl 示例实测~~
35. ~~打 `v1.0.0`~~ 已存在；后续版本见 CHANGELOG。发布说明只引用 `results/`。

### 阶段 7：用户测试

36. 第一轮 ≥3 人，同一任务单，不讲解，只记时间和卡点，写入 `docs/usability.md`，不编造（先有阶段 0-C）。
37. 按卡点改界面。
38. 第二轮 ≥3 人复测。

### 阶段 8：录屏

39. 3 分钟：缩放、选气泡、矩阵联动、对照、对账、导出。

### 阶段 9：论文（暂不做）

40. 福大格式全文、案例图、汉字数、图表脚本、AI 使用说明。等用户给模板后再做。

### 阶段 10：发送

41. 邮件主题 `学号_姓名_课程名称`，论文附件，仓库链接在正文。
42. 2026-12-15 23:59 前发出，QQ 确认截图留存。

建议顺序：1 → 0 的答复 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10。

---

## 5. 执行记录

| 日期 | 做到哪一步 | 自检 | 结果 |
|---|---|---|---|
| 2026-11-20 | 阶段 1 第 3 步：写入本文 | 文件存在且含判定、对照表、阶段 0–10 | 通过 |
| 2026-11-20 | 阶段 1 第 1–2、4 步 | gitignore 含 overnight_raw；无 landfall 拷贝；README/词典无禁用串；pipeline 50、web 39 测试通过 | 通过 |
| 2026-11-20 | 阶段 1 第 5 步：分批提交 | `cdba9c9` 线性对账；`15b2668` CLI/Docker；`d778b4e` 大肠杆菌探索模型；`41410ce` 本文 | 通过 |
| 2026-11-20 | 阶段 2 第 6 步：查走法 | 本机仅有 SV rGFA、wave VCF、空的 `chrom-minigraph/`；五个窗口 `path_count` 均为 0。碱基级全 GFA/GBZ 在禁止下载名单。 | 通过（无走法） |
| 2026-11-20 | 阶段 2 第 7–8 步 | 不发明走法，不打开人类关口。第 7 步需要另下染色体图，是否算白名单要用户定。 | 停在第 7 步；第 8 步已按“没有走法”执行 |
| 2026-11-20 | 阶段 0 答复 | A 先走法；B GitHub；C 试用暂无人；下一步曾选阶段 5 | 已记录 |
| 2026-11-20 | 阶段 2 第 7 步体积 | 官方 chroms 仅 `.vg`/`.full.og`。chr1+chr6+chr19 的 `.vg` 合计约 78 GB（39.67+26.98+11.66）。剪裁全基因组 GFA 63.64 GB、GBZ 5.49 GB。开工包禁止下碱基级全 GFA/GBZ。未下载。 | **停下来讨论** |
| 2026-12-24 | 阶段 2 走法 + 阶段 6 发布 | 本机 HPRC GBZ 5.115 GB 抽出六窗。AMY1/KIR packed sidecar deferred（624 / 760 thread），占用真实。`sample_map` 仍 not_obtained。验收本文改口径。工作台 `v1.12.1`。 | 走法取得（thread_i）；SAMPLE 仍缺；课程 7–10 未做 |
