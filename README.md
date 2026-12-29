# PanLoom

浏览器工作台：在一个泛基因组图窗口上查看走法、对照单倍型、补全位点和审计参考。

[**在线演示**](https://xyx-v.github.io/panloom/)

![C4 工作台](docs/screens/desktop-bench.png)

## 30 秒试用

打开 [演示](https://xyx-v.github.io/panloom/)。第一次访问会弹出导览，可跳过。默认是 C4 GBZ 窗口（1921 节点 / 434 thread），占用着色。

1. 顶栏选区段。六个基因窗口是 C4、MHC-II、AMY1、LPA、KIR、CFH，另有大肠杆菌示例。
2. 搜索框可搜基因、节点、单倍型或坐标，例如 `C4A`、`HG002#1`、`chr6:31980000`。
3. 顶栏切换 **看图 / 补全 / 审计 / 结果**。看图里可点「对照两条」；补全里可点「补全我的样本」；审计里可点「图 vs 线性分歧」。
4. 右上角导出可带走当前图、表或整包。分享会复制当前画面的链接。

图上的 GBZ 走法叫 `thread_i`，不是样本名。状态栏写 `SAMPLE not mapped`。矩阵行才是 wave VCF 里的 464 条单倍型。点矩阵列会按 GRCh38 坐标选中 GBZ 节点，不会把 `HG002#1` 画成路径。`?graph=sv` 对照 SV 示意。详细操作见 [`docs/usage.md`](docs/usage.md)。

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

需要 Node.js 20 或更新版本。在仓库根目录打开终端后执行。PowerShell 请逐行执行，不要用 `&&`。

```
git clone https://github.com/XYX-v/panloom.git
cd panloom/web
npm install
npm run dev
```

然后打开 `http://127.0.0.1:5191/`。演示数据已在 `web/public/`，不必另下原始图。

检查界面时，在 `web/` 下执行 `npm test` 和 `npm run lint`。预览和 Playwright 使用 `http://127.0.0.1:5192/`。

命令行和本地 API 需要 Python 3.11 或更新版本。在仓库根目录执行：

```
python -m pip install -e .
python -m panloom serve --port 8088
```

这时 `http://127.0.0.1:8088/api/health` 提供只读 API。要在同一端口打开工作台，先在 `web/` 里执行 `npm run build`，再重新运行 `serve`，然后打开 `http://127.0.0.1:8088/`。也可以执行 `docker compose up --build`，构建完成后打开 `http://127.0.0.1:8088/`，端口可用 `PANLOOM_WEB_PORT` 修改。

`python -m panloom eval-m2` 打印已发表的 M2 分数。`python -m panloom export-demo` 重写 `web/public/api/`。`panloom train` 在人类 `m1_train` 打开时拟合位点级 M1；大肠杆菌 `ecoli_m1_train` 仍关。REST 与其余命令见 [`docs/usage.md`](docs/usage.md)。

装有 GNU make 时，可在仓库根目录执行 `make test`。`make stage-f` 写坐标往返和性能/无障碍结果，并在 `5192` 跑 Playwright。

## 只读 API（curl）

```
curl -s https://xyx-v.github.io/panloom/api/regions.json
curl -s https://xyx-v.github.io/panloom/api/models/m1.json
curl -s https://xyx-v.github.io/panloom/api/models/m2.json
curl -s https://xyx-v.github.io/panloom/api/demo/completion.json
curl -s https://xyx-v.github.io/panloom/api/openapi.yaml
```

本机开发用 `http://127.0.0.1:5191/`，预览用 `5192`。

## 引用

用 [`CITATION.cff`](CITATION.cff)。公开页：https://xyx-v.github.io/panloom/

## 许可

代码为 MIT。数据许可尚未在本仓库逐份核对，见 `NOTICE.md`。不用于临床决策。
