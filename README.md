# PanLoom

公开页：https://xyx-v.github.io/panloom/

泛基因组图。主对象是一个图区段和它上面的单倍型路径：看分叉与汇合，看基因落在哪些路径上，再把图上的结构变异和线性参考方法的结果对上账。

当前版本切出了五个公开窗口，并画在这一页上。顶上选区段，刻度贴在图的上沿，参考骨架排在路径行。节点和边来自本机的 SV rGFA。点一个参考片段，图画布、刻度条和路径行会一起标出它。四个层级会改这张图：总览只留参考骨架和气泡外框，链上点开外框才展开里面的片段，节点和碱基画出全部片段，碱基级还会写出选中片段开头的碱基。气泡清单列在路径行下面。刻度上还有 GENCODE 基因条。人类 SV rGFA 没有单倍型走法。GBZ 窗口切出 thread_i 局部走法，占用数字在 `results/human/gbz_walks.json`，不能涂到这张 SV 图上。矩阵等位来自同一张图的 wave VCF，不是走法。人类线性侧位点级对账对照 HGSVC3 的 SNV/indel，五类计数在各窗 `results/<id>/reconcile.json`，完整分层在 `results/human/reconcile_strata.json`。人类位点级 M1 关口已开，部署类型基线 `type_snp`，不是临床覆盖度预测。图侧全特征 GBDT 的增益来自频率/队列特征，未部署。等位补全关口已开，部署单倍型注意力，指标在 `results/models/human_m2.json`。大肠杆菌 18 株装配已用 minimap2 对照 K-12 对账，条数在 `results/ecoli/reconcile.json`。坐标是参考上的 SO，不是 odgi 布局。空图、加载和错误三种状态仍按 M0 的设计。第一次打开有引导。`D` 播放 C4 的四个层级，可以停。动效默认 180 ms，`M` 关掉，系统要求减少动态效果时也不播。基因名核心/壳/云按 RefSeq 基因名统计。同一批装配在 Docker 里用 minigraph 构图，走法是把同样的装配比回去，所以节点级核心/壳/云是构图结果。未走节点、质粒是否进图、基因落到哪些节点，写在 `results/ecoli/`。这不是 pggb，也不是补全训练集。文献对照三项写在 `results/reproduce.json`，出处见 `docs/reproduce.md`。用法见 `docs/usage.md`。

研究与教学用途。不用于临床决策。

## 这次交付了什么

- 一张图占满页面。顶栏选择公开起点，刻度标出这个窗口，路径行写着同一个符号。
- 五个窗口已从本地 `hprc-v2.1-mc-grch38.sv.gfa.gz` 切开，结果在 `results/<id>/`。节点数、边数和路径数以各窗 `manifest.json` 为准。画布可以拖动、滚轮缩放、点选节点。层级面包屑写出区段和打开的气泡。小地图标出当前参考区间。
- 对账规则有合成测试。人类窗口线性侧是 HGSVC3 SNV/indel，五类计数在 `results/<id>/reconcile.json`，按窗/SNP/indel 分层在 `results/human/reconcile_strata.json`。大肠杆菌 18 株已用 minimap2 对照 K-12 对账，条数在 `results/ecoli/reconcile.json`。矩阵列是气泡，人类窗口行来自 wave VCF，条数以 `results/<id>/alleles.json` 为准。可行性记录里人类位点级 M1 关口打开、等位补全关口打开。覆盖度仍未定义。大肠杆菌 M1/M2 分数在模型页，来自 `results/models/ecoli_metrics.json`。
- 命令面板（`Ctrl+K`）。区段、主题、语言、层级和着色写在 URL 里。
- 引导、C4 演示、快捷键、打印样式。同学试用还没做，见 `docs/usability.md`。
- 三项已有分析对照：大肠杆菌核心/泛基因组量级、stx2A 只在 Sakai、C4 窗口的 RCCX 基因。脚本和图在 `results/reproduce/`。
- 大肠杆菌对账：minimap2 对照 K-12 作为独立线性侧，minigraph `--call` 作为图侧。人类窗口对账对照 HGSVC3，状态是 `compared`。
- 大肠杆菌 M1 / M2 定位为探索：M1 是标签诊断（负类低于 300），划分是 100 kb 区块留出；着色名称是类型诊断。M2 主评估是基因块留出。人类位点级 M1 关口打开，部署 `type_snp`（图侧 GBDT 去掉频率特征后未超过基线，未部署）；人类等位补全关口打开，部署 `attention`。指标在 `results/models/`，判定见 `docs/acceptance.md`。
- 本地 REST（`docs/openapi.yaml`）、`panloom` CLI、`docker compose up`。`panloom export` 写出 HTML、BED、CSV、GFA、对账 VCF 和 `reproduce.sh`。用法见 `docs/usage.md`。

还没有做：odgi 布局、按样本着色的人类走法、覆盖度/盲区预测、论文福大格式、同学试用。这张 SV rGFA 本身没有 P/W 行，单倍型路径不能从这次切开里变出来。大肠杆菌图用的是 minigraph，不是 pggb。

## 本机运行

在 PowerShell 里逐行执行（不要用 `&&`）：

```
Set-Location E:\生物信息学\panloom\web
npm install
npm test
npm run dev
```

然后打开 `http://127.0.0.1:5191/`。

REST 与 CLI 见 `docs/usage.md`。仓库根目录执行 `D:\Anaconda\python.exe -m panloom serve --port 8088`，或 `docker compose up --build` 后打开 `http://127.0.0.1:8080/`。`panloom train` 在人类 `m1_train` 打开时拟合位点级 M1；大肠杆菌 `ecoli_m1_train` 仍关。

装有 GNU make 时，在仓库根目录执行 `make test`，它会跑同一套 `npm test`。`make stage-f` 写坐标往返和性能/无障碍结果，并在 `http://127.0.0.1:5192/` 跑 Playwright；不要占用 5173。

## 测试在查什么

`web` 里的单元测试检查：五个表面是否跟着同一次选择变化、会话文件拒绝夹带图数据、中英文文案键一致、配色对比度、以及界面文案不包含尚未写入 `results/` 的体积或分数。联动规则表由 `web/e2e/` 的 Playwright 按行覆盖；路径切换在 `path_count` 为 0 时断言没有走法，不编单倍型路径。

## 数据

已切开窗口在 `results/`。本机原始文件清单在 `DATA_MANIFEST.json`。计划中的入口、许可证边界和“不要假装已经跑过的工具”写在 `NOTICE.md`。起点窗口在 `config/regions.yaml`，大肠杆菌装配登录号在 `config/ecoli.yaml`。坐标约定在 `docs/coordinates.md`，对账规则在 `docs/reconcile.md`，文献对照在 `docs/reproduce.md`。

论文和 README 里的测量数字，以后只引用 `results/` 里可重跑脚本的产物。

## 界面说明

视觉语法：`docs/visual-grammar.md`。  
里程碑截图：`docs/ui-checkpoints/`。  
可用性记录：`docs/usability.md`。

## 许可

代码为 MIT。数据许可尚未在本仓库逐份核对，见 `NOTICE.md`。
