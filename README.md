# PanLoom

浏览器工作台：在一个泛基因组图窗口上走单倍型。

[**Live demo**](https://xyx-v.github.io/panloom/)

![C4 工作台](docs/screens/desktop-bench.png)

## 30 秒试用

打开 [demo](https://xyx-v.github.io/panloom/)。默认是 C4 GBZ 窗口（1921 节点 / 434 thread），占用着色。在左栏点 `thread_0` 看一条真实走法。点矩阵列按 GRCh38 坐标选中 GBZ 节点，而不是把 `HG002#1` 画成路径。Ctrl/Cmd+K 命令面板；`?graph=sv` 对照 35 节点 SV 示意。`?region=mhc-ii` 打开 MHC-II GBZ。对账五类（含等位不符 / 不可比）可点。导出会话一次带走 HTML、JSON、CSV、BED、GFA、VCF-like 与 `reproduce.sh`。`api/regions.json` 同时给出 SV 与 GBZ 计数。

图上的 GBZ 走法叫 `thread_i`，不是样本名。`SAMPLE not mapped`。矩阵行才是 wave VCF 里的 464 条单倍型。

## 什么是真的

数字只引用 `results/`。模型限制写在 `docs/model-card-m1.md` 和 `docs/model-card-m2.md`。

- **矩阵**是同一张 Minigraph-Cactus 图的 wave VCF：464 条单倍型 × 位点。C4 有 970 个位点。这不是独立的短读长变异集，也不是图走法。
- **GBZ** C4 窗口：1921 节点、434 条 thread（inline）。MHC-II / AMY1 / LPA / KIR / CFH 走法在 deferred sidecar（AMY1 624、KIR 760 thread）。占用是有多少 GBWT thread 经过该节点，不是独立覆盖度。`vg chunk -T` 把相同局部走法收成 `thread_i`；SAMPLE 未映射（`named_sample_paths=0`）。
- **SV rGFA** 没有 P/W 行，窗口 `path_count` 为 0。
- **大肠杆菌**图上有 18 条有序 GAF 走法（构图占用，不是独立样本）。40 株扩展的负类仍低于 300，训练关口仍关；18 株结果未覆盖。
- **M2** 部署 `attention_v2`。合池超过最近邻，稀有位点仍输：0.495 vs 0.541（n=52023）。
- **M1** 合池部署 `gbdt`（indel 可部署，SNV 未部署）。这是 HG002 GIAB 自召回，不是群体覆盖度，也不能当成对未见样本的推广。图侧带队列频率的增益未部署。大肠杆菌 M1 仍关。

研究与教学用途。不用于临床决策。

## 本机运行

在 PowerShell 里逐行执行（不要用 `&&`）：

```
Set-Location E:\生物信息学\panloom\web
npm install
npm test
npm run lint
npm run dev
```

然后打开 `http://127.0.0.1:5191/`。预览和 Playwright 用 `5192`。不要占用 5173。

REST 与 CLI 见 `docs/usage.md`。仓库根目录执行 `D:\Anaconda\python.exe -m panloom serve --port 8088`，或 `docker compose up --build` 后打开 `http://127.0.0.1:8088/`（`PANLOOM_WEB_PORT` 可改）。`python -m panloom eval-m2` 打印已发表 M2 分数；`python -m panloom export-demo` 重写 `web/public/api/`。`panloom train` 在人类 `m1_train` 打开时拟合位点级 M1；大肠杆菌 `ecoli_m1_train` 仍关。

装有 GNU make 时，在仓库根目录执行 `make test`，它会跑同一套 `npm test`。`make stage-f` 写坐标往返和性能/无障碍结果，并在 `http://127.0.0.1:5192/` 跑 Playwright。

## 只读 API（curl）

```
curl -s https://xyx-v.github.io/panloom/api/regions.json
curl -s https://xyx-v.github.io/panloom/api/models/m1.json
curl -s https://xyx-v.github.io/panloom/api/models/m2.json
curl -s https://xyx-v.github.io/panloom/api/demo/completion.json
curl -s https://xyx-v.github.io/panloom/api/openapi.yaml
```

本机开发 `http://127.0.0.1:5191/`，预览 `5192`。

## 引用

用 [`CITATION.cff`](CITATION.cff)。公开页：https://xyx-v.github.io/panloom/

## 许可

代码为 MIT。数据许可尚未在本仓库逐份核对，见 `NOTICE.md`。不用于临床决策。
