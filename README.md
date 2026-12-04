# PanLoom

公开页：https://xyx-v.github.io/panloom/

泛基因组图。网站首页是 Nextstrain 式全屏工作台：任务条带着走完 C4 案例（图缩放 → 选气泡 → 矩阵联动 → 两条单倍型对照 → 对账 → 导出）。左栏控件、主图画满、底栏矩阵或条形。主对象仍是一个图区段和它上面的等位：看分叉与汇合，再把补全分数和审计一起读。

当前版本切出了五个公开窗口。网站上的 C4 图可缩放、点选。人类 SV rGFA 没有单倍型走法。GBZ 占用数字在 `results/human/gbz_walks.json`。矩阵等位来自同一张图的 wave VCF。人类位点级 M1 打开，合池部署 `gbdt`（indel 可部署，SNV 未部署）；图侧含队列频率的增益不能当成覆盖度。等位补全部署 `attention_v2`，稀有位点仍输最近邻。大肠杆菌 18 株对账在 `results/ecoli/reconcile.json`。坐标是参考上的 SO。用法见 `docs/usage.md`。

研究与教学用途。不用于临床决策。

## 只读 API（curl）

```
curl -s https://xyx-v.github.io/panloom/api/regions.json
curl -s https://xyx-v.github.io/panloom/api/models/m1.json
curl -s https://xyx-v.github.io/panloom/api/models/m2.json
curl -s https://xyx-v.github.io/panloom/api/demo/completion.json
curl -s https://xyx-v.github.io/panloom/api/openapi.yaml
```

本机开发 `http://127.0.0.1:5191/`，预览 `5192`，不要占用 5173。`python -m panloom eval-m2` 打印已发表 M2 分数；`python -m panloom export-demo` 重写 `web/public/api/`。

## 这次交付了什么

- 全屏工作台。`/` 不是封面；任务条 1–6 可走完 C4 案例。`/look` `/impute` `/audit` `/results` 重定向进工作台。`/data` 是 API 页。
- 五个窗口已从本地 `hprc-v2.1-mc-grch38.sv.gfa.gz` 切开，结果在 `results/<id>/`。画布可以拖动、滚轮缩放、点选节点。
- 对账规则有合成测试。人类窗口线性侧是 HGSVC3 SNV/indel。大肠杆菌 18 株已用 minimap2 对照 K-12 对账。人类 M1 合池部署 `gbdt`（indel），SNV 未部署；M2 部署 `attention_v2`。
- 三项已有分析对照：大肠杆菌核心/泛基因组量级、stx2A 只在 Sakai、C4 窗口的 RCCX 基因。脚本和图在 `results/reproduce/`。
- 大肠杆菌对账：minimap2 对照 K-12 作为独立线性侧，minigraph `--call` 作为图侧。人类窗口对账对照 HGSVC3，状态是 `compared`。
- 大肠杆菌 M1 / M2 定位为探索：M1 是标签诊断（负类低于 300），划分是 100 kb 区块留出；着色名称是类型诊断。M2 主评估是基因块留出。人类位点级 M1 关口打开，部署 `type_snp`（图侧 GBDT 去掉频率特征后未超过基线，未部署）；人类等位补全关口打开，部署 `attention`。指标在 `results/models/`，判定见 `docs/acceptance.md`。
- 本地 REST（`docs/openapi.yaml`）、`panloom` CLI、`docker compose up`。`panloom export` 写出 HTML、BED、CSV、GFA、对账 VCF 和 `reproduce.sh`。用法见 `docs/usage.md`。

还没有做：odgi 布局、按样本着色的人类走法、论文福大格式。这张 SV rGFA 本身没有 P/W 行。大肠杆菌图用的是 minigraph，不是 pggb。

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

`web` 里的单元测试检查：五个表面是否跟着同一次选择变化、会话文件拒绝夹带图数据、中英文文案键一致、配色对比度、以及界面文案不包含尚未写入 `results/` 的体积或分数。联动规则表由 `web/e2e/` 的 Playwright 按行覆盖；SV `path_count` 仍为 0，图画上的单倍型亮线是矩阵等位对应的气泡成员，不是编出来的 GBZ 走法。

## 数据

已切开窗口在 `results/`。本机原始文件清单在 `DATA_MANIFEST.json`。计划中的入口、许可证边界和“不要假装已经跑过的工具”写在 `NOTICE.md`。起点窗口在 `config/regions.yaml`，大肠杆菌装配登录号在 `config/ecoli.yaml`。坐标约定在 `docs/coordinates.md`，对账规则在 `docs/reconcile.md`，文献对照在 `docs/reproduce.md`。

论文和 README 里的测量数字，以后只引用 `results/` 里可重跑脚本的产物。

## 界面说明

浏览指引：`docs/usage.md`。设计决策：`docs/ui-design-notes.md`。截图：`docs/screens/`。

## 许可

代码为 MIT。数据许可尚未在本仓库逐份核对，见 `NOTICE.md`。
